"""The README exists in both languages and the two must stay in step."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ID = ROOT / "README.md"
EN = ROOT / "README.en.md"


def headings(path: Path) -> list[str]:
    return [line for line in path.read_text().splitlines() if line.startswith("## ")]


def tables(path: Path) -> int:
    return len(re.findall(r"^\| --- ", path.read_text(), flags=re.MULTILINE))


class ReadmeLanguagesTest(unittest.TestCase):
    def test_both_readmes_exist_and_link_to_each_other(self):
        for path in (ID, EN):
            with self.subTest(readme=path.name):
                self.assertTrue(path.exists(), f"{path.name} exists")
                self.assertGreater(len(path.read_text()), 4000, f"{path.name} is not a stub")

        self.assertIn("README.en.md", ID.read_text(), "the Indonesian README links to English")
        self.assertIn("README.md", EN.read_text(), "the English README links back to Indonesian")

    def test_the_two_readmes_cover_the_same_ground(self):
        self.assertEqual(len(headings(ID)), len(headings(EN)), "same number of sections")
        self.assertEqual(tables(ID), tables(EN), "same number of tables")

    def test_the_english_readme_is_english(self):
        text = EN.read_text()
        # A handful of words that only appear in the Indonesian text.
        for word in ("Buka tayangan", "Menjalankan", "Pengujian", "Batasan"):
            self.assertNotIn(word, text, f"leftover Indonesian heading: {word}")


if __name__ == "__main__":
    unittest.main()
