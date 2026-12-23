"""Own one local PX4 guest, one MAVLink simulator stream and one QGC relay."""

import json
import math
import socket
import sys
import threading
import time
import urllib.request

from boot import HOME, launch
from plant import DT, Plant
from pymavlink.dialects.v20 import common as mav

LOOP = "127.0.0.1"
LOGS = HOME / ("test-logs" if "--test" in sys.argv or "--check" in sys.argv else "logs")
PARAMS = {
    "MC_ROLL_P",
    "MC_PITCH_P",
    "MC_YAW_P",
    "COM_RC_LOSS_T",
    "NAV_RCL_ACT",
    "MPC_THR_HOVER",
    "SENS_BOARD_ROT",
    "MPC_XY_CRUISE",
    "MPC_Z_VEL_MAX_UP",
    "MPC_LAND_SPEED",
    "MPC_TILTMAX_AIR",
    "BAT_LOW_THR",
    "BAT1_CAPACITY",
    "BAT1_N_CELLS",
}
PARAMS.update("PWM_MAIN_FUNC" + str(n) for n in range(1, 5))
PARAMS.update(["RC_MAP_ROLL", "RC_MAP_PITCH", "RC_MAP_THROTTLE", "RC_MAP_YAW"])


def config(spec):
    values = {
        "SENS_IMU_MODE": 1,
        "EKF2_MULTI_IMU": 1,
        "COM_RC_IN_MODE": 0,
        "RC_CHAN_CNT": 8,
        "EKF2_EV_CTRL": 1,
    }
    for key, value in spec.get("params", {}).items():
        if key in PARAMS and type(value) in (int, float) and math.isfinite(value):
            values[key] = value
    for i, ch in enumerate(spec.get("channels", []), 1):
        for key, field in (("MAX", "high"), ("MIN", "low"), ("TRIM", "mid")):
            values[f"RC{i}_{key}"] = int(ch[field])
        values[f"RC{i}_REV"] = -1 if ch["reverse"] else 1
    return "".join(
        "export PX4_PARAM_" + k + "=" + str(v) + chr(10) for k, v in values.items()
    )


class Writer:
    def __init__(self):
        self.buf = bytearray()

    def write(self, data):
        self.buf += data

    def drain(self):
        b = bytes(self.buf)
        self.buf.clear()
        return b


class Session:
    def __init__(self, spec):
        self.spec = spec
        self.plant = Plant(spec)
        self.stop = threading.Event()
        self.worker = threading.Thread(target=self.run, daemon=True)
        self.state = "正在启动 Linux"
        self.error = ""
        self.messages = []
        self.data = {}
        self.heart = 0
        self.qgc = 0
        self.qgc_packets = 0
        self.requests = 0
        self.actuators = 0
        self.log = ""
        self.peer = None
        self.vm = None
        self.born = time.time()
        self.last_input = 0
        self.request = ""
        self.takeoff_at = 0
        self.gcs = mav.MAVLink(Writer(), srcSystem=247, srcComponent=190)
        self.parser = mav.MAVLink(None)
        self.qparser = mav.MAVLink(None)
        self.name = time.strftime("%Y%m%d-%H%M%S")
        if (LOGS / (self.name + ".ulg")).exists():
            self.name += "-" + str(time.time_ns() % 10000000)
        for decoder in [self.parser, self.qparser]:
            decoder.robust_parsing = True

    def note(self, text):
        self.messages = (self.messages + [f"{self.plant.tick * DT:.1f}s  {text}"])[-40:]

    def snapshot(self):
        p = self.plant
        return dict(
            state=self.state,
            error=self.error,
            messages=self.messages,
            log=self.log,
            active=self.worker.is_alive(),
            radio=p.radio,
            t=round(p.tick * DT, 2),
            controls=self.actuators,
            px4=time.time() - self.heart < 3,
            qgc=time.time() - self.qgc < 4,
            qgcPackets=self.qgc_packets,
            requests=self.requests,
            armed=p.armed,
            peak=round(p.peak, 2),
            x=p.pos[1],
            y=p.pos[0],
            z=-p.pos[2],
            speed=math.hypot(*p.vel[:2]),
            vz=-p.vel[2],
            roll=math.degrees(p.att[0]),
            pitch=math.degrees(p.att[1]),
            yaw=math.degrees(p.att[2]),
            motors=p.rotors[:],
            outputs=p.controls[:],
            acc=getattr(p, "imu", [0, 0, 0]),
            spec=self.spec,
            **self.data,
        )

    def capture(self):
        LOGS.mkdir(exist_ok=True)
        url = "http://127.0.0.1:18791/current.ulg"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(url, timeout=12) as stream:
            blob = stream.read(128 * 1024 * 1024)
        if not blob.startswith(b"ULog\x01\x12\x35"):
            raise ValueError("PX4 尚未开始写入 ULog")
        path = LOGS / (self.name + ".ulg")
        path.with_suffix(".part").write_bytes(blob)
        path.with_suffix(".part").replace(path)
        path.with_suffix(".json").write_text(
            json.dumps(self.spec, ensure_ascii=False), encoding="utf8"
        )
        self.log = path.name

    def telemetry(self, msg):
        typ = msg.get_type()
        if typ == "HEARTBEAT" and msg.autopilot == mav.MAV_AUTOPILOT_PX4:
            self.heart = time.time()
            self.data["mode"] = (msg.custom_mode >> 16) & 255
            self.data["auto"] = (msg.custom_mode >> 24) & 255
        if typ == "LOCAL_POSITION_NED":
            self.data["height"] = -msg.z
        if typ == "ATTITUDE":
            self.data["estimate"] = [
                math.degrees(n) for n in (msg.roll, msg.pitch, msg.yaw)
            ]
        if typ == "STATUSTEXT":
            self.note(str(msg.text))
        if typ == "COMMAND_ACK" and msg.command in [400, 22, 21]:
            self.note(f"PX4 ACK {msg.command} / {msg.result}")
        if typ == "PARAM_VALUE":
            self.data["paramCount"] = msg.param_count
        if typ == "SYS_STATUS":
            self.data["prearm"] = bool(
                msg.onboard_control_sensors_health & mav.MAV_SYS_STATUS_PREARM_CHECK
            )

    def route(self, udp, relay):
        for sock in [udp, relay]:
            for _ in range(100):
                try:
                    b, peer = sock.recvfrom(65535)
                except (BlockingIOError, ConnectionResetError):
                    break
                if peer[0] != LOOP:
                    continue
                if sock is udp:
                    if self.peer and peer != self.peer:
                        continue
                    if not self.peer:
                        import psutil

                        if not any(
                            c.laddr.port == peer[1]
                            for c in psutil.Process(self.vm.pid).net_connections(
                                kind="udp"
                            )
                        ):
                            continue
                    self.peer = peer
                    for m in self.parser.parse_buffer(b) or []:
                        self.telemetry(m)
                    try:
                        relay.sendto(b, (LOOP, 14550))
                    except ConnectionResetError:
                        pass
                elif self.peer and peer[1] == 14550:
                    for m in self.qparser.parse_buffer(b) or []:
                        self.qgc_packets += 1
                        if m.get_type() == "HEARTBEAT" and m.type == mav.MAV_TYPE_GCS:
                            self.qgc = time.time()
                        if m.get_type() in (
                            "PARAM_REQUEST_LIST",
                            "PARAM_REQUEST_READ",
                            "PARAM_EXT_REQUEST_LIST",
                        ):
                            self.requests += 1
                    udp.sendto(b, self.peer)

    def run(self):
        try:
            with (
                socket.socket() as tcp,
                socket.socket(type=socket.SOCK_DGRAM) as udp,
                socket.socket(type=socket.SOCK_DGRAM) as relay,
            ):
                tcp.bind((LOOP, 4560))
                tcp.listen(1)
                tcp.settimeout(0.4)
                udp.bind((LOOP, 14551))
                udp.setblocking(False)
                relay.bind((LOOP, 0))
                relay.setblocking(False)
                self.vm = launch(config(self.spec))
                while not self.stop.is_set():
                    if self.vm.poll() is not None or time.time() - self.born > 45:
                        raise RuntimeError("无法启动 PX4，请检查 .runtime/console.log")
                    try:
                        client, _ = tcp.accept()
                        break
                    except socket.timeout:
                        continue
                else:
                    return
                with client:
                    self.loop(client, udp, relay)
        except Exception as e:
            self.error = str(e)
            import traceback

            traceback.print_exc()
        finally:
            if self.vm and self.vm.poll() is None:
                self.state = "保存 PX4 日志"
                try:
                    self.capture()
                except Exception as e:
                    self.note("未获取日志 " + str(e))
                self.vm.terminate()
                self.vm.wait(timeout=8)
            self.plant.armed = False
            self.state = "联调已结束" if not self.error else "启动或运行失败"

    def loop(self, client, udp, relay):
        p = self.plant
        client.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        client.setblocking(False)
        tx = mav.MAVLink(Writer(), srcSystem=1, srcComponent=51)
        tx.robust_parsing = True
        due = time.perf_counter()
        self.state = "等待飞控心跳"
        closing = None

        def finalize():
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            try:
                with opener.open(
                    "http://127.0.0.1:18791/cgi-bin/close", timeout=4
                ) as close:
                    if b"done" not in close.read(200):
                        self.note("未收到日志关闭确认")
            except OSError as e:
                self.note("日志末尾可能未完全刷盘 " + str(e))

        while True:
            if self.stop.is_set():
                if not closing:
                    closing = threading.Thread(target=finalize, daemon=True)
                    closing.start()
                elif not closing.is_alive():
                    break
            self.route(udp, relay)
            if (
                not closing
                and self.peer
                and self.heart
                and self.actuators
                and time.time() - self.heart < 3
            ):
                if p.tick % 250 == 0:
                    self.gcs.heartbeat_send(
                        mav.MAV_TYPE_GCS, mav.MAV_AUTOPILOT_INVALID, 0, 0, 4
                    )
                action = self.request
                self.request = ""
                if (
                    action == "land"
                    or action == "position"
                    or action == "takeoff"
                    or self.takeoff_at
                    and p.tick >= self.takeoff_at
                ):
                    import psutil

                    if not any(
                        c.laddr.port == self.peer[1]
                        for c in psutil.Process(self.vm.pid).net_connections(kind="udp")
                    ):
                        raise RuntimeError("UDP 端点不属于本次仿真")
                    nan = float("nan")
                    if action == "takeoff":
                        self.gcs.command_long_send(
                            1, 1, 22, 0, -1, 0, 0, nan, nan, nan, 490.0
                        )
                        self.takeoff_at = p.tick + 150
                    elif action == "land":
                        self.takeoff_at = 0
                        self.gcs.command_long_send(
                            1, 1, 21, 0, 0, 0, 0, nan, nan, nan, nan
                        )
                    elif action == "position":
                        self.gcs.command_long_send(1, 1, 176, 0, 1, 3, 0, 0, 0, 0, 0)
                    elif self.takeoff_at:
                        if (
                            self.data.get("auto") != 2
                            and p.tick < self.takeoff_at + 500
                        ):
                            pass
                        else:
                            self.takeoff_at = 0
                        if not p.armed and self.data.get("auto") == 2:
                            self.gcs.command_long_send(
                                1, 1, 400, 0, 1, 0, 0, 0, 0, 0, 0
                            )
                if self.gcs.file.buf:
                    udp.sendto(self.gcs.file.drain(), self.peer)
            try:
                chunk = client.recv(65535)
                if not chunk:
                    raise RuntimeError("模拟器连接已关闭")
                for msg in tx.parse_buffer(chunk) or []:
                    if msg.get_type() == "HIL_ACTUATOR_CONTROLS":
                        self.actuators += 1
                        p.controls = msg.controls[:4]
                        p.armed = bool(msg.mode & 128)
            except BlockingIOError:
                pass
            if p.tick % 250 == 0:
                tx.heartbeat_send(
                    mav.MAV_TYPE_GENERIC, mav.MAV_AUTOPILOT_INVALID, 0, 0, 4
                )
                if self.heart:
                    self.state = "PX4 传感器闭环" if self.actuators else "等待执行器"
            if self.last_input and time.time() - self.last_input > 0.65:
                p.sticks = [0, 0, 0 if p.armed else -1, 0]
                self.last_input = 0
            if closing and p.impact:
                p.rate = [0.0] * 3
                p.rotors = [0.0] * 4
                p.controls = [0.0] * 4
            p.step(tx)
            client.sendall(tx.file.drain())
            if not closing and (p.tick >= 250 * 240 or p.impact):
                self.note(
                    "姿态或位置越界，停止训练并保存日志"
                    if p.impact
                    else "已到四分钟演练上限，停止并保存"
                )
                self.stop.set()
            due = max(due + DT, time.perf_counter() - 0.03)
            if due > time.perf_counter():
                time.sleep(max(0, due - time.perf_counter()))
