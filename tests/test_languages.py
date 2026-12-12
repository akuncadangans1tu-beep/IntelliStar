"""Five broadcast languages: Spanish, Portuguese and Japanese join id/en.

The show's text used to be a two-way choice (`lang === 'en' ? … : …`) in more
than one place, which silently turned every new language into Indonesian. These
tests pin the contract: the language list drives the picker, the date and clock
follow the language, and no broadcast path may collapse to two languages again.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
I18N = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")
PACKS = (WEB / "js" / "lang-packs.js").read_text(encoding="utf-8")
APP = (WEB / "js" / "app.js").read_text(encoding="utf-8")
WEATHER = (WEB / "js" / "weather.js").read_text(encoding="utf-8")
MARKUP = (WEB / "index.html").read_text(encoding="utf-8")
TEXT_CSS = (WEB / "css" / "text.css").read_text(encoding="utf-8")


class LanguageListTest(unittest.TestCase):
    def test_five_languages_are_offered(self):
        match = re.search(r"export const LANGS = \[([^\]]+)\];", I18N)
        self.assertIsNotNone(match)
        langs = [item.strip().strip("'") for item in match.group(1).split(",")]
        self.assertEqual(langs, ["id", "en", "es", "pt", "ja"])

    def test_indonesian_stays_the_default(self):
        self.assertIn("export const DEFAULT_LANG = 'id';", I18N)

    def test_every_language_has_a_market_tag(self):
        for lang, tag in (("id", "id-ID"), ("en", "en-US"), ("es", "es-ES"), ("pt", "pt-BR"), ("ja", "ja-JP")):
            self.assertIn(f"{lang}: '{tag}'", I18N)


class PickerTest(unittest.TestCase):
    def test_the_setup_screen_offers_all_five_by_their_own_names(self):
        control = MARKUP[MARKUP.index('id="lang-control"') :]
        control = control[: control.index("</div>")]
        for value, label in (("id", "Indonesia"), ("en", "English"), ("es", "Español"), ("pt", "Português"), ("ja", "日本語")):
            self.assertIn(f'data-value="{value}"', control)
            self.assertIn(label, control)

    def test_the_strip_wraps_instead_of_squeezing_five_into_four_cells(self):
        self.assertIn("segmented-wrap", MARKUP)
        setup_css = (WEB / "css" / "setup.css").read_text(encoding="utf-8")
        self.assertIn(".segmented-wrap", setup_css)
        self.assertIn("flex-wrap: wrap", setup_css)


class NoLostTranslationsTest(unittest.TestCase):
    def test_the_broadcast_is_not_a_two_language_switch(self):
        # The bug this guards: `opts.lang === 'en' ? 'en' : 'id'` in the view
        # model threw Spanish away and aired Indonesian.
        self.assertIn("const lang = normalizeLang(opts.lang);", WEATHER)
        self.assertNotIn("opts.lang === 'en' ? 'en' : 'id'", WEATHER)

    def test_the_document_language_follows_the_choice(self):
        self.assertIn("document.documentElement.lang = state.lang;", APP)

    def test_the_crawl_and_location_words_are_translated_not_inlined(self):
        self.assertIn("t(state.lang, 'crawl.demoNotice')", APP)
        self.assertIn("t(state.lang, 'place.localTime')", APP)
        self.assertIn("t(state.lang, 'place.myLocation')", APP)
        for phrase in ("Data contoh sedang ditampilkan", "Sample data is being shown"):
            self.assertNotIn(f"'{phrase}'", APP, "the phrase belongs in the dictionary")

    def test_widths_and_times_follow_the_language(self):
        self.assertIn("ja: ['時間', '分']", WEATHER)
        self.assertIn("langTag(state.lang)", APP)


class GlyphFallbackTest(unittest.TestCase):
    def test_a_cjk_fallback_is_declared_once_and_used_everywhere(self):
        self.assertIn("--cjk:", TEXT_CSS)
        for face in ("Hiragino Sans", "Yu Gothic", "Meiryo", "Noto Sans JP"):
            self.assertIn(face, TEXT_CSS)
        # Akko Pro has no CJK glyphs; every stack that names it must fall back.
        for path in (WEB / "css").glob("*.css"):
            source = re.sub(r"@font-face\s*\{[^}]*\}", "", path.read_text(encoding="utf-8"))
            for stack in re.findall(r"font-family:\s*(akko[^;]+);", source):
                self.assertIn("var(--cjk)", stack, f"{path.name}: {stack} has no CJK fallback")


class PackTest(unittest.TestCase):
    def test_the_packs_are_a_plain_module(self):
        self.assertIn("export const PACKS = {", PACKS)
        self.assertIn("es: {", PACKS)
        self.assertIn("pt: {", PACKS)
        self.assertIn("ja: {", PACKS)

    def test_i18n_merges_the_packs_and_keeps_id_en(self):
        self.assertIn("import { PACKS } from './lang-packs.js';", I18N)
        self.assertIn("const STRINGS = {\n  ...PACKS,\n  id: {", I18N)

    def test_the_show_text_is_covered_three_times(self):
        # Every key the broadcast prints must exist in each pack, or that page
        # falls back to English in the middle of a Spanish bulletin.
        start = I18N.index("  en: {")
        english = I18N[start : I18N.index("\n};", start)]
        on_air = re.findall(r"^    '((?:wx|wxs|day|page|timeline|cc|crawl|ldl|ending|greeting|precip|almanac|aqi|air|alert|radar|regional|run|narrative|lastYear|hourly)\.[^']+)':", english, re.M)
        self.assertGreater(len(on_air), 120)
        for lang in ("es", "pt", "ja"):
            block = PACKS[PACKS.index(f"  {lang}: {{") :]
            block = block[: block.index("\n  },")]
            missing = [key for key in on_air if f"'{key}':" not in block]
            self.assertEqual(missing, [], f"{lang} is missing {missing[:5]}")


if __name__ == "__main__":
    unittest.main()
