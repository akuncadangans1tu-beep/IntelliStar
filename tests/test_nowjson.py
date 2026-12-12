"""`/api/now.json` — one small record for overlays, and the overlay mode itself.

The endpoint exists so a Stream Deck, an OBS text source or a second screen can
show the same numbers the broadcast is airing, without re-implementing the show.
"Same numbers" is the whole point, so the tables are checked against the ones
the front-end prints.

Overlay mode (`?bg=transparent&chrome=0`) is checked here too: it is a URL
contract, not a look, and a streamer only finds out it broke when they are live.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

from intellistar.nowjson import CONDITIONS, compass, condition, now_payload
from intellistar.webapp import Handler  # noqa: F401  (import time check)

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
I18N = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")
WEATHER = (WEB / "js" / "weather.js").read_text(encoding="utf-8")
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")
MARKUP = (WEB / "index.html").read_text(encoding="utf-8")
WEBAPP = (ROOT / "intellistar" / "webapp.py").read_text(encoding="utf-8")
OVERLAY_CSS = (WEB / "css" / "overlay.css").read_text(encoding="utf-8")

FORECAST = {
    "current": {
        "time": "2026-12-11T21:00",
        "temperature_2m": 27.4,
        "apparent_temperature": 31.2,
        "relative_humidity_2m": 84,
        "weather_code": 2,
        "is_day": 0,
        "cloud_cover": 40,
        "precipitation": 0.0,
        "wind_speed_10m": 8.0,
        "wind_direction_10m": 135,
        "wind_gusts_10m": 14.0,
        "pressure_msl": 1009.4,
    },
    "daily": {"temperature_2m_max": [31.0, 30.0], "temperature_2m_min": [24.0, 23.0]},
}


class TableTest(unittest.TestCase):
    def test_the_labels_are_the_ones_the_show_prints(self):
        start_id = I18N.index("  id: {")
        start_en = I18N.index("  en: {")
        end_en = I18N.index("\n};", start_en)
        id_labels = dict(re.findall(r"'wx\.(\d+)':\s*'([^']*)'", I18N[start_id:start_en]))
        en_labels = dict(re.findall(r"'wx\.(\d+)':\s*'([^']*)'", I18N[start_en:end_en]))
        for code, label_id in id_labels.items():
            self.assertIn(int(code), CONDITIONS, f"wx.{code} is missing from now.json")
            self.assertEqual(CONDITIONS[int(code)][0], label_id, f"id label for wx.{code}")
            self.assertEqual(CONDITIONS[int(code)][1], en_labels[code], f"en label for wx.{code}")

    def test_the_icons_are_the_ones_the_show_draws(self):
        start = WEATHER.index("const ICONS = {")
        block = WEATHER[start : WEATHER.index("};", start)]
        icons = {
            int(code): (day, night)
            for code, day, night in re.findall(r"(\d+): \['([a-z_]+)', '([a-z_]+)'\]", block)
        }
        for code, (day, night) in icons.items():
            self.assertIn(code, CONDITIONS)
            self.assertEqual((CONDITIONS[code][2], CONDITIONS[code][3]), (day, night))

    def test_the_generator_is_in_the_repo(self):
        self.assertTrue((ROOT / "tools" / "gen_nowjson.py").exists())

    def test_an_unknown_code_says_so_instead_of_crashing(self):
        self.assertEqual(condition(999)[0], "Tidak diketahui")
        self.assertEqual(condition(None, "en")[0], "Unknown")

    def test_wind_direction_becomes_a_compass_point(self):
        self.assertEqual(compass(0), "N")
        self.assertEqual(compass(90), "E")
        self.assertEqual(compass(135), "SE")
        self.assertEqual(compass(348), "NNW")
        self.assertEqual(compass(None), "")


class PayloadTest(unittest.TestCase):
    def payload(self, **kwargs):
        return now_payload(FORECAST, place={"name": "Palembang"}, updated=1, **kwargs)

    def test_both_units_are_always_present(self):
        data = self.payload()
        self.assertEqual(data["temperature"], {"c": 27.4, "f": 81.3})
        self.assertEqual(data["pressure"]["hpa"], 1009.4)
        self.assertAlmostEqual(data["pressure"]["inhg"], 29.81, places=2)
        self.assertEqual(data["wind"]["kmh"], 8.0)
        self.assertAlmostEqual(data["wind"]["mph"], 5.0, places=1)

    def test_a_night_reading_gets_the_night_icon(self):
        data = self.payload()
        self.assertFalse(data["is_day"])
        self.assertEqual(data["condition"]["icon"], "nt_partlycloudy")
        self.assertEqual(data["condition"]["label"], "Berawan Sebagian")
        self.assertEqual(data["condition"]["label_other"], "Partly Cloudy")

    def test_english_swaps_the_labels(self):
        data = self.payload(lang="en")
        self.assertEqual(data["condition"]["label"], "Partly Cloudy")
        self.assertEqual(data["condition"]["label_other"], "Berawan Sebagian")
        self.assertEqual(data["lang"], "en")

    def test_today_comes_from_the_first_daily_entry(self):
        data = self.payload()
        self.assertEqual(data["today"], {"high": {"c": 31.0, "f": 87.8}, "low": {"c": 24.0, "f": 75.2}})

    def test_a_missing_reading_is_null_not_zero(self):
        data = now_payload({"current": {"weather_code": 0}})
        self.assertIsNone(data["temperature"])
        self.assertIsNone(data["humidity"])
        self.assertIsNone(data["wind"]["kmh"])
        self.assertIsNone(data["today"]["high"])
        self.assertEqual(data["condition"]["label"], "Cerah")

    def test_an_empty_payload_is_still_well_formed(self):
        data = now_payload({})
        self.assertTrue(data["ok"])
        self.assertEqual(data["source"], "open-meteo")
        self.assertIsNone(data["condition"]["code"])


class RouteTest(unittest.TestCase):
    def test_the_endpoint_is_routed_before_the_generic_handlers(self):
        self.assertIn('path == "/api/now.json"', WEBAPP)
        self.assertIn("from .nowjson import now_payload", WEBAPP)
        # A bad request must explain itself, like the other endpoints do.
        route = WEBAPP[WEBAPP.index('path == "/api/now.json"') :]
        route = route[: route.index('path == "/api/geocode"')]
        self.assertIn("HTTPStatus.BAD_REQUEST", route)
        self.assertIn("HTTPStatus.BAD_GATEWAY", route)
        self.assertIn("now_payload(", route)

    def test_the_docs_url_is_served(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("/api/now.json", readme)
        self.assertIn("bg=transparent", readme)


class OverlayModeTest(unittest.TestCase):
    def test_the_sheet_is_linked_and_versioned(self):
        self.assertIn("css/overlay.css?v=", MARKUP)

    def test_the_url_switches_the_mode_on(self):
        self.assertIn("params.get('bg') === 'transparent'", APP)
        self.assertIn("params.get('chrome') === '0'", APP)
        self.assertIn("params.get('overlay') === '1'", APP)
        self.assertIn("document.body.classList.add('overlay-bg')", APP)
        self.assertIn("document.body.classList.add('overlay-chrome-off')", APP)

    def test_nothing_is_painted_behind_the_frame(self):
        self.assertIn("body.overlay-bg #background-image", OVERLAY_CSS)
        self.assertRegex(OVERLAY_CSS, r"body\.overlay-bg \{[^}]*background: transparent !important;")

    def test_an_overlay_has_no_controls_to_stumble_over(self):
        for selector in ("#setup", ".studio-bar", "#record-btn", "#record-panel"):
            self.assertIn(f"body.overlay-chrome-off {selector}", OVERLAY_CSS)

    def test_it_starts_itself_because_there_is_no_one_to_click(self):
        self.assertIn("params.get('start') === '1' || chromeOff", APP)


if __name__ == "__main__":
    unittest.main()
