"""HTTP server for the IntelliStar emulator.

Serves the static front-end from ``web/`` and exposes a few thin API endpoints
that proxy Open-Meteo / NWS. Standard library only; run with ``python3
server.py``.
"""

from __future__ import annotations

import email.utils
import json
import mimetypes
import os
import posixpath
import time
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from . import __version__
from .nowjson import now_payload
from .tts import TtsService
from .upstream import OpenMeteoClient, UpstreamError, ValidationError

REPO_ROOT = Path(__file__).resolve().parent.parent
WEB_ROOT = REPO_ROOT / "web"

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("font/ttf", ".ttf")
mimetypes.add_type("font/otf", ".otf")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/css", ".css")

API_HEADERS = {
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "X-Content-Type-Options": "nosniff",
}


class Handler(BaseHTTPRequestHandler):
    server_version = f"IntelliStar/{__version__}"
    protocol_version = "HTTP/1.1"

    base_dir: Path = WEB_ROOT
    upstream: OpenMeteoClient
    tts: TtsService
    quiet: bool = False

    # ------------------------------------------------------------------
    # HTTP methods
    # ------------------------------------------------------------------

    def do_HEAD(self) -> None:  # noqa: N802
        self._handle(head_only=True)

    def do_GET(self) -> None:  # noqa: N802
        self._handle(head_only=False)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(parsed.path)
        if path == "/api/tts":
            self._handle_tts()
            return
        self._json({"error": "not_found"}, status=HTTPStatus.NOT_FOUND)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Accept, Content-Type")
        self.send_header("Content-Length", "0")
        self.end_headers()

    # ------------------------------------------------------------------
    # Routing
    # ------------------------------------------------------------------

    def _handle(self, head_only: bool) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(parsed.path)

        if path.startswith("/api/"):
            self._handle_api(path, parsed.query, head_only)
            return
        self._serve_static(path, head_only)

    # ------------------------------------------------------------------
    # API
    # ------------------------------------------------------------------

    def _client_address(self) -> str:
        """The visitor's address, honouring one reverse-proxy hop."""
        forwarded = (self.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
        if forwarded:
            return forwarded
        return self.client_address[0] if self.client_address else ""

    def _query(self, query: str) -> dict[str, str]:
        values = urllib.parse.parse_qs(query, keep_blank_values=True)
        return {key: items[-1] for key, items in values.items()}

    def _handle_api(self, path: str, query: str, head_only: bool) -> None:
        params = self._query(query)

        if path == "/api/health":
            self._json(
                {
                    "status": "ok",
                    "app": "intellistar",
                    "version": __version__,
                    "weather": "open-meteo",
                    "tts": "edge-neural",
                    "demo_fallback": True,
                    "time": int(time.time()),
                },
                head_only=head_only,
            )
            return

        if path == "/api/tts/voices":
            catalog = self.tts.catalog() if hasattr(self.tts, "catalog") else {"voices": []}
            self._json(catalog, head_only=head_only)
            return

        if path == "/api/forecast":
            try:
                result = self.upstream.forecast(params.get("lat"), params.get("lon"))
            except ValidationError as exc:
                self._json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, head_only=head_only)
                return
            except UpstreamError as exc:
                self._json(
                    {
                        "error": "upstream_unavailable",
                        "reason": str(exc),
                        "demo": True,
                    },
                    status=HTTPStatus.BAD_GATEWAY,
                    head_only=head_only,
                )
                return
            self._json(result.data, head_only=head_only)
            return

        if path == "/api/archive":
            # One past day. Only ever a calendar date is accepted — the browser
            # decides which day it means, so timezones stay the browser's job.
            try:
                result = self.upstream.archive(
                    params.get("lat"), params.get("lon"), params.get("date", "")
                )
            except ValidationError as exc:
                self._json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, head_only=head_only)
                return
            except UpstreamError as exc:
                self._json(
                    {"error": "upstream_unavailable", "reason": str(exc)},
                    status=HTTPStatus.BAD_GATEWAY,
                    head_only=head_only,
                )
                return
            self._json(result.data, head_only=head_only)
            return

        if path == "/api/now.json":
            # One small record for overlays. Same data the broadcast airs, so a
            # Stream Deck and the screen never disagree.
            try:
                result = self.upstream.forecast(params.get("lat"), params.get("lon"))
            except ValidationError as exc:
                self._json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST, head_only=head_only)
                return
            except UpstreamError as exc:
                self._json(
                    {"ok": False, "error": "upstream_unavailable", "reason": str(exc), "demo": True},
                    status=HTTPStatus.BAD_GATEWAY,
                    head_only=head_only,
                )
                return
            lang = params.get("lang", "id")
            if lang not in {"id", "en"}:
                lang = "id"
            try:
                lat = float(params.get("lat"))
                lon = float(params.get("lon"))
            except (TypeError, ValueError):
                lat = lon = None
            place = {
                "name": params.get("name", ""),
                "region": params.get("region", ""),
                "country": params.get("country", ""),
                "lat": lat,
                "lon": lon,
            }
            active = 0
            try:
                active = len(self.upstream.alerts(params.get("lat"), params.get("lon")))
            except Exception:  # noqa: BLE001 - an alert outage must not hide the weather
                active = 0
            self._json(
                now_payload(
                    result.data,
                    lang=lang,
                    place=place,
                    alerts=active,
                    updated=int(time.time()),
                ),
                head_only=head_only,
            )
            return

        if path == "/api/geocode":
            try:
                results = self.upstream.geocode(params.get("q", ""), params.get("lang", "id"))
            except ValidationError as exc:
                self._json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, head_only=head_only)
                return
            except UpstreamError as exc:
                self._json(
                    {"error": "upstream_unavailable", "reason": str(exc), "results": []},
                    status=HTTPStatus.BAD_GATEWAY,
                    head_only=head_only,
                )
                return
            self._json({"results": results}, head_only=head_only)
            return

        if path == "/api/iplocate":
            # Same-origin on purpose: on a machine behind a TLS-inspecting proxy
            # the page cannot trust *any* public certificate
            # (ERR_CERT_AUTHORITY_INVALID), but the server behind it can, and
            # this request never leaves the site's own origin.
            lang = params.get("lang", "id")
            if lang not in {"id", "en"}:
                lang = "id"
            try:
                place = self.upstream.ip_location(lang, self._client_address())
            except UpstreamError as exc:
                self._json(
                    {"error": "ip_lookup_unavailable", "reason": str(exc)},
                    status=HTTPStatus.BAD_GATEWAY,
                    head_only=head_only,
                )
                return
            self._json(place, head_only=head_only)
            return

        if path == "/api/reverse":
            lat_raw, lon_raw = params.get("lat"), params.get("lon")
            try:
                lat = float(lat_raw)
                lon = float(lon_raw)
            except (TypeError, ValueError):
                self._json(
                    {"error": "invalid coordinates"},
                    status=HTTPStatus.BAD_REQUEST,
                    head_only=head_only,
                )
                return
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                self._json(
                    {"error": "invalid coordinates"},
                    status=HTTPStatus.BAD_REQUEST,
                    head_only=head_only,
                )
                return
            lang = params.get("lang", "id")
            if lang not in {"id", "en"}:
                lang = "id"
            try:
                place = self.upstream.reverse_location(lat, lon, lang)
            except UpstreamError as exc:
                self._json(
                    {"error": "reverse_unavailable", "reason": str(exc)},
                    status=HTTPStatus.BAD_GATEWAY,
                    head_only=head_only,
                )
                return
            self._json(place, head_only=head_only)
            return

        if path == "/api/alerts":
            try:
                alerts = self.upstream.alerts(params.get("lat"), params.get("lon"))
                # Second, worldwide source: GDACS hazards within 750 km. It is
                # best effort, so an outage there never hides NWS alerts.
                global_alerts = getattr(self.upstream, "global_alerts", None)
                if callable(global_alerts):
                    alerts = alerts + global_alerts(
                        float(params.get("lat")), float(params.get("lon"))
                    )
            except ValidationError as exc:
                self._json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST, head_only=head_only)
                return
                alert_hub = getattr(self.upstream, "alert_hub_alerts", None)
                if callable(alert_hub):
                    alerts = alerts + alert_hub(
                        float(params.get("lat")),
                        float(params.get("lon")),
                        params.get("cc") or None,
                    )
            except (TypeError, ValueError) as exc:
                self._json({"error": f"invalid coordinates: {exc}"}, status=HTTPStatus.BAD_REQUEST, head_only=head_only)
                return
            self._json({"alerts": alerts}, head_only=head_only)
            return

        self._json({"error": "not_found"}, status=HTTPStatus.NOT_FOUND, head_only=head_only)

    # ------------------------------------------------------------------
    # Text-to-speech proxy
    # ------------------------------------------------------------------

    def _read_body(self, limit: int = 16384) -> bytes:
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except (TypeError, ValueError):
            length = 0
        if length <= 0:
            return b""
        return self.rfile.read(min(length, limit))

    def _handle_tts(self) -> None:
        raw = self._read_body()
        content_type = (self.headers.get("Content-Type") or "").lower()
        text = ""
        voice = "james"
        try:
            if "application/json" in content_type:
                payload = json.loads(raw.decode("utf-8") or "{}")
                if isinstance(payload, dict):
                    text = str(payload.get("text") or "")
                    voice = str(payload.get("voice") or "james")
            else:
                fields = urllib.parse.parse_qs(raw.decode("utf-8"), keep_blank_values=True)
                text = (fields.get("text") or [""])[-1]
                voice = (fields.get("voice") or ["james"])[-1]
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._json({"error": "bad_request", "reason": "unreadable body"}, status=HTTPStatus.BAD_REQUEST)
            return

        try:
            audio, audio_type = self.tts.synthesize(text, voice)
        except ValidationError as exc:
            self._json({"error": "bad_request", "reason": str(exc)}, status=HTTPStatus.BAD_REQUEST)
            return
        except UpstreamError as exc:
            self._json(
                {"error": "tts_unavailable", "reason": str(exc)},
                status=HTTPStatus.BAD_GATEWAY,
            )
            return

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", (audio_type or "audio/wav").split(";")[0].strip() or "audio/wav")
        self.send_header("Content-Length", str(len(audio)))
        for key, value in API_HEADERS.items():
            self.send_header(key, value)
        self.end_headers()
        try:
            self.wfile.write(audio)
        except (BrokenPipeError, ConnectionResetError):
            pass

    # ------------------------------------------------------------------
    # Static files
    # ------------------------------------------------------------------

    def _resolve_static(self, path: str) -> Path | None:
        if not path.startswith("/"):
            return None
        normalized = posixpath.normpath(path)
        if normalized in {".", "/"}:
            normalized = "/index.html"
        relative = normalized.lstrip("/")
        if any(part.startswith(".") for part in Path(relative).parts):
            return None

        base = self.base_dir.resolve()
        try:
            candidate = (base / relative).resolve()
            candidate.relative_to(base)
        except (ValueError, OSError):
            return None

        try:
            if candidate.is_dir():
                candidate = candidate / "index.html"
            if not candidate.is_file():
                return None
        except (ValueError, OSError):
            return None
        return candidate

    def _serve_static(self, path: str, head_only: bool) -> None:
        target = self._resolve_static(path)
        if target is None:
            self._not_found(head_only)
            return

        try:
            stat = target.stat()
        except OSError:
            self._not_found(head_only)
            return

        etag = f'W/"{int(stat.st_mtime)}-{stat.st_size}"'
        if self.headers.get("If-None-Match") == etag:
            self.send_response(HTTPStatus.NOT_MODIFIED)
            self.send_header("ETag", etag)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        content_type, _ = mimetypes.guess_type(str(target))
        content_type = content_type or "application/octet-stream"
        if content_type.startswith("text/") or content_type in {
            "application/javascript",
            "application/json",
            "image/svg+xml",
        }:
            content_type += "; charset=utf-8"

        try:
            handle = target.open("rb")
        except OSError:
            self._not_found(head_only)
            return

        with handle:
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(stat.st_size))
            self.send_header("Last-Modified", email.utils.formatdate(stat.st_mtime, usegmt=True))
            self.send_header("ETag", etag)

            # The preview is edited live, and a stale stylesheet next to fresh
            # markup is exactly how a layout bug looks like it never went away.
            # Assets carry a ?v= build tag in index.html, so no-store costs
            # almost nothing and guarantees the browser sees what is on disk.
            if target.suffix.lower() in {".html", ".json", ".css", ".js", ".mjs"}:
                self.send_header("Cache-Control", "no-store")
            else:
                self.send_header("Cache-Control", "public, max-age=3600")
            if target.suffix.lower() == ".html":
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
            self.end_headers()

            if not head_only:
                self._copyfile(handle)

    def _copyfile(self, handle: Any) -> None:
        try:
            while True:
                chunk = handle.read(64 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    # ------------------------------------------------------------------
    # Responses
    # ------------------------------------------------------------------

    def _not_found(self, head_only: bool) -> None:
        body = b"<!doctype html><meta charset=utf-8><title>404</title><h1>404 Not Found</h1>"
        self.send_response(HTTPStatus.NOT_FOUND)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def _json(
        self,
        payload: dict[str, Any],
        status: HTTPStatus = HTTPStatus.OK,
        head_only: bool = False,
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        for key, value in API_HEADERS.items():
            self.send_header(key, value)
        self.end_headers()
        if not head_only:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    # ------------------------------------------------------------------
    # Logging
    # ------------------------------------------------------------------

    def log_message(self, fmt: str, *args: Any) -> None:
        if self.quiet:
            return
        super().log_message(fmt, *args)


def build_server(
    host: str = "0.0.0.0",
    port: int = 8000,
    base_dir: Path | str | None = None,
    upstream: OpenMeteoClient | None = None,
    tts: TtsService | None = None,
    quiet: bool = False,
) -> ThreadingHTTPServer:
    """Create (but do not start) a configured HTTP server."""
    handler = type(
        "IntelliStarHandler",
        (Handler,),
        {
            "base_dir": Path(base_dir).resolve() if base_dir else WEB_ROOT,
            "upstream": upstream
            or OpenMeteoClient(
                timeout=float(os.environ.get("INTELLISTAR_UPSTREAM_TIMEOUT", "6")),
                geonames=True,
            ),
            "tts": tts or TtsService(),
            "quiet": quiet,
        },
    )
    server = ThreadingHTTPServer((host, port), handler)
    server.daemon_threads = True
    return server


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description="IntelliStar emulator web server")
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")))
    parser.add_argument("--quiet", action="store_true", help="disable request logging")
    args = parser.parse_args(argv)

    server = build_server(host=args.host, port=args.port, quiet=args.quiet)
    print(f"IntelliStar {__version__} running at http://{args.host}:{args.port}")
    print(f"Serving {server.RequestHandlerClass.base_dir}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping…")
    finally:
        server.server_close()
    return 0
