"""The narration stack: Edge neural voices, the fallback chain, and the wire.

Everything here is offline. The Edge service is never contacted: a fake socket
replays the exact frames Microsoft's server sends, so the protocol (handshake
token, SSML, binary audio framing) is checked without a network.
"""

from __future__ import annotations

import base64
import hashlib
import re
import socket
import struct
import threading
import time
import unittest

from intellistar import edgetts
from intellistar.edgetts import (
    EdgeTtsClient,
    WebSocket,
    build_ssml,
    collect_audio,
    config_message,
    edge_url,
    is_edge_voice,
    sec_ms_gec,
    split_edge_frame,
    ssml_message,
    voice_locale,
)
from intellistar.tts import (
    EDGE_VOICES,
    VOICES,
    GoogleTtsClient,
    TtsService,
    resolve_voice,
    split_for_google,
)
from intellistar.upstream import UpstreamError, ValidationError


class FakeWebSocket:
    """Just enough of the client interface for the synthesiser."""

    def __init__(self, incoming):
        self.incoming = list(incoming)
        self.sent: list[tuple[str, str]] = []
        self.closed = False

    def send_text(self, text: str) -> None:
        self.sent.append(("text", text))

    def send_binary(self, data: bytes) -> None:
        self.sent.append(("binary", data))

    def recv_message(self):
        return self.incoming.pop(0) if self.incoming else (0x8, b"")

    def close(self) -> None:
        self.closed = True


def audio_frame(payload: bytes, path: str = "audio") -> bytes:
    header = (
        "X-RequestId:abc123\r\n"
        "Content-Type:application/octet-stream\r\n"
        f"Path:{path}\r\n\r\n"
    ).encode("utf-8")
    return struct.pack(">H", len(header)) + header + payload


TURN = [
    (0x1, b"X-RequestId:abc123\r\nPath:turn.start\r\n\r\n{}"),
    (0x2, audio_frame(b"ID3-first-")),
    (0x2, audio_frame(b"second-chunk")),
    (0x1, b"X-RequestId:abc123\r\nPath:turn.end\r\n\r\n{}"),
]


class EdgeProtocolTest(unittest.TestCase):
    def test_token_is_derived_from_the_five_minute_slot(self):
        first = sec_ms_gec(1_800_000_000)
        same_slot = sec_ms_gec(1_800_000_000 + 120)
        next_slot = sec_ms_gec(1_800_000_000 + 600)
        self.assertEqual(first, same_slot, "the token rotates every five minutes")
        self.assertNotEqual(first, next_slot)
        self.assertEqual(len(first), 64)
        self.assertEqual(first, first.upper())

    def test_token_matches_the_documented_recipe(self):
        # The same arithmetic Edge performs: Windows ticks, truncated to the
        # slot, concatenated with the trusted client token, SHA-256, uppercase.
        import hashlib

        stamp = 1_800_000_000
        ticks = stamp + edgetts.WIN_EPOCH
        ticks -= ticks % 300
        ticks *= 1e9 / 100
        expected = hashlib.sha256(
            f"{ticks:.0f}{edgetts.TRUSTED_CLIENT_TOKEN}".encode()
        ).hexdigest().upper()
        self.assertEqual(sec_ms_gec(stamp), expected)

    def test_url_carries_the_token_and_the_client_id(self):
        url = edge_url(1_800_000_000, connection_id="abc")
        self.assertTrue(url.startswith("wss://speech.platform.bing.com/"))
        self.assertIn("TrustedClientToken=" + edgetts.TRUSTED_CLIENT_TOKEN, url)
        self.assertIn("Sec-MS-GEC=" + sec_ms_gec(1_800_000_000), url)
        self.assertIn("ConnectionId=abc", url)

    def test_ssml_uses_the_voice_locale_and_escapes_text(self):
        ssml = build_ssml("Wind & rain <5 km", "id-ID-GadisNeural")
        self.assertIn("xml:lang='id-ID'", ssml)
        self.assertIn("name='id-ID-GadisNeural'", ssml)
        self.assertIn("Wind &amp; rain &lt;5 km", ssml)
        self.assertNotIn("<5", ssml)

    def test_locale_and_voice_shape(self):
        self.assertEqual(voice_locale("su-ID-TutiNeural"), "su-ID")
        self.assertTrue(is_edge_voice("en-US-AriaNeural"))
        self.assertFalse(is_edge_voice("james"))
        self.assertFalse(is_edge_voice("../../etc/passwd"))

    def test_config_and_ssml_messages_have_the_required_headers(self):
        config = config_message(1_800_000_000)
        self.assertTrue(config.startswith("X-Timestamp:"))
        self.assertIn("Path:speech.config", config)
        self.assertIn('"outputFormat":"audio-24khz-48kbitrate-mono-mp3"', config)

        ssml = ssml_message("<speak/>", "req-1", 1_800_000_000)
        self.assertIn("X-RequestId:req-1", ssml)
        self.assertIn("Content-Type:application/ssml+xml", ssml)
        self.assertIn("Path:ssml", ssml)
        self.assertTrue(ssml.endswith("<speak/>"))

    def test_binary_frame_header_and_audio_folding(self):
        fields, body = split_edge_frame(audio_frame(b"abc"))
        self.assertEqual(fields["path"], "audio")
        self.assertEqual(body, b"abc")

        audio, count = collect_audio(TURN)
        self.assertEqual(audio, b"ID3-first-second-chunk")
        self.assertEqual(count, 2)

    def test_collect_audio_ignores_metadata_frames(self):
        audio, count = collect_audio([(0x2, audio_frame(b'{"x":1}', path="audio.metadata"))])
        self.assertEqual((audio, count), (b"", 0))


class EdgeClientTest(unittest.TestCase):
    def build(self, incoming):
        socket = FakeWebSocket(incoming)

        def connector(url, headers, timeout):
            self.assertTrue(url.startswith("wss://speech.platform.bing.com/"))
            self.assertEqual(headers["Origin"], edgetts.EDGE_ORIGIN)
            self.assertIn("User-Agent", headers)
            return socket

        client = EdgeTtsClient(connector=connector, clock=lambda: 1_800_000_000)
        return client, socket

    def test_synthesis_sends_config_then_ssml_and_returns_the_audio(self):
        client, socket = self.build(TURN)
        audio, kind = client.synthesize("Halo Palembang", "id-ID-GadisNeural")
        self.assertEqual(kind, "audio/mpeg")
        self.assertEqual(audio, b"ID3-first-second-chunk")
        self.assertEqual(len(socket.sent), 2)
        self.assertIn("Path:speech.config", socket.sent[0][1])
        self.assertIn("Halo Palembang", socket.sent[1][1])
        self.assertIn("id-ID-GadisNeural", socket.sent[1][1])
        self.assertTrue(socket.closed, "the socket is always closed")

    def test_a_repeat_line_is_cached(self):
        client, socket = self.build(TURN)
        client.synthesize("Halo", "id-ID-GadisNeural")
        socket.incoming = []  # a second request would now fail
        audio, _ = client.synthesize("Halo", "id-ID-GadisNeural")
        self.assertEqual(audio, b"ID3-first-second-chunk")

    def test_silence_is_an_error_not_empty_audio(self):
        client, _ = self.build([(0x1, b"Path:turn.end\r\n\r\n{}")])
        with self.assertRaises(edgetts.EdgeTtsError):
            client.synthesize("Halo", "id-ID-GadisNeural")

    def test_unknown_voice_is_rejected_before_connecting(self):
        client = EdgeTtsClient(connector=lambda *a: self.fail("must not connect"))
        with self.assertRaises(edgetts.EdgeTtsError):
            client.synthesize("Halo", "james")

    def test_long_text_is_rejected(self):
        client = EdgeTtsClient(connector=lambda *a: self.fail("must not connect"), max_chars=10)
        with self.assertRaises(edgetts.EdgeTtsError):
            client.synthesize("kata " * 10, "id-ID-GadisNeural")


class FakeRawSocket:
    """A byte stream pretending to be a TLS socket."""

    def __init__(self, incoming: bytes):
        self.incoming = bytearray(incoming)
        self.sent = bytearray()
        self.closed = False

    def recv(self, size):
        if not self.incoming:
            return b""
        chunk = bytes(self.incoming[:size])
        del self.incoming[:size]
        return chunk

    def sendall(self, data):
        self.sent += data

    def close(self):
        self.closed = True


def frame(opcode: int, payload: bytes, mask: bool = False) -> bytes:
    head = bytearray([0x80 | opcode])
    length = len(payload)
    if length < 126:
        head.append((0x80 if mask else 0) | length)
    else:
        head.append((0x80 if mask else 0) | 126)
        head += struct.pack(">H", length)
    if mask:
        key = b"\x01\x02\x03\x04"
        head += key
        payload = bytes(byte ^ key[index % 4] for index, byte in enumerate(payload))
    return bytes(head) + payload


class WebSocketCodecTest(unittest.TestCase):
    def test_reads_text_masked_and_unmasked(self):
        raw = FakeRawSocket(frame(0x1, "halo".encode(), mask=True) + frame(0x1, b"dunia"))
        ws = WebSocket(raw)
        self.assertEqual(ws.recv_message(), (0x1, b"halo"))
        self.assertEqual(ws.recv_message(), (0x1, b"dunia"))

    def test_answers_ping_with_pong(self):
        raw = FakeRawSocket(frame(0x9, b"x") + frame(0x1, b"after-ping"))
        ws = WebSocket(raw)
        opcode, payload = ws.recv_message()
        self.assertEqual((opcode, payload), (0x1, b"after-ping"))
        self.assertTrue(raw.sent, "a pong must go out")

    def test_send_text_is_masked(self):
        raw = FakeRawSocket(b"")
        ws = WebSocket(raw)
        ws.send_text("hi")
        self.assertEqual(raw.sent[0], 0x81, "FIN + text opcode")
        self.assertTrue(raw.sent[1] & 0x80, "client frames are masked")
        self.assertEqual(len(raw.sent), 2 + 4 + len("hi"), "header, mask key, payload")

    def test_close_frame_stops_the_reader(self):
        ws = WebSocket(FakeRawSocket(frame(0x8, b"")))
        self.assertEqual(ws.recv_message(), (0x8, b""))


class VoiceCatalogTest(unittest.TestCase):
    def test_edge_voices_are_well_formed(self):
        self.assertGreaterEqual(len(EDGE_VOICES), 40)
        for voice in EDGE_VOICES:
            with self.subTest(voice=voice.id):
                self.assertTrue(is_edge_voice(voice.id), "id is a neural voice name")
                self.assertEqual(voice.provider, "edge")
                self.assertTrue(voice.id.startswith(voice.locale + "-"))

    def test_indonesian_family_is_covered(self):
        locales = {voice.locale for voice in EDGE_VOICES}
        for locale in ("id-ID", "jv-ID", "su-ID"):
            self.assertIn(locale, locales, f"{locale} has a neural voice")

    def test_catalogue_is_unique_and_serialisable(self):
        ids = [voice.id for voice in VOICES]
        self.assertEqual(len(ids), len(set(ids)), "voice ids are unique")
        payload = TtsService.catalog()
        self.assertEqual(len(payload["voices"]), len(VOICES))
        self.assertIn("group", payload["voices"][0])
        self.assertEqual(resolve_voice("james").provider, "eas")
        self.assertEqual(resolve_voice("id").provider, "google")
        self.assertIsNone(resolve_voice("nope"))


class FakeProvider:
    def __init__(self, error=None, audio=b"AUDIO"):
        self.error = error
        self.audio = audio
        self.calls = []

    def synthesize(self, text, argument):
        self.calls.append((text, argument))
        if self.error:
            raise self.error
        return self.audio, "audio/mpeg"


class ServiceFallbackTest(unittest.TestCase):
    def service(self, edge=None, eas=None, google=None):
        return TtsService(
            edge=edge or FakeProvider(),
            eas=eas or FakeProvider(),
            google=google or FakeProvider(),
        )

    def test_neural_voice_uses_edge(self):
        edge = FakeProvider(audio=b"NEURAL")
        service = self.service(edge=edge)
        audio, _ = service.synthesize("Halo", "id-ID-GadisNeural")
        self.assertEqual(audio, b"NEURAL")
        self.assertEqual(edge.calls, [("Halo", "id-ID-GadisNeural")])

    def test_blocked_neural_voice_falls_back_to_google_in_the_same_language(self):
        google = FakeProvider(audio=b"GOOGLE")
        service = self.service(edge=FakeProvider(error=edgetts.EdgeTtsError("blocked")), google=google)
        audio, _ = service.synthesize("こんにちは", "ja-JP-NanamiNeural")
        self.assertEqual(audio, b"GOOGLE")
        self.assertEqual(google.calls, [("こんにちは", "ja")], "the fallback keeps the language")

    def test_eas_voice_falls_back_to_english(self):
        google = FakeProvider()
        service = self.service(eas=FakeProvider(error=UpstreamError("quota")), google=google)
        service.synthesize("Hello", "james")
        self.assertEqual(google.calls, [("Hello", "en")])

    def test_every_provider_failing_is_an_upstream_error(self):
        service = self.service(
            edge=FakeProvider(error=edgetts.EdgeTtsError("down")),
            google=FakeProvider(error=UpstreamError("down")),
        )
        with self.assertRaises(UpstreamError):
            service.synthesize("Halo", "id-ID-GadisNeural")

    def test_validation(self):
        service = self.service()
        with self.assertRaises(ValidationError):
            service.synthesize("   ", "id-ID-GadisNeural")
        with self.assertRaises(ValidationError):
            service.synthesize("Halo", "not-a-voice")
        with self.assertRaises(ValidationError):
            service.synthesize("Halo", "off")
        with self.assertRaises(ValidationError):
            service.synthesize("kata " * 400, "id-ID-GadisNeural")

    def test_google_text_is_split_on_word_boundaries(self):
        chunks = split_for_google("satu dua tiga " * 30, limit=40)
        self.assertTrue(all(len(chunk) <= 40 for chunk in chunks))
        self.assertEqual(" ".join(chunks).split(), ("satu dua tiga " * 30).split())
        self.assertEqual(split_for_google("  "), [])

    def test_google_client_joins_the_chunks_and_caches(self):
        calls = []

        class Response:
            headers = {"Content-Type": "audio/mpeg"}

            def __init__(self, body):
                self.body = body

            def read(self):
                return self.body

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def opener(request, timeout=None):
            calls.append(request.full_url)
            return Response(f"chunk{len(calls)}".encode())

        client = GoogleTtsClient(opener=opener)
        audio, kind = client.synthesize("kata " * 100, "id")
        self.assertEqual(kind, "audio/mpeg")
        self.assertGreater(len(calls), 1, "long text is split")
        self.assertTrue(audio.startswith(b"chunk1"))
        rendered = len(calls)
        client.synthesize("kata " * 100, "id")
        self.assertEqual(len(calls), rendered, "the second call is served from cache")


def read_client_message(conn) -> tuple[int, bytes]:
    """Read one masked client frame (our client always masks)."""
    first, second = conn.recv(2)
    length = second & 0x7F
    if length == 126:
        length = struct.unpack(">H", _read(conn, 2))[0]
    elif length == 127:
        length = struct.unpack(">Q", _read(conn, 8))[0]
    mask = _read(conn, 4) if second & 0x80 else b"\x00\x00\x00\x00"
    payload = _read(conn, length)
    return first & 0x0F, bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))


def _read(conn, size: int) -> bytes:
    data = b""
    while len(data) < size:
        chunk = conn.recv(size - len(data))
        if not chunk:
            raise ConnectionError("closed")
        data += chunk
    return data


class LocalEdgeServer(threading.Thread):
    """A real socket that answers the handshake and the TTS protocol."""

    def __init__(self):
        super().__init__(daemon=True)
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.sock.bind(("127.0.0.1", 0))
        self.sock.listen(1)
        self.port = self.sock.getsockname()[1]
        self.request = ""
        self.messages: list[str] = []
        self.error: Exception | None = None

    @property
    def url(self) -> str:
        return f"ws://127.0.0.1:{self.port}/edge"

    def run(self):
        try:
            conn, _ = self.sock.accept()
            conn.settimeout(5)
            data = b""
            while b"\r\n\r\n" not in data:
                chunk = conn.recv(4096)
                if not chunk:
                    return
                data += chunk
            self.request = data.decode("latin-1")
            key = re.search(r"Sec-WebSocket-Key: (\S+)", self.request)
            if not key:
                raise AssertionError("the client did not send a key")
            accept = base64.b64encode(
                hashlib.sha1((key.group(1) + edgetts.WS_GUID).encode()).digest()
            ).decode()
            conn.sendall(
                (
                    "HTTP/1.1 101 Switching Protocols\r\n"
                    "Upgrade: websocket\r\n"
                    "Connection: Upgrade\r\n"
                    f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
                ).encode()
            )
            for _ in range(2):
                opcode, payload = read_client_message(conn)
                self.messages.append(payload.decode("utf-8"))
            conn.sendall(frame(0x2, audio_frame(b"MP3-FROM-SERVER")))
            conn.sendall(frame(0x1, b"X-RequestId:x\r\nPath:turn.end\r\n\r\n{}"))
            time.sleep(0.05)
            conn.close()
        except Exception as exc:  # surfaced by the test
            self.error = exc


class LocalSocketTest(unittest.TestCase):
    def test_real_handshake_and_synthesis(self):
        server = LocalEdgeServer()
        server.start()
        client = EdgeTtsClient(
            connector=lambda url, headers, timeout: WebSocket.connect(server.url, headers, timeout),
            clock=lambda: 1_800_000_000,
        )
        audio, kind = client.synthesize("Halo Palembang", "id-ID-GadisNeural")
        self.assertIsNone(server.error, f"server side failed: {server.error}")
        self.assertEqual(audio, b"MP3-FROM-SERVER")
        self.assertEqual(kind, "audio/mpeg")

        self.assertIn("GET /edge HTTP/1.1", server.request)
        self.assertIn("Sec-WebSocket-Version: 13", server.request)
        self.assertIn("Origin: chrome-extension://", server.request)
        self.assertEqual(len(server.messages), 2)
        self.assertIn("Path:speech.config", server.messages[0])
        self.assertIn("Path:ssml", server.messages[1])
        self.assertIn("Halo Palembang", server.messages[1])
        server.sock.close()

    def test_a_refused_upgrade_is_an_error(self):
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        port = listener.getsockname()[1]

        def refuse():
            conn, _ = listener.accept()
            conn.recv(4096)
            conn.sendall(b"HTTP/1.1 401 Unauthorized\r\n\r\n")
            conn.close()

        threading.Thread(target=refuse, daemon=True).start()
        with self.assertRaises(edgetts.EdgeTtsError):
            WebSocket.connect(f"ws://127.0.0.1:{port}/edge", {}, 3)
        listener.close()

if __name__ == "__main__":
    unittest.main()
