import io
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys

os.environ['ZHIJIAN_LIBRARY_DIR'] = tempfile.mkdtemp(prefix='zhijian-http-test-')
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desktop_app as app


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), app.DesktopHandler)
        app.assistant.PORT = cls.server.server_address[1]
        cls.origin = app.assistant.ORIGIN = f'http://127.0.0.1:{app.assistant.PORT}'
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True); cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.server.server_close(); cls.thread.join()

    def request(self, path, data=None, headers=None):
        request = urllib.request.Request(self.origin + path, data=data, headers=headers or {})
        return urllib.request.urlopen(request, timeout=10)

    def test_state_auth_origin_and_pdf_attachment(self):
        with self.assertRaises(urllib.error.HTTPError) as rejected:
            self.request('/api/library/state')
        self.assertEqual(rejected.exception.code, 403)
        token = app.assistant.TOKEN
        headers = {'X-Paper-Token': token}
        with self.request('/api/library/state', headers=headers) as r:
            before = r.read().decode('utf-8')
        item = {'id': 'http-test', 'title': 'Test'}
        body = json.dumps([item], separators=(',', ':')).encode()
        with self.assertRaises(urllib.error.HTTPError) as rejected:
            self.request('/api/library/state', data=body, headers={**headers, 'Origin': 'https://example.org', 'Content-Type': 'application/json'})
        self.assertEqual(rejected.exception.code, 403)
        with self.request('/api/library/state', data=body, headers={**headers, 'Origin': self.origin, 'Content-Type': 'application/json'}): pass
        pdf = b'%PDF-1.7\nfixture\n%%EOF\n'
        with self.request('/api/library/pdf/http-test?name=test.pdf', data=pdf, headers={**headers, 'Origin': self.origin, 'Content-Type': 'application/pdf'}) as r:
            digest = json.load(r)['sha256']
        with self.assertRaises(urllib.error.HTTPError): self.request('/api/library/pdf/http-test', headers=headers)
        updated = [dict(item, pdfName='test.pdf', pdfStored=True)]
        commit = {'id': 'http-test', 'name': 'test.pdf', 'sha256': digest, 'expected': body.decode(), 'papers': json.dumps(updated, separators=(',', ':'))}
        with self.request('/api/library/attach', data=json.dumps(commit).encode(), headers={**headers, 'Origin': self.origin, 'Content-Type': 'application/json'}): pass
        with self.request('/api/library/pdf/http-test', headers=headers) as r:
            self.assertEqual(r.read(), pdf)
        self.assertEqual(before, '[]')

    def test_native_backup_dialog_flow_with_isolated_files(self):
        temp = Path(tempfile.mkdtemp(prefix='zhijian-native-dialog-test-'))
        archive = temp / 'library.zip'
        previous = app.library
        self.addCleanup(lambda: setattr(app, 'library', previous))
        app.library = app.Library(temp / 'library')
        app.library.write_raw(json.dumps([{'id':'native-test','title':'fixture'}]))
        data = b'%PDF-1.7\nfixture\n%%EOF\n'
        app.library.store_stream('native-test','fixture.pdf',io.BytesIO(data),len(data))
        api = app.DesktopAPI()
        class FakeWindow:
            def create_file_dialog(self, *args, **kwargs): return [str(archive)]
        api._window = FakeWindow()
        exported = api.export_zip()
        self.assertTrue(exported.get('ok'), exported)
        preview = api.choose_import()
        self.assertTrue(preview.get('ok'), preview)
        before = len(json.loads(app.library.read_raw()))
        result = api.import_selected()
        self.assertTrue(result.get('ok'), result)
        self.assertEqual(len(json.loads(app.library.read_raw())), before + preview['papers'])
        self.assertNotIn('window', [name for name in dir(api) if not name.startswith('_')])


if __name__ == '__main__': unittest.main()
