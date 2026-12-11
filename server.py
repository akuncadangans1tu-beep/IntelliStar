#!/usr/bin/env python3
"""Entry point for the IntelliStar emulator.

Usage:
    python3 server.py              # http://0.0.0.0:8000
    python3 server.py --port 8080
    PORT=3000 python3 server.py
"""

from __future__ import annotations

import sys

from intellistar.webapp import main

if __name__ == "__main__":
    sys.exit(main())
