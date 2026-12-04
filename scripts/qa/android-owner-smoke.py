"""Exercise the installed standalone DROPi APK through Android's accessibility UI."""

import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = "space.manus.dropi.mobile.t20260627"
UI_PATH = "/sdcard/dropi-smoke.xml"


def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=20)


def wait_for_label(label, evidence, screen):
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        try:
            # Some UI transitions prevent a complete dump. A fresh file proves
            # the matching node belongs to this screen and the installed APK.
            adb("shell", "rm", "-f", UI_PATH)
            adb("shell", "uiautomator", "dump", UI_PATH)
            xml = adb("exec-out", "cat", UI_PATH)
            root = ET.fromstring(xml)
            for node in root.iter("node"):
                if node.get("package") != PACKAGE:
                    continue
                if label not in (node.get("text"), node.get("content-desc")):
                    continue
                (evidence / f"{screen}.png").write_bytes(adb("exec-out", "screencap", "-p"))
                (evidence / f"{screen}.xml").write_bytes(xml)
                return node
        except (ET.ParseError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            pass
        time.sleep(1)
    raise RuntimeError(f"Android did not display {label!r} in {PACKAGE}")


def main():
    evidence = Path(sys.argv[1])
    adb("shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity")
    register = wait_for_label("Register →", evidence, "01-login")
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", register.get("bounds", ""))
    if bounds is None:
        raise ValueError("Android did not report the registration control's bounds")
    left, top, right, bottom = map(int, bounds.groups())
    adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))
    wait_for_label("Join the DROPi logistics platform", evidence, "02-registration")
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    wait_for_label("Register →", evidence, "03-back-to-login")
    print("Standalone app displayed login, opened registration, and returned to login on Android.")


if __name__ == "__main__":
    main()
