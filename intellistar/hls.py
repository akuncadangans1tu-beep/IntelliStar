"""HLS packaging and serving for the live stream.

The broadcast is a web page, so the live stream is built the way streaming
sites do it: a headless browser renders the page, its frames go into ffmpeg,
and ffmpeg writes HLS segments. This module owns everything around ffmpeg —
the command line, the playlist inspection, and the little HTTP server that
hands `live.m3u8` and its segments to players.

Nothing here needs a third-party Python package; the only outside tools are
`ffmpeg` (encoder) and a Chromium binary (renderer).
"""

from __future__ import annotations

import http.server
import json
import os
import shutil
import socketserver
import time
import urllib.parse
from dataclasses import dataclass
from pathlib import Path
from typing import Any

HLS_MIME = "application/vnd.apple.mpegurl"
TS_MIME = "video/mp2t"
PLAYLIST_NAME = "live.m3u8"
SEGMENT_TEMPLATE = "seg_%05d.ts"

WEB_ROOT = Path(__file__).resolve().parent.parent / "web"


@dataclass(frozen=True)
class HlsSettings:
    """Encoder settings. The defaults suit a 1080p24 weather broadcast."""

    framerate: int = 24
    segment_seconds: int = 4
    list_size: int = 6
    bitrate: str = "4000k"
    preset: str = "veryfast"
    width: int = 1920
    height: int = 1080
    keyframe_seconds: int = 2

    @property
    def gop(self) -> int:
        """Keyframes every `keyframe_seconds`, and only there.

        HLS cuts on keyframes, so a stable GOP is what makes the segments line
        up with `-hls_time` instead of drifting.
        """
        return max(1, int(self.framerate * self.keyframe_seconds))


def ffmpeg_command(ffmpeg: str, out_dir: Path | str, settings: HlsSettings | None = None) -> list[str]:
    """The ffmpeg invocation that turns a JPEG pipe into a live HLS window."""
    settings = settings or HlsSettings()
    out = Path(out_dir)
    playlist = out / PLAYLIST_NAME
    return [
        ffmpeg,
        "-hide_banner",
        "-loglevel", "warning",
        "-nostdin",
        "-f", "image2pipe",
        "-framerate", str(settings.framerate),
        "-i", "pipe:0",
        "-an",
        "-c:v", "libx264",
        "-preset", settings.preset,
        "-tune", "zerolatency",
        "-profile:v", "main",
        "-pix_fmt", "yuv420p",
        "-g", str(settings.gop),
        "-keyint_min", str(settings.gop),
        "-sc_threshold", "0",
        "-b:v", settings.bitrate,
        "-maxrate", settings.bitrate,
        "-bufsize", f"{int(settings.bitrate.rstrip('k')) * 2}k",
        "-f", "hls",
        "-hls_time", str(settings.segment_seconds),
        "-hls_list_size", str(settings.list_size),
        # A live playlist has no ENDLIST; old segments are dropped as they age.
        "-hls_flags", "delete_segments+omit_endlist+independent_segments",
        "-hls_segment_filename", str(out / SEGMENT_TEMPLATE),
        str(playlist),
    ]


def mime_for(name: str) -> str:
    lowered = str(name).lower()
    if lowered.endswith(".m3u8"):
        return HLS_MIME
    if lowered.endswith(".ts"):
        return TS_MIME
    if lowered.endswith(".html"):
        return "text/html; charset=utf-8"
    if lowered.endswith(".js"):
        return "text/javascript; charset=utf-8"
    return "application/octet-stream"


def parse_playlist(text: str) -> dict[str, Any]:
    """Read back what ffmpeg wrote, for the health endpoint."""
    segments = 0
    sequence = 0
    target = 0
    ended = False
    durations: list[float] = []
    for line in str(text or "").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("#EXT-X-MEDIA-SEQUENCE:"):
            try:
                sequence = int(line.split(":", 1)[1])
            except ValueError:
                sequence = 0
        elif line.startswith("#EXT-X-TARGETDURATION:"):
            try:
                target = int(float(line.split(":", 1)[1]))
            except ValueError:
                target = 0
        elif line == "#EXT-X-ENDLIST":
            ended = True
        elif line.startswith("#EXTINF:"):
            segments += 1
            try:
                durations.append(float(line.split(":", 1)[1].split(",", 1)[0]))
            except ValueError:
                pass
    return {
        "segments": segments,
        "sequence": sequence,
        "target_duration": target,
        "ended": ended,
        "duration": round(sum(durations), 3),
    }


def live_state(out_dir: Path | str, minimum_segments: int = 2) -> dict[str, Any]:
    """Everything `/healthz` reports: is the stream actually playable?"""
    out = Path(out_dir)
    playlist = out / PLAYLIST_NAME
    if not playlist.is_file():
        return {"live": False, "reason": "no playlist yet", "segments": 0, "age": None}
    try:
        info = parse_playlist(playlist.read_text())
        age = round(time.time() - playlist.stat().st_mtime, 1)
    except OSError as exc:
        return {"live": False, "reason": f"playlist unreadable: {exc}", "segments": 0, "age": None}
    segments_on_disk = len(list(out.glob("seg_*.ts")))
    info.update(
        {
            "live": info["segments"] >= minimum_segments and not info["ended"],
            "age": age,
            "segments_on_disk": segments_on_disk,
        }
    )
    return info


def finish_playlist(out_dir: Path | str) -> bool:
    """Append ENDLIST so players stop cleanly instead of waiting forever."""
    playlist = Path(out_dir) / PLAYLIST_NAME
    try:
        text = playlist.read_text()
    except OSError:
        return False
    if "#EXT-X-ENDLIST" in text:
        return True
    playlist.write_text(text.rstrip("\n") + "\n#EXT-X-ENDLIST\n")
    return True


def clear_directory(path: Path | str) -> None:
    """Remove old segments so a restart does not serve stale pictures."""
    target = Path(path)
    target.mkdir(parents=True, exist_ok=True)
    for item in target.iterdir():
        if item.is_file() and (item.suffix in {".ts", ".m3u8"} or item.name.endswith(".tmp")):
            try:
                item.unlink()
            except OSError:
                pass


def find_tool(name: str, candidates: list[str] | None = None) -> str | None:
    """`shutil.which` plus the odd place a headless Chromium hides."""
    found = shutil.which(name)
    if found:
        return found
    for candidate in candidates or []:
        resolved = shutil.which(candidate) or (candidate if os.path.isfile(candidate) else None)
        if resolved:
            return resolved
    return None


CHROMIUM_CANDIDATES = [
    "chromium",
    "chromium-browser",
    "google-chrome",
    "google-chrome-stable",
    "chrome",
    "headless_shell",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]


def find_chromium(explicit: str | None = None) -> str | None:
    if explicit:
        return explicit if os.path.isfile(explicit) or shutil.which(explicit) else None
    return find_tool("chromium", CHROMIUM_CANDIDATES)


def find_ffmpeg(explicit: str | None = None) -> str | None:
    if explicit:
        return explicit if os.path.isfile(explicit) or shutil.which(explicit) else None
    return find_tool("ffmpeg")


# --------------------------------------------------------------------------- #
# The little server that hands the stream to players
# --------------------------------------------------------------------------- #


class LiveHandler(http.server.BaseHTTPRequestHandler):
    """Serves the player, the playlist, the segments, and a health check."""

    server_version = "IntelliStarLive/1"
    out_dir: Path = Path(".")
    player: Path = WEB_ROOT / "live.html"
    vendor_dir: Path = WEB_ROOT / "vendor"
    quiet: bool = True

    def log_message(self, fmt: str, *args: Any) -> None:
        if not self.quiet:
            super().log_message(fmt, *args)

    def do_GET(self) -> None:  # noqa: N802
        self._handle(head_only=False)

    def do_HEAD(self) -> None:  # noqa: N802
        self._handle(head_only=True)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Accept, Content-Type, Range")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")

    def _handle(self, head_only: bool) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(parsed.path)

        if path in {"", "/"} or path == "/index.html":
            self._send_file(self.player, "text/html; charset=utf-8", "no-store", head_only)
            return
        if path == "/live.m3u8":
            self._send_file(self.out_dir / PLAYLIST_NAME, HLS_MIME, "no-store", head_only)
            return
        if path == "/healthz":
            self._json(live_state(self.out_dir), head_only)
            return
        if path.startswith("/vendor/"):
            relative = path[len("/vendor/") :]
            target = (self.vendor_dir / relative).resolve()
            try:
                target.relative_to(self.vendor_dir.resolve())
            except ValueError:
                self._not_found(head_only)
                return
            if not target.is_file():
                self._not_found(head_only)
                return
            self._send_file(target, mime_for(target.name), "public, max-age=86400", head_only)
            return
        if path.startswith("/seg_") and path.endswith(".ts") and "/" not in path[1:]:
            self._send_file(self.out_dir / path.lstrip("/"), TS_MIME, "public, max-age=30", head_only)
            return
        self._not_found(head_only)

    def _json(self, payload: dict[str, Any], head_only: bool) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def _not_found(self, head_only: bool) -> None:
        body = b'{"error":"not_found"}'
        self.send_response(404)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._cors()
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def _send_file(self, path: Path, content_type: str, cache: str, head_only: bool) -> None:
        try:
            data = path.read_bytes()
        except OSError:
            self._not_found(head_only)
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self._cors()
        self.end_headers()
        if not head_only:
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):
                pass


class LiveServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def build_live_server(
    host: str = "0.0.0.0",
    port: int = 8090,
    out_dir: Path | str = ".",
    player: Path | str | None = None,
    quiet: bool = True,
) -> LiveServer:
    """Create (but do not start) the HLS server."""
    handler = type(
        "IntelliStarLiveHandler",
        (LiveHandler,),
        {
            "out_dir": Path(out_dir).resolve(),
            "player": Path(player).resolve() if player else LiveHandler.player,
            "quiet": quiet,
        },
    )
    return LiveServer((host, port), handler)
