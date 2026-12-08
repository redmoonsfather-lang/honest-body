import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from library_store import Library
from review_import import import_review


class ReviewImportTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        directory = Path(temp.name)
        self.review = directory / "review"
        shutil.copytree(ROOT / "demo" / "synthetic-review", self.review)
        self.library = Library(directory / "private")

    def test_anchor_and_caption_refresh(self):
        self.assertEqual(import_review(self.library, self.review), "added")
        self.assertEqual(import_review(self.library, self.review), "unchanged")
        voice, = self.library.personal_data()["voices"]
        self.assertEqual(voice["start"], "2026-12-01T06:00:01.250000+00:00")
        self.assertEqual(len(voice["segments"]), 4)
        self.library.replace_captions(voice["id"], [dict(offset=1, endOffset=2, text="校订原句")])
        import_review(self.library, self.review)
        saved, _, _ = self.library.voice(voice["id"])
        self.assertEqual(saved["segments"][0]["text"], "校订原句")

    def test_missing_anchor_preserves_relative_playback(self):
        (self.review / "board_state.json").unlink()
        import_review(self.library, self.review)
        voice, = self.library.personal_data()["voices"]
        self.assertFalse(voice["anchored"])
        self.assertIsNone(voice["start"])
        self.assertTrue(voice["media"])
        self.assertGreater(voice["segments"][-1]["offset"], 0)

    def test_older_review_id_keeps_corrections(self):
        import_review(self.library, self.review)
        original, = self.library.personal_data()["voices"]
        previous_id = "previous-library-review"
        with self.library.db() as db:
            saved, = db.execute("SELECT value FROM voice WHERE id=?", (original["id"],)).fetchone()
            row = json.loads(saved)
            row["id"] = previous_id
            db.execute("UPDATE voice SET id=?,value=? WHERE id=?",
                       (previous_id, json.dumps(row), original["id"]))
        self.library.replace_captions(previous_id, [dict(offset=1, endOffset=2, text="先前校订")])
        import_review(self.library, self.review)
        voice, = self.library.personal_data()["voices"]
        self.assertEqual((voice["id"], voice["segments"][0]["text"]), (previous_id, "先前校订"))

    def test_reject_inconsistent_review_before_import(self):
        meta = self.review / "meta.json"
        meta.write_text(json.dumps({"review_id": "another-synthetic-review"}), encoding="utf-8")
        with self.assertRaises(ValueError):
            import_review(self.library, self.review)
        self.assertFalse(self.library.personal_data()["voices"])
