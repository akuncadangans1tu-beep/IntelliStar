#!/usr/bin/env python3
"""Broadcast IntelliStar as a live HLS stream.

    python3 stream.py                 # http://localhost:8090/live.m3u8

Two outside tools do the heavy lifting, and neither is a Python dependency:

* a **Chromium** binary renders the page in headless mode (no display needed),
* **ffmpeg** turns the browser's frames into HLS segments.

Everything else — the app server, the playlist, the player page — is this repo.
The stream is a normal `.m3u8`, so VLC, ffplay, Safari, and hls.js all play it.
"""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from pathlib import Path

from intellistar import __version__
from intellistar.hls import (
    HlsSettings,
    build_live_server,
    clear_directory,
    ffmpeg_command,
    find_chromium,
    find_ffmpeg,
    finish_playlist,
    live_state,
)
from intellistar.screencast import Screencast, ScreencastError, list_targets, pick_page, websocket_url
from intellistar.webapp import build_server

DEFAULT_PLACE = {"name": "Palembang", "lat": -2.9909, "lon": 104.7565}
TOOL_HELP = {
    "ffmpeg": "install ffmpeg (apt install ffmpeg / brew install ffmpeg)",
    "chromium": "install Chromium or Chrome (apt install chromium / brew install --cask google-chrome)",
}


def free_port(preferred: int) -> int:
    """A port to run the browser's DevTools endpoint on."""
    import socket

    if preferred:
        return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def browser_url(port: int, args: argparse.Namespace) -> str:
    query = urllib.parse.urlencode(
        {
            "lat": args.lat,
            "lon": args.lon,
            "name": args.place,
            "autostart": "1",
            **({"visual": args.visual} if args.visual else {}),
        }
    )
    return f"http://127.0.0.1:{port}/?{query}"


def chromium_command(binary: str, debug_port: int, url: str, args: argparse.Namespace, profile: Path) -> list[str]:
    command = [
        binary,
        "--headless=new",
        f"--remote-debugging-port={debug_port}",
        f"--user-data-dir={profile}",
        f"--window-size={args.width},{args.height}",
        "--hide-scrollbars",
        "--mute-audio",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--autoplay-policy=no-user-gesture-required",
        # A background tab stops painting, and a stopped tab is a frozen stream.
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
        url,
    ]
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        # Chromium refuses to start as root (typical inside a container).
        command.insert(1, "--no-sandbox")
    return command


def read_log(path: str, limit: int = 800) -> str:
    """The tail of the encoder log, for the error message."""
    try:
        text = Path(path).read_text(encoding="utf-8", errors="replace").strip()
    except OSError:
        return "(no output)"
    return text[-limit:] or "(no output)"


def wait_for_devtools(port: int, timeout: float) -> list[dict]:
    deadline = time.time() + timeout
    last: Exception | None = None
    while time.time() < deadline:
        try:
            targets = list_targets(port)
            if targets:
                return targets
        except ScreencastError as exc:
            last = exc
        time.sleep(0.25)
    raise ScreencastError(f"the browser never offered a debugger endpoint ({last})")


def check_tools(args: argparse.Namespace) -> int:
    ffmpeg = find_ffmpeg(args.ffmpeg)
    chromium = find_chromium(args.chromium)
    print(f"IntelliStar {__version__} · live stream check")
    for name, found in (("ffmpeg", ffmpeg), ("chromium", chromium)):
        if found:
            print(f"  ✓ {name}: {found}")
        else:
            print(f"  ✗ {name}: not found — {TOOL_HELP[name]}")
    print("  ✓ python: nothing else needed, the rest is standard library")
    return 0 if ffmpeg and chromium else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Stream IntelliStar as live HLS (.m3u8)")
    parser.add_argument("--port", type=int, default=8000, help="port for the app itself")
    parser.add_argument("--hls-port", type=int, default=8090, help="port that serves live.m3u8")
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"))
    parser.add_argument("--url", help="use an already running app instead of starting one")
    parser.add_argument("--place", default=DEFAULT_PLACE["name"])
    parser.add_argument("--lat", type=float, default=DEFAULT_PLACE["lat"])
    parser.add_argument("--lon", type=float, default=DEFAULT_PLACE["lon"])
    parser.add_argument("--visual", choices=["classic", "xd", "gen1"], help="start with this visual")
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--width", type=int, default=1920)
    parser.add_argument("--height", type=int, default=1080)
    parser.add_argument("--bitrate", default="4000k")
    parser.add_argument("--segment", type=int, default=4, help="seconds per HLS segment")
    parser.add_argument("--list-size", type=int, default=6, help="segments kept in the playlist")
    parser.add_argument("--out", default=".live", help="directory for the playlist and segments")
    parser.add_argument("--ffmpeg", help="path to ffmpeg")
    parser.add_argument("--chromium", help="path to a Chromium/Chrome binary")
    parser.add_argument("--debug-port", type=int, default=0, help="DevTools port (0 = pick one)")
    parser.add_argument("--duration", type=float, default=0, help="stop after N seconds (0 = run until Ctrl+C)")
    parser.add_argument("--check", action="store_true", help="report whether the tools are installed")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)

    if args.check:
        return check_tools(args)

    ffmpeg = find_ffmpeg(args.ffmpeg)
    chromium = find_chromium(args.chromium)
    missing = [name for name, found in (("ffmpeg", ffmpeg), ("chromium", chromium)) if not found]
    if missing:
        for name in missing:
            print(f"error: {name} is required for the live stream — {TOOL_HELP[name]}", file=sys.stderr)
        print("hint: `python3 stream.py --check` shows what is missing", file=sys.stderr)
        return 2

    out_dir = Path(args.out).resolve()
    clear_directory(out_dir)

    settings = HlsSettings(
        framerate=args.fps,
        segment_seconds=args.segment,
        list_size=args.list_size,
        bitrate=args.bitrate,
        width=args.width,
        height=args.height,
    )

    app_server = None
    if args.url:
        app_url = args.url if "://" in args.url else f"http://{args.url}"
        page_url = f"{app_url}{'&' if '?' in app_url else '?'}autostart=1"
    else:
        app_server = build_server(host="127.0.0.1", port=args.port, quiet=True)
        threading.Thread(target=app_server.serve_forever, name="app-server", daemon=True).start()
        # --port 0 lets the OS choose; the page must use the port we really got.
        page_url = browser_url(app_server.server_address[1], args)

    live_server = build_live_server(host=args.host, port=args.hls_port, out_dir=out_dir, quiet=True)
    threading.Thread(target=live_server.serve_forever, name="hls-server", daemon=True).start()
    stream_url = f"http://{args.host if args.host != '0.0.0.0' else 'localhost'}:{live_server.server_address[1]}/live.m3u8"

    profile = Path(tempfile.mkdtemp(prefix="intellistar-profile-"))
    debug_port = free_port(args.debug_port)
    browser = subprocess.Popen(  # noqa: S603 - the path came from find_chromium
        chromium_command(chromium, debug_port, page_url, args, profile),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )

    encoder = None
    encoder_log = None
    screencast = None
    stop = threading.Event()
    try:
        targets = wait_for_devtools(debug_port, timeout=25)
        target = pick_page(targets, url_hint=f"127.0.0.1:{app_server.server_address[1] if app_server else args.port}")
        if target is None:
            raise ScreencastError("the browser opened no page to stream")
        screencast = Screencast(websocket_url(target)).open()
        screencast.start(quality=80, width=args.width, height=args.height)

        # ffmpeg can be talkative (timestamp warnings, dropped frames). A pipe
        # nobody drains fills up and blocks the encoder mid-stream, so the log
        # goes to a file that is read only if something goes wrong.
        encoder_log = tempfile.NamedTemporaryFile(prefix="intellistar-ffmpeg-", suffix=".log", delete=False)
        encoder = subprocess.Popen(  # noqa: S603
            ffmpeg_command(ffmpeg, out_dir, settings),
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=encoder_log,
        )

        print(f"IntelliStar {__version__} live")
        print(f"  page    : {page_url}")
        print(f"  stream  : {stream_url}")
        print(f"  player  : http://{'localhost' if args.host == '0.0.0.0' else args.host}:{live_server.server_address[1]}/")
        print(f"  encoder : {args.width}x{args.height} @ {args.fps} fps, {args.bitrate}, {args.segment}s segments")
        print("  stop    : Ctrl+C")

        deadline = time.time() + args.duration if args.duration else None

        def watch() -> None:
            while not stop.is_set():
                if deadline and time.time() >= deadline:
                    stop.set()
                    return
                if browser.poll() is not None:
                    print("error: the browser exited; stopping", file=sys.stderr)
                    stop.set()
                    return
                if encoder and encoder.poll() is not None:
                    print(f"error: ffmpeg exited ({encoder.returncode}): {read_log(encoder_log.name)}", file=sys.stderr)
                    stop.set()
                    return
                time.sleep(0.5)

        threading.Thread(target=watch, name="watchdog", daemon=True).start()

        def sink(frame: bytes) -> None:
            if encoder is None or encoder.stdin is None:
                return
            try:
                encoder.stdin.write(frame)
                encoder.stdin.flush()
            except (BrokenPipeError, ValueError):
                stop.set()

        frames = screencast.pump(args.fps, sink, stop_event=stop)
        print(f"  frames  : {frames} written")
        if screencast.error:
            print(f"error: {screencast.error}", file=sys.stderr)
    except KeyboardInterrupt:
        print("\nstopping…")
    except ScreencastError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 3
    finally:
        stop.set()
        if screencast is not None:
            screencast.close()
        if encoder is not None:
            try:
                if encoder.stdin:
                    encoder.stdin.close()
            except OSError:
                pass
            try:
                encoder.wait(timeout=10)
            except subprocess.TimeoutExpired:
                encoder.kill()
        if encoder_log is not None:
            encoder_log.close()
        finish_playlist(out_dir)
        state = live_state(out_dir)
        print(f"  saved   : {state.get('segments', 0)} segments in {out_dir}")
        try:
            browser.terminate()
            browser.wait(timeout=5)
        except (subprocess.TimeoutExpired, OSError):
            browser.kill()
        if encoder_log is not None:
            Path(encoder_log.name).unlink(missing_ok=True)
        shutil.rmtree(profile, ignore_errors=True)
        live_server.shutdown()
        if app_server is not None:
            app_server.shutdown()
    return 0


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    raise SystemExit(main())
