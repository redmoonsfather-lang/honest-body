"""Build a single offline document. Python 3.11+, no external dependencies."""
import argparse
from array import array
import base64
import io
import json
import mimetypes
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def read(path):
    return path.read_text(encoding="utf-8-sig")


def js_string(value):
    return json.dumps(value, ensure_ascii=False).replace("<", r"\u003c")


def uri(path):
    known_types = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".webp": "image/webp", ".png": "image/png"}
    mime = known_types.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def listening_copy(path):
    with wave.open(str(path), "rb") as src:
        if src.getsampwidth() != 2:
            raise ValueError("预期为 16 位台架录音")
        params = src.getparams()
        samples = array("h")
        samples.frombytes(src.readframes(src.getnframes()))
    if sys.byteorder != "little":
        samples.byteswap()
    gain = 10 ** (24 / 20)
    if any(abs(value * gain) > 32767 for value in samples):
        raise ValueError("回听增益会产生削波")
    output = array("h", (round(value * gain) for value in samples))
    if sys.byteorder != "little":
        output.byteswap()
    raw = io.BytesIO()
    with wave.open(raw, "wb") as dst:
        dst.setparams(params)
        dst.writeframes(output.tobytes())
    return "data:audio/wav;base64," + base64.b64encode(raw.getvalue()).decode("ascii")


def embed(output, personal_dir=None, board_dir=None, pressure_dir=None):
    html = read(ROOT / "index.html")
    for name in ("style.css", "stress.css", "day.css", "brief-view.css", "studio-shell.css", "evidence.css", "life.css"):
        css = read(ROOT/name)
        if name == "brief-view.css":
            css = css.replace('url("assets/record-cover.webp")', 'url("' + uri(ROOT/"assets"/"record-cover.webp") + '")')
        html = html.replace(f'<link rel="stylesheet" href="{name}">', "<style>"+css+"</style>")
    for name in ("lib/engine.js", "lib/import.js", "lib/stress.js", "lib/sample.js", "lib/sample-day.js", "lib/briefing.js", "pressure-view.js", "brief-view.js", "day-view.js", "lib/life-sample.js", "life-view.js", "lib/day-bundle.js", "lib/review.js", "app.js"):
        html = html.replace(f'<script src="{name}"></script>', "<script>\n" + read(ROOT/name).replace("</script", r"<\/script") + "\n</script>")
    audio = {f"assets/{p.name}": uri(p) for p in sorted((ROOT/"assets").glob("s*.mp3"))}
    audio.update({f"assets/{p.name}": uri(p) for p in sorted((ROOT/"assets").glob("day-*.mp3"))})
    audio.update({f"assets/{p.name}": uri(p) for p in sorted((ROOT/"assets").glob("briefing.*")) if p.suffix in {".wav",".mp3"}})
    init = []
    audio["assets/briefing-wave.png"] = uri(ROOT/"assets"/"briefing-wave.png")
    if pressure_dir:
        init.append(read(pressure_dir/"sessions.js"))
        for path in sorted((pressure_dir/"media").iterdir()):
            if path.is_file() and path.suffix.lower() in {".wav", ".mp3", ".png", ".webp"}:
                audio["pressure/" + path.name] = uri(path)
    if personal_dir:
        init.append(read(personal_dir/"personal-session.js"))
        for path in sorted((personal_dir/"private").glob("clip-*.mp3")):
            audio["private/" + path.name] = uri(path)
    if board_dir:
        init.append(read(board_dir/"session.js"))
        for trial in (1, 2):
            path = board_dir/f"trial-{trial}"/"recording.wav"
            audio[f"board/trial-{trial}.wav"] = uri(path)
            init.append(f"globalThis.MemoryBoards[{trial - 1}].boostUrl=" + js_string(listening_copy(path)) + ";")
    example = ROOT/"examples"/"assistant.html"
    init.append("globalThis.MemoryExample=" + js_string(read(example)) + ";")
    init.append("(()=>{const urls=" + js_string(audio) + ";")
    init.append("for(const data of [...(globalThis.MemoryPressurePrivate||[]),globalThis.MemoryPersonal,...(globalThis.MemoryBoards||[]),globalThis.MemoryBriefSample,globalThis.MemorySample,...(globalThis.MemorySampleDay||[])].filter(Boolean)){")
    init.append("if(data.audioUrl){if(!urls[data.audioUrl])throw Error('缺少主音频');data.audioUrl=urls[data.audioUrl];}")
    init.append("function inline(obj,key){if(!obj?.[key])return; const local=urls[obj[key]];if(!local)throw Error('缺少本机素材 '+key);obj[key]=local;}")
    init.append("inline(data,'audioWaveImage');inline(data.pressure,'originalImage');for(const r of data.recordings||[]){inline(r,'audioUrl');inline(r,'audioWaveImage');}")
    init.append("for(const s of data.segments)if(s.audioUrl){if(!urls[s.audioUrl])throw Error('缺少片段音频');s.audioUrl=urls[s.audioUrl];}}})();")
    scripts = "\n".join(init).replace("</script", r"<\/script")
    html = html.replace("<!-- LOCAL_DATA -->", "<script>\n"+scripts+"\n</script>")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(html.encode("utf-8"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--personal-dir", type=Path)
    parser.add_argument("--board-dir", type=Path)
    parser.add_argument("--pressure-dir", type=Path)
    args = parser.parse_args()
    embed(args.output, args.personal_dir, args.board_dir, args.pressure_dir)
