# -*- coding: utf-8 -*-
"""网页版本地预览服务器（仅静态文件，无接口、无数据库）。

    python3 webapp/serve.py
    python3 webapp/serve.py --port 9000 --open

正式部署请使用 deploy/nginx.conf 或 Dockerfile；本脚本只用于本机调试。
"""
from __future__ import annotations

import argparse
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent


class StaticHandler(SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        # 调试期禁用缓存，避免改完 JS/CSS 后浏览器仍用旧文件
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        print(f"  {self.address_string()} {fmt % args}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--bind", default="127.0.0.1")
    ap.add_argument("--open", action="store_true")
    args = ap.parse_args()
    handler = partial(StaticHandler, directory=str(ROOT))
    server = ThreadingHTTPServer((args.bind, args.port), handler)
    url = f"http://{args.bind}:{args.port}/"
    print(f"今天摸了吗 · 网页版本地预览：{url}")
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
