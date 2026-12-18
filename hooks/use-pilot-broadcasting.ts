/**
 * Pilot Broadcasting Hook
 *
 * The pilot authenticates with the existing DROPi session. Pilot identity is
 * derived server-side and is never supplied as a route/query parameter.
 */
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { AppState, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import { getRequiredApiBaseUrl } from "@/constants/oauth";
import { useDropiAuth } from "@/lib/auth-context";

let Location: typeof import("expo-location") | null = null;
if (Platform.OS !== "web") {
  try {
    Location = require("expo-location");
  } catch { /* not available */ }
}

export type PilotTrackingTarget = "order" | "b2b";

export interface BroadcastState {
  isStarting: boolean;
  isBroadcasting: boolean;
  lastPosition: { lat: number; lng: number; speed: number | null; heading: number | null; altitude?: number } | null;
  error: string | null;
  connected: boolean;
  updateCount: number;
}

interface UsePilotBroadcastingOptions {
  deliveryId: number;
  target?: PilotTrackingTarget;
  vehicleType: string | null | undefined;
  dropoffLat?: number;
  dropoffLng?: number;
}

const INITIAL_BROADCAST_STATE: BroadcastState = {
  isStarting: false,
  isBroadcasting: false,
  lastPosition: null,
  error: null,
  connected: false,
  updateCount: 0,
};
const BROADCAST_START_TIMEOUT_MS = 15_000;

export function usePilotBroadcasting({
  deliveryId,
  target = "b2b",
  vehicleType,
  dropoffLat,
  dropoffLng,
}: UsePilotBroadcastingOptions) {
  const { token, user } = useDropiAuth();
  const viewerId = user?.id;
  const scope = useMemo(() => ({
    deliveryId, target, vehicleType, dropoffLat, dropoffLng, token, viewerId,
  }), [deliveryId, target, vehicleType, dropoffLat, dropoffLng, token, viewerId]);
  const [state, setState] = useState(INITIAL_BROADCAST_STATE);

  type BroadcastAttempt = { scope: typeof scope; timeout: ReturnType<typeof setTimeout> | null };
  const attemptRef = useRef<BroadcastAttempt | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const locationSubRef = useRef<{ remove: () => void } | null>(null);

  const stopLocationWatch = useCallback(() => {
    if (locationSubRef.current) {
      locationSubRef.current.remove();
      locationSubRef.current = null;
    }
  }, []);

  const stopBroadcasting = useCallback(() => {
    const timeout = attemptRef.current?.timeout;
    if (timeout != null) clearTimeout(timeout);
    attemptRef.current = null;
    stopLocationWatch();
    const socket = wsRef.current;
    wsRef.current = null;
    socket?.close();
    setState(INITIAL_BROADCAST_STATE);
  }, [stopLocationWatch]);

  const startBroadcasting = useCallback(async () => {
    if (attemptRef.current || AppState.currentState === "background") return;
    const { deliveryId, target, vehicleType, dropoffLat, dropoffLng, token, viewerId } = scope;
    if (!Number.isSafeInteger(deliveryId) || deliveryId <= 0) {
      setState((s) => ({ ...s, error: "A valid assigned delivery is required for broadcasting." }));
      return;
    }
    if (!vehicleType) {
      setState((s) => ({ ...s, error: "An authoritative vehicle assignment is required for broadcasting." }));
      return;
    }
    if (Platform.OS === "web") {
      setState((s) => ({ ...s, error: "GPS broadcasting requires a native device (iOS/Android)" }));
      return;
    }
    if (!Location) {
      setState((s) => ({ ...s, error: "expo-location not available" }));
      return;
    }
    if (!token || viewerId == null) {
      setState((s) => ({ ...s, error: "Authentication required for live tracking." }));
      return;
    }

    const locationApi = Location;
    const attempt: BroadcastAttempt = { scope, timeout: null };
    attemptRef.current = attempt;
    setState({ ...INITIAL_BROADCAST_STATE, isStarting: true });

    const failAttempt = (error: string) => {
      if (attemptRef.current !== attempt) return;
      stopBroadcasting();
      setState((s) => ({ ...s, error }));
    };

    try {
      const { status } = await locationApi.requestForegroundPermissionsAsync();
      if (attemptRef.current !== attempt) return;
      if (status !== "granted") {
        failAttempt("Location permission denied. Enable in Settings.");
        return;
      }

      const servicesEnabled = await locationApi.hasServicesEnabledAsync();
      if (attemptRef.current !== attempt) return;
      if (!servicesEnabled) {
        failAttempt("Location services are disabled. Please enable GPS.");
        return;
      }

      const apiUrl = getRequiredApiBaseUrl("pilot tracking websocket");
      const params = new URLSearchParams({
        target,
        deliveryId: String(deliveryId),
      });
      if (dropoffLat != null && dropoffLng != null) {
        params.set("dropoffLat", String(dropoffLat));
        params.set("dropoffLng", String(dropoffLng));
      }

      const wsUrl = `${apiUrl.replace(/^http/, "ws")}/ws/tracking?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      const currentSocket = () => attemptRef.current === attempt && wsRef.current === ws;
      let authenticated = false;

      attempt.timeout = setTimeout(() => {
        if (currentSocket()) failAttempt("GPS startup timed out. Check your connection and try again.");
      }, BROADCAST_START_TIMEOUT_MS);

      ws.onopen = () => {
        if (currentSocket()) ws.send(JSON.stringify({ type: "authenticate", mode: "pilot", token }));
      };

      ws.onmessage = async (event) => {
        if (!currentSocket()) return;
        try {
          const data = JSON.parse(event.data as string);

          if (data.type === "authenticated") {
            if (authenticated) return;
            authenticated = true;
            setState((s) => ({ ...s, connected: true, error: null }));

            const subscriber = await locationApi.watchPositionAsync(
              { accuracy: locationApi.Accuracy.High, timeInterval: 3000, distanceInterval: 5 },
              (location) => {
                if (!currentSocket() || ws.readyState !== WebSocket.OPEN) return;
                const { latitude, longitude, speed, heading, altitude } = location.coords;
                if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
                    !Number.isFinite(longitude) || Math.abs(longitude) > 180) return;

                const position = {
                  lat: latitude,
                  lng: longitude,
                  speed: speed != null && Number.isFinite(speed) && speed >= 0 && speed <= 200 ? speed : null,
                  heading: heading != null && Number.isFinite(heading) && heading >= 0 && heading <= 360 ? heading : null,
                  altitude: altitude != null && Number.isFinite(altitude) ? altitude : undefined,
                };
                // The current wire contract uses numeric defaults. Keep missing readings distinct on the pilot's screen.
                ws.send(JSON.stringify({
                  type: "position",
                  ...position,
                  speed: position.speed ?? 0,
                  heading: position.heading ?? 0,
                  speedMeasured: position.speed !== null,
                  headingMeasured: position.heading !== null,
                  vehicleType,
                }));
                setState((s) => ({ ...s, lastPosition: position, updateCount: s.updateCount + 1 }));
              },
            );
            if (!currentSocket()) {
              subscriber.remove();
              return;
            }
            if (attempt.timeout != null) clearTimeout(attempt.timeout);
            attempt.timeout = null;
            locationSubRef.current = subscriber;
            setState((s) => ({ ...s, isStarting: false, isBroadcasting: true, error: null }));
          } else if (data.type === "error") {
            const error = data.message || "Live tracking authorization failed.";
            if (["AUTH_REQUIRED", "AUTH_INVALID", "AUTH_TIMEOUT", "ACCOUNT_INACTIVE", "FORBIDDEN", "PILOT_NOT_VERIFIED", "TARGET_NOT_FOUND", "VEHICLE_ASSIGNMENT_UNAVAILABLE"].includes(data.code)) {
              failAttempt(error);
            } else {
              setState((s) => ({ ...s, error }));
            }
          }
        } catch (error) {
          failAttempt(error instanceof Error ? error.message : "Broadcasting stopped.");
        }
      };

      ws.onerror = () => {
        if (currentSocket()) failAttempt("WebSocket connection error");
      };

      ws.onclose = () => {
        if (currentSocket()) failAttempt("Tracking connection closed. Start broadcasting again to reconnect.");
      };
    } catch (error) {
      failAttempt(error instanceof Error ? error.message : "Failed to start broadcasting.");
    }
  }, [scope, stopBroadcasting]);

  useFocusEffect(useCallback(() => () => {
    if (attemptRef.current?.scope === scope) stopBroadcasting();
    if (!attemptRef.current) setState(INITIAL_BROADCAST_STATE);
  }, [scope, stopBroadcasting]));

  useEffect(() => {
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "background" && attemptRef.current) stopBroadcasting();
    });
    return () => listener.remove();
  }, [stopBroadcasting]);

  return {
    ...state,
    startBroadcasting,
    stopBroadcasting,
  };
}
