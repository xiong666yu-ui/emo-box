# -*- coding: utf-8 -*-
"""
Helper script to pause server.py's serial auto-bridge, upload Wio Terminal firmware via arduino-cli,
and automatically resume the dual-board serial bridge.
"""
import argparse
import json
import os
import shutil
import subprocess
import time
import urllib.request

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SKETCH = os.path.join(REPO_ROOT, "firmware", "wio_terminal", "emo_wio")


def post_json(base_url: str, path: str, obj: dict) -> str:
    req = urllib.request.Request(
        base_url.rstrip("/") + path,
        data=json.dumps(obj).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    return urllib.request.urlopen(req, timeout=4).read().decode("utf-8")


def main():
    parser = argparse.ArgumentParser(description="Flash Wio Terminal while coordinating with server.py serial lock")
    parser.add_argument("--port", default="COM5", help="Serial port of Wio Terminal (e.g. COM5 or /dev/ttyACM0)")
    parser.add_argument("--cli", default=shutil.which("arduino-cli") or "arduino-cli", help="Path to arduino-cli")
    parser.add_argument("--server", default="http://localhost:8000", help="Running server.py URL")
    args = parser.parse_args()

    try:
        print("1. Releasing serial lock from server.py...")
        print("  ", post_json(args.server, "/api/release", {"paused": True}))
        time.sleep(1.5)
    except Exception as exc:
        print(f"   (server.py not running or unreachable: {exc})")

    print(f"2. Uploading dual-mode 3D firmware to {args.port}...")
    res = subprocess.run([
        args.cli, "upload",
        "-p", args.port,
        "--fqbn", "Seeeduino:samd:seeed_wio_terminal",
        DEFAULT_SKETCH,
    ])
    print("   Upload exit code:", res.returncode)
    time.sleep(2.0)

    try:
        print("3. Resuming server.py auto-bridge...")
        print("  ", post_json(args.server, "/api/release", {"paused": False}))
        time.sleep(2.0)
        st = urllib.request.urlopen(args.server.rstrip("/") + "/api/status", timeout=4).read().decode("utf-8")
        print("4. Live bridge status:", st)
    except Exception:
        pass


if __name__ == "__main__":
    main()
