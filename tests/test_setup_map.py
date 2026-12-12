"""The setup screen's location controls: the map picker and the LDL tab.

Three things went wrong for the user and are pinned down here:

* the Indonesian "Sekarang" label was wider than Generation 1's fixed 76px NOW
  tab, so it ran out of the plate and read as the broken word "SEKAR";
* "use my location" failed while the browser said the permission was granted,
  and the message told the user to fix a setting that was already correct;
* there was no way to choose a place except by typing or granting geolocation.

The map picker needs no permission and no keyboard, so it is the fallback the
error now points at.
"""

from __future__ import annotations

import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
INDEX = WEB / "index.html"
I18N = WEB / "js" / "i18n.js"
APP = WEB / "js" / "app.js"
PICKER = WEB / "js" / "mappicker.js"
GEN1 = WEB / "css" / "gen1.css"


VOID = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}


class _Structure(HTMLParser):
    """The id/class path above every element that carries an id."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str | None, str]] = []
        self.paths: dict[str, list[tuple[str | None, str]]] = {}

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        element_id = values.get("id")
        if element_id and element_id not in self.paths:
            self.paths[element_id] = list(self.stack)
        if tag not in VOID:
            self.stack.append((element_id, values.get("class") or ""))

    def handle_endtag(self, tag):
        if tag not in VOID and self.stack:
            self.stack.pop()


def _ancestry() -> _Structure:
    parser = _Structure()
    parser.feed(INDEX.read_text(encoding="utf-8"))
    return parser


def _strings() -> dict[str, set[str]]:
    """Every key each language table defines in i18n.js."""
    text = I18N.read_text(encoding="utf-8")
    indonesian = text.split("\n  id: {", 1)[1].split("\n  en: {", 1)[0]
    english = text.split("\n  en: {", 1)[1]
    return {
        "id": set(re.findall(r"'([\w.\-]+)':", indonesian)),
        "en": set(re.findall(r"'([\w.\-]+)':", english)),
    }


class MapPickerMarkupTest(unittest.TestCase):
    def setUp(self) -> None:
        self.html = INDEX.read_text(encoding="utf-8")
        self.paths = _ancestry().paths

    def test_the_map_button_sits_beside_the_other_location_controls(self):
        self.assertIn('id="map-btn"', self.html)
        path = self.paths["map-btn"]
        ids = [element_id for element_id, _ in path]
        classes = " ".join(cls for _, cls in path)
        # Inside the search row next to the text field and "My location",
        # not off in a corner of the console.
        self.assertIn("search-row", classes.split())
        self.assertIn("setup-form", ids)

    def test_the_picker_is_a_dialog_with_a_canvas_and_two_actions(self):
        # Inside #setup so it inherits the console palette instead of
        # restating the theme in its own stylesheet.
        self.assertIn("setup", [element_id for element_id, _ in self.paths["map-picker"]])
        self.assertIn('role="dialog"', self.html)
        self.assertIn('id="map-picker-canvas"', self.html)
        self.assertIn('id="map-picker-use"', self.html)
        self.assertIn('id="map-picker-cancel"', self.html)
        for element_id in ("map-picker-name", "map-picker-coords"):
            self.assertIn("map-picker", [parent for parent, _ in self.paths[element_id]])

    def test_the_button_describes_what_it_opens(self):
        button = re.search(r'<button[^>]*id="map-btn"[^>]*>', self.html)
        self.assertIsNotNone(button)
        self.assertIn('aria-controls="map-picker"', button.group(0))

    def test_the_stylesheet_is_loaded_and_versioned(self):
        match = re.search(r'href="css/mappicker\.css\?v=([\d.]+)"', self.html)
        self.assertIsNotNone(match, "mappicker.css must be linked with a cache-busting version")

    def test_the_dialog_is_hidden_until_asked_for(self):
        block = re.search(r'<div id="map-picker"[^>]*>', self.html)
        self.assertIn("hidden", block.group(0))


class MapPickerBehaviourTest(unittest.TestCase):
    def setUp(self) -> None:
        self.picker = PICKER.read_text(encoding="utf-8")
        self.app = APP.read_text(encoding="utf-8")

    def test_it_reuses_the_leaflet_copy_the_radar_pages_load(self):
        self.assertIn("from './radar.js'", self.picker)
        self.assertIn("ensureLeaflet", self.picker)
        # A second loader would double-load Leaflet and fight over window.L.
        self.assertNotIn("createElement('script')", self.picker)

    def test_it_falls_back_when_the_reverse_geocoder_is_down(self):
        self.assertIn("reversePlace", self.picker)
        self.assertIn("nearbyPlaces", self.picker)
        self.assertIn("formatCoords", self.picker)

    def test_the_setup_screen_opens_it_and_keeps_the_result(self):
        self.assertIn("from './mappicker.js'", self.app)
        self.assertRegex(self.app, r"\$\('map-btn'\)\.addEventListener\('click'")
        self.assertRegex(self.app, r"async function onPickOnMap")
        self.assertIn("setPlace(place)", self.app)

    def test_a_failed_geolocation_points_at_the_map(self):
        # The text alone would leave the user stuck; the failed attempt also
        # lights up the control that needs no permission.
        block = re.search(r"async function onGeolocate\(\)[\s\S]*?\n\}\n", self.app)
        self.assertIsNotNone(block)
        self.assertIn("is-hinted", block.group(0))


class TranslationCoverageTest(unittest.TestCase):
    """Every label the page asks for must exist in both languages."""

    def test_every_data_i18n_key_has_both_languages(self):
        html = INDEX.read_text(encoding="utf-8")
        keys = set(re.findall(r'data-i18n="([^"]+)"', html))
        for attr in re.findall(r'data-i18n-attr="([^"]+)"', html):
            for pair in attr.split(","):
                keys.add(pair.split(":", 1)[1].strip())
        tables = _strings()
        for lang, table in tables.items():
            missing = sorted(key for key in keys if key not in table)
            self.assertFalse(missing, f"{lang} is missing {missing[:6]}")

    def test_the_map_strings_exist_in_both_languages(self):
        keys = {
            "setup.map", "setup.mapTitle", "setup.mapHint", "setup.mapUse",
            "setup.mapCancel", "setup.mapClose", "setup.mapLooking",
            "setup.mapNoLeaflet", "setup.mapPicked",
        }
        tables = _strings()
        for lang, table in tables.items():
            self.assertTrue(keys <= table, f"{lang} is missing {sorted(keys - table)}")

    def test_the_geolocation_failure_text_no_longer_blames_the_site(self):
        text = I18N.read_text(encoding="utf-8")
        self.assertNotIn("still blocking location for this site", text)
        self.assertNotIn("masih memblokir lokasi untuk situs ini", text)
        # …and it names the real suspects. The message also says the network
        # estimate failed, so the wording is "usually off" rather than "is off".
        self.assertIn("system location service", text)
        self.assertIn("layanan lokasi sistem", text)
        # A dead end is not allowed: the network estimate is tried first and the
        # remaining failure points at the map.
        self.assertIn("setup.geoApprox", text)
        self.assertIn("estimated from your network", text)


class LdlTabTest(unittest.TestCase):
    """The NOW tab has to fit whatever language the label is written in."""

    def setUp(self) -> None:
        self.css = re.sub(r"/\*[\s\S]*?\*/", "", GEN1.read_text(encoding="utf-8"))
        self.app = APP.read_text(encoding="utf-8")

    def _tab(self) -> str:
        return re.search(r"body\.visual-gen1 #ldl-now \{([^}]*)\}", self.css).group(1)

    def test_the_tab_is_not_pinned_to_the_width_of_the_word_now(self):
        tab = self._tab()
        self.assertIsNone(re.search(r"(?<![\w-])width:\s*76px", tab), "the plate must not be pinned to 76px")
        self.assertIn("width: auto", tab)
        self.assertIn("min-width: 76px", tab)

    def test_a_long_label_cannot_spill_out_of_the_plate(self):
        tab = self._tab()
        self.assertIn("white-space: nowrap", tab)
        self.assertIn("overflow: hidden", tab)
        self.assertIn("padding: 0 12px", tab)

    def test_the_place_name_moves_out_of_the_way(self):
        self.assertIn("function syncLdlNowTab", self.app)
        self.assertRegex(self.app, r"city\.style\.left = `\$\{width \+ 14\}px`")
        for caller in ("refreshI18n", "applyVisual"):
            block = re.search(r"function " + caller + r"\(\)[\s\S]*?\n\}\n", self.app)
            self.assertIn("syncLdlNowTab();", block.group(0), f"{caller} must resize the tab")


if __name__ == "__main__":
    unittest.main()
