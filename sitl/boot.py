"""Build a disposable, RAM-only Linux guest from pinned upstream binaries."""

import gzip
import io
import lzma
import os
import stat
import subprocess
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOME = ROOT / ".runtime"
# Windows GStreamer fails to discover plugins under a non-ASCII bundle path.
QGC_ROOT = HOME / "qgc"
if not str(QGC_ROOT).isascii() and os.environ.get("LOCALAPPDATA"):
    QGC_ROOT = Path(os.environ["LOCALAPPDATA"]) / "StereoLab" / "QGroundControl-5.1.5"
QGC = QGC_ROOT / "bin/QGroundControl.exe"
QEMU = HOME / "qemu/qemu-system-x86_64.exe"


def driver():
    data = gzip.decompress((HOME / "initrd.gz").read_bytes())
    off = 0
    while data[off : off + 6] == b"070701":
        size = int(data[off + 54 : off + 62], 16)
        length = int(data[off + 94 : off + 102], 16)
        name = data[off + 110 : off + 109 + length]
        off = (off + 110 + length + 3) & ~3
        if name.endswith(b"/e1000.ko.xz"):
            return lzma.decompress(data[off : off + size])
        off = (off + size + 3) & ~3
    raise RuntimeError("Debian installer missing e1000 driver")


def busybox():
    deb = (HOME / "busybox.deb").read_bytes()
    offset = deb.index(b"data.tar.xz")
    with tarfile.open(fileobj=io.BytesIO(deb[offset + 60 :]), mode="r:xz") as t:
        return t.extractfile(next(m for m in t if m.name.endswith("/busybox"))).read()


class Image:
    def __init__(self):
        self.data = bytearray()
        self.names = set()

    def put(self, name, data=b"", kind=stat.S_IFREG, mode=0o755):
        if name in self.names:
            return
        if "/" in name:
            self.put(name.rsplit("/", 1)[0], kind=stat.S_IFDIR)
        self.names.add(name)
        path = name.encode() + b"\0"
        header = (
            len(self.names),
            kind | mode,
            0,
            0,
            1,
            0,
            len(data),
            0,
            0,
            0,
            0,
            len(path),
            0,
        )
        self.data.extend(b"070701" + b"".join(b"%08x" % n for n in header) + path)
        self.data.extend(b"\0" * (-len(self.data) % 4))
        self.data.extend(data)
        self.data.extend(b"\0" * (-len(self.data) % 4))

    def pack(self):
        self.put("TRAILER!!!", mode=0, kind=0)
        self.data.extend(b"\0" * (-len(self.data) % 512))
        return gzip.compress(self.data, compresslevel=2, mtime=0)


def assemble():
    image = Image()
    for path in [
        "dev",
        "proc",
        "sys",
        "run",
        "work",
        "www",
        "tmp",
        "etc",
        "root",
        "bin",
        "lib64",
    ]:
        image.put(path, kind=stat.S_IFDIR)
    image.put("bin/busybox", busybox())
    image.put("bin/sh", b"busybox", stat.S_IFLNK)
    image.put("e1000.ko", driver())
    image.put("etc/passwd", b"root:x:0:0:root:/root:/bin/sh\n")
    image.put("etc/hosts", b"127.0.0.1 localhost\n")
    for layer in (0, 2):
        with tarfile.open(HOME / ("px4-sitl%d.tgz" % layer)) as t:
            for m in t:
                name = m.name
                if m.isdir():
                    continue
                if name.startswith("usr/lib/x86_64-linux-gnu/"):
                    lib = name.split("/")[-1]
                    if not lib.startswith(
                        (
                            "libc.so.",
                            "libgcc_s.so",
                            "libm.so.",
                            "libstdc++.so",
                            "ld-linux-x86-64.so",
                        )
                    ):
                        continue
                    name = "lib64/" + lib
                elif not name.startswith("opt/px4/"):
                    continue
                if m.issym():
                    image.put(name, m.linkname.encode(), stat.S_IFLNK)
                elif m.isfile() or m.islnk():
                    data = t.extractfile(m).read()
                    if name.endswith("/px4-rc.mavlink"):
                        data = data.replace(
                            b"mavlink start -x -u $udp_gcs_port_local",
                            b"mavlink start -t 10.0.2.2 -o 14551 -x -u $udp_gcs_port_local",
                        )
                        data = data.replace(
                            b"mavlink start -x -u $udp_offboard_port_local",
                            b"mavlink start -t 10.0.2.2 -x -u $udp_offboard_port_local",
                        )
                        # No external companion, payload or gimbal ports in this guest.
                        data = b"\n".join(
                            line
                            for line in data.split(b"\n")
                            if not (
                                line.startswith(b"mavlink start")
                                and b"udp_gcs_port_local" not in line
                            )
                        )
                    image.put(name, data)
    image.put("init", INIT.encode())
    image.put(
        "www/cgi-bin/close",
        b"#!/bin/sh\ncd /work\n/opt/px4/bin/px4-logger stop >/dev/null 2>&1\necho Content-Type: text/plain\necho\necho done\n",
    )
    (HOME / "base.gz").write_bytes(image.pack())


INIT = """#!/bin/sh
export PATH=/opt/px4/bin:/bin:/sbin:/usr/bin:/usr/sbin
export LD_LIBRARY_PATH=/lib64
export HOME=/root
/bin/busybox --install -s /bin
mount -t proc proc /proc
mount -t sysfs sysfs /sys
mount -t devtmpfs devtmpfs /dev
mkdir -p /dev/shm /var/run /var/log /dev/pts /fs/microsd
mount -t tmpfs tmpfs /dev/shm
mount -t devpts devpts /dev/pts
insmod /e1000.ko
ip link set lo up
ip addr add 10.0.2.15/24 dev eth0
ip link set eth0 up
ip route
cd /work
export PX4_SIM_HOST_ADDR=10.0.2.2 PX4_SYS_AUTOSTART=10016
. /config
export PX4_PARAM_SDLOG_MODE=2 PX4_PARAM_SDLOG_BACKEND=1
httpd -p 8791 -h /www
(
 while true; do
  f=$(find /work /fs -name '*.ulg' | sort | tail -1)
  if [ -n "$f" ]; then ln -sf "$f" /www/current.ulg; fi
  sleep 1
 done
) &
echo STEREOLAB_BOOT
px4 -d /opt/px4/etc
echo STEREOLAB_EXIT
sleep 1
poweroff -f
"""


def launch(config="", accel="whpx"):
    if (
        not (HOME / "base.gz").exists()
        or (HOME / "base.gz").stat().st_mtime < Path(__file__).stat().st_mtime
    ):
        assemble()
    image = Image()
    image.put("config", config.encode())
    (HOME / "run.gz").write_bytes((HOME / "base.gz").read_bytes() + image.pack())
    if accel == "whpx":
        import ctypes

        available = ctypes.c_int()
        try:
            ctypes.windll.WinHvPlatform.WHvGetCapability(
                0, ctypes.byref(available), 4, None
            )
        except OSError:
            pass
        if not available.value:
            accel = "tcg"
    args = [
        str(QEMU),
        "-L",
        "qemu/share",
        "-nodefaults",
        "-display",
        "none",
        "-no-reboot",
        "-machine",
        "pc",
        "-accel",
        accel,
        "-smp",
        "2",
        "-m",
        "512",
        "-kernel",
        "linux",
        "-initrd",
        "run.gz",
        "-append",
        "console=ttyS0 quiet panic=1 nokaslr",
        "-netdev",
        "user,id=lab,ipv6=off,hostfwd=tcp:127.0.0.1:18791-:8791",
        "-device",
        "e1000,netdev=lab,romfile=",
        "-serial",
        "stdio",
    ]
    with open(HOME / "console.log", "wb") as out:
        return subprocess.Popen(
            args,
            cwd=HOME,
            stdin=subprocess.DEVNULL,
            stdout=out,
            stderr=subprocess.STDOUT,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )


if __name__ == "__main__":
    assemble()
    print("Guest ready:", (HOME / "base.gz").stat().st_size)
