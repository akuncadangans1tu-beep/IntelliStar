"""The hourly product: Open-Meteo's hourly series, on air.

The emulator fetched the whole hourly series for every location and then used
exactly one entry from it — the hour nearest "now". This is the rest of the
series, shown as the strip the reference package airs.
"""

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
MARKUP = (WEB / "index.html").read_text(encoding="utf-8")
CSS = (WEB / "css" / "hourly.css").read_text(encoding="utf-8")
FLAVORS = (WEB / "js" / "flavors.js").read_text(encoding="utf-8")
WEATHER = (WEB / "js" / "weather.js").read_text(encoding="utf-8")
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")
I18N = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")
API = (WEB / "js" / "api.js").read_text(encoding="utf-8")


class HourlyMarkupTest(unittest.TestCase):
    def test_the_page_exists_with_a_title_and_a_strip(self):
        self.assertIn('id="hourly-page"', MARKUP)
        self.assertIn('id="hourly-strip"', MARKUP)
        page = MARKUP[MARKUP.index('id="hourly-page"'):]
        page = page[: page.index("radar-page")]
        self.assertIn('data-i18n="page.hourly"', page)

    def test_the_stylesheet_is_loaded(self):
        self.assertRegex(MARKUP, r'href="css/hourly\.css\?v=[\d.]+"')

    def test_the_page_is_inside_the_product_frame(self):
        # Pages slide inside #content-frame; one left outside is never scaled and
        # never airs.
        frame = MARKUP[MARKUP.index('id="content-frame"'):]
        self.assertIn('id="hourly-page"', frame)


class HourlyStripTest(unittest.TestCase):
    def test_cells_share_the_width_instead_of_being_fixed(self):
        # Fixed widths are what pushed columns off other pages in this project.
        self.assertIn("display: flex;", CSS)
        self.assertIn("flex: 1 1 0;", CSS)
        self.assertNotRegex(CSS, r"\.hourly-cell\s*\{[^}]*width:\s*\d+px")

    def test_a_label_can_never_spill_into_its_neighbour(self):
        cell = CSS[CSS.index(".hourly-cell {"):]
        cell = cell[: cell.index("}")]
        self.assertIn("overflow: hidden;", cell)
        self.assertIn("white-space: nowrap;", CSS)

    def test_the_rain_column_uses_the_height_of_the_box(self):
        # A horizontal bar left the middle of the product empty.
        self.assertRegex(CSS, r"\.hourly-pop-bar\s*\{[^}]*width:\s*16px")
        self.assertIn("align-items: flex-end;", CSS[CSS.index(".hourly-pop-bar {"):][:200])


class HourlyWiringTest(unittest.TestCase):
    def test_the_segment_is_in_the_playlists(self):
        self.assertIn("page: 'hourly-page'", FLAVORS)
        self.assertIn("label: 'timeline.hourly'", FLAVORS)
        for flavor in ("'today', 'hourly'", "'tonight', 'hourly'"):
            self.assertIn(flavor, FLAVORS)

    def test_the_model_is_built_from_the_series(self):
        self.assertIn("export function buildHourly", WEATHER)
        self.assertIn("hourly: buildHourly(raw,", WEATHER)

    def test_day_and_night_icons_are_requested(self):
        # Without is_day every hour after dark still got a sun.
        hourly = API[API.index("  hourly: ["):]
        hourly = hourly[: hourly.index("],")]
        self.assertIn("'is_day',", hourly)

    def test_the_renderer_fills_the_strip(self):
        self.assertIn("renderHourly(vm);", APP)
        self.assertIn("function renderHourly(vm)", APP)
        self.assertIn("hourly-pop-fill", APP)
        self.assertIn("fill.style.height", APP)

    def test_the_strings_exist_in_both_languages(self):
        for key in ("page.hourly", "timeline.hourly", "hourly.unavailable"):
            self.assertGreaterEqual(I18N.count(f"'{key}'"), 2, key)


if __name__ == "__main__":
    unittest.main()
