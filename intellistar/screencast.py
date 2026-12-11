"""Headless Chromium screencast over the DevTools protocol.

Chrome's headless mode can render a page with no display attached, and its
`Page.startScreencast` command streams what it would have shown as JPEG frames.
That is exactly what a live stream of a web page needs, and it costs nothing
beyond the browser itself.

The transport is the same tiny WebSocket client the narration uses
(`intellistar.edgetts.WebSocket`), so there is still no dependency to install.
"""

from __future__ import annotations

import base64
import json
import threading
import time
import urllib.parse
import urllib.request
from typing import Any, Callable, Iterable, Iterator

from .edgetts import WebSocket

DEFAULT_QUALITY = 80


class ScreencastError(RuntimeError):
    """The browser refused to screencast, or went away."""


def parse_message(payload: str | bytes) -> dict[str, Any]:
    """One CDP message (either a reply or an event) as a dict."""
    if isinstance(payload, bytes):
        payload = payload.decode("utf-8", "replace")
    try:
        data = json.loads(payload or "{}")
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def is_frame_event(message: dict[str, Any]) -> bool:
    return message.get("method") == "Page.screencastFrame"


def frame_bytes(message: dict[str, Any]) -> bytes | None:
    """Decode the base64 JPEG of a screencast frame."""
    params = message.get("params") or {}
    data = params.get("data")
    if not isinstance(data, str) or not data:
        return None
    try:
        decoded = base64.b64decode(data, validate=True)
    except (ValueError, TypeError):
        return None
    return decoded or None


def frame_session(message: dict[str, Any]) -> int | None:
    params = message.get("params") or {}
    session = params.get("sessionId")
    return session if isinstance(session, int) else None


def list_targets(port: int, host: str = "127.0.0.1", timeout: float = 3.0) -> list[dict[str, Any]]:
    """The DevTools target list (`/json`) of a running browser."""
    url = f"http://{host}:{port}/json"
    try:
        with urllib.request.urlopen(url, timeout=timeout) as response:
            payload = json.loads(response.read().decode("utf-8", "replace") or "[]")
    except (urllib.error.URLError, OSError, json.JSONDecodeError) as exc:
        raise ScreencastError(f"no devtools endpoint on port {port}: {exc}") from exc
    return payload if isinstance(payload, list) else []


def pick_page(targets: Iterable[dict[str, Any]], url_hint: str = "") -> dict[str, Any] | None:
    """The page target to screencast: ours if we can tell, else the first one."""
    pages = [target for target in targets if target.get("type") == "page"]
    if url_hint:
        for page in pages:
            if url_hint in str(page.get("url", "")):
                return page
    for page in pages:
        if str(page.get("url", "")).startswith(("http://", "https://")):
            return page
    return pages[0] if pages else None


def websocket_url(target: dict[str, Any], host: str = "127.0.0.1") -> str:
    """Targets report a debugger URL that may name a different host."""
    raw = str(target.get("webSocketDebuggerUrl") or "")
    if not raw:
        raise ScreencastError("the page target has no debugger url")
    parts = urllib.parse.urlsplit(raw)
    # Chrome may report `localhost`, `[::1]`, or the name it was started with;
    # connect the way we reached DevTools in the first place.
    netloc = f"{host}:{parts.port}" if host and parts.hostname != host else parts.netloc
    return urllib.parse.urlunsplit((parts.scheme or "ws", netloc, parts.path, parts.query, ""))


class Screencast:
    """One browser tab, streamed as JPEG frames at a steady rate."""

    def __init__(
        self,
        ws_url: str,
        timeout: float = 15.0,
        connector: Callable[..., Any] | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.ws_url = ws_url
        self.timeout = timeout
        self._clock = clock
        self._connect = connector or (
            lambda url, headers, timeout: WebSocket.connect(url, headers=headers, timeout=timeout)
        )
        self.ws: Any = None
        self._next_id = 0
        self._lock = threading.Lock()
        self.latest: bytes | None = None
        self.frames_received = 0
        self._reader: threading.Thread | None = None
        self._stop = threading.Event()
        self._error: str | None = None

    # -- protocol --------------------------------------------------------- #

    def _send(self, method: str, params: dict[str, Any] | None = None) -> int:
        with self._lock:
            self._next_id += 1
            message = {"id": self._next_id, "method": method}
            if params is not None:
                message["params"] = params
            self.ws.send_text(json.dumps(message))
            return self._next_id

    def open(self) -> "Screencast":
        headers = {"Origin": "http://127.0.0.1"}
        try:
            self.ws = self._connect(self.ws_url, headers, self.timeout)
        except Exception as exc:  # noqa: BLE001 - the socket layer raises broadly
            raise ScreencastError(f"cannot open the devtools socket: {exc}") from exc
        return self

    def start(
        self,
        quality: int = DEFAULT_QUALITY,
        width: int = 1920,
        height: int = 1080,
        every_nth_frame: int = 1,
    ) -> None:
        if self.ws is None:
            self.open()
        self._send("Page.enable")
        self._send(
            "Page.startScreencast",
            {
                "format": "jpeg",
                "quality": int(quality),
                "maxWidth": int(width),
                "maxHeight": int(height),
                "everyNthFrame": max(1, int(every_nth_frame)),
            },
        )

    def ack(self, session: int | None) -> None:
        if session is None:
            return
        self._send("Page.screencastFrameAck", {"sessionId": session})

    # -- frames ----------------------------------------------------------- #

    def read_once(self) -> bytes | None:
        """Read one message: keep the frame if it is one, ack it, return it."""
        opcode, payload = self.ws.recv_message()
        if opcode == 0x8:
            raise ScreencastError("the browser closed the screencast")
        message = parse_message(payload)
        if not is_frame_event(message):
            if message.get("error"):
                raise ScreencastError(f"devtools error: {message['error']}")
            return None
        data = frame_bytes(message)
        self.ack(frame_session(message))
        if data:
            self.latest = data
            self.frames_received += 1
        return data

    def _read_forever(self) -> None:
        while not self._stop.is_set():
            try:
                self.read_once()
            except ScreencastError as exc:
                self._error = str(exc)
                self._stop.set()
            except Exception as exc:  # noqa: BLE001
                self._error = f"reader stopped: {exc}"
                self._stop.set()

    def pump(
        self,
        framerate: int,
        sink: Callable[[bytes], Any],
        stop_event: threading.Event | None = None,
        duration: float | None = None,
    ) -> int:
        """Write the newest frame to `sink` at a steady rate.

        Chrome emits a frame only when the page repaints, and at an irregular
        pace. ffmpeg wants a constant input rate, so the newest picture is
        repeated on a clock. Returns how many frames were written.
        """
        if self.ws is None:
            self.open()
        rate = max(1, int(framerate))
        interval = 1.0 / rate
        stop = stop_event or self._stop
        if self._reader is None:
            self._reader = threading.Thread(target=self._read_forever, name="screencast-reader", daemon=True)
            self._reader.start()

        written = 0
        started = self._clock()
        deadline = started + duration if duration else None
        while not stop.is_set():
            if deadline and self._clock() >= deadline:
                break
            frame = self.latest
            if frame:
                sink(frame)
                written += 1
            target = started + written * interval
            sleep_for = target - self._clock()
            if sleep_for > 0:
                time.sleep(sleep_for)
        return written

    @property
    def error(self) -> str | None:
        return self._error

    def close(self) -> None:
        self._stop.set()
        if self._reader is not None:
            self._reader.join(timeout=2)
            self._reader = None
        if self.ws is not None:
            try:
                self._send("Page.stopScreencast")
            except Exception:  # noqa: BLE001 - the browser may be gone already
                pass
            try:
                self.ws.close()
            except Exception:  # noqa: BLE001
                pass
            self.ws = None
