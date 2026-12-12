"""Generate intellistar/nowjson.py from the show's own tables.

Run once (and again if the WMO table in the show changes):

    python3 tools/gen_nowjson.py

Keeping the generator in the repo means the endpoint's labels can never drift
from what the broadcast prints: they are copied, not retyped.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
I18N = ROOT / "web" / "js" / "i18n.js"
WEATHER = ROOT / "web" / "js" / "weather.js"
TARGET = ROOT / "intellistar" / "nowjson.py"

HEAD = '''"""now.json — the smallest honest description of what is happening outside.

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
'''

BODY = '''}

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
'''


def labels(block: str) -> dict[str, str]:
    return dict(re.findall(r"'wx\.(\d+)':\s*'([^']*)'", block))


def main() -> int:
    i18n = I18N.read_text(encoding="utf-8")
    weather = WEATHER.read_text(encoding="utf-8")

    start_id = i18n.index("  id: {")
    start_en = i18n.index("  en: {")
    end_en = i18n.index("\n};", start_en)
    id_labels = labels(i18n[start_id:start_en])
    en_labels = labels(i18n[start_en:end_en])

    icons_start = weather.index("const ICONS = {")
    icons_block = weather[icons_start : weather.index("};", icons_start)]
    icons = {
        match[0]: (match[1], match[2])
        for match in re.findall(r"(\d+): \['([a-z_]+)', '([a-z_]+)'\]", icons_block)
    }

    codes = sorted({int(code) for code in [*id_labels, *en_labels, *icons]})
    rows = []
    for code in codes:
        day, night = icons.get(str(code), ("na", "nt_na"))
        rows.append(
            f"    {code}: ({id_labels.get(str(code), '')!r}, "
            f"{en_labels.get(str(code), '')!r}, {day!r}, {night!r}),"
        )

    TARGET.write_text(HEAD + "\n".join(rows) + "\n" + BODY, encoding="utf-8")
    print(f"wrote {TARGET.relative_to(ROOT)} with {len(codes)} conditions")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
