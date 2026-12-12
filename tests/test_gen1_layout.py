"""Generation 1: the product box is framed by sky, and the mark belongs to the bar.

Reported from two screenshots of the broadcast: "the Generation 1 visual is
still too big, and the TWC logo looks glued on". The box was 1852×885 — 96% of
the width, running straight into the lower display line — and the mark was
positioned against the 1920×1080 frame, so it straddled the bar's top edge.
"""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
GEN1 = (WEB / "css" / "gen1.css").read_text(encoding="utf-8")
MARKUP = (WEB / "index.html").read_text(encoding="utf-8")
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")


class Gen1FrameTest(unittest.TestCase):
    def test_the_box_leaves_sky_around_it(self):
        # 1.3 × 1235 = 1605px wide (84%), not the 1852px that filled the frame.
        self.assertIn("--gen1-panel-scale: 1.3;", GEN1)
        self.assertNotIn("--gen1-panel-scale: 1.5;", GEN1)

    def test_the_bar_has_a_gap_above_it(self):
        bar = GEN1[GEN1.index("body.visual-gen1 #crawler-container {"):]
        self.assertIn("--gen1-gap", GEN1)
        self.assertRegex(bar[:600], r"top:\s*calc\(")
        self.assertNotIn("top: 884px", GEN1)

    def test_the_bar_cannot_drift_onto_the_box(self):
        # The gap and the top are variables, so a scale change cannot leave the
        # bar inside the panel again.
        self.assertIn("--gen1-top: 84px;", GEN1)
        self.assertIn("590px * var(--gen1-panel-scale)", GEN1)


class Gen1MarkTest(unittest.TestCase):
    def test_the_mark_lives_inside_the_bar(self):
        bar = MARKUP[MARKUP.index('id="crawler-container"'):]
        bar = bar[: bar.index("Timeline Container")]
        self.assertIn('id="gen1-logo"', bar)
        self.assertIn('id="ldl-brand"', bar)

    def test_the_runtime_keeps_it_there(self):
        # app.js used to reparent it into #render-frame on every boot, which is
        # exactly what made it straddle the bar's edge.
        children = APP[APP.index("const FRAME_CHILDREN = ["):]
        children = children[: children.index("];")]
        self.assertNotIn("'gen1-logo'", children)
        self.assertIn("'crawler-container'", children)

    def test_it_is_placed_in_bar_coordinates(self):
        logo = GEN1[GEN1.index("body.visual-gen1 #gen1-logo {"):]
        logo = logo[: logo.index("}")]
        self.assertIn("right: 8px;", logo)
        self.assertIn("top: 4px;", logo)
        self.assertIn("width: 36px;", logo)
        # No frame-coordinate leftovers.
        self.assertNotIn("top: 892px", GEN1)
        self.assertNotIn("top: 884px", GEN1)
        self.assertNotRegex(logo, r"top:\s*\d{3,}px")

    def test_the_wordmark_sits_under_it(self):
        brand = GEN1[GEN1.index("body.visual-gen1 #ldl-brand {"):]
        brand = brand[: brand.index("}")]
        self.assertIn("right: 8px;", brand)
        self.assertRegex(brand, r"top:\s*4[0-9]px;")
        self.assertIn("line-height: 1.1;", brand)


class Gen1AlertTest(unittest.TestCase):
    def test_the_alert_panel_ends_where_the_others_do(self):
        # The bulletin starts under the city band; without the extra height the
        # panel was 30px short and the lower display line jumped between pages.
        block = GEN1[GEN1.index("body.visual-gen1 .alert-content {"):]
        block = block[: block.index("}")]
        self.assertIn("height: 518px;", block)
        self.assertIn("padding-top: 30px;", block)

    def test_the_eas_strip_is_not_headline_type(self):
        # 0.72em of the 62px base set the SAME code at 45px, wider than the body
        # copy underneath it.
        for selector, size in (
            ("body.visual-gen1 .alert-eas-code {\n  font-size: 30px;", ".alert-eas-code"),
            ("body.visual-gen1 .alert-eas-header {\n  font-size: 22px;", ".alert-eas-header"),
            ("body.visual-gen1 .alert-eas-source {\n  font-size: 19px;", ".alert-eas-source"),
        ):
            self.assertIn(selector, GEN1, size)

    def test_the_bulletin_copy_is_a_step_down(self):
        body = GEN1[GEN1.index("body.visual-gen1 .alert-content #single-alert0 {"):]
        body = body[: body.index("}")]
        self.assertIn("font-size: 26px;", body)


class Gen1GreetingTest(unittest.TestCase):
    def test_the_greeting_still_covers_the_picture(self):
        # It is a full-frame card design, not a product box: it keeps the size
        # the frame had before the product box shrank.
        block = GEN1[GEN1.index("body.visual-gen1 #greeting-page {"):]
        block = block[: block.index("}")]
        self.assertIn("scale(calc(1.5 / var(--gen1-panel-scale)))", block)
        self.assertIn("transform-origin: 50% 0;", block)


if __name__ == "__main__":
    unittest.main()
