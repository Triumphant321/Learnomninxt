"""Preflight the local runtime, without arming or starting a desktop client."""

import time

from analysis import decode
from boot import HOME, QEMU, QGC
from session import LOGS, Session


def main():
    if not QGC.exists() or not QEMU.exists():
        from prepare import main as prepare

        prepare()
    print("QGroundControl:", QGC)
    print("QEMU:", QEMU)
    spec = dict(
        mapping=[0, 1, 2, 3],
        gain=[1] * 4,
        direction=[1] * 4,
        props=[1, 1, -1, -1],
        receiver=True,
        vision=True,
        vibe=8,
        yaw=0,
        level=0,
        params=dict(RC_MAP_ROLL=1, RC_MAP_PITCH=2, RC_MAP_THROTTLE=3, RC_MAP_YAW=4),
    )
    s = Session(spec)
    s.worker.start()
    try:
        deadline = time.monotonic() + 65
        while time.monotonic() < deadline and s.worker.is_alive():
            if s.heart and s.actuators > 1500:
                break
            time.sleep(0.2)
    finally:
        s.stop.set()
        s.worker.join(timeout=22)
    if s.error or not s.log or s.actuators <= 1500:
        raise RuntimeError(
            s.error or "PX4 check failed. See " + str(HOME / "console.log")
        )
    info = decode(LOGS / s.log)
    if info["corrupt"] or not info["topics"].get("vehicle_attitude"):
        raise ValueError("PX4 onboard log incomplete")
    print("PASS PX4", info["version"], "frames", s.actuators, "ULog", s.log)


if __name__ == "__main__":
    main()
