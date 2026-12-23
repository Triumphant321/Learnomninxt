"""Local, unprivileged Windows setup. Verify each artifact before use."""

import concurrent.futures
import hashlib
import json
import shutil
import subprocess
import time
import urllib.request as net

from boot import HOME, QEMU, QGC, assemble

DEBIAN = "https://deb.debian.org/debian/dists/trixie/main/installer-amd64/20250803+deb13u8/images/netboot/debian-installer/amd64/"
DOWNLOADS = {
    "7z.msi": (
        "https://www.7-zip.org/a/7z2301-x64.msi",
        "0ba639b6dacdf573d847c911bd147c6384381a54dac082b1e8c77bc73d58958b",
    ),
    "qemu.exe": (
        "https://qemu.weilnetz.de/w64/qemu-w64-setup-20261218.exe",
        "43314f79211c787b33cbee2647fd7dadeb95d805643c34613279663177a1e64a",
    ),
    "qgc.exe": (
        "https://github.com/mavlink/qgroundcontrol/releases/download/v5.1.5/QGroundControl-installer-AMD64.exe",
        "5c3435932446461f5bee5b6d2fe9ef977ca9b471eeb894e26e6b9209f09d0374",
    ),
    "linux": (
        DEBIAN + "linux",
        "14159c607ad9762133db41e479dafecde1d6a5fe715a8d65d292a3262e4b6bed",
    ),
    "initrd.gz": (
        DEBIAN + "initrd.gz",
        "8931fe75c6fefc90009f833afd6bb52d10e6f30d9723664eeee5f4258a7eabc3",
    ),
    "busybox.deb": (
        "https://deb.debian.org/debian/pool/main/b/busybox/busybox-static_1.37.0-6+b9_amd64.deb",
        "598a3fd92bdafc34cd81196b2952ad36e910e47a4ecf162f8ce5e8e262598e53",
    ),
    "px4-sitl0.tgz": (
        None,
        "8e8df94085bf9af8de500d2042195f1819a4c381b7f3be2a6b920cab65039050",
    ),
    "px4-sitl2.tgz": (
        None,
        "ac7c45f93f2e2ab584473921070abcd003715769616a15d5cada63779343dcff",
    ),
}


def verify(path, digest):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == digest


def prepare(name):
    url, digest = DOWNLOADS[name]
    path = HOME / name
    if path.is_file() and verify(path, digest):
        return
    tmp = path.with_name(name + ".part")
    for i in range(3):
        try:
            print("Downloading", name, flush=True)
            req = url
            if not url:
                auth = "https://auth.docker.io/token?service=registry.docker.io&scope=repository:px4io/px4-sitl:pull"
                token = json.load(net.urlopen(auth, timeout=25))["token"]
                req = net.Request(
                    "https://registry-1.docker.io/v2/px4io/px4-sitl/blobs/sha256:"
                    + digest,
                    headers={"Authorization": "Bearer " + token},
                )
            with net.urlopen(req, timeout=150) as source, tmp.open("wb") as out:
                shutil.copyfileobj(source, out)
            if not verify(tmp, digest):
                raise ValueError("SHA256 mismatch: " + name)
            tmp.replace(path)
            return
        except OSError:
            if i == 2:
                raise
            time.sleep(2)


def main():
    HOME.mkdir(exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(prepare, DOWNLOADS))
    zip7 = HOME / "zip/Files/7-Zip/7z.exe"
    if not zip7.exists():
        subprocess.run(
            [
                "msiexec.exe",
                "/a",
                HOME / "7z.msi",
                "/qn",
                "TARGETDIR=" + str(HOME / "zip"),
            ],
            check=True,
        )
    for name, exe in [("qemu", QEMU), ("qgc", QGC)]:
        if not exe.exists() or not (HOME / (name + ".ok")).exists():
            subprocess.run(
                [
                    zip7,
                    "x",
                    name + ".exe",
                    "-o" + str(QGC.parents[1] if name == "qgc" else HOME / name),
                    "-y",
                ],
                cwd=HOME,
                check=True,
            )
            if not exe.is_file():
                raise RuntimeError("Missing " + str(exe))
            (HOME / (name + ".ok")).touch()
    assemble()
    print("Runtime ready:", HOME)


if __name__ == "__main__":
    main()
