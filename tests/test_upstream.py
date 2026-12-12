"""Unit tests for the upstream Open-Meteo client."""

from __future__ import annotations

import json
import unittest
import urllib.error

from intellistar.upstream import (
    EasTtsClient,
    haversine_km,
    parse_cap_alert,
    parse_gdacs_rss,
    point_in_polygon,
    geonames_feature_code,
    FetchResult,
    OpenMeteoClient,
    find_region,
    rank_places,
    region_place,
    TTLCache,
    UpstreamError,
    ValidationError,
    clean_tts_text,
    extract_tts_download_link,
    extract_tts_error,
    is_us_coordinate,
    validate_coordinates,
)


class FakeResponse:
    def __init__(self, payload: bytes) -> None:
        self.payload = payload

    def read(self) -> bytes:
        return self.payload

    def __enter__(self) -> "FakeResponse":
        return self

    def __exit__(self, *args) -> bool:
        return False


def json_response(data: dict) -> FakeResponse:
    return FakeResponse(json.dumps(data).encode("utf-8"))


class FakeOpener:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls: list[str] = []

    def __call__(self, request, timeout=None):
        self.calls.append(request.full_url)
        if not self.responses:
            raise AssertionError("unexpected extra upstream call")
        result = self.responses.pop(0)
        if isinstance(result, Exception):
            raise result
        if callable(result):
            return result()
        return result


FORECAST_PAYLOAD = {
    "latitude": -2.99,
    "longitude": 104.75,
    "timezone": "Asia/Jakarta",
    "utc_offset_seconds": 25200,
    "current": {"time": "2026-12-11T14:00", "temperature_2m": 31.2, "weather_code": 2},
    "hourly": {"time": ["2026-12-11T14:00", "2026-12-11T15:00"]},
    "daily": {"time": ["2026-12-11"]},
}

GEOCODE_PAYLOAD = {
    "results": [
        {
            "id": 1633,
            "name": "Palembang",
            "latitude": -2.91667,
            "longitude": 104.7458,
            "country": "Indonesia",
            "country_code": "ID",
            "admin1": "Sumatera Selatan",
            "population": 1700000,
            "timezone": "Asia/Jakarta",
        },
        {
            "id": 99,
            "name": "Palembang",
            "latitude": -3.0,
            "longitude": 104.0,
            "country": "Indonesia",
            "country_code": "ID",
            "population": 5000,
        },
    ]
}

ALERTS_PAYLOAD = {
    "features": [
        {
            "properties": {
                "event": "Flood Warning",
                "headline": "Flood Warning issued for the area",
                "description": "Heavy rainfall is expected.",
                "severity": "Severe",
                "areaDesc": "Test County",
                "expires": "2026-12-11T20:00:00-05:00",
                "senderName": "NWS Test",
            }
        }
    ]
}


class CoordinateTests(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(validate_coordinates("-2.99", "104.75"), (-2.99, 104.75))

    def test_out_of_range(self):
        with self.assertRaises(ValidationError):
            validate_coordinates(91, 0)
        with self.assertRaises(ValidationError):
            validate_coordinates(0, 181)

    def test_bad_strings(self):
        with self.assertRaises(ValidationError):
            validate_coordinates("north", "south")

    def test_us_bbox(self):
        self.assertTrue(is_us_coordinate(40.7, -74.0))
        self.assertFalse(is_us_coordinate(-2.99, 104.75))


class CacheTests(unittest.TestCase):
    def test_expiry(self):
        now = [100.0]
        cache = TTLCache(clock=lambda: now[0])
        cache.set("a", 1, ttl=10)
        self.assertEqual(cache.get("a"), 1)
        now[0] = 109.9
        self.assertEqual(cache.get("a"), 1)
        now[0] = 110.1
        self.assertIsNone(cache.get("a"))
        self.assertEqual(len(cache), 0)


class ForecastTests(unittest.TestCase):
    def test_fetch_and_cache(self):
        opener = FakeOpener([json_response(FORECAST_PAYLOAD)])
        client = OpenMeteoClient(opener=opener)
        first = client.forecast(-2.99, 104.75)
        self.assertIsInstance(first, FetchResult)
        self.assertFalse(first.cached)
        self.assertEqual(first.data["current"]["temperature_2m"], 31.2)
        self.assertEqual(len(opener.calls), 1)
        self.assertIn("forecast_days=8", opener.calls[0])
        self.assertIn("timezone=auto", opener.calls[0])
        self.assertIn("current=", opener.calls[0])

        second = client.forecast(-2.99, 104.75)
        self.assertTrue(second.cached)
        self.assertEqual(len(opener.calls), 1)

    def test_missing_sections(self):
        opener = FakeOpener([json_response({"latitude": 1})])
        client = OpenMeteoClient(opener=opener)
        with self.assertRaises(UpstreamError):
            client.forecast(1, 1)

    def test_network_error(self):
        opener = FakeOpener([urllib.error.URLError("boom")])
        client = OpenMeteoClient(opener=opener)
        with self.assertRaises(UpstreamError):
            client.forecast(1, 1)

    def test_invalid_json(self):
        opener = FakeOpener([FakeResponse(b"<html>nope</html>")])
        client = OpenMeteoClient(opener=opener)
        with self.assertRaises(UpstreamError):
            client.forecast(1, 1)


class GeocodeTests(unittest.TestCase):
    def test_normalization_and_sorting(self):
        opener = FakeOpener([json_response(GEOCODE_PAYLOAD)])
        client = OpenMeteoClient(opener=opener)
        results = client.geocode("Palembang", "id")
        self.assertEqual(len(results), 2)
        self.assertEqual(results[0]["name"], "Palembang")
        self.assertEqual(results[0]["region"], "Sumatera Selatan")
        self.assertEqual(results[0]["countryCode"], "ID")
        self.assertGreater(results[0]["population"], results[1]["population"])
        self.assertIn("language=id", opener.calls[0])

    def test_short_query(self):
        client = OpenMeteoClient(opener=FakeOpener([]))
        with self.assertRaises(ValidationError):
            client.geocode("a")

    def test_empty_results(self):
        opener = FakeOpener([json_response({})])
        client = OpenMeteoClient(opener=opener)
        self.assertEqual(client.geocode("Nowhere"), [])

    def test_region_names_resolve_to_the_right_country(self):
        client = OpenMeteoClient(opener=FakeOpener([]))
        results = client.geocode("Arizona", "en")
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["name"], "Arizona")
        self.assertEqual(results[0]["countryCode"], "US")
        self.assertEqual(results[0]["country"], "United States")
        self.assertLess(results[0]["lon"], -100)  # US southwest, not El Salvador

        java_barat = client.geocode("Jawa Barat", "id")
        self.assertEqual(java_barat[0]["countryCode"], "ID")

        # Two-letter codes only when typed in capitals.
        self.assertEqual(client.geocode("AZ", "en")[0]["name"], "Arizona")
        self.assertIsNone(find_region("az"))
        self.assertIsNone(find_region("in"))

    def test_region_entry_is_a_usable_place(self):
        region = find_region("Arizona")
        self.assertIsNotNone(region)
        place = region_place(region)
        self.assertEqual(place["id"], "region-arizona")
        self.assertTrue(-90 <= place["lat"] <= 90)
        self.assertTrue(-180 <= place["lon"] <= 180)

    def test_homonym_village_does_not_beat_a_state(self):
        village = {
            "name": "Arizona",
            "region": "Ahuachapán",
            "country": "El Salvador",
            "countryCode": "SV",
            "lat": 13.92,
            "lon": -89.9,
            "population": 620,
            "featureCode": "PPL",
        }
        state = {
            "name": "Arizona",
            "region": "United States",
            "country": "United States",
            "countryCode": "US",
            "lat": 33.45,
            "lon": -112.07,
            "population": 7151502,
            "featureCode": "ADM1",
        }
        self.assertEqual([p["countryCode"] for p in rank_places([village, state], "Arizona")], ["US", "SV"])

    def test_geocoder_results_are_ranked_by_relevance(self):
        payload = {
            "results": [
                {
                    "id": 1,
                    "name": "Arizona",
                    "latitude": 13.9211,
                    "longitude": -89.9022,
                    "country": "El Salvador",
                    "country_code": "SV",
                    "admin1": "Ahuachapán",
                    "population": 620,
                    "feature_code": "PPL",
                },
                {
                    "id": 2,
                    "name": "Arizona",
                    "latitude": 33.4484,
                    "longitude": -112.074,
                    "country": "United States",
                    "country_code": "US",
                    "admin1": "Arizona",
                    "population": 7151502,
                    "feature_code": "ADM1",
                },
            ]
        }
        opener = FakeOpener([json_response(payload)])
        client = OpenMeteoClient(opener=opener)
        results = client.geocode("Arizona City", "en")
        self.assertEqual(results[0]["countryCode"], "US")
        self.assertEqual(results[0]["featureCode"], "ADM1")


class AlertTests(unittest.TestCase):
    def test_non_us_is_not_requested(self):
        opener = FakeOpener([])
        client = OpenMeteoClient(opener=opener)
        self.assertEqual(client.alerts(-2.99, 104.75), [])
        self.assertEqual(opener.calls, [])

    def test_us_alert_normalization(self):
        opener = FakeOpener([json_response(ALERTS_PAYLOAD)])
        client = OpenMeteoClient(opener=opener)
        alerts = client.alerts(40.7, -74.0)
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["event"], "Flood Warning")
        self.assertEqual(alerts[0]["severity"], "Severe")
        self.assertIn("point=40.7000,-74.0000", opener.calls[0])

    def test_alert_failure_is_silent(self):
        opener = FakeOpener([urllib.error.URLError("down")])
        client = OpenMeteoClient(opener=opener)
        self.assertEqual(client.alerts(40.7, -74.0), [])


class IpLocationTest(unittest.TestCase):
    """The lookup that runs when the device has no position of its own.

    Reported from the field: the page called BigDataCloud directly and the
    browser answered ERR_CERT_AUTHORITY_INVALID, so the last thing between the
    user and a dead end was gone. The lookup now lives behind the server, tries
    several providers, and never invents a place.
    """

    def test_a_payload_is_normalised_across_providers(self):
        from intellistar.upstream import ip_place

        ipapi = ip_place(
            {
                "city": "Palembang",
                "region": "Sumatera Selatan",
                "country_name": "Indonesia",
                "country_code": "ID",
                "latitude": -2.9803,
                "longitude": 104.7701,
                "timezone": "Asia/Jakarta",
            }
        )
        self.assertEqual(ipapi["name"], "Palembang")
        self.assertEqual(ipapi["countryCode"], "ID")
        self.assertEqual(ipapi["timezone"], "Asia/Jakarta")
        self.assertTrue(ipapi["approximate"])

        ipinfo = ip_place({"city": "Palembang", "region": "Sumatera Selatan", "country": "ID", "loc": "-2.98,104.77"}, "ipinfo")
        self.assertAlmostEqual(ipinfo["lat"], -2.98)
        self.assertAlmostEqual(ipinfo["lon"], 104.77)
        self.assertEqual(ipinfo["countryCode"], "ID")

        ipwho = ip_place(
            {"success": True, "city": "Palembang", "region": "Sumatera Selatan", "country": "Indonesia",
             "country_code": "ID", "latitude": -2.98, "longitude": 104.77,
             "timezone": {"id": "Asia/Jakarta"}},
            "ipwho",
        )
        self.assertEqual(ipwho["country"], "Indonesia")
        self.assertEqual(ipwho["timezone"], "Asia/Jakarta")

    def test_a_failed_or_empty_payload_is_not_a_place(self):
        from intellistar.upstream import ip_place

        for payload in (
            None,
            {},
            {"success": False, "message": "reserved range"},
            {"status": "fail", "message": "private range"},
            {"error": True, "reason": "RateLimited"},
            {"city": "Nowhere"},  # no coordinates
            {"latitude": 999, "longitude": 0, "city": "Nowhere"},
            {"latitude": -2.98, "longitude": 104.77},  # no city
        ):
            self.assertIsNone(ip_place(payload), payload)

    def test_the_region_does_not_repeat_the_city(self):
        from intellistar.upstream import ip_place

        place = ip_place({"city": "Palembang", "region": "Palembang, Sumatera Selatan",
                          "latitude": -2.98, "longitude": 104.77})
        self.assertEqual(place["region"], "Sumatera Selatan")

    def test_a_private_address_is_not_forwarded_to_the_provider(self):
        client = OpenMeteoClient()
        # Asking "where is 127.0.0.1?" earns a useless answer; without the
        # argument the provider reports the server's own egress, which behind a
        # local server is the visitor's own network anyway.
        urls = [url for url, _ in client.ip_location_urls("id", "127.0.0.1")]
        self.assertTrue(all("127.0.0.1" not in url for url in urls))
        self.assertTrue(all("10.0." not in url for url in client.ip_location_urls("id", "10.0.0.5")[0]))
        public = [url for url, _ in client.ip_location_urls("id", "8.8.8.8")]
        self.assertIn("https://ipapi.co/8.8.8.8/json/", public)
        self.assertIn("https://ipinfo.io/8.8.8.8/json", public)

    def test_both_languages_reach_the_provider(self):
        client = OpenMeteoClient()
        self.assertIn("lang=en", client.ip_location_urls("en")[1][0])
        self.assertIn("localityLanguage=en", client.reverse_urls(-2.99, 104.75, "en")[0][0])

    def test_the_providers_are_tried_in_order_until_one_answers(self):
        failures = [urllib.error.URLError("certificate verify failed")] * 2
        opener = FakeOpener(
            failures
            + [
                json_response(
                    {
                        "city": "Palembang",
                        "region": "Sumatera Selatan",
                        "country": "ID",
                        "loc": "-2.98,104.77",
                        "timezone": "Asia/Jakarta",
                    }
                )
            ]
        )
        client = OpenMeteoClient(opener=opener)
        place = client.ip_location("id")
        self.assertEqual(place["name"], "Palembang")
        self.assertEqual(len(opener.calls), 3)
        self.assertTrue(opener.calls[0].startswith("https://ipapi.co/"))

    def test_no_provider_answering_is_an_error_not_a_guess(self):
        opener = FakeOpener([urllib.error.URLError("certificate verify failed")] * 4)
        client = OpenMeteoClient(opener=opener)
        with self.assertRaises(UpstreamError) as context:
            client.ip_location("id")
        self.assertIn("certificate", str(context.exception))

    def test_reverse_falls_back_to_the_second_geocoder(self):
        opener = FakeOpener(
            [
                urllib.error.URLError("certificate verify failed"),
                json_response(
                    {
                        "latitude": "-2.99",
                        "longitude": "104.75",
                        "address": {"city": "Palembang", "state": "Sumatera Selatan", "country": "Indonesia", "country_code": "id"},
                    }
                ),
            ]
        )
        client = OpenMeteoClient(opener=opener)
        place = client.reverse_location(-2.99, 104.75, "id")
        self.assertEqual(place["name"], "Palembang")
        self.assertEqual(place["region"], "Sumatera Selatan")
        self.assertEqual(place["countryCode"], "ID")
        self.assertIn("nominatim", opener.calls[1])

    def test_a_pin_without_a_settlement_keeps_its_coordinates(self):
        from intellistar.upstream import reverse_place

        place = reverse_place({"latitude": -2.5, "longitude": 104.5})
        self.assertEqual(place["name"], "-2.50, 104.50")
        self.assertAlmostEqual(place["lat"], -2.5)


if __name__ == "__main__":
    unittest.main()


class FakeTtsResponse:
    def __init__(self, payload: bytes, content_type: str = "audio/wav") -> None:
        self.payload = payload
        self.headers = {"Content-Type": content_type}

    def read(self) -> bytes:
        return self.payload

    def __enter__(self) -> "FakeTtsResponse":
        return self

    def __exit__(self, *args) -> bool:
        return False


class EasTtsTests(unittest.TestCase):
    def test_text_is_cleaned_before_it_is_spoken(self):
        self.assertEqual(clean_tts_text("  Hi <b>there</b> & welcome  "), "Hi there and welcome")
        self.assertEqual(clean_tts_text("5 < 6"), "5 6")
        self.assertEqual(clean_tts_text(""), "")

    def test_download_link_and_error_are_read_from_the_html_answer(self):
        html = '<span id="downloadlink"><a href="audio/abc.wav" download>Download</a></span>'
        self.assertEqual(extract_tts_download_link(html), "audio/abc.wav")
        self.assertIsNone(extract_tts_download_link("<p>nothing</p>"))
        error_html = '<span id="jsonErrorMsg">Exact error: text too long</span>'
        self.assertEqual(extract_tts_error(error_html), "Exact error: text too long")
        self.assertIsNone(extract_tts_error("<p>ok</p>"))

    def test_audio_is_fetched_and_cached(self):
        opener = FakeOpener([FakeTtsResponse(b"RIFF-wave")])
        client = EasTtsClient(opener=opener)

        audio, content_type = client.synthesize("Partly cloudy today.", "james")
        self.assertEqual(audio, b"RIFF-wave")
        self.assertEqual(content_type, "audio/wav")
        self.assertEqual(len(opener.calls), 1)

        again, _ = client.synthesize("Partly cloudy today.", "james")
        self.assertEqual(again, b"RIFF-wave")
        self.assertEqual(len(opener.calls), 1, "the second request is served from cache")

    def test_html_wrapper_is_unwrapped(self):
        html = b'<span id="downloadlink"><a href="audio/xyz.wav" download>x</a></span>'
        opener = FakeOpener([
            FakeTtsResponse(html, "text/html; charset=utf-8"),
            FakeTtsResponse(b"RIFF-next", "audio/wav"),
        ])
        client = EasTtsClient(opener=opener)
        audio, _ = client.synthesize("Windy tonight.", "james")
        self.assertEqual(audio, b"RIFF-next")
        self.assertTrue(opener.calls[0].startswith("https://wagspuzzle.space/tools/eas-tts/index.php"))
        self.assertEqual(opener.calls[1], "https://wagspuzzle.space/tools/eas-tts/audio/xyz.wav")

    def test_service_errors_become_upstream_errors(self):
        error_html = b'<span id="jsonErrorMsg">Exact error: daily limit reached</span>'
        opener = FakeOpener([FakeTtsResponse(error_html, "text/html")])
        client = EasTtsClient(opener=opener)
        with self.assertRaises(UpstreamError) as ctx:
            client.synthesize("Sunny.", "james")
        self.assertIn("daily limit", str(ctx.exception))

        opener = FakeOpener([urllib.error.URLError("offline")])
        client = EasTtsClient(opener=opener)
        with self.assertRaises(UpstreamError):
            client.synthesize("Sunny.", "james")

    def test_request_is_validated(self):
        client = EasTtsClient(opener=FakeOpener([]))
        with self.assertRaises(ValidationError):
            client.synthesize("   ", "james")
        with self.assertRaises(ValidationError):
            client.synthesize("x" * 1201, "james")
        with self.assertRaises(ValidationError):
            client.synthesize("Sunny.", "not-a-voice")


GEONAMES_PAYLOAD = {
    "totalResultsCount": 2,
    "geonames": [
        {
            "geonameId": 1633,
            "name": "Palembang",
            "lat": "-2.91667",
            "lng": "104.7458",
            "countryName": "Indonesia",
            "countryCode": "ID",
            "adminName1": "Sumatera Selatan",
            "population": 1700000,
            "fcode": "PPLA2",
        },
        {
            "geonameId": 99,
            "name": "Palembang Lama",
            "lat": "-3.0",
            "lng": "104.0",
            "countryName": "Indonesia",
            "countryCode": "ID",
            "adminName1": "Sumatera Selatan",
            "population": 100,
            "fcode": "PPL",
        },
    ],
}


class GeoNamesTests(unittest.TestCase):
    def test_results_are_merged_with_open_meteo(self):
        opener = FakeOpener([json_response(GEOCODE_PAYLOAD), json_response(GEONAMES_PAYLOAD)])
        client = OpenMeteoClient(opener=opener, geonames=True, geonames_user="tester")
        results = client.geocode("Palembang", "id")

        self.assertEqual(len(opener.calls), 2)
        call = opener.calls[1]
        self.assertIn("secure.geonames.org/searchJSON", call)
        self.assertIn("name_startsWith=Palembang", call)
        self.assertIn("username=tester", call)
        self.assertIn("featureClass=P", call)
        self.assertNotIn("apikey", call)

        names = [place["name"] for place in results]
        self.assertIn("Palembang", names)
        self.assertIn("Palembang Lama", names)
        # Open-Meteo returns two Palembang entries, GeoNames one identical copy:
        # the exact duplicate is dropped, the village with other coordinates stays.
        self.assertEqual(len(results), 3)
        keys = {(place["name"], round(place["lat"], 2), round(place["lon"], 2)) for place in results}
        self.assertEqual(len(keys), 3, "no duplicates after the merge")
        self.assertTrue(any(str(place["id"]).startswith("gn-") for place in results))

    def test_a_geonames_error_never_breaks_search(self):
        opener = FakeOpener([
            json_response(GEOCODE_PAYLOAD),
            json_response({"status": {"message": "invalid user", "value": 10}}),
        ])
        client = OpenMeteoClient(opener=opener, geonames=True)
        results = client.geocode("Palembang", "id")
        self.assertEqual(results[0]["name"], "Palembang")

        opener = FakeOpener([json_response(GEOCODE_PAYLOAD), urllib.error.URLError("down")])
        client = OpenMeteoClient(opener=opener, geonames=True)
        self.assertTrue(client.geocode("Palembang", "id"))

    def test_feature_codes_are_normalised_for_ranking(self):
        self.assertEqual(geonames_feature_code("PPLC"), "PPLC")
        self.assertEqual(geonames_feature_code("PPLA4"), "PPLA2")
        self.assertEqual(geonames_feature_code("ADM1"), "ADM1")
        self.assertEqual(geonames_feature_code(None), "PPL")
        self.assertEqual(geonames_feature_code("XYZ"), "PPL")

    def test_geonames_is_off_by_default(self):
        opener = FakeOpener([json_response(GEOCODE_PAYLOAD)])
        client = OpenMeteoClient(opener=opener)
        client.geocode("Palembang", "id")
        self.assertEqual(len(opener.calls), 1, "no second request unless enabled")


class GdacsAlertTests(unittest.TestCase):
    """The worldwide source next to the US-only NWS feed."""

    RSS = """<?xml version="1.0" encoding="UTF-8"?>
    <rss xmlns:gdacs="http://www.gdacs.org" xmlns:georss="http://www.georss.org/georss">
      <channel>
        <item>
          <title>Orange alert for Tropical Cyclone SENDU in Indonesia</title>
          <description>Cyclone SENDU is moving west.</description>
          <georss:point>-2.5 105.0</georss:point>
          <gdacs:eventtype>TC</gdacs:eventtype>
          <gdacs:alertlevel>Orange</gdacs:alertlevel>
          <gdacs:country>Indonesia</gdacs:country>
          <pubDate>Thu, 11 Dec 2026 08:00:00 GMT</pubDate>
          <link>https://www.gdacs.org/x</link>
          <guid>gdacs-1</guid>
        </item>
        <item>
          <title>Green alert for Flood in Chile</title>
          <georss:point>-33.0 -70.0</georss:point>
          <gdacs:eventtype>FL</gdacs:eventtype>
          <gdacs:alertlevel>Green</gdacs:alertlevel>
          <guid>gdacs-2</guid>
        </item>
        <item>
          <title>Red alert without a position</title>
          <gdacs:eventtype>WF</gdacs:eventtype>
          <gdacs:alertlevel>Red</gdacs:alertlevel>
          <guid>gdacs-3</guid>
        </item>
      </channel>
    </rss>
    """

    def test_only_nearby_items_are_kept(self):
        alerts = parse_gdacs_rss(self.RSS, -2.99, 104.75)
        self.assertEqual([alert["id"] for alert in alerts], ["gdacs-1"])
        self.assertEqual(alerts[0]["source"], "GDACS")
        self.assertEqual(alerts[0]["severity"], "Severe")
        self.assertEqual(alerts[0]["eventType"], "TC")
        self.assertLess(alerts[0]["distanceKm"], 100)

    def test_radius_is_configurable(self):
        alerts = parse_gdacs_rss(self.RSS, -2.99, 104.75, radius_km=20000)
        self.assertEqual(len(alerts), 2)

    def test_haversine_distance(self):
        self.assertAlmostEqual(haversine_km(0, 0, 0, 1), 111.19, delta=0.5)
        self.assertAlmostEqual(haversine_km(-2.99, 104.75, -2.99, 104.75), 0.0, delta=0.001)

    def test_global_alerts_survive_a_broken_feed(self):
        client = OpenMeteoClient(opener=_raising_opener(UpstreamError("down")))
        self.assertEqual(client.global_alerts(-2.99, 104.75), [])

    def test_global_alerts_are_cached(self):
        calls = []

        def opener(request, timeout=None):
            calls.append(request.full_url)
            return _FakeResponse(self.RSS.encode("utf-8"))

        client = OpenMeteoClient(opener=opener)
        first = client.global_alerts(-2.99, 104.75)
        second = client.global_alerts(-2.99, 104.75)
        self.assertEqual(len(calls), 1, "the feed is fetched once")
        self.assertEqual([a["id"] for a in first], [a["id"] for a in second])


def _raising_opener(exc):
    def opener(request, timeout=None):
        raise exc

    return opener


class _FakeResponse:
    def __init__(self, payload: bytes) -> None:
        self._payload = payload

    def read(self) -> bytes:
        return self._payload

    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        return False


CAP_XML = """<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>BMKG-1</identifier>
  <info>
    <category>Met</category>
    <event>Thunderstorm</event>
    <urgency>Immediate</urgency>
    <severity>Moderate</severity>
    <certainty>Observed</certainty>
    <onset>2026-12-11T16:30:00+07:00</onset>
    <expires>2026-12-11T19:30:00+07:00</expires>
    <senderName>BMKG</senderName>
    <headline>Thunderstorm This Evening in Sumatera Utara</headline>
    <description>Heavy rain is expected.</description>
    <instruction>Stay alert.</instruction>
    <eventCode><valueName>SAME</valueName><value> SVR </value></eventCode>
    <area>
      <areaDesc>Sumatera Utara</areaDesc>
      <polygon>1.897,99.093 1.878,99.085 1.843,99.084 2.100,99.300 2.400,99.500</polygon>
      <circle>1.9,99.1 40</circle>
    </area>
  </info>
</alert>
"""

ALERT_HUB_RSS = """<?xml version="1.0"?>
<rss><channel>
  <item>
    <title>Thunderstorm This Evening in Sumatera Utara</title>
    <link>https://cap-alerts.s3.us-east-1.amazonaws.com/id-bmkg-en/xb/bmkg-1.xml</link>
    <description>Heavy rain</description>
    <pubDate>Thu, 11 Dec 2026 09:00:00 GMT</pubDate>
  </item>
  <item>
    <title>Tornado Warning somewhere else</title>
    <link>https://cap-alerts.s3.us-east-1.amazonaws.com/us-noaa-nws-en/xx/us-1.xml</link>
    <description>Far away</description>
  </item>
</channel></rss>
"""


class CapAlertTests(unittest.TestCase):
    """CAP documents from the Filtered Alert Hub."""

    def test_polygon_contains_point(self):
        ring = [(1.0, 98.0), (3.0, 98.0), (3.0, 100.0), (1.0, 100.0)]
        self.assertTrue(point_in_polygon(2.0, 99.0, ring))
        self.assertFalse(point_in_polygon(5.0, 120.0, ring))

    def test_alert_covering_the_location_is_kept(self):
        alert = parse_cap_alert(CAP_XML, 1.9, 99.1)
        self.assertEqual(alert["event"], "Thunderstorm")
        self.assertEqual(alert["severity"], "Moderate")
        self.assertEqual(alert["source"], "ALERT-HUB")
        self.assertEqual(alert["easCode"], "SVR")
        self.assertEqual(alert["area"], "Sumatera Utara")
        self.assertEqual(alert["sender"], "BMKG")

    def test_alert_far_away_is_dropped(self):
        self.assertIsNone(parse_cap_alert(CAP_XML, -6.2, 106.8))

    def test_circle_is_used_when_there_is_no_polygon(self):
        xml = CAP_XML.replace(
            "<polygon>1.897,99.093 1.878,99.085 1.843,99.084 2.100,99.300 2.400,99.500</polygon>",
            "",
        )
        self.assertIsNotNone(parse_cap_alert(xml, 2.2, 99.3), "inside the 40 km circle")
        self.assertIsNone(parse_cap_alert(xml, 5.0, 120.0))

    def test_broken_documents_are_ignored(self):
        self.assertIsNone(parse_cap_alert("<alert", 1.9, 99.1))
        self.assertIsNone(parse_cap_alert("<rss></rss>", 1.9, 99.1))


class AlertHubClientTests(unittest.TestCase):
    def test_only_the_country_is_scanned(self):
        fetched = []

        def opener(request, timeout=None):
            url = request.full_url if hasattr(request, "full_url") else str(request)
            fetched.append(url)
            if url.endswith("rss.xml"):
                return _FakeResponse(ALERT_HUB_RSS.encode("utf-8"))
            if "id-bmkg-en" in url:
                return _FakeResponse(CAP_XML.encode("utf-8"))
            return _FakeResponse(b"<alert/>")

        client = OpenMeteoClient(opener=opener)
        alerts = client.alert_hub_alerts(1.9, 99.1, "ID")
        self.assertEqual([a["event"] for a in alerts], ["Thunderstorm"])
        self.assertFalse(any("us-noaa" in url for url in fetched), "other countries are skipped")

    def test_no_country_means_no_work(self):
        client = OpenMeteoClient(opener=_raising_opener(UpstreamError("down")))
        self.assertEqual(client.alert_hub_alerts(1.9, 99.1), [])

    def test_a_dead_hub_does_not_raise(self):
        client = OpenMeteoClient(opener=_raising_opener(UpstreamError("down")))
        self.assertEqual(client.alert_hub_alerts(1.9, 99.1, "ID"), [])
