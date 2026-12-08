# -*- coding: utf-8 -*-
"""
EMO-BOX Zero-Click Dual-Board Auto-Bridge + Milky Nailong Neural TTS Server
Supports:
1. Fish Audio 1:1 Nailong Voice Model (reference_id: 3d1cb00d75184099992ddbaf0fdd7387)
2. Zero-login Milky Chubby Kid Neural TTS (zh-CN-YunxiaNeural +18Hz~+24Hz via edge-tts)
3. Automatic disk MP3 caching in assets/tts_cache/ for 0.01s instant replay!
"""
import asyncio
import hashlib
import json
import os
import queue
import threading
import time
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import edge_tts
import serial
import serial.tools.list_ports

WEB_ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(WEB_ROOT, "assets", "tts_cache")
os.makedirs(CACHE_DIR, exist_ok=True)
PORT = 8000

DEFAULT_NAILONG_FISH_ID = "3d1cb00d75184099992ddbaf0fdd7387"

lock = threading.Lock()
bridge_paused = False
open_devices = {}
roles = {"wio": None, "grove": None}
last_lines = {"wio": "", "grove": ""}
sse_clients = set()


def broadcast_event(payload: dict):
    msg = f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
    with lock:
        dead = []
        for q in sse_clients:
            try:
                q.put_nowait(msg)
            except queue.Full:
                try:
                    q.get_nowait()
                    q.put_nowait(msg)
                except Exception:
                    dead.append(q)
        for q in dead:
            sse_clients.discard(q)


def get_status_dict():
    with lock:
        return {
            "type": "status",
            "paused": bridge_paused,
            "wio": roles["wio"],
            "grove": roles["grove"],
            "lastWio": last_lines["wio"],
            "lastGrove": last_lines["grove"],
        }


def port_reader_worker(port_name: str, ser: serial.Serial):
    assigned_role = None
    try:
        while True:
            with lock:
                if bridge_paused or port_name not in open_devices:
                    break
            raw = ser.readline()
            if not raw:
                continue
            line = raw.decode("utf-8", "ignore").strip()
            if not line:
                continue

            if line.startswith("WIO,"):
                if assigned_role != "wio":
                    assigned_role = "wio"
                    with lock:
                        roles["wio"] = port_name
                    print(f"[AUTO-BRIDGE] Bound Wio Terminal -> {port_name}")
                    broadcast_event(get_status_dict())
                with lock:
                    last_lines["wio"] = line
                broadcast_event({"type": "line", "role": "wio", "port": port_name, "line": line})

            elif line.startswith("GROVE,"):
                if assigned_role != "grove":
                    assigned_role = "grove"
                    with lock:
                        roles["grove"] = port_name
                    print(f"[AUTO-BRIDGE] Bound Grove Beginner Kit -> {port_name}")
                    broadcast_event(get_status_dict())
                with lock:
                    last_lines["grove"] = line
                broadcast_event({"type": "line", "role": "grove", "port": port_name, "line": line})
    except Exception as exc:
        print(f"[AUTO-BRIDGE] Port {port_name} disconnected: {exc}")
    finally:
        with lock:
            open_devices.pop(port_name, None)
            if assigned_role and roles.get(assigned_role) == port_name:
                roles[assigned_role] = None
        try:
            ser.close()
        except Exception:
            pass
        broadcast_event(get_status_dict())


def serial_scanner_daemon():
    while True:
        try:
            with lock:
                paused = bridge_paused
                already_open = set(open_devices.keys())

            if not paused:
                for pinfo in serial.tools.list_ports.comports():
                    dev = pinfo.device
                    if dev in already_open:
                        continue
                    try:
                        ser = serial.Serial(port=dev, baudrate=115200, timeout=0.6, write_timeout=0.6)
                        ser.dtr = True
                        ser.rts = True
                        with lock:
                            open_devices[dev] = ser
                        t = threading.Thread(target=port_reader_worker, args=(dev, ser), daemon=True)
                        t.start()
                    except Exception:
                        pass
        except Exception:
            pass
        time.sleep(1.5)


def set_bridge_paused(pause_flag: bool):
    global bridge_paused
    with lock:
        bridge_paused = pause_flag
        to_close = list(open_devices.values()) if pause_flag else []
        if pause_flag:
            open_devices.clear()
            roles["wio"] = None
            roles["grove"] = None
    for s in to_close:
        try:
            s.close()
        except Exception:
            pass
    broadcast_event(get_status_dict())


def send_serial_cmd(target: str, cmd: str) -> bool:
    with lock:
        port_name = roles.get(target)
        ser = open_devices.get(port_name) if port_name else None
    if not ser:
        return False
    try:
        if not cmd.endswith("\n"):
            cmd += "\n"
        ser.write(cmd.encode("ascii", "ignore"))
        ser.flush()
        return True
    except Exception:
        return False


# ================= MILKY NAILONG TTS ENGINE =================
def synthesize_fish_nailong(text: str, fish_key: str, ref_id: str) -> bytes:
    url = "https://api.fish.audio/v1/tts"
    body = json.dumps({
        "text": text,
        "reference_id": ref_id or DEFAULT_NAILONG_FISH_ID,
        "format": "mp3",
        "latency": "balanced"
    }).encode("utf-8")

    # Try latest s1 / s2-pro model header, fallback to default header
    for model_hdr in ("s1", "speech-1.6", None):
        headers = {
            "Authorization": f"Bearer {fish_key}",
            "Content-Type": "application/json",
            "User-Agent": "EMO-Box/2.0"
        }
        if model_hdr:
            headers["model"] = model_hdr
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=6.0) as resp:
                audio = resp.read()
                if len(audio) > 500:
                    return audio
        except urllib.error.HTTPError as he:
            if he.code in (401, 402, 403):
                raise
            continue
    raise RuntimeError("Fish Audio synthesis returned empty audio")


async def _edge_tts_bytes(text: str, voice: str, pitch: str, rate: str) -> bytes:
    comm = edge_tts.Communicate(text=text, voice=voice, pitch=pitch, rate=rate)
    chunks = bytearray()
    async for chunk in comm.stream():
        if chunk["type"] == "audio":
            chunks.extend(chunk["data"])
    return bytes(chunks)


def synthesize_tts_mp3(text: str, persona: str, voice_preset: str, fish_key: str, fish_ref: str) -> tuple[bytes, str]:
    clean_text = text.strip()
    if not clean_text:
        return b"", "empty"

    # 1. If user configured Fish Audio API Key -> Authentic 1:1 Nailong Voice Model!
    if fish_key:
        cache_key = hashlib.md5(f"fish|{fish_ref}|{clean_text}".encode("utf-8")).hexdigest()
        cache_file = os.path.join(CACHE_DIR, f"{cache_key}.mp3")
        if os.path.exists(cache_file) and os.path.getsize(cache_file) > 500:
            with open(cache_file, "rb") as f:
                return f.read(), "FISH-NAILONG-CACHE"
        try:
            mp3_bytes = synthesize_fish_nailong(clean_text, fish_key, fish_ref)
            with open(cache_file, "wb") as f:
                f.write(mp3_bytes)
            return mp3_bytes, "FISH-NAILONG-LIVE"
        except Exception as exc:
            print(f"[TTS] Fish Audio error, falling back to Milky Neural Kid voice: {exc}")

    # 2. Zero-login High-Naturalness Milky Chubby Kid / Sweet Singer Neural Voices!
    # Tuned per persona & user-selected preset so there is ZERO robotic SAPI5 artifact!
    if voice_preset == "singer_tw":
        voice = "zh-TW-HsiaoChenNeural"
        p_map = {"tsundere": ("+6Hz", "+4%"), "roast": ("+2Hz", "+10%"), "crybaby": ("+10Hz", "-4%")}
    elif voice_preset == "singer_sweet":
        voice = "zh-CN-XiaoyiNeural"
        p_map = {"tsundere": ("+10Hz", "+4%"), "roast": ("+4Hz", "+10%"), "crybaby": ("+15Hz", "-4%")}
    else:
        # Default: 'nailong_milky' -> zh-CN-YunxiaNeural (Dedicated Cute Chubby Cartoon Kid小奶音!)
        voice = "zh-CN-YunxiaNeural"
        p_map = {
            "tsundere": ("+18Hz", "+4%"),   # 软糯奶凶傲娇奶龙感
            "roast":    ("+10Hz", "+9%"),   # 气鼓鼓连珠炮小奶音
            "crybaby":  ("+24Hz", "-4%"),   # 委屈巴巴软萌哭腔小奶音
        }

    pitch, rate = p_map.get(persona, ("+18Hz", "+4%"))
    cache_key = hashlib.md5(f"edge|{voice}|{pitch}|{rate}|{clean_text}".encode("utf-8")).hexdigest()
    cache_file = os.path.join(CACHE_DIR, f"{cache_key}.mp3")
    if os.path.exists(cache_file) and os.path.getsize(cache_file) > 500:
        with open(cache_file, "rb") as f:
            return f.read(), f"NEURAL-{voice}"

    mp3_bytes = asyncio.run(_edge_tts_bytes(clean_text, voice, pitch, rate))
    if len(mp3_bytes) > 500:
        with open(cache_file, "wb") as f:
            f.write(mp3_bytes)
    return mp3_bytes, f"NEURAL-{voice}"


class EmoHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/api/status"):
            data = json.dumps(get_status_dict(), ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if self.path.startswith("/api/events"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Connection", "keep-alive")
            self.end_headers()

            q = queue.Queue(maxsize=100)
            with lock:
                sse_clients.add(q)
            try:
                init_msg = f"data: {json.dumps(get_status_dict(), ensure_ascii=False)}\n\n".encode("utf-8")
                self.wfile.write(init_msg)
                self.wfile.flush()
                while True:
                    try:
                        chunk = q.get(timeout=5.0)
                        self.wfile.write(chunk)
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
            except Exception:
                pass
            finally:
                with lock:
                    sse_clients.discard(q)
            return

        return super().do_GET()

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length).decode("utf-8", "ignore") if length > 0 else "{}"
        try:
            payload = json.loads(body)
        except Exception:
            payload = {}

        if self.path.startswith("/api/tts"):
            try:
                mp3_data, engine_tag = synthesize_tts_mp3(
                    text=payload.get("text", ""),
                    persona=payload.get("persona", "tsundere"),
                    voice_preset=payload.get("voicePreset", "nailong_milky"),
                    fish_key=payload.get("fishKey", "").strip(),
                    fish_ref=payload.get("fishRef", DEFAULT_NAILONG_FISH_ID).strip(),
                )
                self.send_response(200)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("X-Voice-Engine", engine_tag)
                self.send_header("Content-Length", str(len(mp3_data)))
                self.end_headers()
                self.wfile.write(mp3_data)
            except Exception as exc:
                err = json.dumps({"error": str(exc)}).encode("utf-8")
                self.send_response(502)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(err)))
                self.end_headers()
                self.wfile.write(err)
            return

        if self.path.startswith("/api/cmd"):
            ok = send_serial_cmd(payload.get("target", ""), payload.get("cmd", ""))
            resp = json.dumps({"ok": ok}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(resp)))
            self.end_headers()
            self.wfile.write(resp)
            return

        if self.path.startswith("/api/release"):
            pause = bool(payload.get("paused", True))
            set_bridge_paused(pause)
            resp = json.dumps(get_status_dict()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(resp)))
            self.end_headers()
            self.wfile.write(resp)
            return

        self.send_response(404)
        self.end_headers()


import socket

class ThreadedServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    address_family = socket.AF_INET6

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


if __name__ == "__main__":
    scanner = threading.Thread(target=serial_scanner_daemon, daemon=True)
    scanner.start()
    print(f"=== EMO-BOX Nailong Voice & Auto-Bridge Server on http://localhost:{PORT} ===")
    httpd = ThreadedServer(("::", PORT), EmoHandler)
    httpd.serve_forever()
