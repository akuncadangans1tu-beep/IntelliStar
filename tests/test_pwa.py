"""Installable and offline: the manifest, the icons, and the service worker.

An app that is installed on a phone is expected to open without a network. The
risky part is the cache: a stale file is worse than no file, so the worker's
version has to travel with the build and the old caches must be dropped.

Nothing here needs a browser — the contract is in the files.
"""

from __future__ import annotations

import json
import re
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
MANIFEST = json.loads((WEB / "manifest.webmanifest").read_text(encoding="utf-8"))
SW = (WEB / "sw.js").read_text(encoding="utf-8")
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")
MARKUP = (WEB / "index.html").read_text(encoding="utf-8")
PACKAGE = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
INIT = (ROOT / "intellistar" / "__init__.py").read_text(encoding="utf-8")


def png_size(path: Path) -> tuple[int, int]:
    """Width and height straight out of the PNG header."""
    with path.open("rb") as handle:
        header = handle.read(24)
    if header[:8] != b"\x89PNG\r\n\x1a\n":
        raise AssertionError(f"{path.name} is not a PNG")
    return struct.unpack(">II", header[16:24])


class ManifestTest(unittest.TestCase):
    def test_it_can_be_installed(self):
        self.assertEqual(MANIFEST["display"], "standalone")
        self.assertTrue(MANIFEST["start_url"])
        self.assertTrue(MANIFEST["name"])
        self.assertTrue(MANIFEST["short_name"])
        self.assertEqual(MANIFEST["scope"], "./")
        self.assertEqual(MANIFEST["theme_color"], "#142c44")

    def test_the_icons_exist_at_the_sizes_they_claim(self):
        sizes = set()
        for icon in MANIFEST["icons"]:
            path = WEB / icon["src"]
            self.assertTrue(path.exists(), icon["src"])
            width, height = png_size(path)
            expected = icon["sizes"].split("x")
            self.assertEqual((str(width), str(height)), (expected[0], expected[1]), icon["src"])
            sizes.add(icon["sizes"])
        # Android and Chrome both want these two before they offer to install.
        self.assertIn("192x192", sizes)
        self.assertIn("512x512", sizes)
        self.assertTrue(any(icon.get("purpose") == "maskable" for icon in MANIFEST["icons"]))

    def test_the_page_points_at_it(self):
        self.assertIn('rel="manifest" href="manifest.webmanifest"', MARKUP)
        self.assertIn('name="theme-color"', MARKUP)
        self.assertIn("icons/apple-touch-icon.png", MARKUP)

    def test_the_icons_are_generated_not_hand_drawn(self):
        generator = (ROOT / "tools" / "gen_icons.py").read_text(encoding="utf-8")
        self.assertIn("def icon(", generator)
        self.assertIn("akkopro-light.ttf", generator)


class ServiceWorkerTest(unittest.TestCase):
    def test_the_cache_is_named_after_the_build(self):
        version = re.search(r"const VERSION = '([^']+)';", SW).group(1)
        self.assertEqual(version, PACKAGE["version"])
        self.assertEqual(version, re.search(r'__version__ = "([^"]+)"', INIT).group(1))
        self.assertIn("const CACHE = `intellistar-${VERSION}`;", SW)

    def test_a_new_build_drops_the_old_cache(self):
        self.assertIn("caches.keys()", SW)
        self.assertIn("name !== CACHE", SW)
        self.assertIn("caches.delete(name)", SW)
        # The worker must not wait for every tab to close before updating.
        self.assertIn("self.skipWaiting()", SW)
        self.assertIn("self.clients.claim()", SW)

    def test_the_shell_is_stored_on_install(self):
        start = SW.index("const SHELL = [")
        shell = SW[start : SW.index("];", start)]
        for entry in ("'./'", "'index.html'", "'manifest.webmanifest'", "'css/style.css'", "'js/app.js'"):
            self.assertIn(entry, shell, entry)
        self.assertIn("cache.add(", SW)

    def test_a_forecast_is_never_served_stale(self):
        self.assertIn(r"const UNSTABLE = /\/api\//;", SW)
        self.assertIn("if (UNSTABLE.test(url.pathname)) return;", SW)

    def test_an_offline_navigation_still_opens_the_app(self):
        self.assertIn("request.mode === 'navigate'", SW)
        self.assertIn("cache.match('index.html')", SW)

    def test_an_icon_that_cannot_be_fetched_is_not_a_crash(self):
        self.assertIn(".catch(() => {})", SW)

    def test_the_app_registers_it_and_leaves_file_alone(self):
        self.assertIn("navigator.serviceWorker.register('sw.js')", APP)
        self.assertIn("if (location.protocol === 'file:') return;", APP)
        self.assertIn("registerServiceWorker();", APP)


if __name__ == "__main__":
    unittest.main()
