"""The on-air map must be a picture, not a web page.

The Radar and Regional pages mount Leaflet inside #render-frame, which is what
the emulator shows — and what the recorder films. A zoom widget there is not a
UI nicety: it is printed into the forecast, and into every recording of it.
Reported from a screenshot of the broadcast: a "+ / −" box floating over the
radar map.
"""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
RADAR = (WEB / "js" / "radar.js").read_text(encoding="utf-8")
REGIONAL = (WEB / "js" / "regional.js").read_text(encoding="utf-8")
EXTRAS = (WEB / "css" / "extras.css").read_text(encoding="utf-8")
PICKER_CSS = (WEB / "css" / "mappicker.css").read_text(encoding="utf-8")


class OnAirMapControlsTest(unittest.TestCase):
    def test_the_radar_map_mounts_without_a_zoom_control(self):
        create = RADAR[RADAR.index("function createMap(kind)"):]
        options = create[: create.index(".setView(")]
        self.assertIn("zoomControl: false", options)
        self.assertNotIn("zoomControl: true", RADAR)

    def test_the_regional_map_keeps_its_promise_too(self):
        self.assertIn("zoomControl: false", REGIONAL)
        self.assertNotIn("zoomControl: true", REGIONAL)

    def test_no_control_is_added_by_hand_either(self):
        # L.control.zoom(...).addTo(map) would bypass the map option.
        for name, source in (("radar.js", RADAR), ("regional.js", REGIONAL)):
            self.assertNotRegex(source, r"L\.control\.zoom", name)

    def test_css_hides_a_widget_that_slips_through(self):
        # Belt and braces: whatever map mounts inside the frame later, the frame
        # stays a picture.
        self.assertRegex(
            EXTRAS,
            r"#render-frame\s+\.leaflet-control-zoom[\s\S]{0,200}display:\s*none",
        )

    def test_the_picker_keeps_its_buttons(self):
        # Zooming the dialog is how you drop the pin precisely; only the
        # broadcast is a picture.
        picker = (WEB / "js" / "mappicker.js").read_text(encoding="utf-8")
        self.assertNotIn("zoomControl: false", picker)
        self.assertRegex(PICKER_CSS, r"\.map-picker-canvas \.leaflet-control-zoom")
        self.assertFalse(re.search(r"#render-frame[\s\S]{0,80}mappicker", EXTRAS))


if __name__ == "__main__":
    unittest.main()
