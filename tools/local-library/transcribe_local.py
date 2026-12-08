"""Optional on-device speech recognition using FFmpeg's Whisper filter."""
import ctypes
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from functools import lru_cache


def model_file():
    local = os.environ.get("LOCALAPPDATA")
    candidates = []
    if os.environ.get("MEMORY_TIMELINE_WHISPER_MODEL"):
        candidates.append(Path(os.environ["MEMORY_TIMELINE_WHISPER_MODEL"]))
    candidates.append(Path(__file__).resolve().parent / "models" / "ggml-small-q5_1.bin")
    if local:
        candidates.append(Path(local) / "MemoryTimelineLibrary" / "models" / "ggml-small-q5_1.bin")
    return next((path for path in candidates if path.is_file()), None)


@lru_cache(maxsize=2)
def has_filter(program):
    try:
        result = subprocess.run([program, "-hide_banner", "-filters"], capture_output=True, timeout=10)
        return result.returncode == 0 and re.search(rb"\bwhisper\s+A->A", result.stdout) is not None
    except (OSError, subprocess.TimeoutExpired):
        return False


def available():
    program = shutil.which("ffmpeg")
    return bool(program and model_file() and has_filter(program))


def simplified(text):
    if os.name != "nt" or not text:
        return text
    convert = ctypes.windll.kernel32.LCMapStringEx
    needed = convert("zh-CN", 0x02000000, text, -1, None, 0, None, None, 0)
    if needed:
        target = ctypes.create_unicode_buffer(needed)
        if convert("zh-CN", 0x02000000, text, -1, target, needed, None, None, 0):
            return target.value
    return text


def seconds(stamp):
    h, m, s = stamp.replace(",", ".").split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def parse_result(path):
    segments = []
    for block in re.split(r"\n\s*\n", path.read_text(encoding="utf-8-sig").strip()):
        lines = block.splitlines()
        if len(lines) < 3 or " --> " not in lines[1]:
            continue
        start, end = map(seconds, lines[1].split(" --> "))
        text = simplified(" ".join(lines[2:]).strip())
        if text and end > start >= 0:
            segments.append(dict(offset=start, endOffset=end, text=text, speaker=""))
    return segments


def transcribe(path: Path):
    if not available():
        raise ValueError("本机转写需要带 Whisper 的 FFmpeg 和本地语音识别模型。也可以导入字幕。")
    program = shutil.which("ffmpeg")
    model = model_file()
    # Relative, fixed filter arguments work with Windows drive letters, paths
    # containing quotes or commas, and other FFmpeg filter syntax.
    with tempfile.TemporaryDirectory(prefix="memory-asr-") as tmp:
        folder = Path(tmp)
        alias = folder / "model.bin"
        try:
            os.link(model, alias)
        except OSError:
            shutil.copyfile(model, alias)
        try:
            task = subprocess.run([
                program, "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe",
                "-format_whitelist", "wav,mov,mp3,flac,ogg,aac,matroska,webm",
                "-i", str(Path(path).resolve()), "-map", "0:a:0", "-vn",
                "-af", "whisper=model=model.bin:language=zh:queue=15:use_gpu=false:destination=result.srt:format=srt",
                "-f", "null", "-"
            ], cwd=folder, capture_output=True, timeout=1800)
        except subprocess.TimeoutExpired as error:
            raise ValueError("这段录音转写超时，可以缩短音频或导入字幕。") from error
        result = folder / "result.srt"
        if task.returncode != 0:
            raise ValueError("本地音频解码或转写失败，请检查录音格式和模型。")
        if not result.exists() or not (segments := parse_result(result)):
            raise ValueError("这段音频没有识别出文字，原声仍可回听。")
        return segments
