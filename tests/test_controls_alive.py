"""Every control on the setup screen has to answer a real click.

Two failure modes were found by clicking the page in a browser rather than
calling ``element.click()`` from a script:

* the app is an ES module, so a browser refuses to load it when the page is
  opened straight from disk (``file://``). The screen looked finished and every
  button was inert, with nothing on screen saying why;
* the card is taller than a laptop window and only the dialog scrolls, so the
  primary action sat below the fold with no hint that it existed.

These checks pin the guards down without a browser.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
INDEX = (WEB / "index.html").read_text(encoding="utf-8")
SETUP_CSS = (WEB / "css" / "setup.css").read_text(encoding="utf-8")
APP_JS = (WEB / "js" / "app.js").read_text(encoding="utf-8")


class BootGuardTest(unittest.TestCase):
    def test_there_is_a_plain_script_before_the_module(self):
        """A module cannot report its own failure, so the guard is not one."""
        guard = INDEX.index("__intellistarBootGuard")
        module = re.search(r'<script type="module" src="js/app\.js[^"]*"></script>', INDEX)
        self.assertIsNotNone(module)
        self.assertLess(guard, module.start(), "guard must run before the module entry point")
        plain = INDEX.rfind("<script>", 0, guard)
        self.assertNotEqual(plain, -1, "the guard is a classic script")
        self.assertNotIn('type="module"', INDEX[plain:guard])

    def test_the_guard_explains_the_file_case(self):
        self.assertIn("file:", INDEX)
        self.assertIn("python3 server.py", INDEX)
        self.assertIn("http://localhost:8000", INDEX)
        # Both languages: the language lives in settings, which always exist.
        self.assertIn("Buka halaman ini lewat server lokal", INDEX)
        self.assertIn("Open this page through the local server", INDEX)

    def test_the_app_clears_the_alarm(self):
        self.assertRegex(APP_JS, r"__intellistarBootGuard\.ok\s*=\s*true")
        # A warning that outlives its cause is its own bug: a browser that does
        # allow the module must not keep the banner on screen.
        self.assertRegex(APP_JS, r"getElementById\('boot-warning'\)\?\.remove\(\)")

    def test_the_banner_is_styled_and_on_top(self):
        block = re.search(r"#boot-warning\s*\{([^}]*)\}", SETUP_CSS)
        self.assertIsNotNone(block, "#boot-warning needs styles")
        body = block.group(1)
        self.assertRegex(body, r"position:\s*fixed")
        self.assertRegex(body, r"z-index:\s*\d+")


class PrimaryActionTest(unittest.TestCase):
    def test_the_start_button_is_pinned_on_short_windows(self):
        block = re.search(r"@media \(max-height: 1000px\)\s*\{(.*?)\n\}", SETUP_CSS, re.S)
        self.assertIsNotNone(block, "short windows need their own rules")
        body = block.group(1)
        self.assertRegex(body, r"body\.setup-open #start-btn[^{]*\{[^}]*position:\s*fixed")
        # Above the dialog (z-index 100) or the pinning does nothing.
        z = re.search(r"body\.setup-open #start-btn[^{]*\{[^}]*z-index:\s*(\d+)", body, re.S)
        self.assertIsNotNone(z)
        self.assertGreater(int(z.group(1)), 100)

    def test_broadcast_only_controls_stay_out_of_the_setup_screen(self):
        # They painted above the dialog while the dialog took every click, so
        # they were visible and dead at the same time.
        self.assertRegex(
            SETUP_CSS,
            r"body\.setup-open #record-btn[^{]*\{[^}]*display:\s*none",
        )


class InsecureOriginTest(unittest.TestCase):
    """http://<lan-ip> is not a secure context: no geolocation, no capture."""

    def test_geolocation_is_checked_before_the_permission(self):
        body = APP_JS[APP_JS.index("async function onGeolocate"):]
        # The request itself now lives in positionOnce(), because the flow asks
        # twice with different providers before giving up.
        body = body[: body.index("positionOnce(options)")]
        self.assertIn("isSecureContext", body)
        self.assertIn("setup.geoInsecure", body)
        # The map needs no permission at all, so it is offered as the way out.
        self.assertIn("map-btn", body)

    def test_recording_says_why_it_cannot_start(self):
        self.assertRegex(APP_JS, r"isSecureContext[\s\S]{0,220}record\.errInsecure")

    def test_the_picker_cannot_leave_the_button_busy(self):
        body = APP_JS[APP_JS.index("async function onPickOnMap"):]
        body = body[: body.index("if (!place) return;")]
        self.assertIn("try {", body)
        self.assertIn("finally", body)
        self.assertIn("classList.remove('is-busy')", body)


class BuildStampTest(unittest.TestCase):
    """The start screen says which build it is, so a stale copy is visible."""

    def test_the_stamp_matches_the_released_version(self):
        version = re.search(
            r'__version__\s*=\s*"([^"]+)"',
            (WEB.parent / "intellistar" / "__init__.py").read_text(encoding="utf-8"),
        )
        stamp = re.search(r'id="build-stamp">v([^<]+)<', INDEX)
        self.assertIsNotNone(version)
        self.assertIsNotNone(stamp, "the console bar carries a build stamp")
        self.assertEqual(stamp.group(1), version.group(1))

    def test_assets_carry_the_same_build_tag(self):
        tags = set(re.findall(r'\?v=([0-9.]+)', INDEX))
        self.assertEqual(len(tags), 1, f"one build tag for every asset, got {tags}")

    def test_the_stylesheets_and_the_script_agree_on_the_build(self):
        """A mixed build is what mangled the Generation 1 frame on screen.

        A browser holding a fresh app.js and an old stylesheet (or the reverse)
        scaled the panel without re-centring it: the dial was cut in half at the
        panel edge. The app compares these markers on boot and says so instead.
        """
        version = re.search(
            r'__version__\s*=\s*"([^"]+)"',
            (WEB.parent / "intellistar" / "__init__.py").read_text(encoding="utf-8"),
        ).group(1)
        style_css = (WEB / "css" / "style.css").read_text(encoding="utf-8")
        gen1_css = (WEB / "css" / "gen1.css").read_text(encoding="utf-8")
        self.assertIn(f"--build: {version};", style_css)
        self.assertIn(f"--build-gen1: {version};", gen1_css)
        self.assertIn(f"const BUILD = '{version}';", APP_JS)
        self.assertIn("checkAssetBuild()", APP_JS)
        # The notice has to be reachable and translated, or it is invisible.
        self.assertIn("build.mismatch", (WEB / "js" / "i18n.js").read_text(encoding="utf-8"))
        self.assertIn("#build-mismatch", SETUP_CSS)


class PreviewSwitchesTest(unittest.TestCase):
    """Demo mode and alert mode are chosen on the screen, not by a URL.

    Both states used to be unreachable on a normal day: sample data only
    appeared when the network failed, and the alert pages only existed when the
    place really was under a warning. Each switch needs a label, a stored
    setting, a handler and a visible hint, or it is another dead control.
    """

    def test_both_switches_are_on_the_screen_with_labels(self):
        for control, key in (
            ("demo-toggle", "setup.demoMode"),
            ("alert-toggle", "setup.alertMode"),
        ):
            self.assertRegex(INDEX, rf'<input type="checkbox" id="{control}"\s*/>')
            self.assertRegex(INDEX, rf'id="{control}"[\s\S]{{0,200}}data-i18n="{re.escape(key)}"')
        self.assertIn('data-i18n="setup.previewHint"', INDEX)

    def test_the_switches_are_not_hidden_in_the_advanced_disclosure(self):
        start = INDEX.index('<details class="advanced">')
        end = INDEX.index("</details>", start)
        advanced = INDEX[start:end]
        self.assertNotIn('id="demo-toggle"', advanced)
        self.assertNotIn('id="alert-toggle"', advanced)

    def test_the_switches_are_wired_and_persisted(self):
        for control, field in (
            ("demo-toggle", "forceDemo"),
            ("alert-toggle", "forceAlert"),
        ):
            self.assertIn(f"state.{field} = event.target.checked", APP_JS)
            self.assertIn(f"$('{control}').checked = state.{field}", APP_JS)
            self.assertIn(f"{field}: state.{field}", APP_JS)          # saveSettings
            self.assertIn(f"state.{field} = saved.{field} === true", APP_JS)  # loadSettings

    def test_the_alert_switch_actually_injects_a_sample(self):
        self.assertIn("sampleAlert(state.place, { lang: state.lang })", APP_JS)
        self.assertIn("state.forceAlert", APP_JS)
        self.assertIn("state.forceDemo ? null : await fetchForecastRaw(", APP_JS)
        # And it must reach the screen in the session it was flipped in, not only
        # after the next reload: that "nothing happened" is what looked broken.
        self.assertIn("applyAlertPreview();", APP_JS)


class GeolocationFallbackTest(unittest.TestCase):
    """An allowed-but-positionless device must still end somewhere useful.

    The screen used to answer a granted permission with "this device did not
    return a position ... pick the spot on the map instead" and stop there: one
    attempt, no network estimate, and the status line sat below the fold on a
    laptop. Each of those is pinned here.
    """

    API_JS = (WEB / "js" / "api.js").read_text(encoding="utf-8")
    I18N = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")

    def test_the_network_estimate_sends_no_coordinates(self):
        body = self.API_JS[self.API_JS.index("export async function networkPlace"):]
        body = body[: body.index("\n}\n")]
        self.assertIn("localityLanguage", body)
        self.assertNotIn("latitude:", body)
        self.assertNotIn("longitude:", body)
        # …and whatever answers is flagged as an estimate.
        mapper = self.API_JS[self.API_JS.index("function placeFromIpPayload"):]
        self.assertIn("approximate: true", mapper[:1200])

    def test_the_lookup_runs_on_our_own_server_first(self):
        # A machine behind a TLS-inspecting proxy cannot trust any public
        # certificate (ERR_CERT_AUTHORITY_INVALID), so the browser must not be
        # the one talking to the lookup service.
        body = self.API_JS[self.API_JS.index("export async function networkPlace"):]
        proxy_at = body.index("/api/iplocate")
        direct_at = body.index("REVERSE_URL")
        self.assertLess(proxy_at, direct_at, "same-origin first, public host second")

    def test_the_position_is_asked_for_twice(self):
        self.assertIn("for (const options of [", APP_JS)
        self.assertIn("enableHighAccuracy: false", APP_JS)
        self.assertRegex(APP_JS, r"enableHighAccuracy: true,\s*timeout: \d+,\s*maximumAge: 0")

    def test_a_denied_permission_is_still_respected(self):
        self.assertIn("const consentMissing = permission === 'denied';", APP_JS)
        self.assertIn("if (!consentMissing)", APP_JS)

    def test_the_map_is_a_button_in_the_message(self):
        self.assertIn("status-action", APP_JS)
        self.assertIn("onClick: onPickOnMap", APP_JS)
        self.assertIn(".status-action", SETUP_CSS)
        # And the line is visible on a laptop window, above the pinned button.
        self.assertIn("body.setup-open #setup-status", SETUP_CSS)

    def test_the_estimate_is_explained_in_both_languages(self):
        for key in ("setup.geoApprox", "setup.geoBlocked"):
            self.assertEqual(self.I18N.count(f"'{key}'"), 2, f"{key} needs both languages")


class RecordingBlockedEmbedTest(unittest.TestCase):
    """The tab picker never appearing, and why.

    Reported as "the IntelliStar tab does not show up in the screen recording".
    Two separate causes: Chrome hides the *current* tab from the picker unless
    `selfBrowserSurface: "include"` is asked for, and a page inside an iframe may
    not call `getDisplayMedia` at all without `allow="display-capture"` — the
    call fails instantly and no picker is drawn, which reads as a dead button.
    """

    RECORD_JS = (WEB / "js" / "record.js").read_text(encoding="utf-8")

    def test_the_current_tab_is_asked_for_explicitly(self):
        body = self.RECORD_JS[self.RECORD_JS.index("export function captureConstraints"):]
        body = body[: body.index("\n}\n")]
        self.assertIn("selfBrowserSurface: 'include'", body)
        self.assertIn("preferCurrentTab: true", body)
        self.assertIn("systemAudio: 'include'", body)

    def test_the_permission_policy_is_checked_before_the_picker(self):
        start = self.RECORD_JS[self.RECORD_JS.index("  async start(options = {}) {"):]
        policy_at = start.index("displayCaptureAllowed(this.env)")
        picker_at = start.index("getDisplayMedia(")
        self.assertLess(policy_at, picker_at, "a blocked page must not open a picker")

    def test_the_refusal_is_named(self):
        self.assertIn("export function describeCaptureFailure", self.RECORD_JS)
        for code, key in (
            ("needs-own-tab", "record.errOwnTab"),
            ("no-source", "record.errNoSource"),
            ("insecure", "record.errInsecure"),
        ):
            self.assertIn(f"'{code}'", self.RECORD_JS)
            self.assertIn(f"raw === '{code}'", APP_JS)
            self.assertIn(key, APP_JS)

    def test_the_panel_says_it_and_offers_the_way_out(self):
        self.assertIn('id="record-notice"', INDEX)
        self.assertIn('id="record-open-tab"', INDEX)
        self.assertIn("syncRecordNotice", APP_JS)
        self.assertIn("window.open(window.location.href, '_blank'", APP_JS)

    def test_both_languages_explain_the_iframe(self):
        i18n = (WEB / "js" / "i18n.js").read_text(encoding="utf-8")
        for key in ("record.errOwnTab", "record.blockedNote", "record.openTab", "record.errNoSource"):
            self.assertEqual(i18n.count(f"'{key}'"), 2, key)
        self.assertIn("di dalam iframe", i18n)
        self.assertIn("inside an iframe", i18n)


if __name__ == "__main__":
    unittest.main()
