"""Run only against an isolated temporary library for manual browser QA."""
import os
import sys
import tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer

os.environ['ZHIJIAN_LIBRARY_DIR'] = tempfile.mkdtemp(prefix='zhijian-desktop-qa-')
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desktop_app as app

server = ThreadingHTTPServer(('127.0.0.1', 18778), app.DesktopHandler)
app.assistant.PORT = 18778
app.assistant.ORIGIN = 'http://127.0.0.1:18778'
print('Isolated test library:', os.environ['ZHIJIAN_LIBRARY_DIR'], flush=True)
server.serve_forever()
