"""Convert WHOOP CSV exports into local, timestamped records for the voice timeline.

python import_whoop.py --input export.zip --output health.json
Use --tz +08:00 only if the source uses local wall time and its zone is known.
"""
import argparse
import codecs
import csv
import io
import json
import math
import os
import re
import tempfile
import zipfile
from bisect import bisect_right
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def key(text):
    return re.sub(r"[\W_]+", " ", str(text).strip().casefold()).strip()


def field(row, *names):
    for name in names:
        value = row.get(key(name), "")
        if value:
            return value
    return ""


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (ValueError, TypeError):
        return None


def zone(name, naive):
    clean = name.strip()
    if clean.upper() in ("UTC", "GMT", "Z"):
        return timezone.utc
    offset = re.fullmatch(r"(?i)(?:UTC|GMT)?\s*([+-])(\d{1,2})(?::?(\d{2}))?", clean)
    if offset:
        sign, hours, minutes = offset.groups()
        h, m = int(hours), int(minutes or "0")
        if h > 14 or m > 59 or (h == 14 and m):
            raise ValueError("时区偏移无效")
        return timezone((1 if sign == "+" else -1) * timedelta(hours=h, minutes=m))
    try:
        return ZoneInfo(clean)
    except (ZoneInfoNotFoundError, ValueError):
        # Windows installations can lack the IANA database. Both named zones have
        # used fixed UTC+08:00 since 1992; earlier dates still need tzdata.
        if clean in ("Asia/Shanghai", "Asia/Hong_Kong") and naive.year >= 1992:
            return timezone(timedelta(hours=8))
        raise ValueError("未知时区或系统缺少该时区数据") from None


def parse_time(raw, zone_name, default_zone):
    raw = raw.strip()
    if re.fullmatch(r"\d{10}|\d{13}|\d{16}", raw):
        seconds = int(raw) / {10: 1, 13: 1000, 16: 1000000}[len(raw)]
        return datetime.fromtimestamp(seconds, tz=timezone.utc), "Unix UTC"
    if not raw or not re.search(r"\d:\d", raw):
        raise ValueError("缺少精确到时分的时间")
    try:
        dt = datetime.fromisoformat(raw.replace("/", "-").replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("不支持的日期时间格式") from None
    if dt.tzinfo is not None:
        return dt, "时间戳自带偏移"
    name = zone_name or default_zone
    if not name:
        raise ValueError("本地时间缺少时区")
    tz = zone(name, dt)
    aware = dt.replace(tzinfo=tz)
    if aware.utcoffset() != dt.replace(tzinfo=tz, fold=1).utcoffset():
        raise ValueError("夏令时切换时刻需明确偏移")
    basis = "表内时区 " if zone_name else "按导入参数解释 "
    return aware, basis + name


POINT_TIME = ("Timestamp", "Timestamp UTC", "Time UTC", "Datetime UTC", "Timestamp (ms)",
              "Unix timestamp", "datetime", "Date Time", "time_iso", "Time", "时间戳", "采集时间")
HR = ("Heart rate (bpm)", "heart rate", "HR (bpm)", "HR", "BPM", "心率", "心率 bpm")
STRESS = ("Stress score", "Stress level", "Stress", "压力评分")
ZONE = ("Cycle timezone", "Timezone offset", "Timezone", "Time zone", "UTC offset", "时区")


def identify(columns, filename):
    cols = {key(name) for name in columns}
    stem = key(Path(filename).stem)
    if cols & {"workout start time", "activity start time", "workout start"}:
        return "activity"
    if "journal" in stem or cols & {"question text", "question", "journal question"}:
        return "journal"
    if "physiological cycle" in stem or cols & {"recovery score", "day strain", "resting heart rate bpm"}:
        return "cycle"
    if cols & {"sleep onset", "sleep start time", "sleep start"}:
        return "sleep"
    if "cycle start time" in cols:
        return "cycle"
    if cols & {key(s) for s in POINT_TIME} and cols & {key(s) for s in (*HR, *STRESS)}:
        return "samples"
    return "unknown"


def point_time(row):
    raw = field(row, *POINT_TIME)
    if re.fullmatch(r"\d{1,2}:\d{2}(?::[^ ]+)?", raw) and field(row, "Date", "日期"):
        return field(row, "Date", "日期") + "T" + raw
    return raw


def original_metrics(raw):
    return {name.strip(): value.strip() for name, value in raw.items()
            if isinstance(name, str) and isinstance(value, str) and value.strip()}


def records_for(raw, category, source, line, default_zone):
    fields = original_metrics(raw)
    row = {key(name): value for name, value in fields.items()}
    zone_name = field(row, *ZONE)
    if not zone_name and field(row, "Timestamp UTC", "Time UTC", "Datetime UTC"):
        zone_name = "UTC"
    if category == "samples":
        start, basis = parse_time(point_time(row), zone_name, default_zone)
        if field(row, "time_source") == "ble_notification_receipt":
            basis = "电脑收到 BLE 心率通知的时刻；腕表估计窗口与传输延迟未标定。"
        output = []
        for names, kind, label, unit in ((HR, "heart_rate", "心率采样", "bpm"),
                                         (STRESS, "stress", "压力评分采样", "分")):
            raw_value = field(row, *names)
            if not raw_value:
                continue
            value = number(raw_value)
            if value is None or (kind == "heart_rate" and value <= 0):
                raise ValueError("采样指标数值无效")
            output.append(dict(start=start.isoformat(), end=None, kind=kind, label=label, value=value,
                               unit=unit, source=source, sourceRow=line, timeBasis=basis,
                               precision="sample", metrics=fields))
        if not output:
            raise ValueError("缺少采样指标")
        return output
    if category == "activity":
        start_text = field(row, "Workout start time", "Activity start time", "Workout start")
        end_text = field(row, "Workout end time", "Activity end time", "Workout end")
        label = field(row, "Activity name", "Sport name", "Workout name", "Activity type", "Sport") or "活动"
        preferred = ("Activity Strain", "Workout Strain")
        unit = "Strain"
    elif category == "sleep":
        start_text = field(row, "Sleep onset", "Sleep start time", "Sleep start")
        end_text = field(row, "Wake onset", "Sleep end time", "Sleep end", "Wake time")
        label = "小睡" if field(row, "Nap").lower() in ("true", "1", "yes") else "睡眠"
        preferred = ("Asleep duration (min)", "Total sleep time (min)", "Sleep duration (min)")
        unit = "min"
    else:
        start_text = field(row, "Cycle start time", "Cycle start")
        end_text = field(row, "Cycle end time", "Cycle end")
        label = "生理周期"
        preferred = ("Recovery score %", "Recovery score")
        unit = "%"
    start, basis = parse_time(start_text, zone_name, default_zone)
    end = None
    if end_text:
        end, end_basis = parse_time(end_text, zone_name, default_zone)
        if end.timestamp() <= start.timestamp():
            raise ValueError("结束时间不晚于开始时间")
        if end_basis != basis:
            basis += "；结束：" + end_basis
    value = number(field(row, *preferred))
    if value is not None:
        label += {"cycle": " · 恢复评分", "activity": " · 活动负荷", "sleep": " · 睡眠时长"}[category]
    return [dict(start=start.isoformat(), end=end.isoformat() if end else None,
                 kind=category, label=label, value=value, unit=unit if value is not None else "",
                 source=source, sourceRow=line, timeBasis=basis, precision="interval" if end else "open_interval",
                 metrics=fields)]


def csv_files(path):
    if path.is_dir():
        for child in sorted(path.rglob("*")):
            if child.is_file() and child.suffix.lower() in (".zip", ".csv"):
                yield from csv_files(child)
    elif path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as archive:
            for entry in archive.infolist():
                if entry.filename.lower().endswith(".csv") and "__MACOSX/" not in entry.filename:
                    with archive.open(entry) as binary:
                        yield path.name + "/" + entry.filename, io.BufferedReader(binary)
    elif path.suffix.lower() == ".csv":
        with path.open("rb") as binary:
            yield path.name, binary
    else:
        raise ValueError("输入须为 ZIP、CSV 或包含导出文件的目录")


def window_index(windows):
    """Sort and combine Unix-second windows once for all streamed CSV rows."""
    intervals = sorted((float(start), float(end)) for start, end in windows)
    merged = []
    for start, end in intervals:
        if not math.isfinite(start) or not math.isfinite(end) or end <= start:
            raise ValueError("录音窗口须有有限时间戳且结束晚于开始")
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return [entry[0] for entry in merged], [entry[1] for entry in merged]


def in_window(record, index):
    starts, ends = index
    start = datetime.fromisoformat(record["start"]).timestamp()
    candidate = bisect_right(ends, start)
    if candidate == len(starts):
        return False
    if record["end"]:
        end = datetime.fromisoformat(record["end"]).timestamp()
        return starts[candidate] < end
    # An open aggregate is included as context only when its known start is
    # inside a recording. Its missing end never becomes an inferred interval.
    return starts[candidate] <= start


def convert(path, default_zone=None, windows=None):
    """Import all records, or limit output to records intersecting [start, end) windows."""
    index = window_index(windows) if windows is not None else None
    output = []
    inventory = []
    seen = set()
    for source, binary in csv_files(path):
        header = binary.peek(4096)
        encoding = "utf-16" if header.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)) else "utf-8-sig"
        stream = io.TextIOWrapper(binary, encoding=encoding, newline="")
        first = stream.readline()
        if not first:
            inventory.append(dict(source=source, kind="empty", rows=0, records=0))
            continue
        delimiter = max([",", ";", "\t"], key=first.count)
        columns = next(csv.reader([first], delimiter=delimiter))
        category = identify(columns, source)
        reader = csv.DictReader(stream, fieldnames=columns, delimiter=delimiter)
        counts = Counter()
        reasons = Counter()
        if category not in ("unknown", "journal"):
            for raw in reader:
                counts["rows"] += 1
                try:
                    result = records_for(raw, category, source, reader.line_num + 1, default_zone)
                except (ValueError, OverflowError, OSError) as err:
                    reasons[str(err)] += 1
                    counts["skippedRows"] += 1
                    continue
                counts["recognizedRecords"] += len(result)
                inside = [rec for rec in result if index is None or in_window(rec, index)]
                counts["outsideWindowRecords"] += len(result) - len(inside)
                if not inside:
                    counts["outsideWindowRows"] += 1
                for rec in inside:
                    dedup = (rec["kind"], rec["start"], rec["end"], rec["label"], rec["value"],
                             tuple(sorted(rec["metrics"].items())))
                    if dedup in seen:
                        counts["duplicateRecords"] += 1
                        continue
                    seen.add(dedup)
                    output.append(rec)
                    counts["records"] += 1
        inventory.append(dict(source=source, kind=category, columns=columns, counts=dict(counts),
                              skippedReasons=dict(reasons)))
    output.sort(key=lambda record: datetime.fromisoformat(record["start"]).timestamp())
    return dict(records=output, inputs=inventory, kindCounts=dict(Counter(item["kind"] for item in output)),
                windowCount=len(index[0]) if index is not None else None,
                defaultZone=default_zone, note="采样和区间分开。周期／活动平均心率只保留在原始字段内。无结束的区间不用于点位匹配。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--tz", help="缺失时区时使用，例如 +08:00；默认跳过无时区行")
    args = parser.parse_args()
    try:
        if not args.input.exists():
            raise ValueError("找不到输入路径")
        payload = convert(args.input, args.tz)
        if not payload["records"]:
            reasons = {src["source"]: {"type": src["kind"], "skipped": src.get("skippedReasons", {})}
                       for src in payload["inputs"]}
            raise ValueError("未识别出可关联的时间记录：" + json.dumps(reasons, ensure_ascii=False))
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile("w", dir=args.output.parent, delete=False, encoding="utf-8") as file:
            temp = Path(file.name)
            try:
                json.dump(payload, file, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            except BaseException:
                file.close()
                temp.unlink(missing_ok=True)
                raise
        try:
            os.replace(temp, args.output)
        finally:
            temp.unlink(missing_ok=True)
    except (ValueError, OSError, zipfile.BadZipFile, csv.Error) as err:
        parser.exit(2, str(err) + "\n")
    print(json.dumps({"records": len(payload["records"]), "types": payload["kindCounts"],
                      "skippedRows": sum(src.get("counts", {}).get("skippedRows", 0) for src in payload["inputs"])},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
