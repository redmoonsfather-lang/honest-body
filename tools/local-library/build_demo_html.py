"""Build a self-contained offline page from the bundled synthetic meeting."""
import argparse
import base64
import json
from pathlib import Path
import re


def build(root, target):
    app = root / "app"
    demo = root / "demo"
    library = json.loads((demo / "library.json").read_text(encoding="utf-8-sig"))
    for voice in library["voices"]:
        original = voice["media"]
        if not original.startswith("/demo/"):
            raise ValueError("The demo builder accepts only bundled sample audio.")
        path = (root / original.lstrip("/")).resolve()
        if path.suffix.lower() != ".wav" or not path.is_relative_to(demo.resolve()):
            raise ValueError("Invalid sample path in the demo.")
        voice["media"] = "data:audio/wav;base64," + base64.b64encode(path.read_bytes()).decode("ascii")
    page = (app / "index.html").read_text(encoding="utf-8")
    css = (app / "style.css").read_text(encoding="utf-8")
    page = re.sub(r"<script>if\(location.protocol.*?</script>", "", page, count=1)
    page = page.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    js = (app / "app.js").read_text(encoding="utf-8")
    guard = "function mediaUrl(raw){"
    if js.count(guard) != 1 or js.count("location.protocol==='file:'") != 1:
        raise ValueError("The page entry point changed; verify offline initialization.")
    js = js.replace("location.protocol==='file:'", "true", 1).replace(guard,
        "const bundledAudio=new Set(window.DEMO_LIBRARY.voices.map(v=>v.media));\n"
        + guard + "if(bundledAudio.has(raw))return raw;")
    js = (app / "cues.js").read_text(encoding="utf-8") + "\n" + js
    payload = json.dumps(library, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    for resource in ("../demo/library.js", "cues.js", "app.js"):
        page = page.replace(f'<script src="{resource}" defer></script>', "")
    if "<script src=" in page or "</script" in js.lower():
        raise ValueError("Check remaining script dependencies before building.")
    page = page.replace("</body>", f"<script>window.DEMO_LIBRARY={payload};</script><script>{js}</script></body>")
    target.write_text(page, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    options = parser.parse_args()
    build(Path(__file__).resolve().parent, options.output)
