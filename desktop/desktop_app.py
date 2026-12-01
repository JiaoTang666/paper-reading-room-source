"""Desktop window and loopback-only service for 纸间."""
import json
import os
import sqlite3
import sys
import threading
import urllib.parse
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path

import webview
import ai_local_server as assistant
from desktop_library import Library, LibraryError


ROOT = Path(__file__).resolve().parent
assistant.ROOT = ROOT / 'ui'
assistant.TRUSTED_SITE_ORIGINS = frozenset()
_api_settings = assistant.api_settings
def session_api_settings(override=None):
    if override is None: raise ValueError('请在 API 设置中填写本次使用的服务地址、模型和密钥。')
    return _api_settings(override)
assistant.api_settings = session_api_settings
library_root = Path(os.environ.get('ZHIJIAN_LIBRARY_DIR') or Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'Zhijian' / 'Library')
library = Library(library_root)


class DesktopHandler(assistant.Handler):
    def end_headers(self):
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'self' https:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        return super().end_headers()

    def authorized(self, write=False):
        import hmac
        return (self.valid_host() and hmac.compare_digest(self.headers.get('X-Paper-Token', ''), assistant.TOKEN)
                and (not write or self.headers.get('Origin', '') == assistant.ORIGIN))

    def do_GET(self):
        path = urllib.parse.urlsplit(self.path).path
        if path in ('/api/library/state','/api/library/preferences'):
            if not self.authorized(): return self.json_response(403, {'error': '未授权'})
            try:
                raw = (library.read_raw() if path.endswith('/state') else library.read_preferences()).encode('utf-8')
                self.send_response(200); self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Cache-Control', 'no-store'); self.send_header('Content-Length', str(len(raw))); self.end_headers(); self.wfile.write(raw)
            except (OSError, ValueError, sqlite3.Error): self.json_response(500, {'error': '无法读取本地资料库。'})
            return
        if path.startswith('/api/library/pdf/'):
            if not self.authorized(): return self.json_response(403, {'error': '未授权'})
            info = library.pdf_info(path.removeprefix('/api/library/pdf/'))
            if not info: return self.json_response(404, {'error': '没有保存 PDF 副本。'})
            try:
                with info[0].open('rb') as source:
                    self.send_response(200); self.send_header('Content-Type', 'application/pdf'); self.send_header('Cache-Control', 'no-store')
                    self.send_header('Content-Length', str(info[0].stat().st_size)); self.end_headers()
                    while chunk := source.read(1024 * 1024): self.wfile.write(chunk)
            except (OSError, BrokenPipeError): pass
            return
        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlsplit(self.path); path = parsed.path
        if path == '/api/library/attach':
            if not self.authorized(write=True): return self.json_response(403, {'error': '未授权'})
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= 100 * 1024 * 1024: raise LibraryError('笔记数据大小无效。')
                data = json.loads(self.rfile.read(length).decode('utf-8'))
                library.commit_attachment(data['id'], data['name'], data['sha256'], data['expected'], data['papers'])
                return self.json_response(200, {'ok': True})
            except (OSError, ValueError, UnicodeError, KeyError, TypeError, LibraryError, sqlite3.Error) as exc:
                return self.json_response(500, {'error': str(exc) if isinstance(exc, LibraryError) else 'PDF 未保存，请检查资料库与磁盘空间。'})
        if path in ('/api/library/state','/api/library/preferences'):
            if not self.authorized(write=True): return self.json_response(403, {'error': '未授权'})
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= 50 * 1024 * 1024: raise LibraryError('笔记数据大小无效。')
                raw = self.rfile.read(length).decode('utf-8')
                if path.endswith('/state'): library.write_raw(raw)
                else: library.write_preferences(raw)
                return self.json_response(200, {'ok': True})
            except (OSError, ValueError, UnicodeError, LibraryError, sqlite3.Error): return self.json_response(500, {'error': '笔记未保存，请检查资料库和磁盘空间。'})
        if path.startswith('/api/library/pdf/'):
            if not self.authorized(write=True): return self.json_response(403, {'error': '未授权'})
            paper_id = path.removeprefix('/api/library/pdf/')
            try:
                query = urllib.parse.parse_qs(parsed.query)
                if query.get('delete') == ['1']:
                    library.remove_pdf_mapping(paper_id)
                else:
                    name = query.get('name', ['论文.pdf'])[0]
                    digest = library.store_stream(paper_id, name, self.rfile, int(self.headers.get('Content-Length', '0')), attach=False)
                    return self.json_response(200, {'ok': True, 'sha256': digest})
                return self.json_response(200, {'ok': True})
            except (OSError, ValueError, LibraryError, sqlite3.Error) as exc:
                return self.json_response(500, {'error': str(exc) if isinstance(exc, LibraryError) else 'PDF 未保存，请检查文件与磁盘空间。'})
        return super().do_POST()


class DesktopAPI:
    def __init__(self):
        self._window = None
        self._selected_import = None

    def open_library_folder(self):
        os.startfile(str(library.root))
        return {'ok': True}

    def info(self):
        import shutil
        return {'path': str(library.root), 'free': shutil.disk_usage(library.root).free}

    def choose_import(self):
        try:
            files = self._window.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=False, file_types=('纸间备份 (*.zip;*.json)', '所有文件 (*.*)'))
            self._selected_import = None
            if not files: return {'cancelled': True}
            path = Path(files[0]); preview = library.inspect_backup(path)
            self._selected_import = path
            return {'ok': True, **preview}
        except Exception as exc:
            return {'error': str(exc) if isinstance(exc, LibraryError) else '无法读取备份，请检查文件格式。'}

    def import_selected(self):
        path = self._selected_import; self._selected_import = None
        if not path: return {'error': '请先选择备份。'}
        try: return {'ok': True, **library.import_backup(path)}
        except Exception as exc: return {'error': str(exc) if isinstance(exc, LibraryError) else '恢复未完成，原有资料没有被覆盖。'}

    def export_zip(self):
        try:
            files = self._window.create_file_dialog(webview.FileDialog.SAVE, save_filename='纸间-完整备份.zip', file_types=('ZIP 备份 (*.zip)',))
            if not files: return {'cancelled': True}
            path = Path(files[0])
            if path.suffix.lower() != '.zip': raise LibraryError('请使用 .zip 文件名重新导出。')
            result = library.export_zip(path)
            return {'ok': True, **result, 'bytes': path.stat().st_size}
        except Exception as exc:
            return {'error': str(exc) if isinstance(exc, LibraryError) else '备份未完成，请检查目标位置与磁盘空间。'}

    def export_json(self):
        import tempfile
        try:
            files = self._window.create_file_dialog(webview.FileDialog.SAVE, save_filename='纸间-论文备份.json', file_types=('JSON 笔记备份 (*.json)',))
            if not files: return {'cancelled': True}
            path = Path(files[0])
            if path.suffix.lower() != '.json': raise LibraryError('请使用 .json 文件名重新导出。')
            if path.resolve().is_relative_to(library.root.resolve()): raise LibraryError('请将备份保存在资料库之外。')
            raw = json.dumps({'version': 1, 'papers': json.loads(library.read_raw())}, ensure_ascii=False, indent=2)
            with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as tmp:
                tmp.write(raw); temp = Path(tmp.name)
            try: os.replace(temp, path)
            finally: temp.unlink(missing_ok=True)
            return {'ok': True}
        except Exception as exc:
            return {'error': str(exc) if isinstance(exc, LibraryError) else '笔记备份失败，请检查目标位置。'}


def main():
    mutex = None
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.CreateMutexW.argtypes = (wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR)
        kernel.CreateMutexW.restype = wintypes.HANDLE
        mutex = kernel.CreateMutexW(None, False, 'Local\\ZhijianDesktopLibrary')
        if not mutex: raise OSError('无法创建应用实例锁。')
        if ctypes.get_last_error() == 183:
            kernel.CloseHandle(mutex)
            raise RuntimeError('纸间已经运行，请切换到已打开的窗口。')
    server = ThreadingHTTPServer((assistant.HOST, 0), DesktopHandler)
    assistant.PORT = server.server_address[1]
    assistant.ORIGIN = f'http://{assistant.HOST}:{assistant.PORT}'
    thread = threading.Thread(target=server.serve_forever, name='zhijian-local', daemon=True); thread.start()
    api = DesktopAPI()
    webview.settings['OPEN_EXTERNAL_LINKS_IN_BROWSER'] = True
    webview.settings['ALLOW_DOWNLOADS'] = True
    webview.settings['ALLOW_FILE_URLS'] = False
    window = webview.create_window('纸间 · 论文阅读工作台', assistant.ORIGIN + '/', js_api=api, width=1440, height=900, min_size=(820, 600), text_select=True, background_color='#edf2ee')
    api._window = window
    try:
        webview.start(gui='edgechromium', private_mode=False, storage_path=str(library.root.parent / 'webview'), icon=str(ROOT / 'zhijian.ico'))
    finally:
        server.shutdown(); server.server_close()
        if mutex: kernel.CloseHandle(mutex)


if __name__ == '__main__':
    try: main()
    except Exception as exc:
        if os.name == 'nt':
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, '纸间无法启动，请确认 WebView2 Runtime 可用并检查资料库权限。\n\n' + str(exc)[:300], '纸间', 0x10)
        else: raise
