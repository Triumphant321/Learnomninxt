"""External rigid body, FRD body axes, local NED world. No flight controller here."""

from math import atan2, cos, degrees, hypot, pi, radians, sin

DT = 0.004
G = 9.80665
HOME_LAT, HOME_LON, ELEVATION = 47.397742, 8.545594, 488.0


def limit(x, bound=1):
    return max(-bound, min(x, bound))


def rotation(r, p, y):
    a, b, c, d, e, f = cos(r), sin(r), cos(p), sin(p), cos(y), sin(y)
    return (
        (c * e, b * d * e - a * f, a * d * e + b * f),
        (c * f, b * d * f + a * e, a * d * f - b * e),
        (-d, b * c, a * c),
    )


def quaternion(r, p, y):
    a, b, c, d, e, f = (
        cos(r / 2),
        sin(r / 2),
        cos(p / 2),
        sin(p / 2),
        cos(y / 2),
        sin(y / 2),
    )
    return (
        a * c * e + b * d * f,
        b * c * e - a * d * f,
        a * d * e + b * c * f,
        a * c * f - b * d * e,
    )


def body(mat, v):
    return [sum(mat[j][i] * v[j] for j in range(3)) for i in range(3)]


def coordinates(n, e, d):
    return (
        round((HOME_LAT + n / 111111) * 1e7),
        round((HOME_LON + e / 75200) * 1e7),
        round((ELEVATION - d) * 1000),
    )


class Plant:
    def __init__(self, spec):
        self.spec = spec
        self.tick = 0
        self.pos = [0.0, 0.0, 0.0]
        self.vel = [0.0, 0.0, 0.0]
        self.rate = [0.0, 0.0, 0.0]
        self.att = [0.0, 0.0, 0.0]
        self.rotors = [0.0] * 4
        self.armed = False
        self.controls = [0.0] * 4
        self.sticks = [0, 0, -1, 0]
        self.radio = True
        self.impact = False
        self.peak = 0.0
        self.wind = 0.0
        self.board = rotation(radians(spec["level"]), 0, radians(spec["yaw"]))

    def step(self, link):
        self.tick += 1
        t = self.tick * DT
        stamp = 1_000_000 + self.tick * 4000
        motors = [0.0] * 4
        for k, arm in enumerate(self.spec["mapping"]):
            if arm >= 0 and self.armed:
                motors[arm] = max(0, limit(self.controls[k]))
        for i in range(4):
            self.rotors[i] += (motors[i] - self.rotors[i]) * 0.18
        loads = [u * g for u, g in zip(self.rotors, self.spec["gain"])]
        a, b, c, d = loads
        total = sum(loads) * G / 2
        r, p, y = self.att
        mat = rotation(r, p, y)
        # IMU measures specific force. On the pad the ground supplies the reaction force.
        acc = [-total * mat[i][2] - self.vel[i] * 0.43 for i in range(3)]
        acc[1] += self.wind * 0.32
        acc[2] += G
        ground = self.pos[2] >= 0 and acc[2] >= 0
        if ground:
            # Spread the pad impulse over several IMU samples to avoid losing the
            # velocity change when the model touches the ground.
            self.pos[2] = 0.0
            acc = [-limit(v / DT, 30) for v in self.vel]
        moment = [
            (-a + b + c - d) * 135,
            (a - b + c - d) * 135,
            sum(
                h * u * s
                for h, u, s in zip(self.spec["direction"], self.rotors, [1, 1, -1, -1])
            )
            * 24,
        ]
        for i in range(3):
            self.vel[i] += acc[i] * DT
            self.pos[i] += self.vel[i] * DT
            self.rate[i] += DT * (moment[i] - self.rate[i] * 1.35)
        if ground and (max(self.rotors) < 0.17 or max(abs(v) for v in moment) < 6):
            self.rate = [0.0] * 3
            r *= 0.93
            p *= 0.93
        wx, wy, wz = self.rate
        yaw_rate = (wy * sin(r) + wz * cos(r)) / max(0.1, cos(p))
        self.att = [
            r + (wx + yaw_rate * sin(p)) * DT,
            p + (wy * cos(r) - wz * sin(r)) * DT,
            y + yaw_rate * DT,
        ]
        self.pos[2] = min(0.0, self.pos[2])
        self.peak = max(self.peak, -self.pos[2])
        if max(abs(r), abs(p)) > 1.1 or max(map(abs, self.pos)) > 65:
            self.impact = True
        imu = body(self.board, body(mat, (acc[0], acc[1], acc[2] - G)))
        gyro = body(self.board, self.rate)
        mag = body(self.board, body(mat, (0.215, 0.012, 0.427)))
        self.noise = 0.012 + self.spec["vibe"] * 0.04 * (0.06 + sum(self.rotors) / 2)
        for i in range(3):
            imu[i] += self.noise * sin(2 * pi * (61 + 5 * i) * t)
            gyro[i] += self.noise * 0.022 * sin(2 * pi * (42 + 2 * i) * t)
            mag[i] += 0.0007 * sin(15 * t + i)
        self.imu = imu
        pos = coordinates(*self.pos)
        h = pos[2] / 1000
        vel = [round(limit(x * 100, 32000)) for x in self.vel]
        if self.tick % 25 == 1:
            link.hil_gps_send(
                stamp,
                3,
                *pos,
                45,
                70,
                round(hypot(*vel[:2])),
                *vel,
                round(degrees(atan2(vel[1], vel[0])) % 360 * 100),
                14,
            )
        if self.tick % 5 == 1:
            if self.radio and self.spec["receiver"]:
                ch = [round(1500 + 500 * limit(axis)) for axis in self.sticks]
                link.rc_channels_send(
                    stamp // 1000, 8, *ch, *([1500] * 4), *([65535] * 10), 240
                )
            link.hil_state_quaternion_send(
                stamp,
                quaternion(r, p, y),
                *self.rate,
                *pos,
                *vel,
                0,
                0,
                *[round(limit(x * 1000 / G, 32000)) for x in imu],
            )
        if self.tick % 10 == 1 and self.spec["vision"]:
            link.vision_position_estimate_send(stamp, *self.pos, r, p, y)
        pressure = 1013.25 * (1 - h / 44330) ** 5.255 + 0.002 * sin(t * 23)
        link.hil_sensor_send(stamp, *imu, *gyro, *mag, pressure, 0, h, 20.0, 0x1BFF)
