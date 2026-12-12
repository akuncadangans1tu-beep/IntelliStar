"""now.json — the smallest honest description of what is happening outside.

Overlays (an OBS text source, a Stream Deck, a second screen) should not have to
re-implement the emulator to show one number. This module turns an Open-Meteo
forecast payload into a flat, stable record.

The condition labels and icon names are the same ones the broadcast uses:
`web/js/i18n.js` holds `wx.<code>` and `web/js/weather.js` holds the icon pair.
The table below is generated from both by `tools/gen_nowjson.py`, and checked
against them by `tests/test_nowjson.py`, so a new code in the show cannot
quietly go missing here.
"""

from __future__ import annotations

from typing import Any

# code: (Indonesian label, English label, day icon, night icon)
CONDITIONS: dict[int, tuple[str, str, str, str]] = {
    0: ('Cerah', 'Clear', 'sunny', 'nt_clear'),
    1: ('Cerah Berawan', 'Mostly Clear', 'mostlysunny', 'nt_mostlysunny'),
    2: ('Berawan Sebagian', 'Partly Cloudy', 'partlycloudy', 'nt_partlycloudy'),
    3: ('Mendung', 'Overcast', 'cloudy', 'nt_cloudy'),
    45: ('Berkabut', 'Fog', 'fog', 'nt_fog'),
    48: ('Kabut Beku', 'Freezing Fog', 'fog', 'nt_fog'),
    51: ('Gerimis Ringan', 'Light Drizzle', 'chancerain', 'nt_chancerain'),
    53: ('Gerimis', 'Drizzle', 'rain', 'nt_rain'),
    55: ('Gerimis Lebat', 'Heavy Drizzle', 'rain', 'nt_rain'),
    56: ('Gerimis Beku', 'Freezing Drizzle', 'sleet', 'nt_sleet'),
    57: ('Gerimis Beku Lebat', 'Heavy Freezing Drizzle', 'sleet', 'nt_sleet'),
    61: ('Hujan Ringan', 'Light Rain', 'chancerain', 'nt_chancerain'),
    63: ('Hujan', 'Rain', 'rain', 'nt_rain'),
    65: ('Hujan Lebat', 'Heavy Rain', 'rain', 'nt_rain'),
    66: ('Hujan Beku', 'Freezing Rain', 'sleet', 'nt_sleet'),
    67: ('Hujan Beku Lebat', 'Heavy Freezing Rain', 'sleet', 'nt_sleet'),
    71: ('Salju Ringan', 'Light Snow', 'snow', 'nt_snow'),
    73: ('Salju', 'Snow', 'snow', 'nt_snow'),
    75: ('Salju Lebat', 'Heavy Snow', 'snow', 'nt_snow'),
    77: ('Butiran Salju', 'Snow Grains', 'flurries', 'nt_flurries'),
    80: ('Hujan Lokal Ringan', 'Light Rain Showers', 'chancerain', 'nt_chancerain'),
    81: ('Hujan Lokal', 'Rain Showers', 'rain', 'nt_rain'),
    82: ('Hujan Lokal Lebat', 'Heavy Rain Showers', 'rain', 'nt_rain'),
    85: ('Hujan Salju Ringan', 'Light Snow Showers', 'chancesnow', 'nt_chancesnow'),
    86: ('Hujan Salju Lebat', 'Heavy Snow Showers', 'snow', 'nt_snow'),
    95: ('Hujan Petir', 'Thunderstorms', 'tstorms', 'nt_tstorms'),
    96: ('Hujan Petir dan Es', 'Thunderstorms with Hail', 'tstorms', 'nt_tstorms'),
    99: ('Hujan Petir dan Es Lebat', 'Severe Thunderstorms with Hail', 'tstorms', 'nt_tstorms'),
}

COMPASS = (
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
)


def condition(code: Any, lang: str = "id") -> tuple[str, str, str, str]:
    """(label, label in the other language, day icon, night icon) for a WMO code."""
    try:
        number = int(code)
    except (TypeError, ValueError):
        number = -1
    label_id, label_en, day_icon, night_icon = CONDITIONS.get(
        number, ("Tidak diketahui", "Unknown", "na", "nt_na")
    )
    if lang == "en":
        return label_en, label_id, day_icon, night_icon
    return label_id, label_en, day_icon, night_icon


def compass(degrees: Any) -> str:
    """Wind direction as a compass point, the way the LDL says it."""
    try:
        value = float(degrees) % 360
    except (TypeError, ValueError):
        return ""
    return COMPASS[int((value + 11.25) // 22.5) % 16]


def _celsius(value: Any) -> float | None:
    try:
        return round(float(value), 1)
    except (TypeError, ValueError):
        return None


def _number(value: Any, digits: int = 1) -> float | None:
    try:
        return round(float(value), digits)
    except (TypeError, ValueError):
        return None


def _pair(celsius: float | None) -> dict[str, float] | None:
    """Celsius and Fahrenheit together: the reader should not have to convert."""
    if celsius is None:
        return None
    return {"c": celsius, "f": round(celsius * 9 / 5 + 32, 1)}


def _first(values: Any) -> Any:
    """Today's figure is the first entry of the daily series."""
    if isinstance(values, (list, tuple)) and values:
        return values[0]
    return None


def now_payload(
    forecast: dict[str, Any],
    *,
    lang: str = "id",
    place: dict[str, Any] | None = None,
    alerts: int = 0,
    updated: int = 0,
) -> dict[str, Any]:
    """Flatten an Open-Meteo payload into one record per moment.

    Nothing here is guessed: a reading the upstream did not send stays `null`
    rather than becoming a zero, so an overlay can hide it instead of lying.
    """
    lang = "en" if lang == "en" else "id"
    forecast = forecast or {}
    current = forecast.get("current") or {}
    daily = forecast.get("daily") or {}

    code = current.get("weather_code")
    label, label_other, day_icon, night_icon = condition(code, lang)
    is_day = current.get("is_day")
    is_day = True if is_day is None else bool(is_day)

    wind_kmh = _number(current.get("wind_speed_10m"))
    precip_mm = _number(current.get("precipitation"), 2)
    pressure_hpa = _number(current.get("pressure_msl"), 1)
    code_number = None
    try:
        code_number = int(code)
    except (TypeError, ValueError):
        code_number = None

    return {
        "ok": True,
        "lang": lang,
        "place": place or {},
        "observed": current.get("time") or "",
        "is_day": is_day,
        "temperature": _pair(_celsius(current.get("temperature_2m"))),
        "feels_like": _pair(_celsius(current.get("apparent_temperature"))),
        "condition": {
            "code": code_number,
            "label": label,
            "label_other": label_other,
            "icon": day_icon if is_day else night_icon,
        },
        "humidity": _number(current.get("relative_humidity_2m"), 0),
        "cloud_cover": _number(current.get("cloud_cover"), 0),
        "precipitation": {
            "mm": precip_mm,
            "in": round(precip_mm / 25.4, 2) if precip_mm is not None else None,
        },
        "wind": {
            "kmh": wind_kmh,
            "mph": round(wind_kmh / 1.609344, 1) if wind_kmh is not None else None,
            "degrees": _number(current.get("wind_direction_10m"), 0),
            "compass": compass(current.get("wind_direction_10m")),
            "gust_kmh": _number(current.get("wind_gusts_10m")),
        },
        "pressure": {
            "hpa": pressure_hpa,
            "inhg": round(pressure_hpa / 33.8639, 2) if pressure_hpa is not None else None,
        },
        "today": {
            "high": _pair(_celsius(_first(daily.get("temperature_2m_max")))),
            "low": _pair(_celsius(_first(daily.get("temperature_2m_min")))),
        },
        "alerts": int(alerts or 0),
        "updated": int(updated or 0),
        "source": "open-meteo",
    }
