"""Private on-device library, media validation, and subtitle import."""
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import html
import json
import math
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import tempfile
import wave
import zipfile

from import_whoop import convert


AUDIO_TYPES = {".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
               ".mp4": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac",
               ".ogg": "audio/ogg", ".oga": "audio/ogg", ".webm": "audio/webm"}


def pack(value, stable=False):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False, sort_keys=stable)


def digest(key):
    return hashlib.sha256(pack(key, stable=True).encode("utf-8")).hexdigest()


def instant(raw):
    try:
        value = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if value.utcoffset() is not None:
            return value
    except (AttributeError, ValueError, OverflowError):
        pass
    raise ValueError("录音开始时间须包含日期与时区，例如 2026-12-05T10:00:00+08:00。")


def finite(value, default=None):
    if value in (None, ""):
        return default
    try:
        result = float(value)
        if math.isfinite(result) and result >= 0:
            return result
    except (TypeError, ValueError):
        pass
    raise ValueError("音频时长或时间偏移无效。")


def media_duration(path, fallback=None):
    ext = path.suffix.lower()
    with path.open("rb") as stream:
        head = stream.read(16)
    if ext == ".wav":
        try:
            with wave.open(str(path), "rb") as wav:
                result = wav.getnframes() / wav.getframerate()
                expected = wav.getnframes() * wav.getnchannels() * wav.getsampwidth()
                if result > 0 and expected <= path.stat().st_size:
                    return result
        except (wave.Error, OSError, EOFError, ZeroDivisionError):
            pass
        if head[:4] != b"RIFF" or head[8:12] != b"WAVE":
            raise ValueError("文件无法识别为 WAV 音频。")
    signatures = {".mp3": head.startswith(b"ID3") or head[:1] == b"\xff",
                  ".m4a": head[4:8] == b"ftyp", ".mp4": head[4:8] == b"ftyp",
                  ".webm": head.startswith(bytes.fromhex("1a45dfa3")),
                  ".ogg": head.startswith(b"OggS"), ".oga": head.startswith(b"OggS"),
                  ".aac": head.startswith(b"ID3") or head[:1] == b"\xff",
                  ".flac": head.startswith(b"fLaC"), ".wav": True}
    if not signatures.get(ext, False):
        raise ValueError("文件内容与音频格式不符，请选择 WAV、MP3、M4A、AAC、FLAC、OGG 或 WebM。")
    probe = shutil.which("ffprobe")
    if probe:
        command = [probe, "-v", "error", "-protocol_whitelist", "file,pipe",
                   "-format_whitelist", "wav,mov,mp3,flac,ogg,aac,matroska,webm", "-select_streams", "a:0",
                   "-show_entries", "stream=codec_type,duration:format=duration", "-of", "json", str(path)]
        done = subprocess.run(command, capture_output=True, timeout=45, check=False,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if done.returncode:
            raise ValueError("音频文件无法解码。")
        meta = json.loads(done.stdout)
        tracks = meta.get("streams", [])
        if not tracks:
            raise ValueError("文件中没有音轨。")
        for length in (meta.get("format", {}).get("duration"), tracks[0].get("duration")):
            if length not in (None, "", "N/A"):
                result = finite(length)
                if result:
                    return result
    elif ext == ".wav":
        raise ValueError("WAV 时长无法校验，请检查文件或转为标准 PCM WAV。")
    result = finite(fallback)
    if not result:
        raise ValueError("读不到音频时长，请使用带完整时长的音频或在浏览器中重新选择。")
    return result


CUE = re.compile(r"^(?P<a>(?:\d+:)?\d{2}:\d{2}[,.]\d{3})\s+-->\s+"
                 r"(?P<b>(?:\d+:)?\d{2}:\d{2}[,.]\d{3})(?:\s.*)?$")


def cue_seconds(raw):
    fields = raw.replace(",", ".").split(":")
    hours, minutes, seconds = (["0"] + fields if len(fields) == 2 else fields)
    if int(minutes) >= 60 or float(seconds) >= 60:
        raise ValueError("字幕时间码的分钟或秒超出范围。")
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def read_captions(path):
    data = path.read_bytes()
    try:
        text = data.decode("utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("gb18030")
    result = []
    for block in re.split(r"\n[ \t]*\n", text.replace("\r\n", "\n").replace("\r", "\n").strip()):
        lines = block.splitlines()
        if lines and lines[0].strip().startswith(("NOTE", "STYLE", "REGION")):
            continue
        times = next((i for i,line in enumerate(lines) if "-->" in line), None)
        if times is None:
            continue
        match = CUE.match(lines[times].strip())
        if match is None:
            raise ValueError("字幕时间码无效，请检查 SRT/VTT 文件。")
        raw = "\n".join(lines[times + 1:]).strip()
        voice = re.match(r"<v(?:\.[^ >]+)?\s+([^>]+)>", raw)
        cleaned = html.unescape(re.sub(r"</?(?:b|i|u|c|v|lang|ruby|rt)(?:[ .][^>]*)?>", "", raw)).strip()
        if cleaned:
            result.append(dict(offset=cue_seconds(match["a"]), endOffset=cue_seconds(match["b"]),
                               text=cleaned, speaker=html.unescape(voice[1]) if voice else ""))
    if not result:
        raise ValueError("未找到带时间码的字幕。支持 .srt 和 .vtt。")
    return result


def align_segments(rows, offset, duration):
    if duration is None or duration <= 0:
        raise ValueError("这条录音缺少可校验的持续时长。")
    if not rows:
        raise ValueError("没有可保存的带时间码文字。")
    result = []
    for row in rows:
        start, end = finite(row.get("offset")), finite(row.get("endOffset"))
        text = str(row.get("text") or "").strip()
        if start is None or end is None or end <= start or not text:
            raise ValueError("有字幕缺少有效的起止时间或文字。")
        if start >= duration or end > duration + .15:
            raise ValueError("字幕时间超过当前音频。请选择这份音频对应的字幕。")
        result.append(dict(offset=round(offset + start, 6), endOffset=round(offset + min(duration,end), 6),
                           text=text, speaker=str(row.get("speaker") or "")))
    return sorted(result, key=lambda row: row["offset"])


def record_key(record):
    kind = record["kind"]
    start = instant(record["start"]).astimezone(timezone.utc).isoformat()
    if kind in ("stress", "heart_rate"):
        return digest([kind, start, record.get("value"), record.get("unit")])
    activity = str(record.get("label", "")).split(" · ")[0] if kind == "activity" else ""
    return digest([kind, start, activity])


class Library:
    def __init__(self, directory):
        self.directory = directory.resolve()
        self.media_dir = self.directory / "media"
        self.media_dir.mkdir(parents=True, exist_ok=True)
        self.path = self.directory / "library.sqlite3"
        with self.db() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS voice (
                  id TEXT PRIMARY KEY, value TEXT NOT NULL, media TEXT, revision INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS health (id TEXT PRIMARY KEY, value TEXT NOT NULL);
            """)

    @contextmanager
    def db(self):
        with closing(sqlite3.connect(self.path, timeout=20)) as db, db:
            yield db

    def personal_data(self):
        with self.db() as db:
            db.execute("BEGIN")
            voices = [json.loads(row[0]) for row in db.execute("SELECT value FROM voice")]
            health = [json.loads(row[0]) for row in db.execute("SELECT value FROM health")]
        voices.sort(key=lambda row: instant(row["start"]).timestamp() if row["start"] else float("inf"))
        health.sort(key=lambda row: instant(row["start"]).timestamp())
        return dict(voices=voices, health=dict(records=health,
                    note="区间指标属于整次活动、睡眠或恢复周期。带时间戳的心率采样可用于定位到录音内。"))

    def voice(self, voice_id):
        with self.db() as db:
            found = db.execute("SELECT value,media,revision FROM voice WHERE id=?", (voice_id,)).fetchone()
        if not found:
            raise KeyError("录音不存在。")
        return json.loads(found[0]), self.media_dir / found[1] if found[1] else None, found[2]

    def keep_media(self, src):
        with src.open("rb") as stream:
            checksum = hashlib.file_digest(stream, "sha256").hexdigest()
        name = checksum + src.suffix.lower()
        dest = self.media_dir / name
        if not dest.exists():
            with tempfile.NamedTemporaryFile(dir=self.media_dir, delete=False) as file:
                temp = Path(file.name)
                try:
                    with src.open("rb") as stream:
                        shutil.copyfileobj(stream, file)
                except BaseException:
                    file.close()
                    temp.unlink(missing_ok=True)
                    raise
            try:
                os.replace(temp, dest)
            except PermissionError:
                if not dest.is_file():
                    raise
            finally:
                temp.unlink(missing_ok=True)
        return name

    def upsert_review(self, voice, audio):
        """Refresh matching source media and retain locally edited captions."""
        record = dict(voice)
        name = self.keep_media(audio)
        vid = record["id"] = digest(["memory-timeline-review", record["title"], name])
        record["media"] = "/media/" + name
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT value,media,revision FROM voice WHERE id=?", (vid,)).fetchone()
            if not current:
                # Older library versions used a different ID namespace. Keep the link and
                # any corrections when the same review title and exact media are reimported.
                for entry in db.execute("SELECT value,media,revision FROM voice WHERE media=?", (name,)):
                    earlier = json.loads(entry[0])
                    if "anchored" in earlier and earlier.get("title") == record["title"]:
                        vid = record["id"] = earlier["id"]
                        current = entry
                        break
            if current:
                previous = json.loads(current[0])
                if current[2] > 0:
                    record["segments"] = previous.get("segments", [])
            raw = pack(record)
            if not current:
                db.execute("INSERT INTO voice(id,value,media) VALUES(?,?,?)", (vid,raw,name))
                return "added"
            if raw != current[0] or name != current[1]:
                db.execute("UPDATE voice SET value=?,media=? WHERE id=?", (raw,name,vid))
                return "updated"
            return "unchanged"

    def add_voice(self, path, start_text, title, fallback_duration=None, offset_text=None, capture=None):
        start = instant(start_text)
        offset = finite(offset_text, 0)
        duration = media_duration(path, fallback_duration)
        end = start + timedelta(seconds=offset + duration)
        name = self.keep_media(path)
        vid = digest([name, start.astimezone(timezone.utc).isoformat(), offset])
        origins = {
            "korvo": ("Korvo-2 板载双麦", "电脑收到板端 KSTART 的时刻；串口传输、麦克风启动和固件预热延迟未标定。"),
            "microphone": ("电脑麦克风", "本机发起录音的时间；声卡延迟未标定。"),
        }
        source, basis = origins.get(capture, ("本机导入录音", "录音开始时间由导入方提供，保留时区。"))
        voice = dict(id=vid, title=title.strip() or path.stem, start=start.isoformat(), end=end.isoformat(),
                     source=source, timeBasis=basis,
                     mediaOffset=offset, mediaDuration=duration, media="/media/" + name, segments=[])
        with self.db() as db:
            inserted = db.execute("INSERT OR IGNORE INTO voice(id,value,media) VALUES(?,?,?)",
                                  (vid, pack(voice), name)).rowcount
        return dict(ok=True, id=vid, added=inserted, duration=duration)

    def replace_captions(self, voice_id, rows, expected_revision=None):
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT value,revision FROM voice WHERE id=?", (voice_id,)).fetchone()
            if current is None:
                raise KeyError("录音不存在。")
            if expected_revision is not None and current[1] != expected_revision:
                raise ValueError("转写期间字幕已被修改。已保留最新字幕。")
            voice = json.loads(current[0])
            offset = voice.get("mediaOffset", 0)
            duration = voice.get("mediaDuration")
            captions = align_segments(rows, offset, duration)
            outside = [r for r in voice.get("segments", []) if
                       (r.get("endOffset") or r.get("offset", 0)) <= offset or r.get("offset", 0) >= offset+duration]
            voice["segments"] = sorted(outside + captions, key=lambda row: row["offset"])
            db.execute("UPDATE voice SET value=?,revision=revision+1 WHERE id=?", (pack(voice),voice_id))
        return dict(ok=True, id=voice_id, segments=len(rows))

    def put_records(self, db, records):
        added = updated = 0
        for record in records:
            key = record_key(record)
            raw = pack(record)
            found = db.execute("SELECT value FROM health WHERE id=?", (key,)).fetchone()
            if not found:
                db.execute("INSERT INTO health VALUES(?,?)", (key,raw))
                added += 1
            else:
                previous = json.loads(found[0])
                if previous.get("end") and not record.get("end"):
                    continue
                # Multiple exports can contain the same measurement under different ZIP names.
                semantics = lambda r: {k:v for k,v in r.items() if k not in ("source","sourceRow")}
                if semantics(previous) != semantics(record):
                    db.execute("UPDATE health SET value=? WHERE id=?", (raw,key))
                    updated += 1
        return added, updated

    def import_health(self, path, timezone_name=None):
        if path.suffix.lower() == ".zip":
            with zipfile.ZipFile(path) as archive:
                entries = archive.infolist()
                if len(entries) > 1000 or sum(x.file_size for x in entries) > 128*1024**2:
                    raise ValueError("导出包解压后过大，请单独导入需要的 CSV。")
        result = convert(path, default_zone=timezone_name)
        records = result["records"]
        if not records:
            reasons = sorted(set(reason for item in result["inputs"] for reason in item.get("skippedReasons",{})))
            raise ValueError("找不到可用的健康时间记录。" + ("；".join(reasons) if reasons else "请选择 WHOOP 官方导出或带时间戳的心率 CSV。"))
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            added, updated = self.put_records(db, records)
        skipped = sum(x.get("counts",{}).get("skippedRows",0) for x in result["inputs"])
        return dict(ok=True, added=added, updated=updated, records=len(records), skippedRows=skipped)
