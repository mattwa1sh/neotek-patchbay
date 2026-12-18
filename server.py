#!/usr/bin/env python3
"""Tiny local server for the patchbay label editor.

    python3 server.py          # then open http://localhost:8765

Serves the editor and reads/writes data/patchbay.json.
Every save keeps the previous file in data/backups/.
"""
import json
import shutil
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "patchbay.json"
BACKUPS = ROOT / "data" / "backups"
KEEP_BACKUPS = 50
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/data":
            self._json(200, json.loads(DATA.read_text()))
            return
        super().do_GET()

    def do_PUT(self):
        if self.path != "/api/data":
            self._json(404, {"error": "not found"})
            return
        length = int(self.headers.get("Content-Length", 0))
        try:
            obj = json.loads(self.rfile.read(length))
        except json.JSONDecodeError as e:
            self._json(400, {"error": str(e)})
            return
        BACKUPS.mkdir(parents=True, exist_ok=True)
        if DATA.exists():
            shutil.copy2(DATA, BACKUPS / f"patchbay-{time.strftime('%Y%m%d-%H%M%S')}.json")
            for old in sorted(BACKUPS.glob("patchbay-*.json"))[:-KEEP_BACKUPS]:
                old.unlink()
        tmp = DATA.with_suffix(".tmp")
        tmp.write_text(json.dumps(obj, indent=2) + "\n")
        tmp.replace(DATA)
        self._json(200, {"ok": True})

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            super().log_message(fmt, *args)


if __name__ == "__main__":
    print(f"Patchbay editor: http://localhost:{PORT}")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
