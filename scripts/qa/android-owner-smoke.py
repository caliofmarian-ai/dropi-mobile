"""Exercise the installed standalone DROPi APK through Android's accessibility UI."""

import json
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

PACKAGE = "space.manus.dropi.mobile.t20260627"
UI_PATH = "/sdcard/dropi-smoke.xml"


def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=20)


def bounds_of(node):
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if bounds is None:
        raise ValueError(f"Android did not report usable bounds for {node.attrib!r}")
    return tuple(map(int, bounds.groups()))


def wait_for_label(label, evidence, screen, *, scroll=False):
    labels = (label,) if isinstance(label, str) else label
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
                if not any(value in labels for value in (node.get("text"), node.get("content-desc"))):
                    continue
                (evidence / f"{screen}.png").write_bytes(adb("exec-out", "screencap", "-p"))
                (evidence / f"{screen}.xml").write_bytes(xml)
                return node
            if scroll:
                for node in root.iter("node"):
                    if (node.get("package") == PACKAGE and node.get("scrollable") == "true"
                            and node.get("class") == "android.widget.ScrollView"):
                        left, top, right, bottom = bounds_of(node)
                        x = (left + right) // 2
                        height = bottom - top
                        adb("shell", "input", "swipe", str(x), str(top + height * 4 // 5),
                            str(x), str(top + height // 5), "400")
                        break
        except (ET.ParseError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            pass
        time.sleep(1)
    raise RuntimeError(f"Android did not display {label!r} in {PACKAGE}")


def tap_label(label, evidence, screen, *, scroll=False):
    node = wait_for_label(label, evidence, screen, scroll=scroll)
    left, top, right, bottom = bounds_of(node)
    adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))


def check_login_password_mask(evidence):
    def assert_mask(screen, *, masked):
        root = ET.parse(evidence / f"{screen}.xml").getroot()
        fields = [
            node for node in root.iter("node")
            if node.get("package") == PACKAGE and node.get("class") == "android.widget.EditText"
        ]
        password_fields = sum(node.get("password") == "true" for node in fields)
        if len(fields) != 2 or password_fields != int(masked):
            raise RuntimeError(f"Android login password masking was incorrect at {screen}.")

    tap_label("Show", evidence, "00b-login-masked")
    assert_mask("00b-login-masked", masked=True)
    tap_label("Hide", evidence, "00c-login-visible")
    assert_mask("00c-login-visible", masked=False)
    wait_for_label("Show", evidence, "00d-login-masked-again")
    assert_mask("00d-login-masked-again", masked=True)
    print("Android verified login password masking on startup and after Show and Hide.")


def capture_failure(evidence):
    probes = {
        "failure-screen.png": ("exec-out", "screencap", "-p"),
        "failure-activity.txt": ("shell", "dumpsys", "activity", "top"),
        "failure-crash.txt": ("logcat", "-d", "-b", "crash", "-t", "100"),
    }
    for name, command in probes.items():
        try:
            result = adb(*command)
            (evidence / name).write_bytes(result)
            if name == "failure-crash.txt":
                lines = result.decode(errors="replace").splitlines()
                for index, line in enumerate(lines):
                    if f"Process: {PACKAGE}," in line or f">>> {PACKAGE} <<<" in line:
                        print("\n".join(lines[max(0, index - 1):index + 15]), file=sys.stderr)
        except (OSError, subprocess.SubprocessError) as error:
            print(f"Could not capture {name}: {error}", file=sys.stderr)
    try:
        adb("shell", "rm", "-f", UI_PATH)
        adb("shell", "uiautomator", "dump", UI_PATH)
        xml = adb("exec-out", "cat", UI_PATH)
        (evidence / "failure-screen.xml").write_bytes(xml)
        root = ET.fromstring(xml)
        packages = sorted({node.get("package", "") for node in root.iter("node")} - {""})
        print(f"Packages visible at failure: {packages}", file=sys.stderr)
        for node in root.iter("node"):
            if node.get("package") != PACKAGE or node.get("class") == "android.widget.EditText":
                continue
            label = node.get("text") or node.get("content-desc")
            if label:
                # This smoke path only renders public screens and local demo fixtures.
                print(f"Visible DROPi label: {label[:140]!r} at {node.get('bounds', '?')}", file=sys.stderr)
        print("Android launch result:", (evidence / "launch.txt").read_text().strip(), file=sys.stderr)
    except ET.ParseError as error:
        print(f"Could not parse failure UI: {error}", file=sys.stderr)
    except (OSError, subprocess.SubprocessError) as error:
        print(f"Could not capture failure UI: {error}", file=sys.stderr)
    try:
        lifecycle = adb("logcat", "-d", "-b", "events", "-s", "am_crash", "am_proc_died", "am_kill")
        for line in lifecycle.decode(errors="replace").splitlines():
            if PACKAGE in line:
                print(line, file=sys.stderr)
    except (OSError, subprocess.SubprocessError) as error:
        print(f"Could not capture Android process events: {error}", file=sys.stderr)
    try:
        exit_info = adb("shell", "dumpsys", "activity", "exit-info", PACKAGE)
        (evidence / "failure-exit-info.txt").write_bytes(exit_info)
        for line in exit_info.decode(errors="replace").splitlines():
            if "ApplicationExitInfo" in line or "reason=" in line or "description=" in line:
                print(line, file=sys.stderr)
    except (OSError, subprocess.SubprocessError) as error:
        print(f"Could not capture Android application exit info: {error}", file=sys.stderr)


def check_profile_bundle(evidence, apk):
    with ZipFile(apk) as archive:
        expo = json.loads(archive.read("assets/app.config"))
    revision = expo.get("extra", {}).get("bundleRevision")
    if revision is None:
        print("Profile bundle check skipped: this owner APK predates the embedded revision.")
        return
    expected = json.loads((evidence / "build.json").read_text())["source"]
    if not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{40}", revision) or revision != expected:
        raise ValueError("The installed APK revision does not match the recorded build commit.")
    wait_for_label("App information", evidence, "09c-app-information", scroll=True)
    wait_for_label("Built-in bundle", evidence, "09d-app-bundle-source", scroll=True)
    wait_for_label(revision, evidence, "09e-app-bundle-revision", scroll=True)
    print(f"Android verified Profile → App information: Built-in bundle, {revision}.")


def check_demo_sign_out(evidence, launch_args):
    tap_label("Sign Out", evidence, "09f-demo-sign-out", scroll=True)
    wait_for_label("Are you sure you want to sign out?", evidence, "09g-demo-sign-out-dialog")
    tap_label(("Sign Out", "SIGN OUT"), evidence, "09h-demo-sign-out-confirmation")
    wait_for_label("Register →", evidence, "09i-demo-signed-out-login")
    adb("shell", "am", "force-stop", PACKAGE)
    (evidence / "signed-out-relaunch.txt").write_bytes(adb(*launch_args))
    wait_for_label("Register →", evidence, "09j-demo-signed-out-cold-login")
    print("Android verified visual-demo sign-out returns to login and stays signed out after cold restart.")


def check_unavailable_logistics_panel(root):
    heading_text = "Logistics Network"
    status_text = "Live network unavailable"
    nodes = [node for node in root.iter("node") if node.get("package") == PACKAGE]
    heading = next((node for node in nodes if heading_text in (node.get("text"), node.get("content-desc"))), None)
    status = next((node for node in nodes if status_text in (node.get("text"), node.get("content-desc"))), None)
    if heading is None or status is None:
        raise RuntimeError("The Logistics Network heading or unavailable state is missing.")

    # Inspect the status panel separately from tappable navigation tabs.
    parents = {child: parent for parent in root.iter() for child in parent}
    panel = heading
    while status not in panel.iter("node"):
        panel = parents[panel]
    panel_nodes = [node for node in panel.iter("node") if node.get("package") == PACKAGE]
    labels = {
        node.get(attribute, "").strip()
        for node in panel_nodes for attribute in ("text", "content-desc")
    } - {""}
    if labels != {
        heading_text,
        status_text,
        "DronePorts, vehicle depots and transfer hubs will appear when live station and fleet data are available.",
        "Dispatch, transfers and maintenance scheduling are currently unavailable.",
    }:
        raise RuntimeError("The Logistics status panel does not match the governed unavailable state.")
    if any(node.get(attribute) == "true" for node in panel_nodes
           for attribute in ("clickable", "long-clickable", "checkable")):
        raise RuntimeError("The unavailable Logistics status panel has an interactive control.")


def check_logistics(evidence):
    tap_label("Enter Visual Demo Mode", evidence, "10-logistics-demo-entry")
    tap_label("Marketplace", evidence, "11-logistics-demo-channel")
    tap_label("Delivery Partner", evidence, "12-logistics-demo-role")
    tap_label("Logistics", evidence, "13-delivery-partner-tabs")
    screen = "14-logistics-network"
    wait_for_label("Live network unavailable", evidence, screen)
    root = ET.parse(evidence / f"{screen}.xml").getroot()
    check_unavailable_logistics_panel(root)
    labels = {
        node.get(attribute, "").strip()
        for node in root.iter("node") if node.get("package") == PACKAGE
        for attribute in ("text", "content-desc")
    }
    prohibited = ("Request Drone", "Request Vehicle", "Initiate Transfer", "Schedule Maint.")
    if any(label.startswith(prohibited) for label in labels):
        raise RuntimeError("The unavailable Logistics Network still displays an operational action.")
    print("Android verified Marketplace visual demo → Delivery Partner → Logistics: "
          "unavailable explanation, read-only status panel and no operational action labels.")


def main():
    evidence = Path(sys.argv[1])
    if adb("shell", "getprop", "ro.kernel.qemu").strip() != b"1":
        raise RuntimeError("The owner APK smoke test requires the Android emulator.")
    try:
        launch_args = ("shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity")
        launch = adb(*launch_args)
        (evidence / "launch.txt").write_bytes(launch)
        tap_label("Login", evidence, "00-empty-login-submit")
        wait_for_label("Please enter email or username and password", evidence, "00a-empty-login-validation")
        check_login_password_mask(evidence)
        tap_label("Register →", evidence, "01-login")
        wait_for_label("Join the DROPi logistics platform", evidence, "02-registration")
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        wait_for_label("Register →", evidence, "03-back-to-login")
        adb("shell", "am", "force-stop", PACKAGE)
        (evidence / "relaunch.txt").write_bytes(adb(*launch_args))
        tap_label("Forgot password?", evidence, "04-cold-relaunch-login")
        wait_for_label("Reset Password", evidence, "04a-cold-relaunch-recovery")
        tap_label("Send Verification Code", evidence, "04aa-empty-recovery-submit")
        wait_for_label("Please enter your email address or username", evidence, "04ab-empty-recovery-validation")
        print("Android verified empty login and password recovery forms show local validation.")
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        wait_for_label("Register →", evidence, "04b-recovery-back-to-login")
        tap_label("Enter Visual Demo Mode", evidence, "05-demo-entry")
        tap_label("Marketplace", evidence, "06-demo-channel")
        tap_label("Customer", evidence, "07-demo-role")
        wait_for_label("My Deliveries", evidence, "08-demo-dashboard")
        adb("shell", "am", "force-stop", PACKAGE)
        (evidence / "demo-relaunch.txt").write_bytes(adb(*launch_args))
        wait_for_label("My Deliveries", evidence, "09-restored-demo-dashboard")
        tap_label("Profil", evidence, "09a-profile-tab")
        wait_for_label("Profile", evidence, "09b-profile")
        check_profile_bundle(evidence, Path(sys.argv[2]))
        check_demo_sign_out(evidence, launch_args)
        check_logistics(evidence)
    except Exception:
        capture_failure(evidence)
        raise
    print("Android verified cold registration and recovery navigation, guest entry, and restoration of the local visual demo.")


if __name__ == "__main__":
    main()
