"""Loopback-only StereoLab desktop runner. No user-supplied commands, paths or hosts."""

import json
import math
import os
import re
import secrets
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import psutil
from analysis import decode
from boot import HOME, QGC, ROOT
from session import LOGS, LOOP, Session

TOKEN = secrets.token_urlsafe(30)
ADDRESS = (LOOP, 18790)
ORIGIN = "http://127.0.0.1:18790"
LIMIT = 128 * 1024**2
guard = threading.Lock()
session = None
qprocess = None
LOGS.mkdir(exist_ok=True)
FILE = ROOT / "release/OmniNxt Stereo.html"
if (ROOT.parent / FILE.name).is_file() and (
    ROOT.parent / FILE.name
).read_bytes() == FILE.read_bytes():
    FILE = ROOT.parent / FILE.name


def check(spec):
    def number(v, lo, hi):
        return type(v) in (int, float) and math.isfinite(v) and lo <= v <= hi

    def array(key, values):
        return len(spec[key]) == 4 and all(v in values for v in spec[key])

    if not (
        array("mapping", [-1, 0, 1, 2, 3])
        and all(type(i) is int for i in spec["mapping"])
        and array("direction", [-1, 1])
        and array("props", [-1, 1])
        and len(spec["gain"]) == 4
        and all(number(n, -0.5, 1.1) for n in spec["gain"])
        and number(spec["vibe"], 0, 250)
        and number(spec["level"], -15, 15)
        and spec["yaw"] in (0, 90, 180, 270)
        and len(spec["channels"]) in (0, 4)
        and all(isinstance(spec[k], bool) for k in ["receiver", "vision"])
        and all(number(n, -100, 10000) for n in spec["params"].values())
    ):
        raise ValueError("装配配置无效")
    for c in spec["channels"]:
        if not (
            number(c["low"], 950, 1200)
            and number(c["mid"], 1400, 1600)
            and number(c["high"], 1800, 2050)
            and isinstance(c["reverse"], bool)
        ):
            raise ValueError("通道标定无效")


def qgc():
    global qprocess
    if qprocess and qprocess.poll() is None:
        return
    if any(
        (p.info["name"] or "").lower() == "qgroundcontrol.exe"
        for p in psutil.process_iter(["name"])
    ):
        raise ValueError(
            "已有 QGroundControl 在运行。检查 UDP 自动连接，无需重复启动。"
        )
    root = QGC.parents[1]
    env = {
        **os.environ,
        "GST_PLUGIN_SYSTEM_PATH_1_0": str(root / "lib/gstreamer-1.0"),
        "GST_PLUGIN_SCANNER": str(
            root / "libexec/gstreamer-1.0/gst-plugin-scanner.exe"
        ),
        "PATH": str(QGC.parent) + os.pathsep + os.environ["PATH"],
    }
    if "--test" in sys.argv:
        env.update(
            QT_QPA_PLATFORM="offscreen",
            QT_QUICK_BACKEND="software",
            QT_FORCE_STDERR_LOGGING="1",
        )
    with (HOME / "qgc.log").open("wb") as f:
        qprocess = subprocess.Popen(
            [str(QGC)], env=env, cwd=QGC.parent, stdout=f, stderr=subprocess.STDOUT
        )


def path_for(name):
    if not re.fullmatch(r"[0-9-]{8,26}\.ulg", name):
        raise ValueError("选择本地航次")
    path = LOGS / name
    if not path.is_file() or path.resolve().parent != LOGS.resolve():
        raise ValueError("日志不存在")
    return path


def dispatch(action, data):
    global session
    if action == "state":
        state = (
            session.snapshot()
            if session
            else dict(active=False, state="等待启动", log="", messages=[])
        )
        state["logs"] = sorted(
            [
                p.name
                for p in LOGS.glob("*.ulg")
                if re.fullmatch(r"[0-9-]{8,26}\.ulg", p.name)
            ],
            reverse=True,
        )
        return state
    if action == "read":
        path = path_for(data["name"])
        report = decode(path)
        if path.with_suffix(".json").is_file():
            report["spec"] = json.loads(
                path.with_suffix(".json").read_text(encoding="utf8")
            )
        return report
    with guard:
        active = session and session.worker.is_alive()
        if action == "qgc":
            qgc()
        elif action == "start":
            if active:
                raise ValueError("已有运行中的实例")
            check(data)
            session = Session(data)
            session.worker.start()
        elif not active and action == "sticks":
            # A final stick sample may be in flight when logging finishes.
            return {"ok": True, "active": False}
        elif not active:
            raise ValueError("请先启动本地 SITL")
        elif action == "stop":
            session.stop.set()
        elif action in ("takeoff", "position", "land"):
            if not session.heart or not session.actuators:
                raise ValueError("等待 PX4 执行器反馈")
            if action == "takeoff" and (
                session.plant.armed
                or not session.data.get("prearm")
                or session.plant.sticks[2] > -0.92
            ):
                raise ValueError("先等待 PX4 自检通过并将油门收低")
            if action == "position":
                session.plant.sticks = [0] * 4
            session.request = action
        elif action == "sticks":
            if len(data["values"]) != 4 or any(
                type(x) not in (int, float) or not -1 <= x <= 1 for x in data["values"]
            ):
                raise ValueError("杆量不正确")
            session.plant.sticks = data["values"]
            session.last_input = time.time()
        elif action == "radio":
            session.plant.radio = bool(data["on"])
        else:
            raise ValueError("不支持的操作")
    return {"ok": True}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def allow(self):
        return self.headers.get("Host") == "127.0.0.1:18790" and self.headers.get(
            "Origin", "null"
        ) in ("null", ORIGIN)

    def reply(self, value, status=200, mime="application/json"):
        if not isinstance(value, bytes):
            value = json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(value)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if self.allow():
            self.send_header(
                "Access-Control-Allow-Origin", self.headers.get("Origin", "null")
            )
            self.send_header("Access-Control-Allow-Headers", "x-stereolab,content-type")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "3600")
        self.end_headers()
        self.wfile.write(value)

    def do_OPTIONS(self):
        self.reply(b"", 204 if self.allow() else 403)

    def do_GET(self):
        if self.path == "/" and self.allow():
            return self.reply(FILE.read_bytes(), 200, "text/html; charset=utf-8")
        self.reply({}, 404)

    def do_POST(self):
        if not self.allow() or not secrets.compare_digest(
            self.headers.get("X-StereoLab", ""), TOKEN
        ):
            return self.reply({"error": "配对已过期，请从本次启动窗口重新打开。"}, 403)
        try:
            action = self.path[1:]
            length = int(self.headers.get("Content-Length", 0))
            if length < 0 or length > (LIMIT if action == "import" else 200000):
                raise ValueError("文件超过 128 MiB")
            raw = self.rfile.read(length)
            if action == "shutdown-test" and "--test" in sys.argv:
                self.reply({"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            if action == "import":
                path = LOGS / (
                    time.strftime("%Y%m%d-%H%M%S-")
                    + str(secrets.randbelow(100000))
                    + ".ulg"
                )
                path.write_bytes(raw)
                try:
                    result = decode(path)
                except Exception:
                    path.unlink(missing_ok=True)
                    raise ValueError(
                        "无法读取 ULog。请使用完整的 PX4 .ulg 二进制日志。"
                    )
            else:
                data = json.loads(raw or b"{}")
                if action == "download":
                    return self.reply(
                        path_for(data["name"]).read_bytes(),
                        200,
                        "application/octet-stream",
                    )
                result = dispatch(action, data)
            self.reply(result)
        except (ConnectionResetError, BrokenPipeError):
            pass
        except Exception as e:
            self.reply({"error": str(e)[:250]}, 400)


def main():
    if not QGC.exists():
        from prepare import main as prepare

        prepare()
    with ThreadingHTTPServer(ADDRESS, Handler) as http:
        print("StereoLab SITL | localhost only | Ctrl+C to stop", flush=True)
        suffix = "#sitl=" + TOKEN
        if "--test" in sys.argv:
            (HOME / "testkey.local").write_text(TOKEN)
        else:
            print("Local browser fallback:", ORIGIN + "/" + suffix, flush=True)
            url = FILE.as_uri() + suffix
            chrome = (
                Path(os.environ.get("ProgramFiles", ""))
                / "Google/Chrome/Application/chrome.exe"
            )
            if chrome.is_file():
                subprocess.Popen([str(chrome), "--new-tab", url])
            else:
                webbrowser.open(url)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            if session:
                session.stop.set()
                session.worker.join(timeout=18)
            if "--test" in sys.argv and qprocess and qprocess.poll() is None:
                qprocess.terminate()
                qprocess.wait(timeout=6)


if __name__ == "__main__":
    main()
