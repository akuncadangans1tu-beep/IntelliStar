"""stream.py wired together with stand-in browser and encoder.

There is no Chromium or ffmpeg in this test (and often none on the machine), so
each outside process is replaced by a small object. What is actually checked is
the glue: the page is asked for, frames reach the encoder's stdin, and the run
shuts down cleanly and finalises the playlist.
"""

from __future__ import annotations

import argparse
import io
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

import stream

JPEG = b"\xff\xd8\xff\xe0frame\xff\xd9"


class FakeStdin(io.BytesIO):
    def close(self):
        self.closed_by_client = True
        self.delivered = super().getvalue()


class FakeEncoder:
    def __init__(self, command, stdin=None, stdout=None, stderr=None, **kwargs):
        self.command = command
        self.stdin = FakeStdin()
        self.returncode = None
        self.killed = False
        self.stderr_log = stderr

    def poll(self):
        return self.returncode

    def wait(self, timeout=None):
        self.returncode = 0
        return 0

    def kill(self):
        self.killed = True
        self.returncode = -9


class FakeBrowser:
    def __init__(self, command, **kwargs):
        self.command = command
        self.terminated = False
        self.returncode = None

    def poll(self):
        return self.returncode

    def terminate(self):
        self.terminated = True
        self.returncode = 0

    def wait(self, timeout=None):
        return self.returncode or 0

    def kill(self):
        self.terminated = True


class FakeScreencast:
    instances: list["FakeScreencast"] = []

    def __init__(self, url, connector=None):
        self.url = url
        self.started = None
        self.error = None
        self.closed = False
        self.frames = 0
        FakeScreencast.instances.append(self)

    def open(self):
        return self

    def start(self, **kwargs):
        self.started = kwargs

    def pump(self, fps, sink, stop_event=None):
        for _ in range(3):
            sink(JPEG)
            self.frames += 1
        if stop_event is not None:
            stop_event.set()
        return self.frames

    def close(self):
        self.closed = True


class MainTest(unittest.TestCase):
    def setUp(self):
        FakeScreencast.instances.clear()
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.out = Path(self.tmp.name, "live")
        self.finished = []

        def fake_finish(out_dir):
            self.finished.append(out_dir)
            # Stand in for what ffmpeg leaves behind when it is asked to stop.
            (Path(out_dir) / "live.m3u8").write_text(
                "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n"
                "#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:4.0,\nseg_00000.ts\n#EXT-X-ENDLIST\n",
                encoding="utf-8",
            )

        self.patches = [
            mock.patch.object(stream, "find_ffmpeg", return_value="/usr/bin/ffmpeg"),
            mock.patch.object(stream, "find_chromium", return_value="/usr/bin/chromium"),
            mock.patch.object(stream.subprocess, "Popen", side_effect=self.spawn),
            mock.patch.object(stream, "wait_for_devtools", return_value=[PAGE]),
            mock.patch.object(stream, "Screencast", FakeScreencast),
            mock.patch.object(stream, "finish_playlist", side_effect=fake_finish),
            mock.patch.object(stream.subprocess, "DEVNULL", subprocess_devnull()),
        ]
        for patch in self.patches:
            patch.start()
            self.addCleanup(patch.stop)

    def spawn(self, command, **kwargs):
        if "-f" in command:
            self.encoder = FakeEncoder(command, **kwargs)
            return self.encoder
        self.browser = FakeBrowser(command, **kwargs)
        return self.browser

    def test_a_run_streams_frames_and_shuts_everything_down(self):
        code = stream.main(
            [
                "--port", "0",
                "--hls-port", "0",
                "--out", str(self.out),
                "--duration", "1",
                "--place", "Palembang",
                "--lat", "-2.99",
                "--lon", "104.75",
            ]
        )
        self.assertEqual(code, 0)

        cast = FakeScreencast.instances[-1]
        self.assertEqual(cast.started["width"], 1920)
        self.assertEqual(cast.frames, 3)
        self.assertTrue(cast.closed)
        self.assertEqual(self.encoder.stdin.delivered, JPEG * 3, "every frame goes to ffmpeg's stdin")
        self.assertTrue(self.encoder.stdin.closed_by_client)
        self.assertEqual(self.finished, [self.out.resolve()])
        self.assertTrue(self.browser.terminated)
        self.assertIn("--headless=new", " ".join(self.browser.command))
        self.assertTrue(any("?lat=-2.99" in part for part in self.browser.command), "the page is deep-linked to the place")

    def test_the_page_url_can_carry_the_chosen_visual(self):
        stream.main(["--port", "0", "--hls-port", "0", "--out", str(self.out), "--duration", "1", "--visual", "gen1"])
        self.assertTrue(any("visual=gen1" in part for part in self.browser.command))

    def test_missing_tools_stop_before_anything_is_started(self):
        with mock.patch.object(stream, "find_ffmpeg", return_value=None):
            code = stream.main(["--port", "0", "--hls-port", "0", "--out", str(self.out)])
        self.assertEqual(code, 2)
        self.assertEqual(FakeScreencast.instances, [])


PAGE = {
    "type": "page",
    "url": "http://127.0.0.1:8000/?autostart=1",
    "webSocketDebuggerUrl": "ws://127.0.0.1:9222/devtools/page/ABC",
}


def subprocess_devnull():
    import subprocess

    return subprocess.DEVNULL


if __name__ == "__main__":
    unittest.main()
