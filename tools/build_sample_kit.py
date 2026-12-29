"""Reproducible sample ZIP. Inputs are restricted to the public demonstration."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import zipfile

DOCS = Path(__file__).resolve().parents[1] / "docs"
START = datetime.fromisoformat("2026-12-05T15:10:00+08:00")
GUIDE = """诚实的身体 · 合成导入练习 / Honest Body · synthetic import exercise

先解压。工作台 → 导入，填上海时间 2026-12-05 15:10:00。录音与读数全部为虚构。
1. 录音选 meeting-zh.mp3，字幕选 meeting-zh.srt。不选其他文件。搜索「周五」，听研究员的承诺。
2. 再导入同一对文件，心率选 heart.csv，不选压力。应看到 15:10–15:12 的心率时段和一句候选。
   20 分钟模拟数据覆盖前 11 分钟的背景，录音只有 46 秒。候选还用了文字线索。
3. 压力栏单独选 stress.csv，量表 0–3。点第 3 个高点（37.25 秒），从 33.43 秒句首回听。
4. 改用 stress-window.csv，观察同一个 30 秒窗口覆盖多句话。不要把汇总值当成秒级读数。
可换 meeting-en.mp3 与 meeting-en.srt。工作台目前为中文，英文选句排序可能不同。
心率、压力分别独立合成。时间重合只能帮助定位，不能据此推断原因。

Unzip first. In the Chinese workspace choose 导入 and enter 2026-12-05 15:10:00 Shanghai time (UTC+8).
1. Choose meeting-en.mp3 under 原声音频 and meeting-en.srt under 字幕. Search for Friday.
2. Repeat with heart.csv in 心率或活动数据. A two-minute rise overlaps this 46-second excerpt.
   There are 11 minutes of preceding samples. Text cues also affect the chosen sentence.
3. Use stress.csv in 设备压力评分 (0–3 scale). Peak 3 at 37.25 s replays from 33.43 s.
4. Try stress-window.csv for a 30-second window that spans multiple sentences.
The meeting and both independent readings are fictional. Timing does not establish a cause.
"""
def cue(seconds):
    ms = round(seconds * 1000)
    return f"00:00:{ms // 1000:02},{ms % 1000:03}"

def build():
    raw = (DOCS / "sample.js").read_text(encoding="utf-8")
    sample = json.loads(raw.split("window.honestBodySample = ",1)[1].strip().removesuffix(";"))
    files = {"README.txt":GUIDE}
    for lang in ["zh","en"]:
        name = "meeting-" + lang
        files[name+".mp3"] = (DOCS / "media" / (name+".mp3")).read_bytes()
        lines = []
        for i, s in enumerate(sample["segments"],1):
            speaker = s["speaker"].title() if lang=="en" else {"researcher":"研究员","designer":"设计师"}[s["speaker"]]
            lines.append(f"{i}\n{cue(s['start'])} --> {cue(s['end'])}\n<v {speaker}>{s[lang]}</v>\n")
        files[name+".srt"] = "\n".join(lines)
    times = lambda t: (START + timedelta(seconds=t)).astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00","Z")
    files["heart.csv"] = "timestamp,bpm,time_source\n" + "".join(
        f"{times(t)},{bpm},synthetic\n" for t,bpm in sample["heart"]["points"])
    files["stress.csv"] = "timestamp,stress,scale_max,source\n" + "".join(
        f"{times(t)},{value},3,synthetic\n" for t,value in sample["pressure"])
    files["stress-window.csv"] = f"timestamp,stress,precision_seconds,source\n{times(8)},2.6,30,synthetic\n"
    with zipfile.ZipFile(DOCS / "media" / "sample-kit.zip", "w") as z:
        for name, data in files.items():
            item=zipfile.ZipInfo(name, (2026,12,5,15,10,0))
            item.compress_type=zipfile.ZIP_DEFLATED
            item.create_system=3
            item.external_attr=0o100644 << 16
            z.writestr(item, data if isinstance(data,bytes) else data.replace("\n","\r\n").encode("utf-8-sig"))

if __name__ == "__main__":
    build()
