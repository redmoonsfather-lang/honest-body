"""Record a new Korvo-2 SD test clip and verify its serial export locally."""
import argparse
import array
from datetime import datetime, timezone
import hashlib
import io
import json
import math
from pathlib import Path
import re
import struct
import threading
import time
import wave
import zlib

import serial
from serial.tools import list_ports


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


class Link:
    def __init__(self, port, log):
        self.port = port
        self.log = log
        self.buffer = bytearray()

    def event(self, message):
        self.log.write(utc() + " " + message + "\n")
        self.log.flush()
        print(message, flush=True)

    def command(self, name):
        self.event("> KORVO " + name)
        self.port.write(f"KORVO {name}\n".encode("ascii"))
        self.port.flush()

    def lines(self, timeout):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            while b"\n" in self.buffer:
                raw, _, self.buffer = self.buffer.partition(b"\n")
                line = re.sub(rb"\x1b\[[0-9;]*m", b"", raw).strip().decode("ascii", errors="replace")
                if line:
                    if line.startswith("K") and not line.startswith("KDATA"):
                        self.event("< " + line)
                    if line.startswith("KFAIL"):
                        raise RuntimeError(line)
                    yield line
            if len(self.buffer) > 8192:
                raise ValueError("Malformed serial line")
            self.buffer.extend(self.port.read(min(8192, self.port.in_waiting or 1)))
        raise TimeoutError("Deadline waiting for board")


def capture(link, report, player):
    link.command("PROBE")
    probe = next(line for line in link.lines(8) if line.startswith("KPROBE "))
    if probe != "KPROBE SD OK":
        raise ValueError("A compatible recorder with a mounted SD card is required")
    report["probe"] = probe
    link.command("RECORD")
    for line in link.lines(35):
        if line.startswith("KSTART "):
            if line != "KSTART SD" or "host_received_kstart_utc" in report:
                raise ValueError("Expected a single SD recording")
            report["host_received_kstart_utc"] = utc()
            if player:
                player.start()
        elif line.startswith("KRESULT "):
            result = re.fullmatch(r"KRESULT SD (\d+)", line)
            if not result or "host_received_kstart_utc" not in report:
                raise ValueError("Unexpected device recording result")
            size = int(result[1])
            if size != 640044:
                raise ValueError("Expected the ten-second SD recording (640044 bytes)")
            report["host_received_kresult_utc"] = utc()
            return size


def readback(link, size, report):
    link.command("EXPORT")
    data = bytearray()
    chunks = 0
    for line in link.lines(250):
        if line.startswith("KBEGIN "):
            match = re.fullmatch(r"KBEGIN SD ([^\s]+) (\d+)", line)
            if not match or int(match[2]) != size or "device_file" in report:
                raise ValueError("Invalid export header")
            report["device_file"] = match[1]
        elif line.startswith("KDATA "):
            match = re.fullmatch(r"KDATA ([0-9a-fA-F]{8}) ([0-9a-fA-F]+)", line)
            if not match or "device_file" not in report or int(match[1], 16) != len(data):
                raise ValueError("Invalid chunk offset or missing header")
            data.extend(bytes.fromhex(match[2]))
            chunks += 1
            if len(data) > size:
                raise ValueError("Unexpected extra WAV bytes")
        elif line.startswith("KEND "):
            match = re.fullmatch(r"KEND (\d+) ([0-9a-fA-F]{8})", line)
            if not match or len(data) != size or int(match[1]) != size:
                raise ValueError("Incomplete transfer")
            if zlib.crc32(data) != int(match[2], 16):
                raise ValueError("Device and host CRC differ")
            report.update(crc32=match[2].lower(), chunks=chunks, bytes=size,
                          sha256=hashlib.sha256(data).hexdigest())
            return data


def verify_stereo(data):
    if struct.unpack_from("<I", data, 4)[0] + 8 != len(data):
        raise ValueError("Invalid RIFF length")
    with wave.open(io.BytesIO(data)) as w:
        if w.getparams()[:4] != (2, 2, 16000, 160000) or w.getcomptype() != "NONE":
            raise ValueError("Expected 16 kHz stereo 16-bit PCM for 10 seconds")
        raw = w.readframes(w.getnframes())
        if len(raw) != 640000:
            raise ValueError("Truncated PCM")
    samples = array.array("h")
    samples.frombytes(raw)
    import sys
    if sys.byteorder != "little":
        samples.byteswap()
    left, right = samples[::2], samples[1::2]
    return {"sample_rate": 16000, "channels": 2, "bits": 16, "frames": len(left),
            "channel_rms": [round(math.sqrt(sum(x*x for x in c) / len(c)), 2) for c in (left, right)],
            "channel_peak": [max(abs(x) for x in c) for c in (left, right)],
            "different_stereo_frames": sum(a != b for a, b in zip(left, right))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", required=True, help="explicit physical CP210x serial port")
    parser.add_argument("--output-dir", type=Path, required=True, help="new private directory")
    parser.add_argument("--play-wav", type=Path, help="optional local Windows reference WAV (under nine seconds)")
    args = parser.parse_args()
    if args.play_wav:
        import winsound
        with wave.open(str(args.play_wav)) as ref:
            if ref.getnframes() / ref.getframerate() > 9:
                parser.error("Reference must fit within the board recording")
    device = next((d for d in list_ports.comports() if d.device.casefold() == args.port.casefold()), None)
    if not device or (device.vid, device.pid) != (0x10c4, 0xea60):
        parser.error("Expected a present 10C4:EA60 physical serial port")
    args.output_dir.mkdir(parents=True, exist_ok=False)
    report = {"mode": "physical serial recording", "port": device.device, "usb_vid_pid": "10C4:EA60",
              "serial": "115200 8N1", "start_utc": utc(), "verified": False}

    def play():
        time.sleep(.4)
        report["reference_play_invoked_utc"] = utc()
        try:
            winsound.PlaySound(str(args.play_wav), winsound.SND_FILENAME | winsound.SND_NODEFAULT)
        except RuntimeError as error:
            report["playback_error"] = str(error)

    player = None
    if args.play_wav:
        report["reference_wav_sha256"] = hashlib.sha256(args.play_wav.read_bytes()).hexdigest()
        player = threading.Thread(target=play)
    port = serial.Serial(port=None, baudrate=115200, timeout=.15, write_timeout=2)
    port.dtr = port.rts = False
    port.port = device.device
    try:
        with (args.output_dir / "protocol.log").open("x", encoding="utf-8") as log, port:
            time.sleep(.8)
            port.reset_input_buffer()
            link = Link(port, log)
            data = readback(link, capture(link, report, player), report)
        report.update(verify_stereo(data))
        (args.output_dir / "recording.wav").write_bytes(data)
        report["verified"] = True
        print("WAV and device CRC32 verified", report["crc32"], flush=True)
    except Exception as error:
        report["error"] = str(error)
        raise
    finally:
        if player and player.ident is not None:
            player.join()
        report["end_utc"] = utc()
        write_json(args.output_dir / "receipt.json", report)


if __name__ == "__main__":
    main()
