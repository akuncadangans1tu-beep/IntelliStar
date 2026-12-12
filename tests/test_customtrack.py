"""The custom background track: markup, storage rules and the promise of privacy.

The feature answers a plain request — put an audio file on the landing page and
hear it during the broadcast — and carries one promise that has to stay true:
the file never leaves the device. These tests hold both ends.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
INDEX = (WEB / "index.html").read_text(encoding="utf-8")
I18N = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")
CUSTOM = (WEB / "js" / "customtrack.js").read_text(encoding="utf-8")
STORE = (WEB / "js" / "trackstore.js").read_text(encoding="utf-8")
MUSIC = (WEB / "js" / "music.js").read_text(encoding="utf-8")
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")
CSS = (WEB / "css" / "setup.css").read_text(encoding="utf-8")


def _strings() -> dict[str, dict[str, str]]:
    """Split the i18n table into {lang: {key: value}} without running JS."""
    tables: dict[str, dict[str, str]] = {}
    for lang in ("id", "en"):
        start = I18N.index(f"  {lang}: {{")
        end = I18N.index("\n  },", start)
        block = I18N[start:end]
        table: dict[str, str] = {}
        for match in re.finditer(r"'([\w.]+)':\s*\n?\s*'((?:[^'\\]|\\.)*)'", block):
            table[match.group(1)] = match.group(2)
        tables[lang] = table
    return tables


class MarkupTest(unittest.TestCase):
    def test_the_drop_zone_is_a_button_with_a_file_input(self):
        start = INDEX.index('<button type="button" class="track-drop"')
        end = INDEX.index('id="track-status"', start) + 200
        block = INDEX[start:end]
        # A <button> is reachable by keyboard and announced as a control; a
        # styled <div> is not.
        self.assertIn('id="track-drop"', block)
        self.assertIn('type="file"', block)
        self.assertIn('accept="audio/*', block)
        self.assertIn('id="track-clear"', block)

    def test_the_result_is_announced(self):
        self.assertIn('role="status"', INDEX)
        self.assertIn('aria-live="polite"', INDEX)

    def test_it_sits_with_the_other_audio_options(self):
        legend = INDEX.index('data-i18n="setup.audio"')
        music = INDEX.index('id="music-toggle"')
        drop = INDEX.index('id="track-drop"')
        self.assertLess(legend, music)
        self.assertLess(music, drop)


class PrivacyTest(unittest.TestCase):
    def test_the_file_is_never_uploaded(self):
        # No fetch, no XHR, no form: a local file stays local.
        for source, name in ((CUSTOM, "customtrack.js"), (STORE, "trackstore.js")):
            self.assertNotRegex(source, r"\bfetch\(", name)
            self.assertNotIn("XMLHttpRequest", source, name)

    def test_it_is_kept_locally_so_the_next_broadcast_has_it(self):
        self.assertIn("indexedDB.open", STORE)
        self.assertIn("put(record, KEY)", STORE)
        self.assertIn("customTrack.restore()", APP)

    def test_a_blob_url_is_revoked_when_replaced_or_cleared(self):
        # Otherwise the old file's memory is held until the tab closes.
        self.assertGreaterEqual(CUSTOM.count("URL.revokeObjectURL"), 2)


class PlaybackTest(unittest.TestCase):
    def test_the_track_replaces_the_generated_bars(self):
        self.assertIn("setTrack(url)", MUSIC)
        self.assertRegex(MUSIC, r"get level\(\) \{\s*return this\.trackUrl \? TRACK_LEVEL : SYNTH_LEVEL;")

    def test_narration_ducking_applies_to_the_file(self):
        start = MUSIC.index("  duck(on) {")
        self.assertIn("applyLevel(on)", MUSIC[start:start + 200])
        self.assertIn("createMediaElementSource", MUSIC)

    def test_the_engine_is_pointed_at_the_choice(self):
        self.assertIn("this.music.setTrack(this.url)", CUSTOM)
        self.assertIn("this.music.setTrack(null)", CUSTOM)

    def test_switching_to_a_file_stops_the_generated_bars(self):
        # Reported: "even with custom audio in, the built-in music still plays".
        # The bars are scheduled by an interval; starting the file without
        # stopping it played both at once.
        set_track = MUSIC[MUSIC.index("  setTrack(url) {"):]
        self.assertIn("this.stopSynth();", set_track[:1200])
        self.assertIn("stopSynth() {", MUSIC)
        start = MUSIC[MUSIC.index("  start() {"):]
        self.assertIn("this.stopSynth();", start[:400])
        self.assertIn("playTrack()", MUSIC)

    def test_the_built_in_jingle_is_skipped_for_a_real_track(self):
        # The jingle is our music too; playing it over the listener's file is the
        # same complaint in miniature.
        self.assertIn("if (!customTrack.active) music.jingle();", APP)
        self.assertIn("get active()", CUSTOM)

    def test_a_blocked_autoplay_is_explained(self):
        self.assertIn("this.onBlocked", MUSIC)
        self.assertIn("armPlaybackRetry", MUSIC)
        self.assertIn("music.onBlocked = () => toast", APP)
        tables = _strings()
        for lang, table in tables.items():
            self.assertIn("setup.trackTap", table, lang)


class StringsTest(unittest.TestCase):
    KEYS = {
        "setup.trackTitle", "setup.trackHint", "setup.trackDrop", "setup.trackClear",
        "setup.trackActive", "setup.trackCleared", "setup.trackEmpty",
        "setup.trackNotAudio", "setup.trackTooLarge", "setup.trackUnsupported",
        "setup.trackFailed", "setup.trackSessionOnly", "setup.trackTap",
    }

    def test_every_string_exists_in_both_languages(self):
        for lang, table in _strings().items():
            missing = self.KEYS - set(table)
            self.assertFalse(missing, f"{lang} is missing {sorted(missing)}")

    def test_the_english_side_is_really_english(self):
        tables = _strings()
        self.assertIn("Drop an audio file here", tables["en"]["setup.trackHint"])
        self.assertIn("Tarik berkas audio", tables["id"]["setup.trackHint"])

    def test_the_size_limit_is_named_in_the_message(self):
        for lang, table in _strings().items():
            self.assertIn("{limit}", table["setup.trackTooLarge"], lang)


class LayoutTest(unittest.TestCase):
    def test_the_drop_zone_has_visible_drag_and_busy_states(self):
        for selector in (".track-drop.is-over", ".track-drop.is-busy", ".track-current", ".track-status.is-error"):
            self.assertIn(selector, CSS)

    def test_the_message_stays_out_from_under_the_pinned_button(self):
        self.assertIn("const reserved = 220;", CUSTOM)
        self.assertIn("body.setup-open .toast", CSS)


if __name__ == "__main__":
    unittest.main()
