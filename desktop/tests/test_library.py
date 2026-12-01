import io
import json
import tempfile
import subprocess
import unittest
from unittest.mock import patch
import zipfile
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from desktop_library import Library, LibraryError


class LibraryTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix='zhijian-library-test-'))
        self.library = Library(self.root / 'library')
        self.pdf = b'%PDF-1.7\nfixture bytes\n%%EOF\n'
        self.anchor = {'version': 1, 'pdfSha256': 'a' * 64, 'page': 1, 'quote': 'text', 'rects': [[.1, .2, .3, .04]]}
        self.paper = {'id': 'paper-1', 'title': '本地论文', 'cards': [{'id': 'card-1', 'page': '1', 'text': 'text', 'sourceAnchor': self.anchor}]}
        self.library.write_raw(json.dumps([self.paper], ensure_ascii=False, separators=(',', ':')))

    def test_pdf_staging_and_atomic_attachment(self):
        expected = self.library.read_raw()
        digest = self.library.store_stream('paper-1', '论文.pdf', io.BytesIO(self.pdf), len(self.pdf), attach=False)
        self.assertIsNone(self.library.pdf_info('paper-1'))
        changed = dict(self.paper, pdfName='论文.pdf', pdfStored=True)
        self.library.commit_attachment('paper-1', '论文.pdf', digest, expected, json.dumps([changed], ensure_ascii=False))
        self.assertEqual(self.library.pdf_info('paper-1')[0].read_bytes(), self.pdf)
        with self.assertRaises(LibraryError):
            self.library.commit_attachment('paper-1', '论文.pdf', digest, expected, json.dumps([changed], ensure_ascii=False))
        self.assertEqual(self.library.pdf_info('paper-1')[0].read_bytes(), self.pdf)

    def test_full_backup_restore_preserves_pdf_and_anchor(self):
        self.library.store_stream('paper-1', '论文.pdf', io.BytesIO(self.pdf), len(self.pdf))
        archive = self.root / 'backup.zip'
        report = self.library.export_zip(archive)
        self.assertEqual(report['pdfs'], 1)
        other = Library(self.root / 'other')
        self.assertEqual(other.inspect_backup(archive)['papers'], 1)
        self.assertEqual(other.import_backup(archive), {'papers': 1, 'pdfs': 1})
        restored = json.loads(other.read_raw())[0]
        self.assertNotEqual(restored['id'], 'paper-1')
        self.assertEqual(restored['cards'][0]['sourceAnchor'], self.anchor)
        self.assertEqual(other.pdf_info(restored['id'])[0].read_bytes(), self.pdf)

    def test_web_reader_accepts_small_desktop_archive(self):
        self.library.store_stream('paper-1', 'paper.pdf', io.BytesIO(self.pdf), len(self.pdf))
        archive = self.root / 'desktop.zip'; self.library.export_zip(archive)
        result = subprocess.run(['node', str(Path(__file__).with_name('check_web_archive.js')), str(archive)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_large_desktop_archive_reports_compatibility_and_restores(self):
        self.library.store_stream('paper-1', 'paper.pdf', io.BytesIO(self.pdf), len(self.pdf))
        archive = self.root / 'large.zip'
        with patch('desktop_library.WEB_TOTAL_LIMIT', 1):
            report = self.library.export_zip(archive)
        self.assertFalse(report['webCompatible'])
        with zipfile.ZipFile(archive) as saved:
            self.assertEqual(json.loads(saved.read('manifest.json'))['version'], 2)
        restored = Library(self.root / 'other-large')
        self.assertEqual(restored.import_backup(archive), {'papers': 1, 'pdfs': 1})

    def test_over_limit_export_keeps_existing_backup(self):
        self.library.store_stream('paper-1', 'paper.pdf', io.BytesIO(self.pdf), len(self.pdf))
        archive = self.root / 'existing.zip'
        archive.write_bytes(b'existing backup')
        with patch('desktop_library.MAX_ARCHIVE_CONTENT', 1):
            with self.assertRaises(LibraryError): self.library.export_zip(archive)
        self.assertEqual(archive.read_bytes(), b'existing backup')

    def test_delete_mapping_keeps_shared_pdf_until_last_reference(self):
        self.library.store_stream('paper-1', '论文.pdf', io.BytesIO(self.pdf), len(self.pdf))
        self.library.store_stream('paper-2', '论文.pdf', io.BytesIO(self.pdf), len(self.pdf))
        path = self.library.pdf_info('paper-1')[0]
        self.library.remove_pdf_mapping('paper-1')
        self.assertTrue(path.exists())
        self.library.remove_pdf_mapping('paper-2')
        self.assertFalse(path.exists())

    def test_json_import_creates_copy_and_preserves_existing(self):
        path = self.root / 'notes.json'
        path.write_text(json.dumps({'version': 1, 'papers': [self.paper]}, ensure_ascii=False), encoding='utf-8')
        self.assertEqual(self.library.import_backup(path)['papers'], 1)
        papers = json.loads(self.library.read_raw())
        self.assertEqual(len(papers), 2)
        self.assertNotEqual(papers[0]['id'], papers[1]['id'])
        self.assertFalse(papers[0]['pdfStored'])

    def test_invalid_archive_leaves_existing_library_unchanged(self):
        path = self.root / 'unsafe.zip'
        with zipfile.ZipFile(path, 'w') as out:
            out.writestr('manifest.json', '{}')
            out.writestr('../outside.pdf', self.pdf)
        previous = self.library.read_raw()
        with self.assertRaises(LibraryError): self.library.import_backup(path)
        self.assertEqual(previous, self.library.read_raw())

    def test_corrupted_pdf_does_not_restore(self):
        self.library.store_stream('paper-1', '论文.pdf', io.BytesIO(self.pdf), len(self.pdf))
        good, bad = self.root / 'good.zip', self.root / 'bad.zip'
        self.library.export_zip(good)
        with zipfile.ZipFile(good) as src, zipfile.ZipFile(bad, 'w') as dst:
            for member in src.namelist():
                data = src.read(member)
                if member.endswith('.pdf'): data = data.replace(b'fixture', b'changed')
                dst.writestr(member, data)
        previous = self.library.read_raw()
        with self.assertRaises(LibraryError): self.library.import_backup(bad)
        self.assertEqual(self.library.read_raw(), previous)


if __name__ == '__main__': unittest.main()
