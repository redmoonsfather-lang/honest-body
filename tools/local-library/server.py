"""Serve the local memory timeline. Python 3.11+, standard library."""
import argparse
import csv
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import threading
from urllib.parse import parse_qs, unquote, urlsplit
import webbrowser
import zipfile

from library_store import AUDIO_TYPES, Library, pack, read_captions


ROOT = Path(__file__).resolve().parent
STATIC_EXT = {".html", ".css", ".js", ".json", ".svg", ".png", ".jpg", ".webp",
              ".ico", ".woff", ".woff2", *AUDIO_TYPES}
HEALTH_MAX = 64 * 1024**2
AUDIO_MAX = 1024**3
SUBTITLE_MAX = 4 * 1024**2
DEFAULT_DATA = Path(os.environ.get("LOCALAPPDATA", Path.home()/".local"/"share")) / "MemoryTimelineLibrary"


def transcription_engine():
    try:
        import transcribe_local
    except ImportError:
        return None
    return transcribe_local if transcribe_local.available() else None


def read_range(header, length):
    if header is None:
        return None
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", header.strip(), re.I)
    if not match or not any(match.groups()) or not length:
        raise ValueError("无效的播放范围。")
    left, right = match.groups()
    if left:
        start = int(left)
        end = min(int(right), length - 1) if right else length - 1
    else:
        start, end = max(0, length-int(right)), length-1
    if start > end or start >= length:
        raise ValueError("超出播放范围。")
    return start, end


class Handler(BaseHTTPRequestHandler):
    server_version = "MemoryTimeline"

    def log_message(self, *_):
        # Titles, dates, and recording identifiers may appear in API query strings.
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def reply(self, value, status=200):
        raw = pack(value).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(raw)

    def route(self, write=False):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}",f"localhost:{port}"}
        if port == 80:
            hosts.update(("localhost","127.0.0.1"))
        host = self.headers.get("Host", "").lower()
        if host not in hosts:
            self.reply({"error":"请通过本机地址打开页面。"},403)
            return
        origin = self.headers.get("Origin")
        if origin is not None and origin.lower() != "http://" + host:
            self.reply({"error":"这个请求来源不属于本机应用。"},403)
            return
        if write and self.headers.get("Sec-Fetch-Site", "") == "cross-site":
            self.reply({"error":"请在本机应用页面进行导入。"},403)
            return
        target = urlsplit(self.path)
        path = unquote(target.path)
        params = {k:v[0] for k,v in parse_qs(target.query, max_num_fields=32).items()}
        if write:
            self.mutate(path, params)
        else:
            self.show(path, params)

    def show(self, path, params):
        if path == "/api/library":
            space = params.get("space","personal")
            if space == "demo":
                self.reply(json.loads((ROOT/"demo"/"library.json").read_text(encoding="utf-8-sig")))
            elif space == "personal":
                self.reply(self.server.library.personal_data())
            else:
                raise ValueError("未知的资料库。")
            return
        if path == "/api/capabilities":
            self.reply({"transcription":transcription_engine() is not None, "app":"memory-timeline-library", "apiVersion":1})
            return
        if path.startswith("/media/"):
            name = path[7:]
            if not re.fullmatch(r"[a-f0-9]{64}\.[a-z0-9]{2,4}",name) or Path(name).suffix not in AUDIO_TYPES:
                raise KeyError("音频不存在。")
            self.send_local(self.server.library.media_dir/name)
            return
        if path in ("/", "/index.html"):
            folder, name = ROOT/"app", "index.html"
        elif path in ("/capture","/capture/"):
            folder, name = ROOT/"capture","index.html"
        elif path.split("/")[1] in ("app","demo","capture"):
            scope, _, name = path.lstrip("/").partition("/")
            folder = ROOT / scope
        elif path in ("/style.css","/app.js","/favicon.ico"):
            folder, name = ROOT/"app",path[1:]
        else:
            raise KeyError("页面不存在。")
        source = (folder / name).resolve()
        if not source.is_relative_to(folder.resolve()) or source.suffix.lower() not in STATIC_EXT:
            raise KeyError("文件不存在。")
        self.send_local(source)

    def send_local(self, source):
        if not source.is_file():
            raise KeyError("文件不存在。")
        length = source.stat().st_size
        try:
            portion = read_range(self.headers.get("Range"),length)
        except ValueError:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{length}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        first, last = portion or (0,length-1)
        remaining = last - first + 1
        ext = source.suffix.lower()
        fmt = {".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",
               ".html":"text/html; charset=utf-8", ".json":"application/json; charset=utf-8"}.get(ext)
        fmt = fmt or AUDIO_TYPES.get(ext) or mimetypes.guess_type(source.name)[0] or "application/octet-stream"
        self.send_response(206 if portion else 200)
        self.send_header("Content-Type", fmt)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(remaining))
        if portion:
            self.send_header("Content-Range", f"bytes {first}-{last}/{length}")
        self.end_headers()
        if self.command != "HEAD":
            with source.open("rb") as file:
                file.seek(first)
                while remaining:
                    chunk = file.read(min(256*1024,remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)

    def mutate(self, route, q):
        library = self.server.library
        if route == "/api/sound-cues":
            from sound_cues import analyze
            _, audio_path, _ = library.voice(q.get("id", ""))
            if audio_path is None:
                raise ValueError("这条记录没有本地原声可以分析。")
            if not self.server.sound_analysis.acquire(blocking=False):
                self.reply({"error": "正在分析另一条录音的音量，请稍后再试。"}, 409)
                return
            try:
                self.reply({"points": analyze(audio_path)})
            finally:
                self.server.sound_analysis.release()
            return
        if route == "/api/transcribe":
            vid = q.get("id","")
            _, media, revision = library.voice(vid)
            if not media:
                raise ValueError("这条记录没有本地原声可供转写。")
            engine = transcription_engine()
            if not engine:
                raise ValueError("这台电脑暂无本地转写模型，可以导入 SRT 或 VTT 字幕。")
            if not self.server.transcribing.acquire(blocking=False):
                self.reply({"error":"已有录音正在转写，请稍后再试。"},409)
                return
            try:
                rows = engine.transcribe(media)
                self.reply(library.replace_captions(vid,rows,expected_revision=revision))
            finally:
                self.server.transcribing.release()
            return
        options = {"/api/import/health": (HEALTH_MAX, {".csv",".zip"}),
                   "/api/import/audio": (AUDIO_MAX,set(AUDIO_TYPES)),
                   "/api/import/transcript": (SUBTITLE_MAX,{".srt",".vtt"})}
        if route not in options:
            raise KeyError("接口不存在。")
        limit, suffixes = options[route]
        name = q.get("filename","")
        if (not name or len(name)>220 or any(ord(ch)<32 or ch in '<>:"/\\|?*' for ch in name)
                or Path(name).suffix.lower() not in suffixes or Path(name).is_reserved()):
            raise ValueError("文件名或格式无效。")
        length = self.headers.get("Content-Length","")
        if self.headers.get("Transfer-Encoding") or not length.isdigit():
            self.reply({"error":"上传需要明确的文件长度。"},411)
            return
        count = int(length)
        if count<=0 or count>limit:
            self.reply({"error":f"文件为空或超过 {limit//1024**2} MiB 的导入上限。"},413)
            return
        with tempfile.TemporaryDirectory(dir=library.directory) as tmp:
            file = Path(tmp)/name
            with file.open("wb") as destination:
                while count:
                    chunk = self.rfile.read(min(count,256*1024))
                    if not chunk:
                        raise ValueError("文件传输尚未完成。")
                    destination.write(chunk)
                    count -= len(chunk)
            if route == "/api/import/audio":
                result = library.add_voice(file,q.get("start",""),q.get("title",""),q.get("duration"),
                                           q.get("offset"),q.get("capture"))
            elif route == "/api/import/health":
                result = library.import_health(file,q.get("tz"))
            else:
                result = library.replace_captions(q.get("id",""),read_captions(file))
        self.reply(result)

    def guard(self, write=False):
        try:
            self.route(write)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return
        except KeyError as exc:
            self.reply({"error":exc.args[0] if exc.args else "记录不存在。"},404)
        except (ValueError, UnicodeError, zipfile.BadZipFile, csv.Error, OverflowError) as exc:
            self.reply({"error":str(exc) or "输入数据无效。"},400)
        except subprocess.TimeoutExpired:
            self.reply({"error":"本地音频处理超时。"},422)
        except (OSError, sqlite3.Error, RuntimeError) as exc:
            self.reply({"error":"本机处理失败："+str(exc)},422)

    def do_GET(self):
        self.guard()

    def do_HEAD(self):
        self.guard()

    def do_POST(self):
        self.guard(True)


def make_server(directory, port):
    library = Library(directory)
    server = ThreadingHTTPServer(("127.0.0.1",port),Handler)
    server.library = library
    server.sound_analysis = threading.Lock()
    server.transcribing = threading.Lock()
    return server


def main():
    parser = argparse.ArgumentParser(description="本机录音库服务")
    parser.add_argument("--port",type=int,default=8771)
    parser.add_argument("--data-dir",type=Path,default=DEFAULT_DATA)
    parser.add_argument("--no-browser",action="store_true")
    parser.add_argument("--import-review",type=Path,help="导入上游转写后的复盘目录并退出")
    args=parser.parse_args()
    if args.import_review:
        from review_import import import_review
        try:
            print(import_review(Library(args.data_dir), args.import_review))
        except (OSError, ValueError, OverflowError) as error:
            parser.exit(1, f"导入失败。{error}\n")
        return
    try:
        server = make_server(args.data_dir, args.port)
    except OSError:
        if args.port and not args.no_browser:
            try:
                conn = http.client.HTTPConnection("127.0.0.1",args.port,timeout=2)
                conn.request("GET","/api/capabilities")
                with conn.getresponse() as res:
                    existing = json.loads(res.read()).get("app")=="memory-timeline-library"
                conn.close()
                if existing:
                    webbrowser.open(f"http://127.0.0.1:{args.port}/")
                    return
            except (OSError,ValueError,http.client.HTTPException):
                pass
        parser.exit(1, f"无法启动服务。请检查数据目录或使用其他端口（当前 {args.port}）。\n")
    url = f"http://127.0.0.1:{server.server_port}/"
    print("本机录音库 " + url,flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
