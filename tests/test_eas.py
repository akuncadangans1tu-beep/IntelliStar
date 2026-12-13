"""The EAS attention signal: announced in the UI, generated in the browser.

A generated two-tone signal (853 + 960 Hz, one second on, one second off) opens
a real warning. Three rules keep it from becoming noise: it is a switch, it
never plays over the loudly labelled sample bulletin, and it sounds once per
broadcast.
"""

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
EAS = (WEB / "js" / "eas.js").read_text(encoding="utf-8")
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")
MARKUP = (WEB / "index.html").read_text(encoding="utf-8")
I18N = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")


class SignalTest(unittest.TestCase):
    def test_it_is_the_real_pair_of_tones(self):
        self.assertIn("export const ATTENTION_HZ = [853, 960];", EAS)

    def test_it_is_generated_not_shipped(self):
        # No audio file: the signal is two oscillators, so nothing to download
        # and nothing to fall out of tune.
        self.assertIn("createOscillator()", EAS)
        self.assertIn("osc.frequency.value = hz;", EAS)
        self.assertNotRegex(EAS, r"\.mp3|\.wav|\.ogg")

    def test_bursts_are_scheduled_one_per_second(self):
        self.assertIn("export function burstSchedule(", EAS)
        self.assertIn("export function signalDuration(", EAS)
        self.assertIn("export const BURST_MS = 1000;", EAS)

    def test_a_device_without_audio_is_not_an_error(self):
        self.assertIn("return Promise.resolve(false);", EAS)
        self.assertIn("get supported()", EAS)


class RulesTest(unittest.TestCase):
    def test_the_switch_exists_and_is_on_by_default(self):
        self.assertIn('id="eas-tone-toggle"', MARKUP)
        self.assertIn('id="eas-tone-toggle" checked', MARKUP)
        self.assertIn("easTone: true,", APP)
        self.assertIn("$('eas-tone-toggle').checked = state.easTone !== false;", APP)

    def test_the_choice_survives_a_reload(self):
        self.assertIn("easTone: state.easTone,", APP)
        self.assertIn("state.easTone = event.target.checked;", APP)

    def test_the_sample_bulletin_sounds_it_too(self):
        # The sample exists to show exactly what a real warning does. Muting it
        # meant the only warning anyone could preview had no tone at all, which
        # is indistinguishable from a broken tone.
        guard = APP[APP.index("function playAttentionSignal()"):]
        guard = guard[: guard.index("\n}")]
        self.assertNotIn("alert.sample", guard)
        self.assertIn("if (!alerts.length) return;", guard)

    def test_the_audio_context_is_opened_by_the_start_click(self):
        # A context created while an alert is on air can be suspended, and a
        # suspended context has a stopped clock: the signal is scheduled and
        # never heard, with no error to report.
        handler = APP[APP.index("$('start-btn').addEventListener('click'"):]
        self.assertIn("attention.unlock()", handler[:400])
        self.assertIn("if (attention.blocked) {", APP)
        self.assertIn("'eas.blocked'", APP)

    def test_once_per_broadcast(self):
        self.assertIn("attentionPlayed = false;", APP)
        self.assertIn("attentionPlayed = true;", APP)
        guard = APP[APP.index("function playAttentionSignal()"):]
        guard = guard[: guard.index("\n}")]
        self.assertIn("attentionPlayed", guard)

    def test_it_hangs_off_the_alert_pages_only(self):
        self.assertIn("showAlertBanner();\n      playAttentionSignal();", APP)

    def test_switching_it_off_silences_it(self):
        self.assertIn("if (!state.easTone) attention.stop();", APP)

    def test_both_languages_have_the_label_and_hint(self):
        for key in ("setup.easTone", "setup.easToneHint"):
            self.assertGreaterEqual(I18N.count(f"'{key}'"), 2, key)


if __name__ == "__main__":
    unittest.main()
