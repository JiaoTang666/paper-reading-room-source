"""Private, local-only library storage for the Windows application."""
from __future__ import annotations

import copy
from contextlib import closing, contextmanager
import hashlib
import json
import os
import re
import shutil
import sqlite3
import tempfile
import threading
import time
import uuid
import zipfile
from pathlib import Path

FORMAT = 'paper-reading-room-complete'
MAX_PAPERS = 5000
MAX_MANIFEST = 50 * 1024 * 1024
WEB_MANIFEST_LIMIT = 10 * 1024 * 1024
WEB_TOTAL_LIMIT = 200 * 1024 * 1024
MAX_ARCHIVE_CONTENT = 50 * 1024 * 1024 * 1024
ID_PATTERN = re.compile(r'^[A-Za-z0-9_-]{1,128}$')
PDF_PATH = re.compile(r'^pdf/[0-9]{6}\.pdf$')


class LibraryError(Exception):
    pass


def validate_papers(papers):
    if not isinstance(papers, list) or len(papers) > MAX_PAPERS:
        raise LibraryError('备份中的论文列表无效或超过上限。')
    seen = set()
    for p in papers:
        if not isinstance(p, dict) or not isinstance(p.get('id'), str) or not ID_PATTERN.fullmatch(p['id']) or p['id'] in seen:
            raise LibraryError('论文记录 ID 无效或重复。')
        seen.add(p['id'])
    return seen


class Library:
    def __init__(self, root):
        self.root = Path(root)
        self.files = self.root / 'pdf'
        self.backups = self.root / 'backups'
        self.files.mkdir(parents=True, exist_ok=True)
        self.backups.mkdir(parents=True, exist_ok=True)
        self.db_path = self.root / 'library.sqlite3'
        self.lock = threading.RLock()
        with self.connect() as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS pdf_files (paper_id TEXT PRIMARY KEY, sha256 TEXT NOT NULL, filename TEXT NOT NULL)')
            db.execute("INSERT OR IGNORE INTO state(key,value) VALUES ('papers','[]')")
            db.execute("INSERT OR IGNORE INTO state(key,value) VALUES ('preferences','{}')")
        self.daily_backup()

    @contextmanager
    def connect(self):
        db = sqlite3.connect(str(self.db_path), timeout=30)
        try:
            db.execute('PRAGMA foreign_keys=ON')
            db.execute('PRAGMA synchronous=FULL')
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def daily_backup(self):
        target = self.backups / ('notes-' + time.strftime('%Y-%m-%d') + '.sqlite3')
        with self.lock:
            if not target.exists():
                temporary = target.with_suffix('.tmp')
                with self.connect() as db, closing(sqlite3.connect(str(temporary))) as out:
                    db.backup(out)
                os.replace(temporary, target)
            for path in sorted(self.backups.glob('notes-????-??-??.sqlite3'), reverse=True)[7:]:
                path.unlink()

    def read_raw(self):
        with self.lock, self.connect() as db:
            return db.execute("SELECT value FROM state WHERE key='papers'").fetchone()[0]

    def write_raw(self, raw):
        if not isinstance(raw, str) or len(raw.encode('utf-8')) > 50 * 1024 * 1024:
            raise LibraryError('笔记数据超过 50 MB，请导出备份并检查资料库。')
        try:
            data = json.loads(raw)
        except (TypeError, ValueError) as exc:
            raise LibraryError('笔记数据格式无效。') from exc
        validate_papers(data)
        with self.lock, self.connect() as db:
            db.execute("UPDATE state SET value=? WHERE key='papers'", (raw,))

    def read_preferences(self):
        with self.lock, self.connect() as db:
            return db.execute("SELECT value FROM state WHERE key='preferences'").fetchone()[0]

    def write_preferences(self, raw):
        if not isinstance(raw, str) or len(raw.encode('utf-8')) > 65536:
            raise LibraryError('设置数据大小无效。')
        obj = json.loads(raw)
        if not isinstance(obj, dict) or any(not isinstance(k, str) or not isinstance(v, str) for k, v in obj.items()):
            raise LibraryError('设置数据格式无效。')
        with self.lock, self.connect() as db:
            db.execute("UPDATE state SET value=? WHERE key='preferences'", (raw,))

    def store_stream(self, paper_id, filename, stream, length, attach=True):
        if not isinstance(paper_id, str) or not ID_PATTERN.fullmatch(paper_id):
            raise LibraryError('论文 ID 无效。')
        if not isinstance(length, int) or length <= 0 or length > MAX_ARCHIVE_CONTENT:
            raise LibraryError('PDF 文件大小无效或超过限制。')
        tmp = tempfile.NamedTemporaryFile(dir=self.files, prefix='incoming-', suffix='.tmp', delete=False)
        path = Path(tmp.name)
        sha = hashlib.sha256()
        try:
            with tmp:
                remaining = length
                first = True
                while remaining:
                    chunk = stream.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise LibraryError('PDF 文件传输不完整。')
                    if first and b'%PDF-' not in chunk[:1024]:
                        raise LibraryError('文件不是有效的 PDF。')
                    first = False
                    sha.update(chunk)
                    tmp.write(chunk)
                    remaining -= len(chunk)
                tmp.flush()
                os.fsync(tmp.fileno())
            digest = sha.hexdigest()
            final = self.files / (digest + '.pdf')
            with self.lock:
                if not final.exists():
                    os.replace(path, final)
                if attach:
                    with self.connect() as db:
                        db.execute('INSERT OR REPLACE INTO pdf_files(paper_id,sha256,filename) VALUES(?,?,?)', (paper_id, digest, str(filename)[:255] or '论文.pdf'))
            return digest
        finally:
            path.unlink(missing_ok=True)

    def commit_attachment(self, paper_id, filename, digest, expected, raw):
        if not isinstance(filename,str) or not filename or len(filename)>255 or not isinstance(raw,str) or len(raw.encode('utf-8'))>50*1024*1024 or not isinstance(expected,str) or not ID_PATTERN.fullmatch(str(paper_id)) or not re.fullmatch(r'[0-9a-f]{64}', str(digest)) or not (self.files / (digest + '.pdf')).is_file():
            raise LibraryError('PDF 副本不可用，请重新选择文件。')
        try:
            papers = json.loads(raw)
        except (TypeError, ValueError) as exc:
            raise LibraryError('笔记数据格式无效。') from exc
        validate_papers(papers)
        item = next((p for p in papers if p['id'] == paper_id), None)
        if not item or item.get('pdfName') != filename or item.get('pdfStored') is not True:
            raise LibraryError('论文已变化，请重新选择 PDF。')
        with self.lock, self.connect() as db:
            current = db.execute("SELECT value FROM state WHERE key='papers'").fetchone()[0]
            if current != expected:
                raise LibraryError('保存期间资料发生变化，请重新选择 PDF。')
            db.execute('INSERT OR REPLACE INTO pdf_files(paper_id,sha256,filename) VALUES(?,?,?)', (paper_id, digest, filename[:255] or '论文.pdf'))
            db.execute("UPDATE state SET value=? WHERE key='papers'", (raw,))

    def pdf_info(self, paper_id):
        if not ID_PATTERN.fullmatch(str(paper_id)):
            return None
        with self.lock, self.connect() as db:
            row = db.execute('SELECT sha256,filename FROM pdf_files WHERE paper_id=?', (paper_id,)).fetchone()
        if not row or not re.fullmatch(r'[0-9a-f]{64}', row[0]):
            return None
        path = self.files / (row[0] + '.pdf')
        return (path, row[1]) if path.is_file() else None

    def remove_pdf_mapping(self, paper_id):
        if not ID_PATTERN.fullmatch(str(paper_id)):
            raise LibraryError('论文 ID 无效。')
        with self.lock:
            with self.connect() as db:
                row = db.execute('SELECT sha256 FROM pdf_files WHERE paper_id=?', (paper_id,)).fetchone()
                db.execute('DELETE FROM pdf_files WHERE paper_id=?', (paper_id,))
                remaining = db.execute('SELECT COUNT(*) FROM pdf_files WHERE sha256=?', (row[0],)).fetchone()[0] if row else 0
            if row and not remaining and re.fullmatch(r'[0-9a-f]{64}', row[0]):
                path = self.files / (row[0] + '.pdf')
                if path.resolve().parent == self.files.resolve(): path.unlink(missing_ok=True)

    def export_zip(self, destination):
        destination = Path(destination)
        if destination.resolve().is_relative_to(self.root.resolve()):
            raise LibraryError('请将备份保存到资料库之外。')
        temporary = destination.with_name(destination.name + '.' + uuid.uuid4().hex + '.tmp')
        with self.lock:
            papers = json.loads(self.read_raw())
            validate_papers(papers)
            files, missing = [], []
            pdf_bytes = 0
            try:
                with zipfile.ZipFile(temporary, 'w', compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
                    for paper in papers:
                        info = self.pdf_info(paper['id'])
                        if not info:
                            if paper.get('pdfStored') or paper.get('pdfName'):
                                missing.append(paper.get('title') or paper.get('pdfName') or '未命名论文')
                            continue
                        path, name = info
                        digest = path.stem
                        member = f'pdf/{len(files)+1:06}.pdf'
                        size = path.stat().st_size
                        pdf_bytes += size
                        if pdf_bytes > MAX_ARCHIVE_CONTENT:
                            raise LibraryError('完整备份超过 50 GB，无法导出为可恢复的单个备份。')
                        files.append({'paperId': paper['id'], 'path': member, 'name': name, 'size': size, 'sha256': digest})
                        archive.write(path, member)
                    manifest = {'format': FORMAT, 'version': 1, 'createdAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'papers': papers, 'files': files}
                    data = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
                    if len(data) > MAX_MANIFEST:
                        raise LibraryError('笔记清单超过 50 MB，请先导出笔记 JSON。')
                    if pdf_bytes + len(data) > MAX_ARCHIVE_CONTENT:
                        raise LibraryError('完整备份超过 50 GB，无法导出为可恢复的单个备份。')
                    web_compatible = len(data) <= WEB_MANIFEST_LIMIT and len(data) + sum(item['size'] for item in files) <= WEB_TOTAL_LIMIT
                    if not web_compatible:
                        manifest['version'] = 2
                        data = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
                    archive.writestr('manifest.json', data)
                os.replace(temporary, destination)
            finally:
                temporary.unlink(missing_ok=True)
        return {'papers': len(papers), 'pdfs': len(files), 'missing': missing, 'webCompatible': web_compatible}

    def inspect_backup(self, source):
        source = Path(source)
        if source.suffix.lower() == '.json':
            if source.stat().st_size > MAX_MANIFEST:
                raise LibraryError('笔记备份超过 50 MB。')
            data = json.loads(source.read_text(encoding='utf-8-sig'))
            papers = data.get('papers') if isinstance(data, dict) else None
            validate_papers(papers)
            return {'papers': len(papers), 'pdfs': 0, 'kind': 'json'}
        with zipfile.ZipFile(source) as archive:
            manifest = self._read_manifest(archive)
            return {'papers': len(manifest['papers']), 'pdfs': len(manifest['files']), 'kind': 'zip'}

    @staticmethod
    def _read_manifest(archive):
        entries = archive.infolist()
        names = [x.filename for x in entries]
        if len(names) > MAX_PAPERS + 1 or len(names) != len(set(names)) or 'manifest.json' not in names:
            raise LibraryError('备份包含重复文件或缺少清单。')
        if any(not (x.filename == 'manifest.json' or PDF_PATH.fullmatch(x.filename)) or x.is_dir() or x.flag_bits & 1 for x in entries):
            raise LibraryError('备份包含不支持的文件或加密内容。')
        if sum(x.file_size for x in entries) > MAX_ARCHIVE_CONTENT or archive.getinfo('manifest.json').file_size > MAX_MANIFEST:
            raise LibraryError('备份内容超出限制。')
        try:
            manifest = json.loads(archive.read('manifest.json').decode('utf-8'))
        except (ValueError, UnicodeError, KeyError) as exc:
            raise LibraryError('备份清单无法读取。') from exc
        if not isinstance(manifest, dict) or manifest.get('format') != FORMAT or manifest.get('version') not in (1, 2) or not isinstance(manifest.get('files'), list):
            raise LibraryError('请选择纸间导出的完整备份。')
        ids = validate_papers(manifest.get('papers'))
        paths, file_ids = set(), set()
        for item in manifest['files']:
            if not isinstance(item, dict):
                raise LibraryError('PDF 清单无效。')
            paper_id, path, digest, size, name = (item.get(k) for k in ('paperId', 'path', 'sha256', 'size', 'name'))
            if paper_id not in ids or paper_id in file_ids or not isinstance(path, str) or not PDF_PATH.fullmatch(path) or path in paths or path not in names or not isinstance(digest, str) or not re.fullmatch(r'[0-9a-f]{64}', digest) or not isinstance(size, int) or size < 1 or archive.getinfo(path).file_size != size or not isinstance(name, str) or len(name) > 255:
                raise LibraryError('PDF 清单无效或不完整。')
            paths.add(path); file_ids.add(paper_id)
        if set(names) != paths | {'manifest.json'}:
            raise LibraryError('备份包含未登记的文件。')
        return manifest

    def import_backup(self, source):
        source = Path(source)
        if source.suffix.lower() == '.json':
            if source.stat().st_size > MAX_MANIFEST:
                raise LibraryError('笔记备份超过 50 MB。')
            data = json.loads(source.read_text(encoding='utf-8-sig'))
            papers = data.get('papers') if isinstance(data, dict) else None
            validate_papers(papers)
            return self._import_records(papers, [], None)
        with zipfile.ZipFile(source) as archive:
            manifest = self._read_manifest(archive)
            return self._import_records(manifest['papers'], manifest['files'], archive)

    def _import_records(self, records, file_entries, archive):
        # Download to a temporary directory and verify every PDF before changing the library.
        stage = Path(tempfile.mkdtemp(prefix='restore-', dir=self.root))
        staged = []
        try:
            for item in file_entries:
                path = stage / (uuid.uuid4().hex + '.pdf')
                digest = hashlib.sha256()
                with archive.open(item['path']) as source, path.open('wb') as out:
                    first = True
                    while chunk := source.read(1024 * 1024):
                        if first and b'%PDF-' not in chunk[:1024]:
                            raise LibraryError('备份中的 PDF 格式无效。')
                        first = False
                        digest.update(chunk); out.write(chunk)
                if digest.hexdigest() != item['sha256']:
                    raise LibraryError('备份中的 PDF 校验失败。')
                staged.append((item, path))
            id_map = {p['id']: str(uuid.uuid4()) for p in records}
            files_by_id = {f['paperId']: f for f in file_entries}
            incoming = copy.deepcopy(records)
            for p in incoming:
                old_id = p['id']; p['id'] = id_map[old_id]
                for relation in p.get('relations', []) if isinstance(p.get('relations'), list) else []:
                    if isinstance(relation, dict) and relation.get('target') in id_map:
                        relation['target'] = id_map[relation['target']]
                for card in p.get('cards', []) if isinstance(p.get('cards'), list) else []:
                    for evidence in card.get('researchEvidence', []) if isinstance(card, dict) and isinstance(card.get('researchEvidence'), list) else []:
                        for plan in evidence.get('researchPlans', []) if isinstance(evidence, dict) and isinstance(evidence.get('researchPlans'), list) else []:
                            for ref in plan.get('sources', []) if isinstance(plan, dict) and isinstance(plan.get('sources'), list) else []:
                                if isinstance(ref, dict): ref['paperId'] = id_map.get(ref.get('paperId'))
                item = files_by_id.get(old_id); p['pdfStored'] = bool(item)
                if item: p['pdfName'] = item['name']
            with self.lock, self.connect() as db:
                existing = json.loads(db.execute("SELECT value FROM state WHERE key='papers'").fetchone()[0])
                validate_papers(incoming + existing)
                for item, path in staged:
                    target = self.files / (item['sha256'] + '.pdf')
                    if not target.exists(): os.replace(path, target)
                    db.execute('INSERT INTO pdf_files(paper_id,sha256,filename) VALUES(?,?,?)', (id_map[item['paperId']], item['sha256'], item['name']))
                db.execute("UPDATE state SET value=? WHERE key='papers'", (json.dumps(incoming + existing, ensure_ascii=False, separators=(',', ':')),))
            return {'papers': len(incoming), 'pdfs': len(staged)}
        finally:
            if stage.resolve().parent == self.root.resolve() and stage.name.startswith('restore-'):
                shutil.rmtree(stage, ignore_errors=True)
