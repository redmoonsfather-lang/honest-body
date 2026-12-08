"""Import the audio and Whisper segments produced by host/ml/review.py."""
from datetime import datetime, timedelta, timezone
import json
import math

from library_store import align_segments, media_duration


def document(directory, filename, *, optional=False):
    path = directory / filename
    if optional and not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError(f"{filename} 应包含 JSON 对象。")
    return data


def media_start(meta, board):
    epoch_ms = meta.get("started_epoch_ms")
    offset = board.get("media_offset_s")
    for value in (epoch_ms, offset):
        if type(value) not in (int, float) or not math.isfinite(value):
            return None
    return datetime.fromtimestamp(epoch_ms / 1000, timezone.utc) + timedelta(seconds=offset)


def import_review(library, directory):
    transcript = document(directory, "transcript.json")
    meta = document(directory, "meta.json", optional=True)
    board = document(directory, "board_state.json", optional=True)
    if meta.get("review_id") and transcript.get("review_id") and meta["review_id"] != transcript["review_id"]:
        raise ValueError("转写与元数据的 review_id 不一致。")
    review_id = transcript.get("review_id") or meta.get("review_id") or directory.resolve().name
    audio = next((directory / name for name in ("mic.wav","mic.webm","mic.ogg","board_av.webm")
                  if (directory / name).is_file()), None)
    if audio is None:
        raise ValueError("该复盘目录缺少 mic.wav、麦克风录音或 board_av.webm。")
    duration = media_duration(audio)
    source_segments = transcript.get("segments")
    if not isinstance(source_segments, list) or any(not isinstance(s, dict) for s in source_segments):
        raise ValueError("transcript.json 缺少有效的 segments 列表。")
    rows = [dict(offset=s.get("start"), endOffset=s.get("end"), text=s.get("text"),
                 speaker=s.get("speaker", "")) for s in source_segments]
    segments = align_segments(rows, 0, duration) if rows else []
    start = media_start(meta, board)
    voice = dict(title=str(review_id), source="复盘文件夹转写", mediaOffset=0,
                 mediaDuration=duration, segments=segments, anchored=start is not None,
                 start=start.isoformat() if start else None,
                 end=(start + timedelta(seconds=duration)).isoformat() if start else None,
                 timeBasis="主机开始时间加浏览器媒体偏移。" if start else "媒体绝对时间未知，仅按音频秒数回听。")
    return library.upsert_review(voice, audio)
