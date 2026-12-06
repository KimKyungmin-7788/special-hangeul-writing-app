# 로컬 확인용 서버: vercel.json의 보안 헤더(CSP 등)를 그대로 붙여서 배포와 같은 조건으로 띄운다.
import http.server, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5190
HEADERS = json.load(open(os.path.join(ROOT, 'vercel.json')))['headers'][0]['headers']

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        for h in HEADERS: self.send_header(h['key'], h['value'])
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

print(f'http://localhost:{PORT}/')
http.server.ThreadingHTTPServer(('', PORT), H).serve_forever()
