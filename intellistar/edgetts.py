"""Microsoft Edge neural TTS, spoken over a hand-rolled WebSocket.

Microsoft Edge's "Read Aloud" voices are neural, cover 300+ voices in 75+
languages (Indonesian, Javanese, and Sundanese included), and need no API key,
no account, and no quota. The service is only reachable over a WebSocket that
speaks a small text/binary protocol, and the browser cannot call it directly
(no CORS, no origin allowance), so the emulator's own server does the talking.

This module implements exactly as much of RFC 6455 as the service needs, on top
of the standard library only: the project ships without dependencies.

The handshake token (`Sec-MS-GEC`) is derived from the current time, the way
Edge itself computes it. If Microsoft changes the recipe the provider simply
fails and the caller falls back to another voice — narration never breaks.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import socket
import ssl
import struct
import time
import urllib.parse
import uuid
from typing import Any, Callable, Iterable

TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
EDGE_HOST = "speech.platform.bing.com"
EDGE_PATH = "/consumer/speech/synthesize/readaloud/edge/v1"
EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold"
EDGE_VERSION = "1-130.0.2849.68"
EDGE_FORMAT = "audio-24khz-48kbitrate-mono-mp3"
EDGE_MAX_CHARS = 2000
EDGE_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0"
)

# Seconds between 1601-01-01 (the Windows epoch) and 1970-01-01.
WIN_EPOCH = 11644473600
# The service rotates its token every five minutes.
TOKEN_STEP = 300

VOICE_PATTERN = re.compile(r"^[a-z]{2,3}-[A-Z]{2,4}-[A-Za-z0-9]+Neural$")
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


class EdgeTtsError(RuntimeError):
    """Raised when the service cannot be reached or returns no audio."""


# --------------------------------------------------------------------------- #
# Protocol helpers (pure functions, unit tested)
# --------------------------------------------------------------------------- #


def sec_ms_gec(now: float | None = None) -> str:
    """The handshake token Edge sends, derived from the current 5 minute slot."""
    stamp = time.time() if now is None else now
    ticks = stamp + WIN_EPOCH
    ticks -= ticks % TOKEN_STEP
    ticks *= 1e9 / 100  # 100-nanosecond intervals, as Windows counts time
    digest = hashlib.sha256(f"{ticks:.0f}{TRUSTED_CLIENT_TOKEN}".encode("ascii"))
    return digest.hexdigest().upper()


def edge_url(now: float | None = None, connection_id: str | None = None) -> str:
    query = urllib.parse.urlencode(
        {
            "TrustedClientToken": TRUSTED_CLIENT_TOKEN,
            "Sec-MS-GEC": sec_ms_gec(now),
            "Sec-MS-GEC-Version": EDGE_VERSION,
            "ConnectionId": connection_id or uuid.uuid4().hex,
        }
    )
    return f"wss://{EDGE_HOST}{EDGE_PATH}?{query}"


def voice_locale(voice: str) -> str:
    """`id-ID-GadisNeural` → `id-ID`, the tag the SSML document needs."""
    parts = str(voice or "").split("-")
    return "-".join(parts[:2]) if len(parts) >= 2 else "en-US"


def is_edge_voice(voice: str) -> bool:
    return bool(VOICE_PATTERN.match(str(voice or "")))


def escape_ssml(text: str) -> str:
    return (
        str(text)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


def build_ssml(
    text: str,
    voice: str,
    rate: str = "+0%",
    pitch: str = "+0Hz",
    volume: str = "+0%",
) -> str:
    return (
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' "
        f"xml:lang='{voice_locale(voice)}'>"
        f"<voice name='{escape_ssml(voice)}'>"
        f"<prosody pitch='{pitch}' rate='{rate}' volume='{volume}'>"
        f"{escape_ssml(text)}"
        "</prosody></voice></speak>"
    )


def edge_timestamp(now: float | None = None) -> str:
    stamp = time.time() if now is None else now
    return time.strftime("%a %b %d %Y %H:%M:%S GMT+0000 (Coordinated Universal Time)", time.gmtime(stamp))


def config_message(now: float | None = None, audio_format: str = EDGE_FORMAT) -> str:
    payload = {
        "context": {
            "synthesis": {
                "audio": {
                    "metadataoptions": {
                        "sentenceBoundaryEnabled": "false",
                        "wordBoundaryEnabled": "false",
                    },
                    "outputFormat": audio_format,
                }
            }
        }
    }
    return (
        f"X-Timestamp:{edge_timestamp(now)}\r\n"
        "Content-Type:application/json; charset=utf-8\r\n"
        "Path:speech.config\r\n\r\n"
        + json.dumps(payload, separators=(",", ":"))
    )


def ssml_message(ssml: str, request_id: str, now: float | None = None) -> str:
    return (
        f"X-RequestId:{request_id}\r\n"
        "Content-Type:application/ssml+xml\r\n"
        f"X-Timestamp:{edge_timestamp(now)}Z\r\n"
        "Path:ssml\r\n\r\n" + ssml
    )


def split_edge_frame(data: bytes) -> tuple[dict[str, str], bytes]:
    """Binary frames start with a 2 byte header length, then a text header."""
    if len(data) < 2:
        return {}, b""
    length = struct.unpack(">H", data[:2])[0]
    header = data[2 : 2 + length].decode("utf-8", "replace")
    fields: dict[str, str] = {}
    for line in header.split("\r\n"):
        if not line:
            continue
        name, _, value = line.partition(":")
        fields[name.strip().lower()] = value.strip()
    return fields, data[2 + length :]


def is_turn_end(message: str) -> bool:
    return "Path:turn.end" in (message or "")


def collect_audio(frames: Iterable[tuple[int, bytes]]) -> tuple[bytes, int]:
    """Fold the frames of one turn into one MP3 blob.

    Returns the audio and how many audio frames it was built from, so a caller
    can tell "the service answered but stayed silent" from "no answer at all".
    """
    audio = bytearray()
    count = 0
    for opcode, payload in frames:
        if opcode != 0x2:  # binary
            continue
        fields, body = split_edge_frame(payload)
        if fields.get("path", "").lower() == "audio" and body:
            audio += body
            count += 1
    return bytes(audio), count


# --------------------------------------------------------------------------- #
# A very small WebSocket client
# --------------------------------------------------------------------------- #


class WebSocket:
    """Client side RFC 6455: text/binary frames, masking, ping, close."""

    def __init__(self, sock: Any) -> None:
        self._sock = sock
        self._buffer = bytearray()

    # -- connecting ------------------------------------------------------- #

    @classmethod
    def connect(
        cls,
        url: str,
        headers: dict[str, str] | None = None,
        timeout: float = 30.0,
    ) -> "WebSocket":
        parts = urllib.parse.urlsplit(url)
        host = parts.hostname or ""
        secure = parts.scheme == "wss"
        port = parts.port or (443 if secure else 80)
        resource = parts.path or "/"
        if parts.query:
            resource += "?" + parts.query

        raw = socket.create_connection((host, port), timeout=timeout)
        if secure:
            context = ssl.create_default_context()
            raw = context.wrap_socket(raw, server_hostname=host)

        key = base64.b64encode(os.urandom(16)).decode("ascii")
        lines = [
            f"GET {resource} HTTP/1.1",
            f"Host: {host}",
            "Upgrade: websocket",
            "Connection: Upgrade",
            f"Sec-WebSocket-Key: {key}",
            "Sec-WebSocket-Version: 13",
        ]
        for name, value in (headers or {}).items():
            lines.append(f"{name}: {value}")
        raw.sendall(("\r\n".join(lines) + "\r\n\r\n").encode("latin-1"))

        client = cls(raw)
        head = client._read_until(b"\r\n\r\n")
        text = head.decode("latin-1", "replace")
        status = text.split("\r\n", 1)[0]
        if " 101 " not in f"{status} ":
            client.close()
            raise EdgeTtsError(f"websocket upgrade refused: {status or 'no answer'}")
        expected = base64.b64encode(hashlib.sha1((key + WS_GUID).encode("ascii")).digest()).decode()
        if expected.lower() not in text.lower():
            client.close()
            raise EdgeTtsError("websocket upgrade answered with the wrong accept key")
        return client

    # -- reading ---------------------------------------------------------- #

    def _fill(self) -> None:
        chunk = self._sock.recv(4096)
        if not chunk:
            raise EdgeTtsError("websocket closed by the server")
        self._buffer += chunk

    def _read_until(self, needle: bytes) -> bytes:
        while needle not in self._buffer:
            try:
                self._fill()
            except EdgeTtsError:
                break
        index = self._buffer.find(needle)
        if index < 0:
            data = bytes(self._buffer)
            self._buffer.clear()
            return data
        end = index + len(needle)
        data = bytes(self._buffer[:end])
        del self._buffer[:end]
        return data

    def _read_exact(self, size: int) -> bytes:
        while len(self._buffer) < size:
            self._fill()
        data = bytes(self._buffer[:size])
        del self._buffer[:size]
        return data

    def recv_message(self) -> tuple[int, bytes]:
        """The next whole message: (opcode, payload). 0x8 means closed."""
        fragments = bytearray()
        opcode = 0
        while True:
            first, second = self._read_exact(2)
            fin = bool(first & 0x80)
            frame_opcode = first & 0x0F
            length = second & 0x7F
            if length == 126:
                length = struct.unpack(">H", self._read_exact(2))[0]
            elif length == 127:
                length = struct.unpack(">Q", self._read_exact(8))[0]
            mask = self._read_exact(4) if second & 0x80 else None
            payload = self._read_exact(length) if length else b""
            if mask:
                payload = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
            if frame_opcode == 0x8:
                return 0x8, payload
            if frame_opcode == 0x9:
                self._send_frame(0xA, payload)
                continue
            if frame_opcode == 0xA:
                continue
            if frame_opcode:
                opcode = frame_opcode
            fragments += payload
            if fin:
                return opcode, bytes(fragments)

    # -- writing ---------------------------------------------------------- #

    def _send_frame(self, opcode: int, payload: bytes) -> None:
        header = bytearray([0x80 | opcode])
        length = len(payload)
        mask = os.urandom(4)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", length)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", length)
        header += mask
        body = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
        self._sock.sendall(bytes(header) + body)

    def send_text(self, text: str) -> None:
        self._send_frame(0x1, text.encode("utf-8"))

    def send_binary(self, data: bytes) -> None:
        self._send_frame(0x2, data)

    def close(self) -> None:
        try:
            self._send_frame(0x8, b"")
        except Exception:  # the socket may already be gone
            pass
        try:
            self._sock.close()
        except Exception:
            pass


# --------------------------------------------------------------------------- #
# The client
# --------------------------------------------------------------------------- #


class EdgeTtsClient:
    """Render speech with Microsoft's neural voices. No key, no quota."""

    def __init__(
        self,
        timeout: float = 30.0,
        connector: Callable[..., Any] | None = None,
        clock: Callable[[], float] | None = None,
        cache_ttl: float = 8 * 3600.0,
        max_chars: int = EDGE_MAX_CHARS,
    ) -> None:
        self.timeout = timeout
        self._connector = connector or _default_connector
        self._clock = clock or time.time
        self.cache_ttl = cache_ttl
        self.max_chars = max_chars
        self._cache: dict[str, tuple[float, tuple[bytes, str]]] = {}

    # -- cache ------------------------------------------------------------ #

    def _cached(self, key: str) -> tuple[bytes, str] | None:
        found = self._cache.get(key)
        if not found:
            return None
        stored_at, value = found
        if self._clock() - stored_at > self.cache_ttl:
            self._cache.pop(key, None)
            return None
        return value

    def _store(self, key: str, value: tuple[bytes, str]) -> None:
        if len(self._cache) > 200:
            oldest = min(self._cache.items(), key=lambda item: item[1][0])[0]
            self._cache.pop(oldest, None)
        self._cache[key] = (self._clock(), value)

    # -- synthesis -------------------------------------------------------- #

    def synthesize(
        self,
        text: str,
        voice: str = "id-ID-GadisNeural",
        rate: str = "+0%",
        pitch: str = "+0Hz",
        volume: str = "+0%",
    ) -> tuple[bytes, str]:
        spoken = " ".join(str(text or "").split())
        if not spoken:
            raise EdgeTtsError("text is required")
        if len(spoken) > self.max_chars:
            raise EdgeTtsError(f"text must be at most {self.max_chars} characters")
        if not is_edge_voice(voice):
            raise EdgeTtsError(f"not an edge voice: {voice}")

        key = f"{voice}|{rate}|{pitch}|{volume}|{spoken}"
        cached = self._cached(key)
        if cached is not None:
            return cached

        now = self._clock()
        url = edge_url(now)
        headers = {
            "Pragma": "no-cache",
            "Cache-Control": "no-cache",
            "Origin": EDGE_ORIGIN,
            "Accept-Encoding": "gzip, deflate, br",
            "Accept-Language": "en-US,en;q=0.9",
            "User-Agent": EDGE_UA,
        }

        sock = None
        try:
            sock = self._connector(url, headers, self.timeout)
            sock.send_text(config_message(now))
            request_id = uuid.uuid4().hex
            sock.send_text(ssml_message(build_ssml(spoken, voice, rate, pitch, volume), request_id))

            frames: list[tuple[int, bytes]] = []
            while True:
                opcode, payload = sock.recv_message()
                if opcode == 0x8:
                    break
                frames.append((opcode, payload))
                if opcode == 0x1 and is_turn_end(payload.decode("utf-8", "replace")):
                    break
            audio, count = collect_audio(frames)
        except EdgeTtsError:
            raise
        except (OSError, ssl.SSLError, socket.timeout) as exc:
            raise EdgeTtsError(f"edge tts unreachable: {exc}") from exc
        finally:
            if sock is not None:
                try:
                    sock.close()
                except Exception:
                    pass

        if not audio:
            raise EdgeTtsError("edge tts returned no audio")
        if count == 0:
            raise EdgeTtsError("edge tts sent no audio frames")

        result = (audio, "audio/mpeg")
        self._store(key, result)
        return result


def _default_connector(url: str, headers: dict[str, str], timeout: float) -> WebSocket:
    return WebSocket.connect(url, headers=headers, timeout=timeout)
