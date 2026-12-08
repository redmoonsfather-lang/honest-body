"""Generate an SRT beside a local audio file using FFmpeg's whisper.cpp filter."""
import argparse
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "local-library"))
from transcribe_local import transcribe


def timestamp(seconds):
    total_ms = max(0, round(seconds * 1000))
    total_s, ms = divmod(total_ms, 1000)
    total_m, sec = divmod(total_s, 60)
    hours, minutes = divmod(total_m, 60)
    return f"{hours:02}:{minutes:02}:{sec:02},{ms:03}"


def transcribe_srt(audio: Path) -> str:
    """Return UTF-8-ready SRT text; model and executable are resolved locally."""
    rows = transcribe(Path(audio))
    return "\n\n".join(
        f"{index}\n{timestamp(row['offset'])} --> {timestamp(row['endOffset'])}\n{row['text']}"
        for index, row in enumerate(rows, 1)
    ) + "\n"


def main():
    parser = argparse.ArgumentParser(description="本机中文录音转 SRT，需要支持 whisper 滤镜的 FFmpeg 及本地多语言 GGML 模型。")
    parser.add_argument("audio", type=Path, help="原始录音路径")
    parser.add_argument("--model", type=Path, help="本机 whisper.cpp 多语言 GGML 模型路径")
    parser.add_argument("-o","--output", type=Path, help="默认写入音频旁边的同名 .srt")
    parser.add_argument("--force", action="store_true", help="替换已存在的字幕")
    args = parser.parse_args()
    if not args.audio.is_file():
        parser.exit(2, "找不到本机输入音频。\n")
    out = args.output or args.audio.with_suffix(".srt")
    if out.suffix.lower() != ".srt" or args.audio.resolve() == out.resolve():
        parser.exit(2, "输出必须是与输入音频不同的 .srt 文件。\n")
    if out.exists() and not args.force:
        parser.exit(2, "目标字幕已存在。请选择新输出名，或使用 --force 替换。\n")
    if args.model:
        if not args.model.is_file():
            parser.exit(2, "找不到指定的本机模型。\n")
        os.environ["MEMORY_TIMELINE_WHISPER_MODEL"] = str(args.model.resolve())
    temp = None
    try:
        srt = transcribe_srt(args.audio)
        out.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=out.parent, suffix=".tmp", mode="w",
                                         encoding="utf-8", newline="\n", delete=False) as stream:
            temp = Path(stream.name)
            stream.write(srt)
        if args.force:
            os.replace(temp, out)
        else:
            # Do not race another transcription job writing the same output.
            os.link(temp, out)
    except (OSError, ValueError) as error:
        parser.exit(1, f"转写失败：{error}\n")
    finally:
        if temp:
            temp.unlink(missing_ok=True)
    count = srt.count(" --> ")
    print(f"已生成 {out}，共 {count} 段，时间相对于录音起点。")


if __name__ == "__main__":
    main()
