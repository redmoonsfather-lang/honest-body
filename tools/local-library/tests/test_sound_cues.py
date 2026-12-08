import math
import shutil
import struct
import tempfile
import unittest
import wave
from pathlib import Path

from sound_cues import analyze, find_rises


class SoundCuesTest(unittest.TestCase):
    def test_quiet_and_flat(self):
        self.assertEqual(find_rises([-30] * 30), [])
        self.assertEqual(find_rises([-math.inf] * 20 + [-15] * 2), [])

    def test_separated_rises(self):
        levels = [-32] * 60
        levels[13:16] = [-18] * 3
        levels[40:42] = [-21] * 2
        self.assertEqual(find_rises(levels), [{"second": 13, "deltaDb": 14}, {"second": 40, "deltaDb": 11}])

    @unittest.skipUnless(shutil.which("ffmpeg"), "local FFmpeg required")
    def test_real_decoder(self):
        rate = 8000
        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / "tone.wav"
            with wave.open(str(sample), "wb") as wav:
                wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
                for second in range(20):
                    amplitude = 8000 if 10 <= second < 13 else 1000
                    pcm = (round(amplitude * math.sin(2 * math.pi * 440 * t / rate)) for t in range(rate))
                    wav.writeframes(struct.pack("<" + "h" * rate, *pcm))
            result = analyze(sample)
            self.assertEqual([row["second"] for row in result], [10])
            self.assertAlmostEqual(result[0]["deltaDb"], 18.1, delta=0.2)
