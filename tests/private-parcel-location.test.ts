import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPrivateParcelDeviceLocation } from "../lib/private-parcel-location";

const mock = vi.hoisted(() => ({
  permission: vi.fn(),
  watch: vi.fn(),
  watchRemove: vi.fn(),
  subscribe: vi.fn(),
  appStateRemove: vi.fn(),
  currentState: "active",
}));
vi.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: mock.permission,
  watchPositionAsync: mock.watch,
}));
vi.mock("react-native", () => ({ AppState: { addEventListener: mock.subscribe, get currentState() { return mock.currentState; } } }));

describe("private parcel foreground location capture", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    mock.permission.mockResolvedValue({ granted: true });
    mock.watch.mockResolvedValue({ remove: mock.watchRemove });
    mock.subscribe.mockReturnValue({ remove: mock.appStateRemove });
    mock.currentState = "active";
  });

  afterEach(() => vi.useRealTimers());

  it("rejects denied permission without starting a watcher", async () => {
    mock.permission.mockResolvedValue({ granted: false });
    await expect(readPrivateParcelDeviceLocation(new AbortController().signal)).rejects.toThrow("permission was denied");
    expect(mock.watch).not.toHaveBeenCalled();
  });

  it("leaves the watcher stopped when permission finishes in the background", async () => {
    mock.permission.mockImplementation(async () => {
      mock.currentState = "background";
      return { granted: true };
    });
    await expect(readPrivateParcelDeviceLocation(new AbortController().signal)).resolves.toBeUndefined();
    expect(mock.watch).not.toHaveBeenCalled();
  });

  it("ignores stale points, resolves at the first valid point and stops the watcher", async () => {
    const capture = readPrivateParcelDeviceLocation(new AbortController().signal);
    await vi.advanceTimersByTimeAsync(0);
    const onPosition = mock.watch.mock.calls[0][1];
    onPosition({ timestamp: Date.now() - 20_000, coords: { latitude: 30, longitude: 40 } });
    expect(mock.watchRemove).not.toHaveBeenCalled();
    onPosition({ timestamp: Date.now(), coords: { latitude: -3.123456, longitude: 0 } });
    await expect(capture).resolves.toEqual({ latitude: -3.12346, longitude: 0 });
    expect(mock.watchRemove).toHaveBeenCalledOnce();
    expect(mock.appStateRemove).toHaveBeenCalledOnce();
  });

  it("discards a cancelled request and cleans up a watcher registered afterwards", async () => {
    let finishSetup = (_watcher: { remove: () => void }) => {};
    mock.watch.mockImplementation(() => new Promise(resolve => { finishSetup = resolve; }));
    const controller = new AbortController();
    const capture = readPrivateParcelDeviceLocation(controller.signal);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await expect(capture).resolves.toBeUndefined();
    finishSetup({ remove: mock.watchRemove });
    await vi.advanceTimersByTimeAsync(0);
    expect(mock.watchRemove).toHaveBeenCalledOnce();
  });

  it("stops foreground capture when the app backgrounds or the acquisition times out", async () => {
    const background = readPrivateParcelDeviceLocation(new AbortController().signal);
    await vi.advanceTimersByTimeAsync(0);
    mock.subscribe.mock.calls[0][1]("background");
    await expect(background).resolves.toBeUndefined();

    const timeout = readPrivateParcelDeviceLocation(new AbortController().signal);
    const failed = expect(timeout).rejects.toThrow("location is unavailable");
    await vi.advanceTimersByTimeAsync(15_000);
    await failed;
    expect(mock.watchRemove).toHaveBeenCalledTimes(2);
  });
});
