import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener
import wave

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import make_server


def wav_bytes():
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setparams((1,2,8000,0,"NONE","not compressed"))
        wav.writeframes(bytes(2*8000))
    return out.getvalue()


class LocalImportTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.srv = make_server(Path(self.temp.name),0)
        self.thread = threading.Thread(target=self.srv.serve_forever,daemon=True)
        self.thread.start()
        self.client = build_opener(ProxyHandler({}))
        self.base = "http://127.0.0.1:" + str(self.srv.server_port)

    def tearDown(self):
        self.srv.shutdown()
        self.thread.join()
        self.srv.server_close()
        self.temp.cleanup()

    def api(self, url, data=None, **q):
        req = Request(self.base + url + ("?" + urlencode(q) if q else ""),data=data)
        with self.client.open(req, timeout=10) as result:
            return json.load(result)

    def test_upload_subtitles_clip_range_and_rollback(self):
        params = dict(filename="meeting.wav",start="2026-01-01T08:00:00+08:00",offset="12.5")
        raw = wav_bytes()
        first = self.api("/api/import/audio", raw, **params)
        self.assertEqual(first["duration"],1.0)
        self.assertEqual(0,self.api("/api/import/audio", raw,**params)["added"])
        self.assertEqual(1,len(self.api("/api/library")["voices"]))
        def captions(body):
            return self.api("/api/import/transcript",body.encode(),id=first["id"],filename="clip.vtt")
        captions("WEBVTT\n\n00:00.000 --> 00:00.800\n<v A>这是一段录音</v>\n")
        with self.assertRaises(HTTPError):
            captions("00:01:00,000 --> 00:01:10,000\n错时字幕")
        row, = self.api("/api/library")["voices"]
        self.assertEqual((row["segments"][0]["offset"],row["segments"][0]["speaker"]),(12.5,"A"))
        with self.client.open(Request(self.base+row["media"],headers={"Range":"bytes=44-47"})) as resp:
            self.assertEqual(resp.status,206)
            self.assertEqual(resp.read(),raw[44:48])

    def test_health_idempotent_clock_and_aggregate(self):
        raw = b"timestamp,heart_rate\n2026-01-01T00:00:00Z,100\n"
        self.assertEqual(1,self.api("/api/import/health",raw, filename="live.csv")["added"])
        self.assertEqual(0,self.api("/api/import/health",raw, filename="same.csv")["added"])
        missing = b"timestamp,heart_rate\n2026-01-01 00:00:00,98\n"
        with self.assertRaises(HTTPError):
            self.api("/api/import/health",missing,filename="tz.csv")
        self.assertEqual(1,self.api("/api/import/health",missing,filename="tz.csv",tz="+08:00")["added"])
        start = "2026-01-01 12:00:00"
        cols = "Cycle start time,Cycle end time,Cycle timezone,Recovery score %\n"
        for end in ("","2026-01-02 12:00:00",""):
            self.api("/api/import/health",f"{cols}{start},{end},UTC+08:00,70\n".encode(),filename="cycles.csv")
        records = self.api("/api/library")["health"]["records"]
        self.assertEqual(len(records),3)
        cycle, = [r for r in records if r["kind"]=="cycle"]
        self.assertEqual(cycle["precision"],"interval")
        self.assertEqual(cycle["end"],"2026-01-02T12:00:00+08:00")

    def test_activity_with_timestamp_and_hr_columns_remains_an_interval(self):
        csv = ("Workout start time,Workout end time,Timestamp,Heart rate (bpm),Average HR (bpm)\n"
               "2026-01-01T12:00:00Z,2026-01-01T13:00:00Z,2026-01-01T12:30:00Z,75,75\n")
        self.api("/api/import/health", csv.encode(), filename="activity.csv")
        record, = self.api("/api/library")["health"]["records"]
        self.assertEqual((record["kind"], record["precision"]), ("activity","interval"))

    def test_browser_scope(self):
        for headers in ({"Origin":"https://other.invalid"},{"Host":"other.invalid"}):
            with self.assertRaises(HTTPError) as caught:
                self.client.open(Request(self.base+"/api/library",headers=headers))
            self.assertEqual(caught.exception.code,403)
        with self.assertRaises(HTTPError):
            self.api("/app/../server.py")


if __name__ == "__main__":
    unittest.main()
