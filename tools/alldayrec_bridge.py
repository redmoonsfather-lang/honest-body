"""Read one day from the owner's AllDayRec instance into an offline folder."""
import argparse
from collections import defaultdict
from contextlib import ExitStack
from datetime import date, datetime, timedelta, timezone
import io
import json
import os
from pathlib import Path
import sys
import tempfile
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler
import wave


class SameEndpoint(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("实例发生重定向，请直接填写最终服务地址。")


def fetcher(base, token):
    parsed = urlsplit(base)
    if parsed.username or parsed.password or parsed.query or parsed.fragment or not parsed.hostname:
        raise ValueError("实例地址须为不带凭据的 HTTP(S) 地址。")
    if parsed.scheme != "https" and not (parsed.scheme=="http" and parsed.hostname in ("localhost","127.0.0.1","::1")):
        raise ValueError("远程实例请用 HTTPS，本机实例可用 http://127.0.0.1。")
    local = parsed.hostname in ("localhost","127.0.0.1","::1")
    opener = build_opener(SameEndpoint, ProxyHandler({})) if local else build_opener(SameEndpoint)
    def get(route, params):
        headers = {"Authorization": "Bearer " + token} if token else {}
        req = Request(base.rstrip("/") + route + "?" + urlencode(params), headers=headers)
        with opener.open(req, timeout=90) as response:
            content = response.read(64*1024**2 + 1)
            if len(content)>64*1024**2:
                raise ValueError("单次响应超出 64 MB。")
            return content
    return get


def absolute(text, offset):
    t = datetime.fromisoformat(text.replace("Z","+00:00"))
    return t if t.tzinfo else t.replace(tzinfo=offset)


def write_audio(get, dest, begin, end, source, naive):
    """The upstream API supplies 200 ms of padding on each side of every cut."""
    cursor = begin
    total_frames = 0
    fmt = None
    with ExitStack() as handles:
        while cursor < end:
            stop = min(cursor + timedelta(seconds=100), end)
            fmt_time = lambda t: (t.replace(tzinfo=None) if naive else t).isoformat(timespec="milliseconds")
            params = {"start":fmt_time(cursor), "end":fmt_time(stop)}
            if source: params["device"] = source
            raw = get("/api/audio",params)
            with wave.open(io.BytesIO(raw)) as chunk:
                signature = (chunk.getnchannels(),chunk.getsampwidth(),chunk.getframerate())
                if fmt is None:
                    fmt = signature
                    output = handles.enter_context(wave.open(str(dest), "wb"))
                    output.setnchannels(fmt[0]); output.setsampwidth(fmt[1]); output.setframerate(fmt[2])
                if fmt!=signature or chunk.getcomptype()!="NONE":
                    raise ValueError("原声切片格式不一致。")
                frames = round((stop-cursor).total_seconds()*fmt[2])
                pad = round(.2*fmt[2])
                if abs(chunk.getnframes()-frames-2*pad)>2:
                    raise ValueError("原声的两端留白与此版接口不匹配，无法核对句子时间。")
                chunk.setpos(pad)
                audio = chunk.readframes(frames)
                output.writeframesraw(audio)
                total_frames += len(audio)//(fmt[0]*fmt[1])
            cursor = stop
    return total_frames/fmt[2]


def export_day(get, day, destination, offset):
    rows = json.loads(get("/api/sentences", {"date":day}))
    if not isinstance(rows,list): raise ValueError("接口未返回语句数组。")
    if destination.exists(): raise ValueError("请选择尚不存在的导出目录。")
    destination.parent.mkdir(parents=True,exist_ok=True)
    groups=defaultdict(list)
    with tempfile.TemporaryDirectory(prefix="day-export-",dir=destination.parent) as temp:
        stage = Path(temp)/"day"; media=stage/"media"; media.mkdir(parents=True)
        for n,row in enumerate(rows):
            if not row.get("text") or not row.get("start") or not row.get("end"): continue
            a,b=absolute(row["start"],offset),absolute(row["end"],offset)
            if b<=a: continue
            device=str(row.get("source") or "")
            name=f"media/line-{n+1:06}.wav"
            item={"start":a.isoformat(),"end":b.isoformat(),"text":str(row["text"]),"speaker":str(row.get("speaker") or "")}
            try:
                length=write_audio(get,stage/name,a,b,device,datetime.fromisoformat(row["start"].replace("Z","+00:00")).tzinfo is None)
                item.update(audio=name,audioDuration=length)
            except HTTPError as exc:
                if exc.code!=404: raise
                (stage/name).unlink(missing_ok=True)
            groups[device].append(item)
        if not groups: raise ValueError("这一天没有带时间的转写。")
        sessions=[{"title":f"全天录 · {k or '录音'}","clips":clips,
                   "utcOffsetMinutes":round(offset.utcoffset(None).total_seconds()/60),
                   "warning":"部分转写没有对应原声，只可核对文字。" if any("audio" not in c for c in clips) else ""}
                  for k,clips in groups.items()]
        (stage/"manifest.json").write_text(json.dumps({"format":"memory-timeline.day.v1","sessions":sessions},ensure_ascii=False),encoding="utf-8")
        stage.rename(destination)
    return sum(map(len,groups.values()))


def main():
    p=argparse.ArgumentParser(description="从自己的全天录实例只读导出某天的原声与转写；令牌通过环境变量 ALLDAYREC_TOKEN 提供")
    p.add_argument("--server",required=True); p.add_argument("--date",required=True,type=date.fromisoformat)
    p.add_argument("--output",required=True,type=Path)
    p.add_argument("--utc-offset",default="+08:00",help="无时区时间戳所用的实例时区，例如 +08:00")
    opt=p.parse_args()
    zone=datetime.fromisoformat("2000-01-01T00:00:00"+opt.utc_offset).tzinfo
    if zone is None: p.error("请使用 +08:00 一类的 UTC 偏移。")
    try:
        count=export_day(fetcher(opt.server,os.environ.get("ALLDAYREC_TOKEN")),opt.date.isoformat(),opt.output,zone)
        print(f"导出 {count} 段。请在应用的「导入 → 整日录音包」选择输出文件夹。")
    except (ValueError, OSError, wave.Error) as exc:
        p.exit(1, f"导出失败：{exc}\n")


if __name__=="__main__":
    main()
