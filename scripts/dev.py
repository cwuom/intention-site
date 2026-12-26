"""本地实时预览：源码变化后自动重建，浏览器自动刷新"""
from __future__ import annotations

import http.server
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# 两个目录轮换，重建途中和失败时浏览器仍然看到上一版
SLOTS = [ROOT / '.cache/dev/a', ROOT / '.cache/dev/b']
WATCH = [ROOT / 'src', ROOT / 'assets', ROOT / 'data', ROOT / 'scripts', ROOT / 'build.py']


class Preview(http.server.SimpleHTTPRequestHandler):
    current, version = SLOTS[0], ''

    def __init__(self, *args, **options):
        super().__init__(*args, directory=str(Preview.current), **options)

    def do_GET(self) -> None:
        if self.path.split('?')[0] != '/version.txt':
            return super().do_GET()
        body = Preview.version.encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self) -> None:
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args) -> None:
        pass


def snapshot() -> dict:
    files = {}
    for path in WATCH:
        for item in ([path] if path.is_file() else path.rglob('*')):
            if item.is_file() and not item.name.startswith('.') and '__pycache__' not in item.parts:
                files[item] = item.stat().st_mtime_ns
    return files


def build() -> bool:
    target = SLOTS[1] if Preview.current == SLOTS[0] else SLOTS[0]
    result = subprocess.run([sys.executable, str(ROOT / 'build.py'), '--output', str(target)], cwd=ROOT,
                            env=dict(os.environ, INTENTION_DEV='1', SITE_URL=''), stdout=subprocess.DEVNULL)
    if result.returncode:
        return False
    Preview.current, Preview.version = target, str(time.time_ns())
    return True


def stop(*_) -> None:
    raise KeyboardInterrupt


def main() -> None:
    # 从编辑器或后台启动时不一定收得到 Ctrl+C，两种信号都按正常退出处理
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    host, port = os.environ.get('HOST', '127.0.0.1'), int(os.environ.get('PORT', '6069'))
    seen = snapshot()
    if not build():
        sys.exit('首次构建失败，先运行 pip install -r requirements.txt')
    # 默认只排 5 个连接，一屏图片同时请求时会被断开
    http.server.ThreadingHTTPServer.request_queue_size = 128
    server = http.server.ThreadingHTTPServer((host, port), Preview)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f'INTENTION dev · http://{host}:{server.server_port}  (Ctrl+C 退出)', flush=True)
    try:
        while True:
            time.sleep(.4)
            current = snapshot()
            if current != seen:
                seen = current
                print(time.strftime('%H:%M:%S'), 'rebuild', 'ok' if build() else 'failed', flush=True)
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        shutil.rmtree(SLOTS[0].parent, ignore_errors=True)


if __name__ == '__main__':
    main()
