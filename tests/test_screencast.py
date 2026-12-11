"""The browser side of the live stream, without a browser.

DevTools messages are checked as data, and the frame pump is driven by a fake
socket that replays the exact events Chrome sends.
"""

from __future__ import annotations

import base64
import json
import threading
import time
import unittest

from intellistar.screencast import (
    Screencast,
    ScreencastError,
    frame_bytes,
    frame_session,
    is_frame_event,
    parse_message,
    pick_page,
    websocket_url,
)

JPEG = b"\xff\xd8\xff\xe0fake-jpeg-body\xff\xd9"


def frame_event(session: int = 7, data: bytes = JPEG) -> dict:
    return {
        "method": "Page.screencastFrame",
        "params": {
            "data": base64.b64encode(data).decode(),
            "sessionId": session,
            "metadata": {"timestamp": 1.0, "deviceWidth": 1920, "deviceHeight": 1080},
        },
    }


class MessageTest(unittest.TestCase):
    def test_messages_parse_from_text_or_bytes(self):
        self.assertEqual(parse_message('{"id":1}'), {"id": 1})
        self.assertEqual(parse_message(b'{"id":2}'), {"id": 2})
        self.assertEqual(parse_message("not json"), {})
        self.assertEqual(parse_message(""), {})

    def test_frames_are_recognised_and_decoded(self):
        event = frame_event()
        self.assertTrue(is_frame_event(event))
        self.assertEqual(frame_bytes(event), JPEG)
        self.assertEqual(frame_session(event), 7)
        self.assertFalse(is_frame_event({"method": "Page.frameStoppedLoading"}))
        self.assertIsNone(frame_bytes({"params": {}}))
        self.assertIsNone(frame_session({"params": {}}))

    def test_a_broken_base64_payload_is_not_a_frame(self):
        self.assertIsNone(frame_bytes({"params": {"data": "%%%"}}))


class TargetTest(unittest.TestCase):
    def test_the_streamed_page_is_picked_by_url(self):
        targets = [
            {"type": "page", "url": "chrome://newtab", "webSocketDebuggerUrl": "ws://127.0.0.1:9/a"},
            {"type": "page", "url": "http://127.0.0.1:8000/?autostart=1", "webSocketDebuggerUrl": "ws://127.0.0.1:9/b"},
            {"type": "service_worker", "url": "http://x", "webSocketDebuggerUrl": "ws://127.0.0.1:9/c"},
        ]
        self.assertEqual(pick_page(targets, "127.0.0.1:8000")["url"], "http://127.0.0.1:8000/?autostart=1")

    def test_it_falls_back_to_the_first_http_page(self):
        targets = [
            {"type": "page", "url": "chrome://newtab"},
            {"type": "page", "url": "http://example.test/"},
        ]
        self.assertEqual(pick_page(targets)["url"], "http://example.test/")
        self.assertIsNone(pick_page([]))

    def test_the_debugger_url_is_rewritten_to_the_local_host(self):
        target = {"webSocketDebuggerUrl": "ws://localhost:9222/devtools/page/ABC?x=1"}
        self.assertEqual(websocket_url(target), "ws://127.0.0.1:9222/devtools/page/ABC?x=1")
        with self.assertRaises(ScreencastError):
            websocket_url({})


class FakeSocket:
    """Replays scripted messages and records what the client sent."""

    def __init__(self, messages):
        self.messages = list(messages)
        self.sent: list[dict] = []
        self.closed = False

    def send_text(self, text):
        self.sent.append(json.loads(text))

    def recv_message(self):
        if self.messages:
            return 0x1, json.dumps(self.messages.pop(0)).encode()
        time.sleep(0.01)
        return 0x1, b'{"method":"Page.frameStoppedLoading"}'

    def close(self):
        self.closed = True


class ScreencastTest(unittest.TestCase):
    def build(self, messages):
        socket = FakeSocket(messages)

        def connector(url, headers, timeout):
            assert url.startswith("ws://")
            assert headers["Origin"].startswith("http://")
            return socket

        cast = Screencast("ws://127.0.0.1:9222/devtools/page/ABC", connector=connector)
        cast.open()
        return cast, socket

    def test_start_asks_for_jpeg_frames_at_the_right_size(self):
        cast, socket = self.build([])
        cast.start(quality=80, width=1920, height=1080)
        methods = [message["method"] for message in socket.sent]
        self.assertEqual(methods, ["Page.enable", "Page.startScreencast"])
        params = socket.sent[1]["params"]
        self.assertEqual(params["format"], "jpeg")
        self.assertEqual(params["quality"], 80)
        self.assertEqual((params["maxWidth"], params["maxHeight"]), (1920, 1080))
        self.assertEqual(params["everyNthFrame"], 1)

    def test_a_frame_is_kept_and_acknowledged(self):
        cast, socket = self.build([frame_event(session=11)])
        frame = cast.read_once()
        self.assertEqual(frame, JPEG)
        self.assertEqual(cast.latest, JPEG)
        self.assertEqual(cast.frames_received, 1)
        self.assertEqual(socket.sent[-1]["method"], "Page.screencastFrameAck")
        self.assertEqual(socket.sent[-1]["params"]["sessionId"], 11)

    def test_a_devtools_error_is_raised(self):
        cast, _ = self.build([{"id": 3, "error": {"message": "Not allowed"}}])
        with self.assertRaises(ScreencastError):
            cast.read_once()

    def test_the_clock_keeps_the_input_rate_steady(self):
        # One frame arrives, then silence: the pump must keep feeding ffmpeg
        # with the last picture instead of starving it.
        cast, socket = self.build([frame_event()])
        written = []
        cast.pump(20, written.append, duration=0.25)
        self.assertGreaterEqual(len(written), 3, "frames are repeated on a clock")
        self.assertTrue(all(frame == JPEG for frame in written))
        cast.close()
        self.assertTrue(socket.closed)

    def test_pumping_stops_when_the_stream_is_closed(self):
        cast, _ = self.build([frame_event()])
        stop = threading.Event()
        stop.set()
        self.assertEqual(cast.pump(24, lambda frame: None, stop_event=stop), 0)


if __name__ == "__main__":
    unittest.main()
