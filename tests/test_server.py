"""Integration tests for the HTTP server (static + API)."""

from __future__ import annotations

import json
import threading
import unittest
import urllib.error
import urllib.request

from intellistar.upstream import FetchResult, UpstreamError, ValidationError
from intellistar.webapp import build_server


class FakeUpstream:
    """Minimal stand-in for OpenMeteoClient."""

    def __init__(self) -> None:
        self.calls: list[tuple] = []

    def forecast(self, lat, lon):
        self.calls.append(("forecast", lat, lon))
        if lat in (None, ""):
            raise ValidationError("lat and lon must be numbers")
        if str(lat) == "999":
            raise UpstreamError("upstream unreachable")
        return FetchResult(
            {
                "latitude": float(lat),
                "longitude": float(lon),
                "timezone": "Asia/Jakarta",
                "utc_offset_seconds": 25200,
                "current": {"time": "2026-12-11T14:00", "temperature_2m": 31.2, "weather_code": 2},
                "hourly": {"time": ["2026-12-11T14:00"], "temperature_2m": [31.2]},
                "daily": {"time": ["2026-12-11"], "weather_code": [2]},
            }
        )

    def geocode(self, query, lang="id"):
        self.calls.append(("geocode", query, lang))
        if query == "":
            raise ValidationError("query must contain at least two characters")
        return [
            {
                "id": "om-1",
                "name": "Palembang",
                "region": "Sumatera Selatan",
                "country": "Indonesia",
                "countryCode": "ID",
                "lat": -2.99,
                "lon": 104.75,
                "timezone": "Asia/Jakarta",
                "population": 1700000,
            }
        ]

    def alerts(self, lat, lon):
        self.calls.append(("alerts", lat, lon))
        return []


class ServerTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fake = FakeUpstream()
        cls.server = build_server(host="127.0.0.1", port=0, upstream=cls.fake, quiet=True)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def url(self, path: str) -> str:
        return f"http://127.0.0.1:{self.port}{path}"

    def get_json(self, path: str):
        with urllib.request.urlopen(self.url(path), timeout=5) as response:
            return response.status, json.loads(response.read().decode("utf-8"))

    # ------------------------------------------------------------------

    def test_index_is_served(self):
        with urllib.request.urlopen(self.url("/"), timeout=5) as response:
            body = response.read().decode("utf-8")
            self.assertEqual(response.status, 200)
            self.assertIn("text/html", response.headers["Content-Type"])
            self.assertIn("IntelliStar", body)
            self.assertIn("js/app.js", body)

    def test_javascript_content_type(self):
        with urllib.request.urlopen(self.url("/js/app.js"), timeout=5) as response:
            self.assertEqual(response.status, 200)
            self.assertIn("javascript", response.headers["Content-Type"])
            self.assertIn("Cache-Control", response.headers)

    def test_assets_are_served(self):
        with urllib.request.urlopen(self.url("/assets/icons/conditions/clear.svg"), timeout=5) as response:
            self.assertEqual(response.status, 200)
            self.assertIn("svg", response.headers["Content-Type"])

    def test_missing_file(self):
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(self.url("/nope.js"), timeout=5)
        self.assertEqual(context.exception.code, 404)

    def test_path_traversal_is_blocked(self):
        for path in ("/%2e%2e/server.py", "/assets/%2e%2e/%2e%2e/server.py", "/../server.py"):
            with self.assertRaises(urllib.error.HTTPError) as context:
                urllib.request.urlopen(self.url(path), timeout=5)
            self.assertEqual(context.exception.code, 404, path)

    def test_health(self):
        status, payload = self.get_json("/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["weather"], "open-meteo")

    def test_forecast(self):
        status, payload = self.get_json("/api/forecast?lat=-2.99&lon=104.75")
        self.assertEqual(status, 200)
        self.assertEqual(payload["current"]["temperature_2m"], 31.2)
        self.assertEqual(payload["timezone"], "Asia/Jakarta")

    def test_forecast_validation_error(self):
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(self.url("/api/forecast?lat=&lon=104"), timeout=5)
        self.assertEqual(context.exception.code, 400)
        payload = json.loads(context.exception.read().decode("utf-8"))
        self.assertIn("error", payload)

    def test_forecast_upstream_failure_reports_demo(self):
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(self.url("/api/forecast?lat=999&lon=0"), timeout=5)
        self.assertEqual(context.exception.code, 502)
        payload = json.loads(context.exception.read().decode("utf-8"))
        self.assertTrue(payload["demo"])

    def test_geocode(self):
        status, payload = self.get_json("/api/geocode?q=Palembang&lang=id")
        self.assertEqual(status, 200)
        self.assertEqual(payload["results"][0]["name"], "Palembang")

    def test_geocode_validation(self):
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(self.url("/api/geocode?q=&lang=id"), timeout=5)
        self.assertEqual(context.exception.code, 400)

    def test_alerts(self):
        status, payload = self.get_json("/api/alerts?lat=-2.99&lon=104.75")
        self.assertEqual(status, 200)
        self.assertEqual(payload, {"alerts": []})

    def test_unknown_api(self):
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(self.url("/api/nope"), timeout=5)
        self.assertEqual(context.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
