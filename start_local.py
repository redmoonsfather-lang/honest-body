"""Local app with opt-in on-device speech recognition. Python standard library."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading
from urllib.parse import urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "tools" / "local-library"))
import transcribe_local
from transcribe_audio import transcribe_srt


class App(SimpleHTTPRequestHandler):
    slot = threading.Lock()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *_):
        pass

    def list_directory(self, path):
        self.send_error(404)
        return None

    def local_request(self):
        port = self.server.server_port
        host = self.headers.get("Host", "")
        return (host in (f"127.0.0.1:{port}", f"localhost:{port}") and
                self.headers.get("Origin", f"http://{host}") == f"http://{host}" and
                self.headers.get("Sec-Fetch-Site") != "cross-site")

    def content(self, status, text, mime="text/plain"):
        data = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.local_request():
            return self.content(403, "请从本机工作台打开。")
        if urlsplit(self.path).path == "/api/local/status":
            ready = "true" if transcribe_local.available() else "false"
            return self.content(200, '{"app":"memory-timeline-local","transcription":'+ready+"}", "application/json")
        return super().do_GET()

    def do_POST(self):
        if not self.local_request():
            return self.content(403, "请从本机工作台导入录音。")
        if self.path != "/api/local/transcribe":
            return self.content(404, "找不到这个入口。")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if self.headers.get_content_type() != "application/octet-stream" or not 0 < length <= 1024**3:
            return self.content(400, "请选择 1 GB 以内的原声音频。")
        if not transcribe_local.available():
            return self.content(503, "需要带 whisper 滤镜的 FFmpeg 和本地模型文件。")
        if not self.slot.acquire(blocking=False):
            return self.content(409, "另一段录音正在转写，完成后可重试。")
        try:
            with tempfile.TemporaryDirectory(prefix="memory-asr-") as scratch:
                path = Path(scratch) / "input.audio"
                remaining = length
                with path.open("wb") as f:
                    while remaining:
                        block = self.rfile.read(min(remaining, 512*1024))
                        if not block:
                            return self.content(400, "录音传输中断。")
                        f.write(block)
                        remaining -= len(block)
                text = transcribe_srt(path)
                return self.content(200, text)
        except (ValueError, OSError, RuntimeError) as exc:
            return self.content(422, str(exc))
        finally:
            self.slot.release()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="打开本机工作台，可选离线语音转写")
    cli.add_argument("--port", type=int, default=8773)
    cli.add_argument("--model", type=Path)
    cli.add_argument("--no-browser", action="store_true")
    args = cli.parse_args()
    if args.model:
        if not args.model.is_file():
            cli.error("指定的模型文件不存在")
        os.environ["MEMORY_TIMELINE_WHISPER_MODEL"] = str(args.model.resolve())
    with ThreadingHTTPServer(("127.0.0.1", args.port), App) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        server.serve_forever()
