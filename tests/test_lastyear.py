"""`A year ago today`: the archive request, the endpoint, and the page.

The page is only worth having if it reports the *same date* last year and says
so when the archive cannot be reached. Both are checked here, with a stubbed
upstream so the test does not need the network.
"""

from __future__ import annotations

import unittest
from pathlib import Path
from unittest import mock

from intellistar.upstream import OpenMeteoClient, UpstreamError, ValidationError

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")
API = (WEB / "js" / "api.js").read_text(encoding="utf-8")
WEATHER = (WEB / "js" / "weather.js").read_text(encoding="utf-8")
MARKUP = (WEB / "index.html").read_text(encoding="utf-8")
I18N = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")
WEBAPP = (ROOT / "intellistar" / "webapp.py").read_text(encoding="utf-8")
CSS = (WEB / "css" / "lastyear.css").read_text(encoding="utf-8")

ARCHIVE_PAYLOAD = {
    "daily": {
        "time": ["2025-12-11"],
        "weather_code": [61],
        "temperature_2m_max": [28.4],
        "temperature_2m_min": [23.1],
        "precipitation_sum": [12.6],
    }
}


class ArchiveRequestTest(unittest.TestCase):
    def client(self):
        return OpenMeteoClient()

    def test_it_asks_for_exactly_one_day(self):
        url = self.client().archive_url(-2.9909, 104.7566, "2025-12-11")
        self.assertIn("archive-api.open-meteo.com", url)
        self.assertIn("start_date=2025-12-11", url)
        self.assertIn("end_date=2025-12-11", url)
        self.assertIn("timezone=auto", url)
        self.assertNotIn("hourly=", url)
        self.assertIn("latitude=-2.9909", url)

    def test_a_bad_date_is_refused_before_the_network(self):
        for value in ("December 11", "2025-12", "20251211", "", None):
            with self.assertRaises(ValidationError):
                self.client().archive(-2.99, 104.75, value)

    def test_bad_coordinates_are_refused(self):
        with self.assertRaises(ValidationError):
            self.client().archive("north", 104.75, "2025-12-11")

    def test_the_answer_is_cached_and_reports_its_source(self):
        client = self.client()
        with mock.patch.object(client, "_get_json", return_value=dict(ARCHIVE_PAYLOAD)) as fetch:
            first = client.archive(-2.99, 104.75, "2025-12-11")
            second = client.archive(-2.99, 104.75, "2025-12-11")
        self.assertEqual(fetch.call_count, 1, "a year-old day is fetched once")
        self.assertEqual(first.data["_source"], "open-meteo-archive")
        self.assertEqual(second.data["daily"]["time"], ["2025-12-11"])

    def test_a_payload_without_a_daily_section_is_an_error(self):
        client = self.client()
        with mock.patch.object(client, "_get_json", return_value={"hourly": {}}):
            with self.assertRaises(UpstreamError):
                client.archive(-2.99, 104.75, "2025-12-11")


class EndpointTest(unittest.TestCase):
    def route(self):
        start = WEBAPP.index('path == "/api/archive"')
        return WEBAPP[start : WEBAPP.index('path == "/api/now.json"', start)]

    def test_the_endpoint_is_routed(self):
        route = self.route()
        self.assertIn("self.upstream.archive(", route)
        self.assertIn("HTTPStatus.BAD_REQUEST", route)
        self.assertIn("HTTPStatus.BAD_GATEWAY", route)

    def test_the_browser_tries_the_archive_directly_then_through_the_server(self):
        self.assertIn("archive-api.open-meteo.com", API)
        self.assertIn("export async function fetchArchiveRaw", API)
        self.assertIn("/api/archive?", API)
        self.assertIn("if (!PROXY_ENABLED) return null;", API)


class PageTest(unittest.TestCase):
    def test_the_page_has_every_part_it_prints(self):
        for element in ("last-year-page", "last-year-date", "last-year-condition",
                        "last-year-icon", "last-year-high", "last-year-low", "last-year-precip"):
            self.assertIn(f'id="{element}"', MARKUP, element)
        self.assertIn("css/lastyear.css", MARKUP)

    def test_the_label_says_the_previous_year(self):
        self.assertIn("export function aYearAgo", WEATHER)
        self.assertIn("const year = date.getFullYear() - 1;", WEATHER)
        # 29 February borrows the last day of February instead of inventing one.
        self.assertIn("const lastDay = new Date(year, month + 1, 0).getDate();", WEATHER)

    def test_a_failure_never_becomes_a_zero(self):
        self.assertIn("if (!raw) return null;", APP)
        self.assertIn("last-year-empty", APP)
        self.assertIn("t(state.lang, 'lastYear.unavailable')", APP)

    def test_both_languages_name_the_page_and_its_readings(self):
        for key in ("page.lastYear", "lastYear.high", "lastYear.low",
                    "lastYear.precip", "lastYear.unavailable", "timeline.lastYear"):
            self.assertEqual(I18N.count(f"'{key}'"), 2, key)

    def test_the_card_cannot_spill_out_of_the_panel(self):
        self.assertIn("grid-template-columns: repeat(3, 1fr)", CSS)
        self.assertIn("overflow-wrap: anywhere", CSS)
        self.assertIn("box-sizing: border-box", CSS)


if __name__ == "__main__":
    unittest.main()
