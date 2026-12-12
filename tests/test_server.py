"""Integration tests for the HTTP server (static + API)."""

from __future__ import annotations

import json
import threading
import unittest
import urllib.error
import urllib.request

from intellistar.upstream import FetchResult, UpstreamError, ValidationError
from intellistar.webapp import build_server


class FakeTts:
    """Stand-in for TtsService."""

    _OK = {
        "james", "paul", "julie", "kate",
        "id-ID-GadisNeural", "id-ID-ArdiNeural", "en-US-GuyNeural", "id", "en-US",
    }

    def __init__(self) -> None:
        self.calls: list[tuple] = []

    def catalog(self):
        return {
            "voices": [
                {"id": "id-ID-GadisNeural", "label": "Gadis", "locale": "id-ID",
                 "language": "id", "gender": "female", "provider": "edge", "group": "id"},
                {"id": "james", "label": "[VT] James", "locale": "en-US",
                 "language": "en", "gender": "male", "provider": "eas", "group": "en"},
            ],
            "providers": {"edge": "neural"},
        }

    def synthesize(self, text, voice="james"):
        self.calls.append((text, voice))
        if not str(text).strip():
            raise ValidationError("text is required")
        if voice not in self._OK:
            raise ValidationError("unsupported voice")
        if str(text) == "offline":
            raise UpstreamError("tts unreachable")
        return b"RIFF-fake-tts", "audio/wav"


class FakeUpstream:
    """Minimal stand-in for OpenMeteoClient."""

    def __init__(self) -> None:
        self.calls: list[tuple] = []
        self.fail_ip = False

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

    def global_alerts(self, lat, lon, radius_km=750.0):
        self.calls.append(("global_alerts", lat, lon))
        return [
            {
                "id": "gdacs-1",
                "event": "Orange alert for Tropical Cyclone SENDU",
                "eventType": "TC",
                "severity": "Severe",
                "source": "GDACS",
                "sameCodes": [],
            }
        ]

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

    def ip_location(self, lang="id", client_ip=None):
        self.calls.append(("ip_location", lang, client_ip))
        if self.fail_ip:
            raise UpstreamError("every provider failed")
        return {
            "id": "net--2.98-104.77",
            "name": "Palembang",
            "region": "Sumatera Selatan",
            "country": "Indonesia",
            "countryCode": "ID",
            "lat": -2.9803,
            "lon": 104.7701,
            "timezone": "Asia/Jakarta",
            "population": 0,
            "approximate": True,
            "source": "ipapi",
        }

    def reverse_location(self, lat, lon, lang="id"):
        self.calls.append(("reverse_location", lat, lon, lang))
        if str(lat) == "999":
            raise UpstreamError("no reverse geocoder answered")
        return {
            "id": "rev--2.990-104.750",
            "name": "Palembang",
            "region": "Sumatera Selatan",
            "country": "Indonesia",
            "countryCode": "ID",
            "lat": lat,
            "lon": lon,
            "timezone": "",
            "population": 0,
            "source": "bigdatacloud",
        }


class ServerTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fake = FakeUpstream()
        cls.tts = FakeTts()
        cls.server = build_server(
            host="127.0.0.1", port=0, upstream=cls.fake, tts=cls.tts, quiet=True
        )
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
        # NWS is empty here; the worldwide GDACS source still contributes.
        self.assertEqual([(a["source"], a["severity"]) for a in payload["alerts"]], [("GDACS", "Severe")])

    def test_alerts_without_gdacs_support(self):
        """An upstream that only knows NWS must still answer."""
        upstream = FakeUpstream()
        upstream.global_alerts = None
        server = build_server(host="127.0.0.1", port=0, upstream=upstream, tts=FakeTts(), quiet=True)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_address[1]}/api/alerts?lat=-2.99&lon=104.75"
            with urllib.request.urlopen(url, timeout=5) as response:
                payload = json.loads(response.read().decode("utf-8"))
        finally:
            server.shutdown()
            server.server_close()
        self.assertEqual(payload, {"alerts": []})

    def test_ip_locate_is_same_origin_and_proxied(self):
        status, payload = self.get_json("/api/iplocate?lang=id")
        self.assertEqual(status, 200)
        self.assertEqual(payload["name"], "Palembang")
        self.assertTrue(payload["approximate"])
        self.assertEqual(payload["source"], "ipapi")
        # The visitor's address is passed through, so a hosted deployment does
        # not answer with the server's own location.
        self.assertIn(("ip_location", "id", "127.0.0.1"), self.fake.calls)

    def test_ip_locate_failure_is_reported_not_guessed(self):
        # The page must be able to tell "no answer" from "somewhere else", so a
        # failure is a 502 and never a made-up place.
        self.fake.fail_ip = True
        try:
            with self.assertRaises(urllib.error.HTTPError) as context:
                urllib.request.urlopen(self.url("/api/iplocate?lang=id"), timeout=5)
        finally:
            self.fake.fail_ip = False
        self.assertEqual(context.exception.code, 502)
        payload = json.loads(context.exception.read().decode("utf-8"))
        self.assertEqual(payload["error"], "ip_lookup_unavailable")

    def test_reverse_endpoint(self):
        status, payload = self.get_json("/api/reverse?lat=-2.99&lon=104.75&lang=id")
        self.assertEqual(status, 200)
        self.assertEqual(payload["name"], "Palembang")
        self.assertIn(("reverse_location", -2.99, 104.75, "id"), self.fake.calls)

    def test_reverse_endpoint_validates_coordinates(self):
        for path in ("/api/reverse?lat=abc&lon=1", "/api/reverse?lat=&lon=", "/api/reverse?lat=99&lon=0"):
            with self.assertRaises(urllib.error.HTTPError) as context:
                urllib.request.urlopen(self.url(path), timeout=5)
            self.assertEqual(context.exception.code, 400, path)

    def test_unknown_api(self):
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(self.url("/api/nope"), timeout=5)
        self.assertEqual(context.exception.code, 404)


    def post_tts(self, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            self.url("/api/tts"),
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, response.headers.get("Content-Type"), response.read()
        except urllib.error.HTTPError as exc:
            return exc.code, exc.headers.get("Content-Type"), exc.read()

    def test_tts_endpoint_returns_audio(self):
        status, content_type, body = self.post_tts({"text": "Partly cloudy today.", "voice": "james"})
        self.assertEqual(status, 200)
        self.assertTrue(content_type.startswith("audio/"))
        self.assertEqual(body, b"RIFF-fake-tts")
        self.assertEqual(self.tts.calls[-1], ("Partly cloudy today.", "james"))

    def test_tts_endpoint_validates_and_reports_failures(self):
        status, _, body = self.post_tts({"text": "   ", "voice": "james"})
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(body)["error"], "bad_request")

        status, _, body = self.post_tts({"text": "Sunny.", "voice": "unknown"})
        self.assertEqual(status, 400)

        status, _, body = self.post_tts({"text": "offline", "voice": "james"})
        self.assertEqual(status, 502)
        self.assertEqual(json.loads(body)["error"], "tts_unavailable")

    def test_tts_voices_lists_the_catalogue(self):
        request = urllib.request.Request(self.url("/api/tts/voices"))
        with urllib.request.urlopen(request, timeout=5) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers.get("Cache-Control"), "no-store")
            payload = json.loads(response.read())
        self.assertEqual(len(payload["voices"]), 2)
        self.assertEqual(payload["voices"][0]["provider"], "edge")
        self.assertIn("edge", payload["providers"])

    def test_tts_endpoint_accepts_a_neural_voice(self):
        status, content_type, body = self.post_tts({"text": "Halo.", "voice": "id-ID-GadisNeural"})
        self.assertEqual(status, 200)
        self.assertTrue(content_type.startswith("audio/"))
        self.assertEqual(body, b"RIFF-fake-tts")
        self.assertEqual(self.tts.calls[-1], ("Halo.", "id-ID-GadisNeural"))

    def test_options_allows_post(self):
        request = urllib.request.Request(self.url("/api/tts"), method="OPTIONS")
        with urllib.request.urlopen(request, timeout=5) as response:
            self.assertEqual(response.status, 204)
            self.assertIn("POST", response.headers.get("Access-Control-Allow-Methods", ""))


if __name__ == "__main__":
    unittest.main()
