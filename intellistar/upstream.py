"""Upstream weather services used by the local server.

The browser normally talks to Open-Meteo directly. This module exists for
deployments where the browser cannot reach the internet, for reverse-proxied
setups, and to keep the API calls (and the User-Agent required by
api.weather.gov) off the client.

Everything here is standard library only and easily testable with a fake
``opener``.
"""

from __future__ import annotations

import json
import math
import os
import re
import xml.etree.ElementTree as ElementTree
from concurrent.futures import ThreadPoolExecutor
import threading
import ipaddress
import time
import urllib.error
import urllib.parse
import urllib.request
import unicodedata
from dataclasses import dataclass
from typing import Any, Callable

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
ALERTS_URL = "https://api.weather.gov/alerts/active"
GEONAMES_URL = "https://secure.geonames.org/searchJSON"
GDACS_URL = "https://www.gdacs.org/xml/rss.xml"
ALERT_HUB_RSS = "https://cap-alerts.s3.amazonaws.com/unfiltered/rss.xml"
# Where the city comes from when the device will not give a position. The page
# used to call BigDataCloud itself, which dies with ERR_CERT_AUTHORITY_INVALID on
# any machine behind a proxy that re-signs TLS: the browser has no reason to
# trust that chain, while Python behind it usually still does. Doing the lookup
# here also keeps the visitor's IP out of the page's own requests.
IP_LOOKUP_URL = "https://ipapi.co/json/"
IP_LOOKUP_WHOIS = "https://ipwho.is/"
IP_LOOKUP_INFO = "https://ipinfo.io/json"
# Last resort, plain HTTP on purpose: a broken certificate store cannot break it.
IP_LOOKUP_PLAIN = "http://demo.ip-api.com/json/"
REVERSE_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
TTS_URL = "https://wagspuzzle.space/tools/eas-tts/index.php?handler=toolkit"
TTS_ASSET_BASE = "https://wagspuzzle.space/tools/eas-tts/"

FORECAST_FIELDS = {
    "current": (
        "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,"
        "precipitation,rain,weather_code,cloud_cover,pressure_msl,"
        "wind_speed_10m,wind_direction_10m,wind_gusts_10m"
    ),
    "hourly": (
        "temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,"
        "precipitation_probability,precipitation,weather_code,visibility,"
        "wind_speed_10m,wind_gusts_10m,pressure_msl"
    ),
    "daily": (
        "weather_code,temperature_2m_max,temperature_2m_min,"
        "apparent_temperature_max,apparent_temperature_min,sunrise,sunset,"
        "daylight_duration,uv_index_max,precipitation_sum,"
        "precipitation_probability_max,wind_speed_10m_max,"
        "wind_direction_10m_dominant"
    ),
}

USER_AGENT = "IntelliStar-Emulator/1.0 (+https://github.com/akuncadangans1tu-beep/IntelliStar)"


# ---------------------------------------------------------------------------
# Region name resolution
#
# Typing a region name such as "Arizona" used to return a same-named village in
# another country, because Open-Meteo's geocoder only sorts by its own relevance
# and we re-sorted by population. These entries resolve state/province names
# exactly and are put in front of the geocoder output. Coordinates point at the
# regional capital so the forecast is representative. Keep in sync with
# web/js/places.js (REGIONS).
# ---------------------------------------------------------------------------

REGIONS: tuple[dict[str, Any], ...] = (
    {"name": "Alabama", "code": "AL", "country": "United States", "countryCode": "US", "lat": 32.3668, "lon": -86.3, "population": 5024279},
    {"name": "Alaska", "code": "AK", "country": "United States", "countryCode": "US", "lat": 58.3019, "lon": -134.4197, "population": 733391},
    {"name": "Arizona", "code": "AZ", "country": "United States", "countryCode": "US", "lat": 33.4484, "lon": -112.074, "population": 7151502},
    {"name": "Arkansas", "code": "AR", "country": "United States", "countryCode": "US", "lat": 34.7465, "lon": -92.2896, "population": 3011524},
    {"name": "California", "code": "CA", "country": "United States", "countryCode": "US", "lat": 38.5816, "lon": -121.4944, "population": 39538223},
    {"name": "Colorado", "code": "CO", "country": "United States", "countryCode": "US", "lat": 39.7392, "lon": -104.9903, "population": 5773714},
    {"name": "Connecticut", "code": "CT", "country": "United States", "countryCode": "US", "lat": 41.7658, "lon": -72.6734, "population": 3605944},
    {"name": "Delaware", "code": "DE", "country": "United States", "countryCode": "US", "lat": 39.1582, "lon": -75.5244, "population": 989948},
    {"name": "Florida", "code": "FL", "country": "United States", "countryCode": "US", "lat": 30.4383, "lon": -84.2807, "population": 21538187},
    {"name": "Georgia", "code": "GA", "country": "United States", "countryCode": "US", "lat": 33.749, "lon": -84.388, "population": 10711908},
    {"name": "Hawaii", "code": "HI", "country": "United States", "countryCode": "US", "lat": 21.3069, "lon": -157.8583, "population": 1455271},
    {"name": "Idaho", "code": "ID", "country": "United States", "countryCode": "US", "lat": 43.615, "lon": -116.2023, "population": 1839106},
    {"name": "Illinois", "code": "IL", "country": "United States", "countryCode": "US", "lat": 39.7817, "lon": -89.6501, "population": 12812508},
    {"name": "Indiana", "code": "IN", "country": "United States", "countryCode": "US", "lat": 39.7684, "lon": -86.1581, "population": 6785528},
    {"name": "Iowa", "code": "IA", "country": "United States", "countryCode": "US", "lat": 41.5868, "lon": -93.625, "population": 3190369},
    {"name": "Kansas", "code": "KS", "country": "United States", "countryCode": "US", "lat": 39.0473, "lon": -95.6752, "population": 2937880},
    {"name": "Kentucky", "code": "KY", "country": "United States", "countryCode": "US", "lat": 38.2009, "lon": -84.8733, "population": 4505836},
    {"name": "Louisiana", "code": "LA", "country": "United States", "countryCode": "US", "lat": 30.4515, "lon": -91.1871, "population": 4657757},
    {"name": "Maine", "code": "ME", "country": "United States", "countryCode": "US", "lat": 44.3106, "lon": -69.7795, "population": 1362359},
    {"name": "Maryland", "code": "MD", "country": "United States", "countryCode": "US", "lat": 38.9784, "lon": -76.4922, "population": 6177224},
    {"name": "Massachusetts", "code": "MA", "country": "United States", "countryCode": "US", "lat": 42.3601, "lon": -71.0589, "population": 7029917},
    {"name": "Michigan", "code": "MI", "country": "United States", "countryCode": "US", "lat": 42.7325, "lon": -84.5555, "population": 10077331},
    {"name": "Minnesota", "code": "MN", "country": "United States", "countryCode": "US", "lat": 44.9537, "lon": -93.09, "population": 5706494},
    {"name": "Mississippi", "code": "MS", "country": "United States", "countryCode": "US", "lat": 32.2988, "lon": -90.1848, "population": 2961279},
    {"name": "Missouri", "code": "MO", "country": "United States", "countryCode": "US", "lat": 38.5767, "lon": -92.1735, "population": 6154914},
    {"name": "Montana", "code": "MT", "country": "United States", "countryCode": "US", "lat": 46.5891, "lon": -112.0391, "population": 1084225},
    {"name": "Nebraska", "code": "NE", "country": "United States", "countryCode": "US", "lat": 40.8136, "lon": -96.7026, "population": 1961504},
    {"name": "Nevada", "code": "NV", "country": "United States", "countryCode": "US", "lat": 39.1638, "lon": -119.7674, "population": 3104614},
    {"name": "New Hampshire", "code": "NH", "country": "United States", "countryCode": "US", "lat": 43.2081, "lon": -71.5376, "population": 1377529},
    {"name": "New Jersey", "code": "NJ", "country": "United States", "countryCode": "US", "lat": 40.2171, "lon": -74.7429, "population": 9288994},
    {"name": "New Mexico", "code": "NM", "country": "United States", "countryCode": "US", "lat": 35.687, "lon": -105.9378, "population": 2117522},
    {"name": "New York", "code": "NY", "country": "United States", "countryCode": "US", "lat": 42.6526, "lon": -73.7562, "population": 20201249},
    {"name": "North Carolina", "code": "NC", "country": "United States", "countryCode": "US", "lat": 35.7796, "lon": -78.6382, "population": 10439388},
    {"name": "North Dakota", "code": "ND", "country": "United States", "countryCode": "US", "lat": 46.8083, "lon": -100.7837, "population": 779094},
    {"name": "Ohio", "code": "OH", "country": "United States", "countryCode": "US", "lat": 39.9612, "lon": -82.9988, "population": 11799448},
    {"name": "Oklahoma", "code": "OK", "country": "United States", "countryCode": "US", "lat": 35.4676, "lon": -97.5164, "population": 3959353},
    {"name": "Oregon", "code": "OR", "country": "United States", "countryCode": "US", "lat": 44.9429, "lon": -123.0351, "population": 4237256},
    {"name": "Pennsylvania", "code": "PA", "country": "United States", "countryCode": "US", "lat": 40.2732, "lon": -76.8867, "population": 13002700},
    {"name": "Rhode Island", "code": "RI", "country": "United States", "countryCode": "US", "lat": 41.824, "lon": -71.4128, "population": 1097379},
    {"name": "South Carolina", "code": "SC", "country": "United States", "countryCode": "US", "lat": 34.0007, "lon": -81.0348, "population": 5118425},
    {"name": "South Dakota", "code": "SD", "country": "United States", "countryCode": "US", "lat": 44.3683, "lon": -100.351, "population": 886667},
    {"name": "Tennessee", "code": "TN", "country": "United States", "countryCode": "US", "lat": 36.1627, "lon": -86.7816, "population": 6910840},
    {"name": "Texas", "code": "TX", "country": "United States", "countryCode": "US", "lat": 30.2672, "lon": -97.7431, "population": 29145505},
    {"name": "Utah", "code": "UT", "country": "United States", "countryCode": "US", "lat": 40.7608, "lon": -111.891, "population": 3271616},
    {"name": "Vermont", "code": "VT", "country": "United States", "countryCode": "US", "lat": 44.2601, "lon": -72.5754, "population": 643077},
    {"name": "Virginia", "code": "VA", "country": "United States", "countryCode": "US", "lat": 37.5407, "lon": -77.436, "population": 8631393},
    {"name": "Washington", "code": "WA", "country": "United States", "countryCode": "US", "lat": 47.0379, "lon": -122.9007, "population": 7705281, "alt": ["Washington State"]},
    {"name": "West Virginia", "code": "WV", "country": "United States", "countryCode": "US", "lat": 38.3498, "lon": -81.6326, "population": 1793716},
    {"name": "Wisconsin", "code": "WI", "country": "United States", "countryCode": "US", "lat": 43.0731, "lon": -89.4012, "population": 5893718},
    {"name": "Wyoming", "code": "WY", "country": "United States", "countryCode": "US", "lat": 41.14, "lon": -104.8202, "population": 576851},
    {"name": "District of Columbia", "code": "DC", "country": "United States", "countryCode": "US", "lat": 38.9072, "lon": -77.0369, "population": 689545, "alt": ["Washington DC", "Washington D.C."]},
    {"name": "Aceh", "country": "Indonesia", "countryCode": "ID", "lat": 5.5483, "lon": 95.3238, "population": 5274871, "alt": ["Nanggroe Aceh Darussalam"]},
    {"name": "Sumatera Utara", "country": "Indonesia", "countryCode": "ID", "lat": 3.5952, "lon": 98.6722, "population": 14799461, "alt": ["Sumatra Utara", "North Sumatra"]},
    {"name": "Sumatera Barat", "country": "Indonesia", "countryCode": "ID", "lat": -0.9471, "lon": 100.4172, "population": 5534752, "alt": ["Sumatra Barat", "West Sumatra"]},
    {"name": "Riau", "country": "Indonesia", "countryCode": "ID", "lat": 0.5071, "lon": 101.4478, "population": 6394363},
    {"name": "Kepulauan Riau", "country": "Indonesia", "countryCode": "ID", "lat": 0.9186, "lon": 104.4666, "population": 2064306, "alt": ["Kepri", "Riau Islands"]},
    {"name": "Jambi", "country": "Indonesia", "countryCode": "ID", "lat": -1.6101, "lon": 103.6131, "population": 3546909},
    {"name": "Bengkulu", "country": "Indonesia", "countryCode": "ID", "lat": -3.8004, "lon": 102.2655, "population": 2010670},
    {"name": "Sumatera Selatan", "country": "Indonesia", "countryCode": "ID", "lat": -2.9909, "lon": 104.7565, "population": 8467432, "alt": ["Sumatra Selatan", "Sumsel", "South Sumatra"]},
    {"name": "Kepulauan Bangka Belitung", "country": "Indonesia", "countryCode": "ID", "lat": -2.1316, "lon": 106.1169, "population": 1455178, "alt": ["Bangka Belitung"]},
    {"name": "Lampung", "country": "Indonesia", "countryCode": "ID", "lat": -5.4292, "lon": 105.261, "population": 9007848},
    {"name": "Banten", "country": "Indonesia", "countryCode": "ID", "lat": -6.1104, "lon": 106.15, "population": 11904998},
    {"name": "DKI Jakarta", "country": "Indonesia", "countryCode": "ID", "lat": -6.2088, "lon": 106.8456, "population": 10562088, "alt": ["Jakarta"]},
    {"name": "Jawa Barat", "country": "Indonesia", "countryCode": "ID", "lat": -6.9175, "lon": 107.6191, "population": 48274162, "alt": ["Jabar", "West Java"]},
    {"name": "Jawa Tengah", "country": "Indonesia", "countryCode": "ID", "lat": -6.9667, "lon": 110.4167, "population": 36516035, "alt": ["Jateng", "Central Java"]},
    {"name": "DI Yogyakarta", "country": "Indonesia", "countryCode": "ID", "lat": -7.7956, "lon": 110.3695, "population": 3668719, "alt": ["Yogyakarta", "Jogja", "DIY"]},
    {"name": "Jawa Timur", "country": "Indonesia", "countryCode": "ID", "lat": -7.2575, "lon": 112.7521, "population": 40665696, "alt": ["Jatim", "East Java"]},
    {"name": "Bali", "country": "Indonesia", "countryCode": "ID", "lat": -8.6705, "lon": 115.2126, "population": 4317404},
    {"name": "Nusa Tenggara Barat", "country": "Indonesia", "countryCode": "ID", "lat": -8.5833, "lon": 116.1167, "population": 5320092, "alt": ["NTB"]},
    {"name": "Nusa Tenggara Timur", "country": "Indonesia", "countryCode": "ID", "lat": -10.1772, "lon": 123.607, "population": 5325665, "alt": ["NTT"]},
    {"name": "Kalimantan Barat", "country": "Indonesia", "countryCode": "ID", "lat": -0.0263, "lon": 109.3425, "population": 5414390, "alt": ["Kalbar", "West Kalimantan"]},
    {"name": "Kalimantan Tengah", "country": "Indonesia", "countryCode": "ID", "lat": -2.208, "lon": 113.9165, "population": 2669971, "alt": ["Kalteng", "Central Kalimantan"]},
    {"name": "Kalimantan Selatan", "country": "Indonesia", "countryCode": "ID", "lat": -3.3186, "lon": 114.5944, "population": 4073575, "alt": ["Kalsel", "South Kalimantan"]},
    {"name": "Kalimantan Timur", "country": "Indonesia", "countryCode": "ID", "lat": -0.5022, "lon": 117.1536, "population": 3766039, "alt": ["Kaltim", "East Kalimantan"]},
    {"name": "Kalimantan Utara", "country": "Indonesia", "countryCode": "ID", "lat": 2.8375, "lon": 117.3667, "population": 701784, "alt": ["Kaltara", "North Kalimantan"]},
    {"name": "Sulawesi Utara", "country": "Indonesia", "countryCode": "ID", "lat": 1.4748, "lon": 124.8421, "population": 2621923, "alt": ["Sulut", "North Sulawesi"]},
    {"name": "Gorontalo", "country": "Indonesia", "countryCode": "ID", "lat": 0.5435, "lon": 123.0568, "population": 1171681},
    {"name": "Sulawesi Tengah", "country": "Indonesia", "countryCode": "ID", "lat": -0.8917, "lon": 119.8707, "population": 2985191, "alt": ["Sulteng", "Central Sulawesi"]},
    {"name": "Sulawesi Barat", "country": "Indonesia", "countryCode": "ID", "lat": -2.6748, "lon": 118.8885, "population": 1419424, "alt": ["Sulbar", "West Sulawesi"]},
    {"name": "Sulawesi Selatan", "country": "Indonesia", "countryCode": "ID", "lat": -5.1477, "lon": 119.4327, "population": 9073509, "alt": ["Sulsel", "South Sulawesi"]},
    {"name": "Sulawesi Tenggara", "country": "Indonesia", "countryCode": "ID", "lat": -3.945, "lon": 122.4989, "population": 2624625, "alt": ["Sultra", "Southeast Sulawesi"]},
    {"name": "Maluku", "country": "Indonesia", "countryCode": "ID", "lat": -3.6954, "lon": 128.1814, "population": 1848923},
    {"name": "Maluku Utara", "country": "Indonesia", "countryCode": "ID", "lat": 0.7333, "lon": 127.5833, "population": 1282937, "alt": ["Malut", "North Maluku"]},
    {"name": "Papua", "country": "Indonesia", "countryCode": "ID", "lat": -2.5916, "lon": 140.669, "population": 4303319},
    {"name": "Papua Barat", "country": "Indonesia", "countryCode": "ID", "lat": -0.8615, "lon": 134.062, "population": 1134114, "alt": ["West Papua"]},
)

REGION_HINTS = {
    "usa": "US", "us": "US", "u.s.": "US", "u.s.a.": "US",
    "united states": "US", "amerika": "US", "amerika serikat": "US",
    "indonesia": "ID",
}

FEATURE_WEIGHT = {
    "PPLC": 70, "PPLA": 60, "ADM1": 90, "PPLA2": 40, "ADM2": 30, "PPL": 10, "PPLX": 0,
}


def _fold(value: Any) -> str:
    text = str(value or "").strip().lower()
    return "".join(
        char for char in unicodedata.normalize("NFD", text) if unicodedata.category(char) != "Mn"
    )


def find_region(query: str) -> dict[str, Any] | None:
    """Return the built-in region entry for an exact name/code, else None."""
    raw = (query or "").strip()
    needle = _fold(raw)
    if not needle:
        return None
    wants_code = len(raw) == 2 and raw.isupper()
    for region in REGIONS:
        names = [region["name"], *region.get("alt", [])]
        if any(_fold(name) == needle for name in names):
            return region
        if wants_code and region.get("code") == raw:
            return region
        base = _fold(region["name"])
        if needle.startswith(base + ",") or needle.startswith(base + " "):
            rest = " ".join(needle[len(base):].replace(",", " ").split())
            if REGION_HINTS.get(rest) == region["countryCode"]:
                return region
    return None


def region_place(region: dict[str, Any]) -> dict[str, Any]:
    slug = "".join(char if char.isalnum() else "-" for char in _fold(region["name"]))
    return {
        "id": f"region-{slug.strip('-')}",
        "name": region["name"],
        # The country is shown separately; repeating it here prints
        # "United States · United States" in the search list.
        "region": "",
        "country": region["country"],
        "countryCode": region["countryCode"],
        "lat": float(region["lat"]),
        "lon": float(region["lon"]),
        "timezone": "",
        "population": int(region.get("population") or 0),
        "kind": "region",
    }


def score_place(place: dict[str, Any], query: str) -> float:
    """Relevance score: exact names first, big places next, accidents last."""
    needle = _fold(query)
    name = _fold(place.get("name"))
    region = _fold(place.get("region"))
    country = _fold(place.get("country"))

    score = 0.0
    if name == needle:
        score += 500
    elif name.startswith(needle):
        score += 260
    elif needle in name:
        score += 120
    else:
        score -= 200

    if region and (region == needle or region.startswith(needle)):
        score += 60
    if country and country == needle:
        score += 150
    score += FEATURE_WEIGHT.get(str(place.get("featureCode") or ""), 0)
    population = float(place.get("population") or 0)
    score += min(160.0, math.log10(population + 10) * 32)
    if place.get("kind") == "region":
        score += 120
    return score


def rank_places(places: list[dict[str, Any]], query: str) -> list[dict[str, Any]]:
    return sorted(places, key=lambda place: score_place(place, query), reverse=True)


GEONAMES_FEATURE_CODE = {
    "PPLC": "PPLC",
    "PPLA": "PPLA",
    "PPLA2": "PPLA2",
    "PPLA3": "PPLA2",
    "PPLA4": "PPLA2",
    "ADM1": "ADM1",
    "PCLI": "PCLI",
}


def geonames_feature_code(code: Any) -> str:
    return GEONAMES_FEATURE_CODE.get(str(code or "").upper(), "PPL")


SEVERITY_WORDS = {"extreme": 4, "severe": 3, "moderate": 2, "minor": 1, "unknown": 0}
GDACS_SEVERITY = {"red": "Extreme", "orange": "Severe", "green": "Moderate"}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great circle distance in kilometres."""
    radius = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(a)))


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def parse_gdacs_rss(xml_text: str, lat: float, lon: float, radius_km: float = 750.0) -> list[dict[str, Any]]:
    """Turn a GDACS RSS feed into alerts near a coordinate.

    GDACS is a second, worldwide source next to the US-only NWS feed: tropical
    cyclones, floods, wildfires and similar hazards, each already classified
    with a Red/Orange/Green alert level.
    """
    try:
        root = ElementTree.fromstring(xml_text)
    except ElementTree.ParseError as exc:  # pragma: no cover - defensive
        raise UpstreamError(f"gdacs parse error: {exc}") from exc

    alerts: list[dict[str, Any]] = []
    for item in root.iter():
        if _local_name(item.tag) != "item":
            continue
        fields: dict[str, str] = {}
        for child in item:
            fields[_local_name(child.tag)] = (child.text or "").strip()

        point = fields.get("point", "").split()
        try:
            item_lat, item_lon = float(point[0]), float(point[1])
        except (IndexError, ValueError):
            continue
        distance = haversine_km(lat, lon, item_lat, item_lon)
        if distance > radius_km:
            continue

        level = fields.get("alertlevel", "").strip().lower()
        event_type = fields.get("eventtype", "").strip().upper()
        alerts.append(
            {
                "id": fields.get("guid") or fields.get("link") or fields.get("title", ""),
                "event": fields.get("title", "Hazard"),
                "eventType": event_type,
                "severity": GDACS_SEVERITY.get(level, "Unknown"),
                "headline": fields.get("title", ""),
                "description": fields.get("description", ""),
                "area": fields.get("country", ""),
                "onset": fields.get("pubDate", ""),
                "ends": "",
                "instruction": "",
                "sender": "GDACS",
                "source": "GDACS",
                "url": fields.get("link", ""),
                "distanceKm": round(distance),
                "sameCodes": [],
            }
        )
    return alerts


def _polygon_points(text: str) -> list[tuple[float, float]]:
    """CAP polygons are space separated "lat,lon" pairs."""
    points: list[tuple[float, float]] = []
    for chunk in str(text or "").split():
        if "," not in chunk:
            continue
        try:
            lat_text, lon_text = chunk.split(",", 1)
            points.append((float(lat_text), float(lon_text)))
        except ValueError:
            continue
    return points


def _circle(text: str) -> tuple[float, float, float] | None:
    """CAP circles are "lat,lon radius-in-km"."""
    parts = str(text or "").split()
    if len(parts) < 2 or "," not in parts[0]:
        return None
    try:
        lat_text, lon_text = parts[0].split(",", 1)
        return float(lat_text), float(lon_text), float(parts[1])
    except ValueError:
        return None


def point_in_polygon(lat: float, lon: float, points: list[tuple[float, float]]) -> bool:
    """Ray casting on a (lat, lon) ring; works for small areas."""
    if len(points) < 3:
        return False
    inside = False
    j = len(points) - 1
    for i in range(len(points)):
        lat_i, lon_i = points[i]
        lat_j, lon_j = points[j]
        if (lon_i > lon) != (lon_j > lon):
            slope = (lat_j - lat_i) * (lon - lon_i) / (lon_j - lon_i) + lat_i
            if lat < slope:
                inside = not inside
        j = i
    return inside


def _severity_rank(value: Any) -> int:
    return SEVERITY_WORDS.get(str(value or "").strip().lower(), 0)


def parse_cap_alert(xml_text: str, lat: float, lon: float, radius_km: float = 150.0) -> dict[str, Any] | None:
    """Read one CAP 1.2 document and decide whether it covers a coordinate.

    The Filtered Alert Hub publishes CAP alerts from 150+ countries; each one
    carries its own geometry (circle or polygon) and its own severity, which is
    exactly what the map-free alert page needs.
    """
    try:
        root = ElementTree.fromstring(xml_text)
    except ElementTree.ParseError:
        return None
    if _local_name(root.tag) != "alert":
        return None

    info = None
    for child in root:
        if _local_name(child.tag) == "info":
            info = child
            break
    if info is None:
        return None

    fields: dict[str, str] = {}
    polygons: list[list[tuple[float, float]]] = []
    circles: list[tuple[float, float, float]] = []
    areas: list[str] = []
    event_codes: dict[str, str] = {}

    for child in info:
        name = _local_name(child.tag)
        if name == "area":
            for item in child:
                area_name = _local_name(item.tag)
                text = (item.text or "").strip()
                if area_name == "areaDesc" and text:
                    areas.append(text)
                elif area_name == "polygon":
                    points = _polygon_points(text)
                    if len(points) >= 3:
                        polygons.append(points)
                elif area_name == "circle":
                    circle = _circle(text)
                    if circle:
                        circles.append(circle)
        elif name == "eventCode":
            code_name = ""
            code_value = ""
            for item in child:
                if _local_name(item.tag) == "valueName":
                    code_name = (item.text or "").strip().upper()
                elif _local_name(item.tag) == "value":
                    code_value = (item.text or "").strip()
            if code_name and code_value:
                event_codes[code_name] = code_value
        elif name not in fields:
            fields[name] = (child.text or "").strip()

    # Geometry check: keep the alert when the point is inside a polygon, near a
    # vertex, or inside a circle. Alerts without geometry stay (a country-level
    # alert with no area is still the alert for that country).
    distance: float | None = None
    if polygons:
        distance = min(
            min(haversine_km(lat, lon, plat, plon) for plat, plon in ring)
            for ring in polygons
        )
        if point_in_polygon(lat, lon, max(polygons, key=len)):
            distance = 0.0
        if distance > radius_km:
            return None
    elif circles:
        distances = [
            max(0.0, haversine_km(lat, lon, clat, clon) - cradius)
            for clat, clon, cradius in circles
        ]
        distance = min(distances)
        if distance > radius_km:
            return None

    severity = (fields.get("severity") or "Unknown").strip()
    return {
        "id": fields.get("identifier") or fields.get("headline") or "cap",
        "event": fields.get("event") or "Alert",
        "headline": fields.get("headline") or "",
        "description": fields.get("description") or "",
        "instruction": fields.get("instruction") or "",
        "severity": severity,
        "certainty": fields.get("certainty") or "",
        "urgency": fields.get("urgency") or "",
        "area": "; ".join(dict.fromkeys(areas))[:180],
        "onset": fields.get("onset") or fields.get("effective") or "",
        "ends": fields.get("expires") or "",
        "expires": fields.get("expires") or "",
        "sender": fields.get("senderName") or fields.get("sender") or "CAP",
        "source": "ALERT-HUB",
        "url": fields.get("web") or "",
        "easCode": event_codes.get("SAME") or "",
        "distanceKm": None if distance is None else round(distance),
        "sameCodes": [
            code
            for code in re.findall(r"\b\d{6}\b", fields.get("geocode", ""))
        ][:5],
    }


class UpstreamError(RuntimeError):
    """Raised when an upstream service cannot be reached or returns junk."""


class ValidationError(ValueError):
    """Raised for invalid client parameters."""


def validate_coordinates(lat: Any, lon: Any) -> tuple[float, float]:
    try:
        latitude = float(lat)
        longitude = float(lon)
    except (TypeError, ValueError) as exc:
        raise ValidationError("lat and lon must be numbers") from exc
    if not -90.0 <= latitude <= 90.0:
        raise ValidationError("lat must be between -90 and 90")
    if not -180.0 <= longitude <= 180.0:
        raise ValidationError("lon must be between -180 and 180")
    return latitude, longitude


def is_us_coordinate(lat: float, lon: float) -> bool:
    """Rough bounding box for the US, Alaska, Hawaii and Puerto Rico."""
    if 18.0 <= lat <= 72.0 and -180.0 <= lon <= -66.0:
        return True
    return 24.0 <= lat <= 72.0 and -180.0 <= lon <= -60.0


class TTLCache:
    """Small thread-safe TTL cache."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._data: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Any | None:
        with self._lock:
            entry = self._data.get(key)
            if not entry:
                return None
            expires_at, value = entry
            if expires_at <= self._clock():
                self._data.pop(key, None)
                return None
            return value

    def set(self, key: str, value: Any, ttl: float) -> None:
        with self._lock:
            self._data[key] = (self._clock() + ttl, value)

    def clear(self) -> None:
        with self._lock:
            self._data.clear()

    def __len__(self) -> int:
        with self._lock:
            return len(self._data)


@dataclass
class FetchResult:
    data: dict[str, Any]
    cached: bool = False


def _is_public_ip(value: str | None) -> bool:
    """A loopback or LAN address describes the server, not the visitor."""
    if not value:
        return False
    try:
        address = ipaddress.ip_address(value.strip())
    except ValueError:
        return False
    return address.is_global and not address.is_multicast


def _clean_region(name: str, region: str) -> str:
    """Drop a region that only repeats the city it belongs to."""
    parts = [part.strip() for part in (region or "").split(",") if part.strip()]
    kept = [part for part in parts if part.casefold() != (name or "").casefold()]
    return ", ".join(kept)


def ip_place(data: dict[str, Any] | None, source: str = "ip") -> dict[str, Any] | None:
    """Normalise one IP-lookup payload into the place shape the page expects.

    Every provider names the same six facts differently, and each of them
    reports a failure in its own dialect (``{"error": true}``, ``success:
    false``, ``status: "fail"``), so this is the single place that has to know.
    """
    if not isinstance(data, dict) or not data:
        return None
    if data.get("success") is False or data.get("status") in {"fail", "error"}:
        return None

    lat = data.get("latitude", data.get("lat"))
    lon = data.get("longitude", data.get("lon"))
    if lat is None and isinstance(data.get("loc"), str):
        # ipinfo: "lat,lon"
        rec = str(data["loc"]).split(",")
        if len(rec) == 2:
            lat, lon = rec[0], rec[1]
    try:
        lat_f, lon_f = float(lat), float(lon)
    except (TypeError, ValueError):
        return None
    if not (-90 <= lat_f <= 90 and -180 <= lon_f <= 180):
        return None

    name = (
        data.get("city")
        or data.get("town")
        or data.get("locality")
        or data.get("principalSubdivision")
        or data.get("region")
        or data.get("regionName")
        or ""
    )
    if not name:
        return None

    country = data.get("country_name") or ""
    code = data.get("country_code") or data.get("countryCode") or ""
    if not country:
        raw = data.get("country") or ""
        # ipinfo puts the two-letter code in `country`, ipwho the country name.
        if len(str(raw)) == 2:
            code = code or str(raw)
        else:
            country = str(raw)
    timezone_value = data.get("timezone")
    timezone_name = ""
    if isinstance(timezone_value, dict):
        timezone_name = str(timezone_value.get("id") or "")
    elif isinstance(timezone_value, str):
        timezone_name = timezone_value

    region = _clean_region(str(name), str(data.get("region") or data.get("regionName") or ""))
    return {
        "id": f"net-{lat_f:.2f}-{lon_f:.2f}",
        "name": str(name),
        "region": region,
        "country": str(country),
        "countryCode": str(code).upper(),
        "lat": lat_f,
        "lon": lon_f,
        "timezone": timezone_name,
        "population": 0,
        "approximate": True,
        "source": source,
    }


def reverse_place(data: dict[str, Any] | None, source: str = "reverse") -> dict[str, Any] | None:
    """Normalise a reverse-geocoder answer (BigDataCloud or Nominatim)."""
    if not isinstance(data, dict) or not data:
        return None

    def number(key: str) -> float | None:
        try:
            return float(data[key])
        except (KeyError, TypeError, ValueError):
            return None

    lat, lon = number("latitude"), number("longitude")
    address = data.get("address") if isinstance(data.get("address"), dict) else {}

    name = (
        data.get("city")
        or data.get("locality")
        or address.get("city")
        or address.get("town")
        or address.get("village")
        or address.get("municipality")
        or ""
    )
    if lat is None or lon is None:
        return None
    if not name:
        # Without a settlement the pin still means something: the coordinates.
        name = f"{lat:.2f}, {lon:.2f}"
        return {
            "id": f"pin-{lat:.3f}-{lon:.3f}",
            "name": name,
            "region": "",
            "country": "",
            "countryCode": "",
            "lat": lat,
            "lon": lon,
            "timezone": "",
            "population": 0,
            "source": source,
        }

    region_raw = data.get("principalSubdivision") or address.get("state") or address.get("region") or ""
    country = data.get("countryName") or address.get("country") or ""
    code = data.get("countryCode") or address.get("country_code") or ""
    return {
        "id": f"rev-{lat:.3f}-{lon:.3f}",
        "name": str(name),
        "region": _clean_region(str(name), str(region_raw)),
        "country": str(country),
        "countryCode": str(code).upper(),
        "lat": lat,
        "lon": lon,
        "timezone": "",
        "population": 0,
        "source": source,
    }


class OpenMeteoClient:
    """Client for Open-Meteo, the Open-Meteo geocoder and NWS alerts."""

    def __init__(
        self,
        timeout: float = 6.0,
        opener: Callable[..., Any] | None = None,
        clock: Callable[[], float] = time.monotonic,
        geonames: bool = False,
        geonames_user: str | None = None,
    ) -> None:
        self.timeout = timeout
        self._opener = opener or urllib.request.urlopen
        self.cache = TTLCache(clock=clock)
        self.geonames_enabled = geonames
        self.geonames_user = geonames_user or os.environ.get(
            "INTELLISTAR_GEONAMES_USER", "demo"
        )

    # ------------------------------------------------------------------

    def _get_json(self, url: str, headers: dict[str, str] | None = None) -> dict[str, Any]:
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **(headers or {})})
        try:
            with self._opener(request, timeout=self.timeout) as response:
                payload = response.read()
        except urllib.error.HTTPError as exc:
            raise UpstreamError(f"upstream HTTP {exc.code}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise UpstreamError(f"upstream unreachable: {exc}") from exc

        try:
            data = json.loads(payload.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise UpstreamError("upstream returned invalid JSON") from exc
        if not isinstance(data, dict):
            raise UpstreamError("upstream returned an unexpected payload")
        if data.get("error"):
            raise UpstreamError(str(data.get("reason") or data.get("error")))
        return data

    # ------------------------------------------------------------------

    def forecast_url(self, lat: float, lon: float) -> str:
        query = urllib.parse.urlencode(
            {
                "latitude": f"{lat:.4f}",
                "longitude": f"{lon:.4f}",
                "current": FORECAST_FIELDS["current"],
                "hourly": FORECAST_FIELDS["hourly"],
                "daily": FORECAST_FIELDS["daily"],
                "timezone": "auto",
                "forecast_days": 8,
                "temperature_unit": "celsius",
                "wind_speed_unit": "kmh",
                "precipitation_unit": "mm",
            },
            safe=",",
        )
        return f"{FORECAST_URL}?{query}"

    def archive_url(self, lat: float, lon: float, date: str) -> str:
        params = urllib.parse.urlencode(
            {
                "latitude": f"{lat:.4f}",
                "longitude": f"{lon:.4f}",
                "start_date": date,
                "end_date": date,
                "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
                "timezone": "auto",
                "temperature_unit": "celsius",
                "precipitation_unit": "mm",
            }
        )
        return f"{ARCHIVE_URL}?{params}"

    def archive(self, lat: Any, lon: Any, date: str) -> FetchResult:
        """One past day from the archive API — the same day a year ago."""
        latitude, longitude = validate_coordinates(lat, lon)
        day = str(date or "").strip()
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
            raise ValidationError("date must look like 2025-12-11")
        key = f"archive:{latitude:.4f}:{longitude:.4f}:{day}"
        cached = self.cache.get(key)
        if cached is not None:
            return FetchResult(cached, cached=True)
        data = self._get_json(self.archive_url(latitude, longitude, day))
        if "daily" not in data:
            raise UpstreamError("archive payload is missing the daily section")
        data["_source"] = "open-meteo-archive"
        # Yesterday does not change: keep it far longer than a forecast.
        self.cache.set(key, data, ttl=86400)
        return FetchResult(data)

    def forecast(self, lat: float, lon: float) -> FetchResult:
        latitude, longitude = validate_coordinates(lat, lon)
        key = f"forecast:{latitude:.4f}:{longitude:.4f}"
        cached = self.cache.get(key)
        if cached is not None:
            return FetchResult(cached, cached=True)

        data = self._get_json(self.forecast_url(latitude, longitude))
        if "current" not in data or "hourly" not in data or "daily" not in data:
            raise UpstreamError("forecast payload is missing sections")
        data["_source"] = "open-meteo"
        self.cache.set(key, data, ttl=300)
        return FetchResult(data)

    # ------------------------------------------------------------------

    # ------------------------------------------------------------------
    # Where am I, when the device will not say
    # ------------------------------------------------------------------

    def ip_location_urls(self, lang: str = "id", client_ip: str | None = None) -> list[tuple[str, str]]:
        """Provider URLs in the order they are tried, as (url, source) pairs.

        The visitor's address is only forwarded when it is public; behind a
        local server the client is 127.0.0.1, and asking "where is 127.0.0.1?"
        would earn a useless answer — the provider's view of the server's own
        egress address is exactly the visitor's network anyway.
        """
        ip = client_ip.strip() if _is_public_ip(client_ip) else None
        pairs = [
            (f"https://ipapi.co/{ip}/json/" if ip else IP_LOOKUP_URL, "ipapi"),
            (
                f"https://ipwho.is/{ip}?lang={lang}" if ip else f"{IP_LOOKUP_WHOIS}?lang={lang}",
                "ipwho",
            ),
            (f"https://ipinfo.io/{ip}/json" if ip else IP_LOOKUP_INFO, "ipinfo"),
        ]
        fields = "status,message,country,countryCode,regionName,city,lat,lon,timezone"
        pairs.append(
            (
                f"{IP_LOOKUP_PLAIN}{ip}?lang={lang}&fields={fields}"
                if ip
                else f"{IP_LOOKUP_PLAIN}?lang={lang}&fields={fields}",
                "ip-api",
            )
        )
        return pairs

    def ip_location(self, lang: str = "id", client_ip: str | None = None) -> dict[str, Any]:
        """City from the connection. Raises UpstreamError when every provider fails."""
        errors: list[str] = []
        for url, source in self.ip_location_urls(lang, client_ip):
            try:
                data = self._get_json(url)
            except UpstreamError as exc:
                errors.append(f"{source}: {exc}")
                continue
            place = ip_place(data, source)
            if place:
                return place
            errors.append(f"{source}: payload had no city or coordinates")
        raise UpstreamError("; ".join(errors) or "no IP lookup answered")

    def reverse_urls(self, lat: float, lon: float, lang: str = "id") -> list[tuple[str, str]]:
        return [
            (
                f"{REVERSE_URL}?"
                + urllib.parse.urlencode(
                    {
                        "latitude": f"{lat:.5f}",
                        "longitude": f"{lon:.5f}",
                        "localityLanguage": lang,
                    }
                ),
                "bigdatacloud",
            ),
            (
                f"{NOMINATIM_REVERSE_URL}?"
                + urllib.parse.urlencode(
                    {
                        "format": "jsonv2",
                        "lat": f"{lat:.5f}",
                        "lon": f"{lon:.5f}",
                        "zoom": 10,
                        "addressdetails": 1,
                        "accept-language": lang,
                    }
                ),
                "nominatim",
            ),
        ]

    def reverse_location(self, lat: float, lon: float, lang: str = "id") -> dict[str, Any]:
        """Place name for a point. Raises UpstreamError when every provider fails."""
        errors: list[str] = []
        for url, source in self.reverse_urls(lat, lon, lang):
            try:
                data = self._get_json(url)
            except UpstreamError as exc:
                errors.append(f"{source}: {exc}")
                continue
            place = reverse_place(data, source)
            if place:
                return place
            errors.append(f"{source}: payload had no name")
        raise UpstreamError("; ".join(errors) or "no reverse geocoder answered")

    def geocode_url(self, query: str, lang: str = "id") -> str:
        params = urllib.parse.urlencode(
            {"name": query, "count": 8, "language": lang, "format": "json"}
        )
        return f"{GEOCODING_URL}?{params}"

    def geonames_url(self, query: str, lang: str = "id") -> str:
        params = urllib.parse.urlencode(
            {
                "name_startsWith": query,
                "maxRows": 10,
                "featureClass": "P",
                "orderby": "population",
                "lang": "id" if lang == "id" else "en",
                "username": self.geonames_user,
            }
        )
        return f"{GEONAMES_URL}?{params}"

    def geonames(self, query: str, lang: str = "id") -> list[dict[str, Any]]:
        """Place search via GeoNames. Raises UpstreamError when unusable."""
        data = self._get_json(self.geonames_url(query, lang))
        status = data.get("status") if isinstance(data, dict) else None
        if isinstance(status, dict):
            # GeoNames answers 200 with an error object (bad username, quota).
            raise UpstreamError(str(status.get("message") or "geonames error"))

        results: list[dict[str, Any]] = []
        for item in (data.get("geonames") or []) if isinstance(data, dict) else []:
            if not isinstance(item, dict):
                continue
            name = item.get("name") or item.get("toponymName")
            try:
                latitude = float(item.get("lat"))
                longitude = float(item.get("lng"))
            except (TypeError, ValueError):
                continue
            if not name:
                continue
            results.append(
                {
                    "id": f"gn-{item.get('geonameId', len(results))}",
                    "name": name,
                    "region": ", ".join(
                        part
                        for part in (item.get("adminName1"), item.get("adminName2"))
                        if isinstance(part, str) and part
                    ),
                    "country": item.get("countryName") or "",
                    "countryCode": (item.get("countryCode") or "").upper(),
                    "lat": latitude,
                    "lon": longitude,
                    "timezone": "",
                    "population": int(item.get("population") or 0),
                    "featureCode": geonames_feature_code(item.get("fcode")),
                }
            )
        return results

    def geocode(self, query: str, lang: str = "id") -> list[dict[str, Any]]:
        text = (query or "").strip()
        if len(text) < 2:
            raise ValidationError("query must contain at least two characters")
        if len(text) > 120:
            raise ValidationError("query is too long")
        lang = "id" if lang not in {"id", "en", "de", "fr", "es", "pt", "it", "ru"} else lang

        key = f"geo:{lang}:{text.lower()}"
        cached = self.cache.get(key)
        if cached is not None:
            return cached

        region = find_region(text)
        if region is not None:
            results = [region_place(region)]
            self.cache.set(key, results, ttl=86400)
            return results

        data = self._get_json(self.geocode_url(text, lang))
        results = []
        for item in data.get("results") or []:
            if not isinstance(item, dict):
                continue
            name = item.get("name")
            latitude = item.get("latitude")
            longitude = item.get("longitude")
            if not name or not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)):
                continue
            region = ", ".join(
                part for part in (item.get("admin1"), item.get("admin2")) if isinstance(part, str) and part
            )
            results.append(
                {
                    "id": f"om-{item.get('id', len(results))}",
                    "name": name,
                    "region": region,
                    "country": item.get("country") or "",
                    "countryCode": item.get("country_code") or "",
                    "lat": float(latitude),
                    "lon": float(longitude),
                    "timezone": item.get("timezone") or "",
                    "population": int(item.get("population") or 0),
                    "featureCode": item.get("feature_code") or "",
                }
            )
        if self.geonames_enabled:
            try:
                results.extend(self.geonames(text, lang))
            except UpstreamError:
                # GeoNames is an enhancement, never a hard requirement: a bad
                # username or the daily quota must not break place search.
                pass

        # The same city can come back from both services; keep the first copy.
        seen: set[str] = set()
        unique: list[dict[str, Any]] = []
        for place in results:
            dedupe_key = f"{place['name'].lower()}|{round(place['lat'], 2)}|{round(place['lon'], 2)}"
            if dedupe_key in seen:
                continue
            seen.add(dedupe_key)
            unique.append(place)

        results = rank_places(unique, text)
        self.cache.set(key, results, ttl=86400)
        return results

    def _get_text(self, url: str, timeout: float | None = None) -> str:
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with self._opener(request, timeout=timeout or self.timeout) as response:
                return response.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            raise UpstreamError(f"upstream status {exc.code}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise UpstreamError(f"upstream unreachable: {exc}") from exc

    def global_alerts(self, lat: float, lon: float, radius_km: float = 750.0) -> list[dict[str, Any]]:
        """Worldwide hazards from GDACS near a coordinate (never raises).

        The feed is the same for every location, so it is cached for five
        minutes and only filtered per coordinate; a slow or broken GDACS must
        never delay the NWS alerts next to it.
        """
        text = self.cache.get("gdacs:rss")
        if text is None:
            try:
                text = self._get_text(GDACS_URL, timeout=3.5)
            except UpstreamError:
                return []
            self.cache.set("gdacs:rss", text, ttl=300.0)
        try:
            return parse_gdacs_rss(text, lat, lon, radius_km)
        except UpstreamError:
            return []

    def _rss_items(self, text: str) -> list[dict[str, str]]:
        """Minimal RSS reader: title, description, link and date per item."""
        try:
            root = ElementTree.fromstring(text)
        except ElementTree.ParseError:
            return []
        items: list[dict[str, str]] = []
        for node in root.iter():
            if _local_name(node.tag) != "item":
                continue
            fields = {}
            for child in node:
                fields[_local_name(child.tag)] = (child.text or "").strip()
            if fields.get("link") or fields.get("title"):
                items.append(fields)
        return items

    def alert_hub_alerts(
        self,
        lat: float,
        lon: float,
        country_code: str | None = None,
        radius_km: float = 150.0,
        limit: int = 3,
    ) -> list[dict[str, Any]]:
        """Worldwide CAP alerts from If the Filtered Alert Hub (alert-hub.org).

        The hub aggregates national CAP feeds into one RSS file; every item
        links to the original CAP document, which carries the geometry and the
        severity. Items are pre-filtered by the country of the selected place so
        only a handful of documents are ever downloaded.
        """
        cc = str(country_code or "").strip().lower()
        if not cc:
            return []
        text = self.cache.get("alerthub:rss")
        if text is None:
            try:
                text = self._get_text(ALERT_HUB_RSS, timeout=4.0)
            except UpstreamError:
                return []
            self.cache.set("alerthub:rss", text, ttl=300.0)

        marker = f"/{cc}-"
        candidates = [item for item in self._rss_items(text) if marker in item.get("link", "")]
        if not candidates:
            return []
        candidates = candidates[:6]

        def load(item: dict[str, str]) -> dict[str, Any] | None:
            url = item.get("link", "")
            if not url.startswith("https://"):
                return None
            cached = self.cache.get(f"cap:{url}")
            if cached is None:
                try:
                    cached = self._get_text(url, timeout=4.0)
                except UpstreamError:
                    return None
                self.cache.set(f"cap:{url}", cached, ttl=1800.0)
            alert = parse_cap_alert(cached, lat, lon, radius_km)
            if alert and not alert.get("url"):
                alert["url"] = url
            return alert

        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(load, candidates))

        alerts = [alert for alert in results if alert]
        alerts.sort(key=lambda alert: _severity_rank(alert.get("severity")), reverse=True)
        return alerts[:limit]

    # ------------------------------------------------------------------

    def alerts(self, lat: float, lon: float) -> list[dict[str, Any]]:
        latitude, longitude = validate_coordinates(lat, lon)
        if not is_us_coordinate(latitude, longitude):
            # api.weather.gov only covers the United States.
            return []

        key = f"alerts:{latitude:.3f}:{longitude:.3f}"
        cached = self.cache.get(key)
        if cached is not None:
            return cached

        url = f"{ALERTS_URL}?point={latitude:.4f},{longitude:.4f}"
        try:
            data = self._get_json(url, headers={"Accept": "application/geo+json"})
        except UpstreamError:
            return []

        alerts = []
        for feature in (data.get("features") or [])[:5]:
            props = feature.get("properties") if isinstance(feature, dict) else None
            if not isinstance(props, dict):
                continue
            geocode = props.get("geocode") if isinstance(props.get("geocode"), dict) else {}
            same_codes = [
                str(code)
                for code in (geocode.get("SAME") or [])
                if isinstance(code, str) and code.isdigit() and len(code) == 6
            ]
            alerts.append(
                {
                    "id": feature.get("id") or props.get("id") or "",
                    "event": props.get("event") or "Weather Alert",
                    "headline": props.get("headline") or "",
                    "description": props.get("description") or "",
                    "instruction": props.get("instruction") or "",
                    "severity": props.get("severity") or "",
                    "certainty": props.get("certainty") or "",
                    "urgency": props.get("urgency") or "",
                    "area": props.get("areaDesc") or "",
                    "onset": props.get("onset") or props.get("effective") or "",
                    "ends": props.get("ends") or props.get("expires") or "",
                    "expires": props.get("expires") or "",
                    "sender": props.get("senderName") or "",
                    "source": "NWS",
                    "sameCodes": same_codes,
                }
            )
        self.cache.set(key, alerts, ttl=120)
        return alerts


# ---------------------------------------------------------------------------
# EAS Tools TTS (https://eas.tools/tts-docs.html)
#
# The browser normally posts straight to the community service, but a CORS
# header or a strict network policy can get in the way. This proxy also caches
# the rendered audio, which matters because the service allows 50 successful
# requests per IP per day.
# ---------------------------------------------------------------------------

TTS_VOICES = frozenset({"james", "paul", "julie", "kate"})
TTS_MAX_CHARS = 1200
TTS_LINK_RE = re.compile(
    r"""id=["']downloadlink["'][^>]*>\s*<a[^>]+href=["']([^"']+)["']""", re.IGNORECASE
)
TTS_ERROR_RE = re.compile(
    r"""<span id=["']jsonErrorMsg["']>([\s\S]*?)</span>""", re.IGNORECASE
)


def clean_tts_text(text: Any) -> str:
    """Strip markup the VoiceText engine would read out loud."""
    cleaned = re.sub(r"<[^>]*>", " ", str(text or ""))
    cleaned = re.sub(r"[<>]", " ", cleaned)
    cleaned = cleaned.replace("&", " and ")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip()


def extract_tts_download_link(html: str) -> str | None:
    match = TTS_LINK_RE.search(html or "")
    return match.group(1) if match else None


def extract_tts_error(html: str) -> str | None:
    match = TTS_ERROR_RE.search(html or "")
    if not match:
        return None
    cleaned = re.sub(r"<[^>]+>", " ", match.group(1))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or None


class EasTtsClient:
    """Render speech with the EAS Tools (VoiceText) service."""

    def __init__(
        self,
        timeout: float = 30.0,
        opener: Callable[..., Any] | None = None,
        clock: Callable[[], float] = time.monotonic,
        cache_ttl: float = 8 * 3600.0,
    ) -> None:
        self.timeout = timeout
        self._opener = opener or urllib.request.build_opener()
        self._clock = clock
        self._cache = TTLCache(clock=clock)
        self.cache_ttl = cache_ttl

    def _open(self, request: urllib.request.Request) -> tuple[bytes, str]:
        opener = self._opener
        try:
            if callable(getattr(opener, "open", None)):
                response = opener.open(request, timeout=self.timeout)
            else:  # a plain callable, which is how the tests inject a fake
                response = opener(request, timeout=self.timeout)
            with response:
                content_type = response.headers.get("Content-Type", "")
                return response.read(), content_type
        except urllib.error.HTTPError as exc:
            raise UpstreamError(f"tts status {exc.code}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise UpstreamError(f"tts unreachable: {exc}") from exc

    def synthesize(self, text: Any, voice: str = "james") -> tuple[bytes, str]:
        spoken = clean_tts_text(text)
        if not spoken:
            raise ValidationError("text is required")
        if len(spoken) > TTS_MAX_CHARS:
            raise ValidationError(f"text must be at most {TTS_MAX_CHARS} characters")
        if voice not in TTS_VOICES:
            raise ValidationError("unsupported voice")

        key = f"{voice}:{spoken}"
        cached = self._cache.get(key)
        if cached is not None:
            return cached

        payload = urllib.parse.urlencode(
            {"text": spoken, "voice": voice, "useOverrideTZ": "UTC"}
        ).encode("utf-8")
        request = urllib.request.Request(
            TTS_URL,
            data=payload,
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Accept": "*/*",
                "User-Agent": USER_AGENT,
            },
            method="POST",
        )
        body, content_type = self._open(request)

        if "audio" in content_type.lower() and body:
            result = (body, content_type)
        else:
            html = body.decode("utf-8", "replace")
            error = extract_tts_error(html)
            if error:
                raise UpstreamError(f"tts rejected the request: {error}")
            link = extract_tts_download_link(html)
            if not link:
                raise UpstreamError("tts returned no audio")
            audio, audio_type = self._open(
                urllib.request.Request(
                    TTS_ASSET_BASE + link.lstrip("./"),
                    headers={"User-Agent": USER_AGENT},
                )
            )
            if not audio:
                raise UpstreamError("tts audio was empty")
            result = (audio, audio_type or "audio/wav")

        self._cache.set(key, result, self.cache_ttl)
        return result
