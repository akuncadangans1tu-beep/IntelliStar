"""The narration menu the user actually sees.

A dropdown once read `tts.enUS` because the built-in voices carry dictionary
keys instead of names, and a static host offered four voices because the full
list only came from `GET /api/tts/voices`. Both are checked here.
"""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

from intellistar.tts import VOICES

ROOT = Path(__file__).resolve().parent.parent
VOICES_JS = ROOT / "web" / "js" / "voices.js"
TTS_JS = ROOT / "web" / "js" / "tts.js"
APP_JS = ROOT / "web" / "js" / "app.js"


def bundled() -> list[dict]:
    """Read the entries of the generated ES module."""
    text = VOICES_JS.read_text(encoding="utf-8")
    body = text.split("export const STATIC_VOICES = [", 1)[1]
    return [json.loads(line.strip().rstrip(",")) for line in body.splitlines() if line.strip().startswith("{")]


class BundledCatalogueTest(unittest.TestCase):
    def test_the_browser_has_the_same_voices_as_the_server(self):
        expected = [
            {
                "id": voice.id,
                "label": voice.label,
                "locale": voice.locale,
                "language": voice.language,
                "gender": voice.gender,
                "provider": voice.provider,
                "group": voice.group,
            }
            for voice in VOICES
        ]
        self.assertEqual(bundled(), expected, "run `python3 tools/voices_js.py`")

    def test_the_file_is_current(self):
        import subprocess
        import sys

        result = subprocess.run(
            [sys.executable, str(ROOT / "tools" / "voices_js.py"), "--check"],
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_a_static_host_is_not_left_with_a_handful_of_voices(self):
        entries = bundled()
        self.assertGreaterEqual(len(entries), 40, "the setup screen must not shrink on GitHub Pages")
        ids = [entry["id"] for entry in entries]
        self.assertEqual(len(ids), len(set(ids)), "ids are unique")
        self.assertIn("id-ID-GadisNeural", ids)
        self.assertIn("en-US", ids, "the old id still resolves")
        for entry in entries:
            self.assertTrue(entry["label"], f"{entry['id']} has a name")

    def test_no_voice_shows_a_dictionary_key(self):
        for entry in bundled():
            self.assertFalse(entry["label"].startswith("tts."), f"{entry['id']} would print a key")


class LabelResolutionTest(unittest.TestCase):
    """`voiceLabel` translates keys and passes real names through."""

    @classmethod
    def setUpClass(cls):
        cls.source = TTS_JS.read_text(encoding="utf-8")

    def test_the_helper_translates_keys_and_passes_names_through(self):
        body = self.source.split("export function voiceLabel(", 1)[1].split("\n}", 1)[0]
        self.assertIn("startsWith('tts.')", body, "keys are detected by prefix")
        self.assertIn("t(lang, raw)", body, "keys go through the dictionary")
        self.assertIn("text === raw ? id : text", body, "a missing key falls back to the id, never the key")

    def test_the_menu_uses_the_helper_for_every_option(self):
        app = APP_JS.read_text(encoding="utf-8")
        self.assertIn("option.textContent = voiceLabel(voice, state.lang);", app)
        self.assertNotIn("option.textContent = voice.label", app, "raw labels printed the key")
        self.assertIn("t(state.lang, 'tts.off')", app, "'off' follows the interface language")
        self.assertNotIn("t('id', 'tts.off')", app)

    def test_the_setup_select_still_lists_the_static_options(self):
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        self.assertRegex(html, r'<option value="en-US" data-i18n="tts\.enUS">')


if __name__ == "__main__":
    unittest.main()
