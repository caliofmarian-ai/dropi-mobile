import { AppState } from "react-native";
import * as Location from "expo-location";
import { normalizePrivateParcelLocation, type PrivateParcelLocation } from "../shared/private-parcel-policy";

const LOCATION_TIMEOUT_MS = 15_000;

export class PrivateParcelLocationError extends Error {
  constructor(readonly code: "permissionDenied" | "locationUnavailable", message: string) {
    super(message);
    this.name = "PrivateParcelLocationError";
  }
}

export async function readPrivateParcelDeviceLocation(signal: AbortSignal): Promise<PrivateParcelLocation | undefined> {
  const cancelled = () => signal.aborted || AppState.currentState === "background";
  if (cancelled()) return;
  const permission = await Location.requestForegroundPermissionsAsync();
  if (cancelled()) return;
  if (!permission.granted) {
    throw new PrivateParcelLocationError(
      "permissionDenied", "Location permission was denied. You can still enter the address manually.",
    );
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let subscription: Location.LocationSubscription | undefined;
    function finish(value?: PrivateParcelLocation, error?: Error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      stateSubscription.remove();
      subscription?.remove();
      if (error) reject(error);
      else resolve(value);
    }
    const cancel = () => finish();
    const unavailable = () => finish(undefined, new PrivateParcelLocationError(
      "locationUnavailable", "Current location is unavailable. Try again or keep the manual address.",
    ));
    const timer = setTimeout(unavailable, LOCATION_TIMEOUT_MS);
    const stateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "background") cancel();
    });
    signal.addEventListener("abort", cancel, { once: true });

    void Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced }, (position) => {
      if (Date.now() - position.timestamp >= LOCATION_TIMEOUT_MS) return;
      const coordinates = normalizePrivateParcelLocation(position.coords);
      if (coordinates) finish(coordinates);
    }, unavailable).then((watcher) => {
      if (settled) watcher.remove();
      else subscription = watcher;
    }, unavailable);
  });
}
