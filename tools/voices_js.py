#!/usr/bin/env python3
"""Write `web/js/voices.js` from the Python voice catalogue.

The browser asks `GET /api/tts/voices` for the list, which is perfect with
`server.py` but leaves a static host (GitHub Pages) with nothing. This script
bakes the same catalogue into a plain ES module so the setup screen offers
every voice either way.

    python3 tools/voices_js.py          # rewrite the file
    python3 tools/voices_js.py --check  # fail if it is out of date (used by tests)

`intellistar/tts.py` stays the single source of truth; `tests/test_voices.py`
runs the check so the two cannot drift.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "web" / "js" / "voices.js"

sys.path.insert(0, str(ROOT))

from intellistar.tts import VOICES  # noqa: E402


def render() -> str:
    rows = []
    for voice in VOICES:
        entry = {
            "id": voice.id,
            "label": voice.label,
            "locale": voice.locale,
            "language": voice.language,
            "gender": voice.gender,
            "provider": voice.provider,
            "group": voice.group,
        }
        rows.append("  " + json.dumps(entry, ensure_ascii=False) + ",")
    body = "\n".join(rows)
    return (
        "/**\n"
        " * voices.js — the narration catalogue, without a server.\n"
        " *\n"
        " * Generated from `intellistar/tts.py` by `tools/voices_js.py`; do not edit by\n"
        " * hand. The app still prefers `GET /api/tts/voices` when `server.py` is running\n"
        " * (the server is the authority), but a static host has no such endpoint, and a\n"
        " * setup screen with four voices is not the same product as one with sixty-three.\n"
        " *\n"
        " * `provider` decides how the voice is played: `edge` and `eas` need the server's\n"
        " * `/api/tts` proxy and fall back to Google in the same language without it;\n"
        " * `google` works straight from the browser.\n"
        " */\n\n"
        "export const STATIC_VOICES = [\n"
        f"{body}\n"
        "];\n"
    )


def main(argv: list[str]) -> int:
    text = render()
    if "--check" in argv:
        current = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if current != text:
            print(f"{TARGET} is out of date — run `python3 tools/voices_js.py`", file=sys.stderr)
            return 1
        print(f"{TARGET.name} matches the Python catalogue ({len(VOICES)} voices)")
        return 0
    TARGET.write_text(text, encoding="utf-8")
    print(f"wrote {TARGET.relative_to(ROOT)} · {len(VOICES)} voices")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
