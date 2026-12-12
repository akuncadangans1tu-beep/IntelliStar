"""Structural checks on the broadcast markup.

The 1920x1080 canvas is scaled as one unit, so everything that takes part in a
broadcast has to live *inside* ``#render-frame``. A stray closing tag once
closed it early, and the lower third plus the timeline rendered outside the
scaled canvas on every visual.
"""

from __future__ import annotations

import unittest
from html.parser import HTMLParser
from pathlib import Path

INDEX = Path(__file__).resolve().parent.parent / "web" / "index.html"

VOID = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}


class _Ancestry(HTMLParser):
    """Records the id path of every element that carries an id."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[str | None] = []
        self.paths: dict[str, list[str | None]] = {}

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        element_id = values.get("id")
        if element_id and element_id not in self.paths:
            self.paths[element_id] = list(reversed(self.stack))
        if tag not in VOID:
            self.stack.append(element_id)

    def handle_startendtag(self, tag, attrs):
        values = dict(attrs)
        element_id = values.get("id")
        if element_id and element_id not in self.paths:
            self.paths[element_id] = list(reversed(self.stack))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if self.stack:
            self.stack.pop()


def ancestry() -> dict[str, list[str | None]]:
    parser = _Ancestry()
    parser.feed(INDEX.read_text())
    parser.close()
    return parser.paths


class MarkupStructureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.paths = ancestry()

    def assert_inside(self, element_id: str, parent_id: str) -> None:
        path = self.paths.get(element_id)
        self.assertIsNotNone(path, f"#{element_id} exists")
        self.assertTrue(path, f"#{element_id} has a parent")
        self.assertEqual(path[0], parent_id, f"#{element_id} sits inside #{parent_id}")

    def assert_nested_in(self, element_id: str, ancestor_id: str) -> None:
        path = self.paths.get(element_id)
        self.assertIsNotNone(path, f"#{element_id} exists")
        self.assertIn(ancestor_id, path, f"#{element_id} is nested inside #{ancestor_id}")

    def test_broadcast_overlays_live_in_the_scaled_frame(self):
        for element_id in (
            "content-frame",
            "crawler-container",
            "timeline-container",
            "alert-message",
            "source-badge",
            "run-hint",
        ):
            with self.subTest(element=element_id):
                self.assert_inside(element_id, "render-frame")

    def test_the_generation_1_mark_belongs_to_the_lower_display_line(self):
        # Hung on the frame instead, it straddled the bar's top edge and the
        # panel's bottom edge — the "glued to the corner" logo from the report.
        # The bar is scaled and clipped, so the mark scales and clips with it.
        self.assert_inside("gen1-logo", "crawler-container")
        self.assert_nested_in("gen1-logo", "render-frame")

    def test_city_strip_is_part_of_the_product_frame(self):
        self.assert_inside("city-strip", "content-frame")

    def test_pages_live_in_the_content_frame(self):
        for element_id in ("greeting-page", "current-page", "radar-page", "7day-page"):
            with self.subTest(element=element_id):
                self.assert_inside(element_id, "content-frame")

    def test_ldl_parts_live_in_the_crawler_bar(self):
        for element_id in ("ldl-now", "ldl-city", "ldl-a", "ldl-b", "ldl-time", "ldl-temp", "ldl-brand"):
            with self.subTest(element=element_id):
                self.assert_nested_in(element_id, "crawler-container")


if __name__ == "__main__":
    unittest.main()
