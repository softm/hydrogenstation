"""Loopback preview. Reuse the production whitelist and validation before publishing."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
import subprocess, sys, time
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parents[1]
SITE=ROOT/'dist'
DATA=SITE/'data'
gate=Lock()
last_attempt=None

def refresh():
    global last_attempt
    with gate:
        if last_attempt is not None and time.monotonic()-last_attempt<60:
            return
        try:
            subprocess.run([sys.executable,str(ROOT/'scripts/collect.py'),'--output',str(DATA)],
                           check=True,timeout=150)
        except (subprocess.SubprocessError,OSError):
            print('수집 실패. 이전 확인 시각과 데이터를 유지합니다.',flush=True)
        finally:
            last_attempt=time.monotonic()

class Preview(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(SITE),**kwargs)

    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()

    def do_GET(self):
        if self.headers.get('Host') not in ('localhost:4191','127.0.0.1:4191'):
            return self.send_error(403)
        if urlsplit(self.path).path=='/data/manifest.json':
            if self.headers.get('Sec-Fetch-Site') not in (None,'none','same-origin'):
                return self.send_error(403)
            refresh()
        super().do_GET()

if __name__=='__main__':
    if not (SITE/'index.html').exists():
        sys.exit('npm run build 먼저 실행')
    print('http://localhost:4191/',flush=True)
    ThreadingHTTPServer(('127.0.0.1',4191),Preview).serve_forever()
