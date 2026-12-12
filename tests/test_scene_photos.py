"""The broadcast sky: one photograph per condition, fading between pages.

The black and white skins used a single fixed photograph, so a storm outlook ran
over a sunlit valley and the "Tonight" page sat behind a noon sky. The photo now
follows the conditions of the page on screen; these checks keep the markup, the
assets and the wiring that make that possible.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
INDEX = WEB / "index.html"
SCENE_JS = WEB / "js" / "scene.js"
APP_JS = WEB / "js" / "app.js"
SCENE_CSS = WEB / "css" / "scene.css"
GEN1_CSS = WEB / "css" / "gen1.css"
LITE_CSS = WEB / "css" / "lite.css"
PHOTOS = WEB / "assets" / "backgrounds" / "scenes"

MAX_PHOTO_BYTES = 400 * 1024


class PhotoSetTest(unittest.TestCase):
    def test_every_condition_has_a_photograph(self):
        names = sorted(path.stem for path in PHOTOS.glob("*.jpg"))
        self.assertEqual(
            names,
            [
                "clear-day",
                "clear-night",
                "fog-day",
                "overcast-day",
                "overcast-night",
                "partly-day",
                "rain-day",
                "snow-day",
                "storm-day",
            ],
        )

    def test_the_photographs_are_web_sized(self):
        for path in sorted(PHOTOS.glob("*.jpg")):
            with self.subTest(photo=path.name):
                self.assertLessEqual(
                    path.stat().st_size,
                    MAX_PHOTO_BYTES,
                    f"{path.name} is {path.stat().st_size // 1024} KB — too heavy to preload",
                )

    def test_the_image_tags_in_scene_js_name_existing_files(self):
        source = SCENE_JS.read_text(encoding="utf-8")
        block = re.search(r"const PHOTOS = \{([\s\S]*?)\n\};", source)
        self.assertIsNotNone(block, "scene.js keeps its photo table in one place")
        keys = set(re.findall(r"'([a-z]+-(?:day|night))'", block.group(1)))
        self.assertIn("clear-day", keys)
        self.assertIn("overcast-night", keys)
        for key in keys:
            self.assertTrue((PHOTOS / f"{key}.jpg").exists(), f"missing {key}.jpg")


class MarkupTest(unittest.TestCase):
    def setUp(self) -> None:
        self.html = INDEX.read_text(encoding="utf-8")

    def test_two_layers_so_the_sky_can_crossfade(self):
        block = re.search(r'<div id="background-image"[^>]*>([\s\S]*?)</div>\s*</div>', self.html)
        self.assertIsNotNone(block)
        layers = re.findall(r'class="scene-photo"', self.html)
        self.assertEqual(len(layers), 2)

    def test_the_painted_sun_and_clouds_are_gone(self):
        # The photographs show real clouds and a real sun; the CSS blobs that
        # used to stand in for them would only smear over the picture.
        self.assertNotIn('class="scene-sun"', self.html)
        self.assertNotIn('class="scene-clouds"', self.html)
        self.assertNotIn(".scene-sun", SCENE_CSS.read_text(encoding="utf-8"))
        self.assertNotIn(".scene-clouds", SCENE_CSS.read_text(encoding="utf-8"))


class WiringTest(unittest.TestCase):
    def test_the_photo_follows_the_page_being_shown(self):
        app = APP_JS.read_text(encoding="utf-8")
        self.assertIn("sceneSubjectFor", app)
        block = re.search(r"async function playSegments\([\s\S]*?\n\}\n", app)
        self.assertIsNotNone(block)
        self.assertIn("applyScene($('background-image'), state.vm, sceneSubjectFor(", block.group(0))

    def test_the_sky_is_warmed_before_it_is_needed(self):
        app = APP_JS.read_text(encoding="utf-8")
        self.assertIn("preloadScenePhotos()", app)
        self.assertIn("resetScene()", app)

    def test_generation_one_keeps_its_own_flat_sky(self):
        css = GEN1_CSS.read_text(encoding="utf-8")
        self.assertRegex(css, r"body\.visual-gen1 \.scene-photo[^{]*\{[^}]*display:\s*none")

    def test_lite_mode_cuts_instead_of_fading(self):
        css = LITE_CSS.read_text(encoding="utf-8")
        self.assertRegex(css, r"html\.lite \.scene-photo \{[^}]*transition:\s*none")

    def test_the_scrim_stays_so_white_type_is_readable(self):
        css = SCENE_CSS.read_text(encoding="utf-8")
        self.assertIn(".scene-sky", css)
        self.assertRegex(css, r"rgba\(4, 11, 20, 0\.6")


if __name__ == "__main__":
    unittest.main()
