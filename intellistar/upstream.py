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
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
ALERTS_URL = "https://api.weather.gov/alerts/active"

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


class OpenMeteoClient:
    """Client for Open-Meteo, the Open-Meteo geocoder and NWS alerts."""

    def __init__(
        self,
        timeout: float = 6.0,
        opener: Callable[..., Any] | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.timeout = timeout
        self._opener = opener or urllib.request.urlopen
        self.cache = TTLCache(clock=clock)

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

    def geocode_url(self, query: str, lang: str = "id") -> str:
        params = urllib.parse.urlencode(
            {"name": query, "count": 8, "language": lang, "format": "json"}
        )
        return f"{GEOCODING_URL}?{params}"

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
                }
            )
        results.sort(key=lambda place: place["population"], reverse=True)
        self.cache.set(key, results, ttl=86400)
        return results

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
            alerts.append(
                {
                    "event": props.get("event") or "Weather Alert",
                    "headline": props.get("headline") or "",
                    "description": props.get("description") or "",
                    "severity": props.get("severity") or "",
                    "area": props.get("areaDesc") or "",
                    "expires": props.get("expires") or "",
                    "sender": props.get("senderName") or "",
                }
            )
        self.cache.set(key, alerts, ttl=120)
        return alerts
