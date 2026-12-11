"""The live stream: ffmpeg packaging, the playlist, and the little HLS server.

No ffmpeg and no browser are needed here: the command line is checked as data,
the playlist is a string, and the server is served from a directory of files
that look exactly like the ones ffmpeg writes.
"""

from __future__ import annotations

import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from intellistar.hls import (
    HLS_MIME,
    HlsSettings,
    TS_MIME,
    build_live_server,
    clear_directory,
    ffmpeg_command,
    find_chromium,
    find_ffmpeg,
    finish_playlist,
    live_state,
    mime_for,
    parse_playlist,
)

LIVE_PLAYLIST = """#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:4
#EXT-X-MEDIA-SEQUENCE:17
#EXTINF:4.000000,
seg_00017.ts
#EXTINF:4.000000,
seg_00018.ts
#EXTINF:3.200000,
seg_00019.ts
"""


class EncoderCommandTest(unittest.TestCase):
    def setUp(self):
        self.settings = HlsSettings(framerate=24, segment_seconds=4, list_size=6, bitrate="4000k")
        self.command = ffmpeg_command("/usr/bin/ffmpeg", "/tmp/out", self.settings)

    def test_reads_frames_from_a_pipe(self):
        self.assertEqual(self.command[0], "/usr/bin/ffmpeg")
        self.assertIn("image2pipe", self.command)
        self.assertEqual(self.command[self.command.index("-framerate") + 1], "24")
        self.assertEqual(self.command[self.command.index("-i") + 1], "pipe:0")

    def test_writes_a_live_hls_window(self):
        joined = " ".join(self.command)
        self.assertIn("-f hls", joined)
        self.assertEqual(self.command[self.command.index("-hls_time") + 1], "4")
        self.assertEqual(self.command[self.command.index("-hls_list_size") + 1], "6")
        flags = self.command[self.command.index("-hls_flags") + 1]
        self.assertIn("delete_segments", flags, "old pictures must not pile up on disk")
        self.assertIn("omit_endlist", flags, "a live playlist has no end marker")
        self.assertTrue(self.command[-1].endswith("live.m3u8"))
        self.assertTrue(self.command[self.command.index("-hls_segment_filename") + 1].endswith("seg_%05d.ts"))

    def test_constant_keyframes_so_segments_line_up(self):
        self.assertEqual(self.command[self.command.index("-g") + 1], "48", "a keyframe every two seconds")
        self.assertEqual(self.command[self.command.index("-keyint_min") + 1], "48")
        self.assertEqual(self.command[self.command.index("-sc_threshold") + 1], "0")
        self.assertIn("libx264", self.command)
        self.assertIn("yuv420p", self.command, "players other than Chrome need 4:2:0")
        self.assertIn("-an", self.command, "the screencast carries no audio")

    def test_no_audio_and_no_stdin_surprises(self):
        self.assertIn("-nostdin", self.command)
        self.assertEqual(self.settings.gop, 48)


class PlaylistTest(unittest.TestCase):
    def test_reads_back_what_ffmpeg_wrote(self):
        info = parse_playlist(LIVE_PLAYLIST)
        self.assertEqual(info["segments"], 3)
        self.assertEqual(info["sequence"], 17)
        self.assertEqual(info["target_duration"], 4)
        self.assertEqual(info["duration"], 11.2)
        self.assertFalse(info["ended"])

    def test_endlist_is_recognised(self):
        self.assertTrue(parse_playlist(LIVE_PLAYLIST + "#EXT-X-ENDLIST\n")["ended"])
        self.assertFalse(parse_playlist("")["ended"])
        self.assertEqual(parse_playlist("garbage\n#EXTINF:nope,")["segments"], 1)

    def test_mime_types_players_expect(self):
        self.assertEqual(mime_for("live.m3u8"), HLS_MIME)
        self.assertEqual(mime_for("seg_00001.ts"), TS_MIME)
        self.assertTrue(mime_for("live.html").startswith("text/html"))
        self.assertEqual(mime_for("weird.bin"), "application/octet-stream")
        self.assertEqual(HLS_MIME, "application/vnd.apple.mpegurl")


class StreamStateTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())

    def write(self, text, segments=0):
        (self.dir / "live.m3u8").write_text(text)
        for index in range(segments):
            (self.dir / f"seg_{index:05d}.ts").write_bytes(b"TS")

    def test_no_playlist_is_not_live(self):
        state = live_state(self.dir)
        self.assertFalse(state["live"])
        self.assertIn("no playlist", state["reason"])

    def test_one_segment_is_still_a_stub(self):
        self.write(LIVE_PLAYLIST, segments=3)
        state = live_state(self.dir)
        self.assertTrue(state["live"])
        self.assertEqual(state["segments_on_disk"], 3)
        self.assertIsNotNone(state["age"])

    def test_a_finished_stream_is_not_live(self):
        self.write(LIVE_PLAYLIST, segments=3)
        self.assertTrue(finish_playlist(self.dir))
        self.assertFalse(live_state(self.dir)["live"])
        self.assertIn("#EXT-X-ENDLIST", (self.dir / "live.m3u8").read_text())

    def test_finishing_twice_is_harmless(self):
        self.write(LIVE_PLAYLIST)
        finish_playlist(self.dir)
        finish_playlist(self.dir)
        self.assertEqual((self.dir / "live.m3u8").read_text().count("#EXT-X-ENDLIST"), 1)

    def test_restart_clears_only_stream_files(self):
        self.write(LIVE_PLAYLIST, segments=2)
        (self.dir / "keep.txt").write_text("notes")
        clear_directory(self.dir)
        self.assertFalse((self.dir / "live.m3u8").exists())
        self.assertEqual(list(self.dir.glob("seg_*.ts")), [])
        self.assertTrue((self.dir / "keep.txt").exists())


class ToolDiscoveryTest(unittest.TestCase):
    def test_an_explicit_missing_binary_is_reported_as_missing(self):
        self.assertIsNone(find_ffmpeg("/nonexistent/ffmpeg"))
        self.assertIsNone(find_chromium("/nonexistent/chromium"))

    def test_a_real_binary_is_found(self):
        self.assertIsNotNone(find_ffmpeg("/bin/sh"))


class LiveServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(tempfile.mkdtemp())
        (cls.dir / "live.m3u8").write_text(LIVE_PLAYLIST)
        (cls.dir / "seg_00017.ts").write_bytes(b"\x47TS")
        cls.server = build_live_server(host="127.0.0.1", port=0, out_dir=cls.dir, quiet=True)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def url(self, path):
        return f"http://127.0.0.1:{self.port}{path}"

    def get(self, path):
        with urllib.request.urlopen(self.url(path), timeout=5) as response:
            return response.status, dict(response.headers), response.read()

    def test_playlist_is_served_uncached_with_the_right_type(self):
        status, headers, body = self.get("/live.m3u8")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), HLS_MIME)
        self.assertEqual(headers.get("Cache-Control"), "no-store")
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "*")
        self.assertIn(b"#EXTM3U", body)

    def test_segments_are_video_mp2t(self):
        status, headers, body = self.get("/seg_00017.ts")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), TS_MIME)
        self.assertEqual(body, b"\x47TS")

    def test_the_player_page_is_served_at_the_root(self):
        status, headers, body = self.get("/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers.get("Content-Type"))
        self.assertIn(b"live.m3u8", body, "the player points at this stream")
        self.assertIn(b"healthz", body, "the player reports the stream state")

    def test_health_reports_the_window(self):
        status, _, body = self.get("/healthz")
        self.assertEqual(status, 200)
        state = json.loads(body)
        self.assertTrue(state["live"])
        self.assertEqual(state["segments"], 3)
        self.assertEqual(state["sequence"], 17)

    def test_unknown_paths_and_traversal_are_refused(self):
        for path in ("/nope", "/seg_99999.ts", "/vendor/../intellistar/hls.py", "/vendor/%2e%2e/%2e%2e/etc/passwd"):
            with self.subTest(path=path):
                with self.assertRaises(urllib.error.HTTPError) as caught:
                    self.get(path)
                self.assertEqual(caught.exception.code, 404)

    def test_hls_js_is_served_for_chrome(self):
        status, headers, body = self.get("/vendor/hls/hls.light.min.js")
        self.assertEqual(status, 200)
        self.assertIn("javascript", headers.get("Content-Type"))
        self.assertGreater(len(body), 100_000, "the vendored build is really there")

    def test_options_allows_players_from_other_origins(self):
        request = urllib.request.Request(self.url("/live.m3u8"), method="OPTIONS")
        with urllib.request.urlopen(request, timeout=5) as response:
            self.assertEqual(response.status, 204)
            self.assertIn("GET", response.headers.get("Access-Control-Allow-Methods", ""))
        self.assertEqual(urllib.parse.urlsplit(self.url("/")).port, self.port)


class StreamCliTest(unittest.TestCase):
    """The pieces of stream.py that do not need a browser or an encoder."""

    def args(self, **overrides):
        import argparse

        values = {
            "port": 8000,
            "hls_port": 8090,
            "host": "0.0.0.0",
            "url": None,
            "place": "Palembang",
            "lat": -2.9909,
            "lon": 104.7565,
            "visual": None,
            "fps": 24,
            "width": 1920,
            "height": 1080,
            "bitrate": "4000k",
            "segment": 4,
            "list_size": 6,
            "out": ".live",
        }
        values.update(overrides)
        return argparse.Namespace(**values)

    def test_the_pages_url_deep_links_the_place_and_autostarts(self):
        import stream

        url = stream.browser_url(8000, self.args())
        parts = urllib.parse.urlsplit(url)
        query = urllib.parse.parse_qs(parts.query)
        self.assertEqual(parts.path, "/")
        self.assertEqual(query["name"], ["Palembang"])
        self.assertEqual(query["lat"], ["-2.9909"])
        self.assertEqual(query["autostart"], ["1"])
        self.assertNotIn("visual", query)

        with_visual = stream.browser_url(8000, self.args(visual="gen1"))
        self.assertEqual(urllib.parse.parse_qs(urllib.parse.urlsplit(with_visual).query)["visual"], ["gen1"])

    def test_the_browser_is_started_headless_at_the_stream_size(self):
        import stream

        command = stream.chromium_command("/usr/bin/chromium", 9222, "http://127.0.0.1:8000/", self.args(), Path("/tmp/profile"))
        self.assertIn("--headless=new", command)
        self.assertIn("--remote-debugging-port=9222", command)
        self.assertIn("--window-size=1920,1080", command)
        self.assertIn("--mute-audio", command)
        self.assertIn("--disable-background-timer-throttling", command, "a throttled tab freezes the stream")
        self.assertEqual(command[-1], "http://127.0.0.1:8000/", "the page is the last argument")
        self.assertIn("--user-data-dir=/tmp/profile", command)

    def test_a_free_debug_port_is_chosen(self):
        import stream

        port = stream.free_port(0)
        self.assertIsInstance(port, int)
        self.assertGreater(port, 1024)
        self.assertEqual(stream.free_port(9333), 9333)


if __name__ == "__main__":
    unittest.main()
