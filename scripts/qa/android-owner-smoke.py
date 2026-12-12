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


def tap_label(label, evidence, screen):
    node = wait_for_label(label, evidence, screen)
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if bounds is None:
        raise ValueError(f"Android did not report the bounds for {label!r}")
    left, top, right, bottom = map(int, bounds.groups())
    adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))


def capture_failure(evidence):
    probes = {
        "failure-screen.png": ("exec-out", "screencap", "-p"),
        "failure-activity.txt": ("shell", "dumpsys", "activity", "top"),
        "failure-crash.txt": ("logcat", "-d", "-b", "crash", "-t", "100"),
    }
    for name, command in probes.items():
        try:
            (evidence / name).write_bytes(adb(*command))
        except (OSError, subprocess.SubprocessError) as error:
            print(f"Could not capture {name}: {error}", file=sys.stderr)
    try:
        adb("shell", "rm", "-f", UI_PATH)
        adb("shell", "uiautomator", "dump", UI_PATH)
        (evidence / "failure-screen.xml").write_bytes(adb("exec-out", "cat", UI_PATH))
    except (OSError, subprocess.SubprocessError) as error:
        print(f"Could not capture failure UI: {error}", file=sys.stderr)


def check_logistics(evidence, launch_args):
    # Clear the local Customer demo before opening the Delivery Partner demo.
    # This script runs on the fresh CI emulator; refuse to reset a physical device.
    if adb("shell", "getprop", "ro.kernel.qemu").strip() != b"1":
        raise RuntimeError("The Logistics demo check requires a fresh Android emulator.")
    if adb("shell", "pm", "clear", PACKAGE).strip() != b"Success":
        raise RuntimeError("Could not clear the local demo state on the emulator.")
    (evidence / "logistics-launch.txt").write_bytes(adb(*launch_args))
    tap_label("Enter Visual Demo Mode", evidence, "10-logistics-demo-entry")
    tap_label("Marketplace", evidence, "11-logistics-demo-channel")
    tap_label("Delivery Partner", evidence, "12-logistics-demo-role")
    tap_label("Logistics", evidence, "13-delivery-partner-tabs")
    screen = "14-logistics-network"
    wait_for_label("Live network unavailable", evidence, screen)
    root = ET.parse(evidence / f"{screen}.xml").getroot()
    labels = {
        node.get(attribute, "").strip()
        for node in root.iter("node") if node.get("package") == PACKAGE
        for attribute in ("text", "content-desc")
    }
    if "Logistics Network" not in labels:
        raise RuntimeError("The Logistics Network heading is missing.")
    prohibited = ("Request Drone", "Request Vehicle", "Initiate Transfer", "Schedule Maint.")
    if any(label.startswith(prohibited) for label in labels):
        raise RuntimeError("The unavailable Logistics Network still displays an operational action.")
    print("Android verified Marketplace visual demo → Delivery Partner → Logistics: "
          "Live network unavailable and no operational action labels.")


def main():
    evidence = Path(sys.argv[1])
    try:
        launch_args = ("shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity")
        launch = adb(*launch_args)
        (evidence / "launch.txt").write_bytes(launch)
        tap_label("Register →", evidence, "01-login")
        wait_for_label("Join the DROPi logistics platform", evidence, "02-registration")
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        wait_for_label("Register →", evidence, "03-back-to-login")
        adb("shell", "am", "force-stop", PACKAGE)
        (evidence / "relaunch.txt").write_bytes(adb(*launch_args))
        tap_label("Forgot password?", evidence, "04-cold-relaunch-login")
        wait_for_label("Reset Password", evidence, "04a-cold-relaunch-recovery")
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        wait_for_label("Register →", evidence, "04b-recovery-back-to-login")
        tap_label("Enter Visual Demo Mode", evidence, "05-demo-entry")
        tap_label("Marketplace", evidence, "06-demo-channel")
        tap_label("Customer", evidence, "07-demo-role")
        wait_for_label("My Deliveries", evidence, "08-demo-dashboard")
        adb("shell", "am", "force-stop", PACKAGE)
        (evidence / "demo-relaunch.txt").write_bytes(adb(*launch_args))
        wait_for_label("My Deliveries", evidence, "09-restored-demo-dashboard")
        check_logistics(evidence, launch_args)
    except Exception:
        capture_failure(evidence)
        raise
    print("Android verified cold registration and recovery navigation, guest entry, and restoration of the local visual demo.")


if __name__ == "__main__":
    main()
