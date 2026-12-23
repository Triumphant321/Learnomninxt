"""Read actual uORB topics, align by timestamp and keep missing values visible."""

import re
from pathlib import Path

import numpy as np
from pyulog import ULog
from session import PARAMS

COLUMNS = {
    "height": ("vehicle_local_position", "z", -1),
    "target": ("vehicle_local_position_setpoint", "z", -1),
    "truth": ("vehicle_local_position_groundtruth", "z", -1),
    "speed": ("vehicle_local_position", "vz", -1),
    "speedSP": ("vehicle_local_position_setpoint", "vz", -1),
    "speedTrue": ("vehicle_local_position_groundtruth", "vz", -1),
    "vibe": ("vehicle_imu_status", "accel_vibration_metric", 1),
    "gyro": ("vehicle_imu_status", "gyro_vibration_metric", 1),
    "accZ": ("sensor_combined", "accelerometer_m_s2[2]", 1),
    "rawRC": ("input_rc", "values[0]", 1),
    "rawT": ("input_rc", "values[2]", 1),
    "rc": ("manual_control_setpoint", "valid", 1),
    "signal": ("failsafe_flags", "manual_control_signal_lost", 1),
    "armed": ("vehicle_status", "arming_state", 1),
    "mode": ("vehicle_status", "nav_state", 1),
    "ready": ("vehicle_status", "pre_flight_checks_pass", 1),
    "failsafe": ("vehicle_status", "failsafe", 1),
    "volts": ("battery_status", "voltage_v", 1),
    "amps": ("battery_status", "current_a", 1),
    "stick": ("manual_control_setpoint", "roll", 1),
    "throttle": ("manual_control_setpoint", "throttle", 1),
    **{"m" + str(i + 1): ("actuator_motors", f"control[{i}]", 1) for i in range(4)},
}
TOPICS = {v[0] for v in COLUMNS.values()} | {
    "vehicle_attitude",
    "vehicle_attitude_setpoint",
    "vehicle_attitude_groundtruth",
    "vehicle_command_ack",
    "vehicle_land_detected",
    "vehicle_visual_odometry",
    "input_rc",
}
CHARTS = [
    ("高度 · m", ["target", "height", "truth"]),
    ("横滚 · °", ["rollSP", "roll", "rollTrue"]),
    ("俯仰 · °", ["pitchSP", "pitch", "pitchTrue"]),
    ("电机指令 · 0–1", ["m1", "m2", "m3", "m4"]),
    ("Z 向比力 · m/s²", ["accZ"]),
    ("振动指标", ["vibe", "gyro"]),
    ("遥控与失联", ["rc", "signal", "stick", "throttle"]),
    ("解锁与保护", ["ready", "armed", "failsafe"]),
    ("电池模拟器 · V / A", ["volts", "amps"]),
    ("接收机脉宽 · µs", ["rawRC", "rawT"]),
    ("垂直速度 · m/s ↑", ["speedSP", "speed", "speedTrue"]),
]


def decode(path):
    with open(path, "rb") as f:
        if f.read(7) != b"ULog\x01\x12\x35":
            raise ValueError("文件没有 ULog 签名，请选择二进制 .ulg。")
    log = ULog(str(path), message_name_filter_list=list(TOPICS))
    ds = {
        d.name: d.data
        for d in log.data_list
        if d.multi_id == 0 and len(d.data.get("timestamp", []))
    }
    if not ds:
        raise ValueError("没有可用的飞行话题。")
    t0 = int(log.start_timestamp)
    last = max(int(d["timestamp"][-1]) for d in ds.values())

    def seconds(t):
        return round((int(t) - t0) / 1e6, 3)

    duration = seconds(last)
    times = np.linspace(t0, last, max(2, min(1800, round(duration * 20) + 1)))
    lines = {}
    sources = {}
    events = []
    anchors = {"start": 0}

    def event(t, text):
        events.append({"t": max(0, seconds(t)), "text": text})

    def record(k, topic, field, vals):
        t = ds[topic]["timestamp"]
        vals = np.asarray(vals, dtype=float)
        if np.any(t[1:] < t[:-1]):
            order = np.argsort(t, kind="stable")
            t, vals = t[order], vals[order]
        samples = np.searchsorted(t, times, side="right") - 1
        # Zero-order hold only within the recorded time interval. Never replace missing data with zero.
        selected = vals[samples]
        selected[(samples < 0) | (times > t[samples] + 1_200_000)] = np.nan
        if not np.any(np.isfinite(selected)):
            return
        lines[k] = [round(float(a), 5) if np.isfinite(a) else None for a in selected]
        sources[k] = topic + "." + field

    for key, (topic, field, scale) in COLUMNS.items():
        if field not in ds.get(topic, {}):
            continue
        data = ds[topic]
        values = data[field].astype(float) * scale
        record(key, topic, field, values)
        if key in ("mode", "armed", "failsafe", "signal", "ready"):
            for i in np.flatnonzero(np.diff(values) != 0)[:80] + 1:
                if np.isfinite(values[i]):
                    event(data["timestamp"][i], field + " → " + str(int(values[i])))
                    if key == "armed" and values[i] == 2:
                        anchors.setdefault("arm", max(0, seconds(data["timestamp"][i])))
    for suffix, topic, q in [
        ("", "vehicle_attitude", "q"),
        ("True", "vehicle_attitude_groundtruth", "q"),
        ("SP", "vehicle_attitude_setpoint", "q_d"),
    ]:
        d = ds.get(topic, {})
        if q + "[3]" not in d:
            continue
        a, b, c, e = [d[q + f"[{i}]"] for i in range(4)]
        record(
            "roll" + suffix,
            topic,
            q,
            np.degrees(np.arctan2(2 * (a * b + c * e), 1 - 2 * (b * b + c * c))),
        )
        record(
            "pitch" + suffix,
            topic,
            q,
            np.degrees(np.arcsin(np.clip(2 * (a * c - e * b), -1, 1))),
        )
    for msg in log.logged_messages[:350]:
        event(msg.timestamp, re.sub(r"\x1b\[[\d;]*m", "", msg.message).strip()[:220])
    ack = ds.get("vehicle_command_ack", {})
    if "command" in ack and "result" in ack:
        for t, k, v in zip(ack["timestamp"], ack["command"], ack["result"]):
            if k == 21 and v == 0:
                anchors.setdefault("land", max(0, seconds(t)))
            if k in (400, 22, 21, 176):
                event(
                    t,
                    f"命令 {k} · 应答 {v}" + (" 已接受" if v == 0 else " 检查拒绝原因"),
                )
    for t, key, val in log.changed_parameters[:120]:
        event(t, f"参数 {key} → {val}")
    events.sort(key=lambda e: e["t"])

    def first(key, threshold):
        return next(
            (
                i
                for i, v in enumerate(lines.get(key, []))
                if v is not None and v >= threshold
            ),
            None,
        )

    def peak(key, absval=False):
        vals = [
            (abs(x) if absval else x, i)
            for i, x in enumerate(lines.get(key, []))
            if x is not None
        ]
        if not vals:
            return None, "缺少 " + key
        v, i = max(vals)
        return i, f"{v:.3f}"

    def point(i):
        return seconds(times[i]) if i is not None else 0

    steps = []

    def lesson(name, group, i, question, evidence, fix):
        steps.append(
            dict(
                title=name,
                group=group,
                t=point(i),
                ask=question,
                evidence=evidence,
                fix=fix,
            )
        )

    arm = first("armed", 2)
    ready = first("ready", 1)
    lesson(
        "先找解锁时刻",
        7,
        arm if arm is not None else ready,
        "最早的告警消失了吗？飞控是否真的解锁？",
        (
            f"首次通过检查约 {point(ready):.2f} s。"
            if ready is not None
            else "未采到检查通过。"
        )
        + (
            f"约 {point(arm):.2f} s 进入解锁状态 2。"
            if arm is not None
            else "未采到状态 2。"
        ),
        "先看飞控文字事件，再查 vehicle_status。启动时短暂的航向等待与持续拒绝解锁要分开。",
    )
    loss = first("signal", 1)
    changes = [
        i
        for i, x in enumerate(lines.get("signal", []))
        if i and x == 1 and lines["signal"][i - 1] == 0
    ]
    if changes:
        loss = changes[0]
    valid = first("rc", 1)
    recovered = loss is not None and valid is not None and loss < valid and not changes
    lesson(
        "核对遥控和失联",
        6,
        loss if loss is not None else arm,
        "断联标志变高时，遥控输入是否还有效？",
        (
            "该日志没有失联标志。"
            if "signal" not in lines
            else f"启动时尚未收到手动输入，约 {point(valid):.2f} s 出现有效杆量。"
            if recovered
            else f"约 {point(loss):.2f} s 显示手动控制信号丢失。"
            if loss is not None
            else "采样内未看到丢失。"
        )
        + f" input_rc 有 {len(ds.get('input_rc', {}).get('timestamp', []))} 条记录。",
        "如果只有开头出现，先看后续是否恢复。持续中断时检查模拟接收机供电、SBUS、行程和 RC_MAP。自动飞行也可能没有人工输入。",
    )
    hi, h = peak("height")
    descent = [
        -v
        for i, v in enumerate(lines.get("speed", []))
        if v is not None and v < 0 and point(i) >= anchors.get("land", float("inf"))
    ]
    descent_note = (
        f" 降落应答后画面内最大下降速度 {max(descent):.3f} m/s。" if descent else ""
    )
    lesson(
        "确认是否离地",
        0,
        hi,
        "估计高度与目标、仿真真值是否同步变化？",
        f"画面内估计高度峰值 {h} m。视觉里程计记录 {len(ds.get('vehicle_visual_odometry', {}).get('timestamp', []))} 条。"
        + descent_note,
        "估计偏离真值时看 IMU 朝向、振动和定位观测。有视觉话题不等于估计器正在融合它。切到垂直速度，负值表示下降。用降落应答对齐两次试飞并核对 MPC_LAND_SPEED。",
    )
    ri, rv = peak("roll", True)
    pi, pv = peak("pitch", True)
    i = pi if pi is not None and (ri is None or float(pv) > float(rv)) else ri
    lesson(
        "比较姿态响应",
        2 if i == pi else 1,
        i,
        "角度先变还是目标先变？有没有反方向增长？",
        f"横滚绝对峰值 {rv}°，俯仰绝对峰值 {pv}°。",
        "先核对安装朝向和水平基准，再检查通道和姿态增益。角度由四元数转换。",
    )
    peaks = [peak("m" + str(i)) for i in range(1, 5)]
    mi = max([(float(x), i) for i, x in peaks if i is not None], default=(0, None))[1]
    lesson(
        "定位输出异常",
        3,
        mi,
        "哪一路最先接近上限？是否有一路无响应？",
        "四路指令峰值依次为 " + " / ".join(x for _, x in peaks),
        "这里是飞控分配的指令。要判断推力是否产生，还需结合真值姿态，在工坊核对输出映射、三相和桨型。",
    )
    vi, v = peak("vibe")
    lesson(
        "复测验证",
        5,
        vi,
        "振动是否跟着电机输出一起升高？",
        f"加速度振动指标画面峰值 {v}，记录到 {len(log.dropouts)} 段日志丢失。",
        "检查减振和预紧力，保留原始文件。一次只改一个变量，重复相同动作，对照两次日志。没有对应话题时请补录。",
    )
    return dict(
        corrupt=bool(log.file_corruption),
        name=Path(path).name,
        duration=duration,
        topics={k: len(d["timestamp"]) for k, d in ds.items()},
        version=str(log.msg_info_dict.get("ver_sw", "未知"))[:16],
        dropouts=len(log.dropouts),
        params={
            k: float(v)
            for k, v in log.initial_parameters.items()
            if k in PARAMS | {"SYS_AUTOSTART", "EKF2_EV_CTRL", "RC_CHAN_CNT"}
            and np.isfinite(v)
        },
        times=[seconds(t) for t in times],
        series=lines,
        sources=sources,
        charts=CHARTS,
        anchors=anchors,
        events=events[:500],
        steps=steps,
    )
