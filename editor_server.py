"""角色人設編輯器的本機伺服器.

  python editor_server.py [port]      預設 8765,只聽 127.0.0.1

- 開啟 http://127.0.0.1:<port>/ 會進入角色人設編輯器.
- 編輯器啟動時直接讀專案的 settings.json(不再以瀏覽器裡的副本為準).
- 按「儲存」時寫回 settings.json,接著執行 sync.py:正規化標點、更新各文件的同步區塊.
- 檔案在別處被改過(例如 Claude 改了 settings.json)時拒絕覆寫,請重新整理頁面.
"""

import hashlib
import json
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote

import sync

ROOT = sync.ROOT
SETTINGS = sync.SETTINGS
EDITOR = "角色人設編輯器.html"


def etag(data):
    return '"' + hashlib.sha1(data).hexdigest() + '"'


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/" + quote(EDITOR))
            self.end_headers()
            return
        if path == "/settings.json":
            self.send_settings(200)
            return
        super().do_GET()

    def send_settings(self, code):
        data = SETTINGS.read_bytes()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("ETag", etag(data))
        self.end_headers()
        self.wfile.write(data)

    def send_text(self, code, text):
        data = text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_PUT(self):
        if self.path.split("?", 1)[0] != "/settings.json":
            self.send_text(404, "只能寫入 settings.json")
            return
        if self.headers.get("If-Match") != etag(SETTINGS.read_bytes()):
            self.send_text(409, "settings.json 在別處被改過了")
            return
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            o = json.loads(body.decode("utf-8"))
            assert isinstance(o, dict) and isinstance(o.get("chars"), list)
        except Exception:
            self.send_text(400, "JSON 格式有誤或缺少 chars")
            return
        tmp = SETTINGS.with_suffix(".json.tmp")
        tmp.write_bytes(body if body.endswith(b"\n") else body + b"\n")
        os.replace(tmp, SETTINGS)
        changed, problems = sync.run(quiet=True)
        self.log_message("儲存 settings.json;同步:%s", "、".join(changed) or "無")
        for p in problems:
            self.log_message("[settings.json] %s", p)
        self.send_settings(200)


def main():
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(ROOT)))
    print(f"角色人設編輯器:http://127.0.0.1:{port}/")
    server.serve_forever()


if __name__ == "__main__":
    main()
