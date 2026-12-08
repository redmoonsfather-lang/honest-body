"""Locate sustained changes in recorded level using a local FFmpeg decoder."""
import math
import re
import shutil
import statistics
import subprocess
from functools import lru_cache
from pathlib import Path


def find_rises(levels):
    """Return up to eight separated rises from one-second RMS levels in dBFS."""
    candidates = []
    for i in range(5, len(levels) - 1):
        context = [level for level in levels[max(0, i - 20):i] if level > -55]
        if len(context) < 5:
            continue
        level = min(levels[i:i + 2])
        delta = level - statistics.median(context)
        if level >= -45 and delta >= 6:
            candidates.append((delta, i))
    selected = []
    for delta, second in sorted(candidates, key=lambda pair: (-pair[0], pair[1])):
        if all(abs(second - other["second"]) >= 15 for other in selected):
            selected.append({"second": second, "deltaDb": round(delta, 1)})
            if len(selected) == 8:
                break
    return sorted(selected, key=lambda row: row["second"])


def analyze(path):
    executable = shutil.which("ffmpeg")
    if not executable:
        raise ValueError("分析音量需要在本机安装 FFmpeg。")
    audio = Path(path)
    return _analyze(str(audio.resolve()), audio.stat().st_mtime_ns, executable)


@lru_cache(maxsize=32)
def _analyze(path, modified, executable):
    # Input files are supplied by the media library. Only local audio streams are decoded.
    filters = ("aresample=8000,asetnsamples=n=8000:p=0,asetpts=PTS-STARTPTS,"
               "astats=metadata=1:reset=1,"
               "ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=-")
    args = [executable, "-nostdin", "-hide_banner", "-loglevel", "error",
            "-protocol_whitelist", "file,pipe",
            "-format_whitelist", "wav,mov,mp3,flac,ogg,aac,matroska,webm",
            "-i", path, "-map", "0:a:0", "-vn", "-af", filters, "-f", "null", "-"]
    try:
        result = subprocess.run(args, capture_output=True, timeout=300)
    except subprocess.TimeoutExpired as exc:
        raise ValueError("音量分析超时，请用较短的录音节选重试。") from exc
    if result.returncode:
        raise ValueError("本机无法读取这段音频的音量。")
    raw = re.findall(rb"^lavfi\.astats\.Overall\.RMS_level=([^\r\n]+)", result.stdout, re.M)
    if not raw:
        raise ValueError("音频中没有可分析的样本。")
    levels = [float(value) for value in raw]
    return find_rises([value if math.isfinite(value) else -math.inf for value in levels])
