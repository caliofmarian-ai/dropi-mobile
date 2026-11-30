/**
 * Live Tracking Hook
 *
 * Authenticates with the existing DROPi session before receiving a tracking stream.
 * `target` disambiguates marketplace orders from B2B deliveries.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getRequiredApiBaseUrl } from "@/constants/oauth";
import { liveTrackingSampleDeadline } from "@/shared/live-tracking-freshness";

export type LiveTrackingTarget = "order" | "b2b";

export interface PilotPosition {
  target?: LiveTrackingTarget;
  deliveryId: number;
  pilotId: number;
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  altitude?: number;
  vehicleType: string;
  timestamp: string;
}

export interface ETAInfo {
  seconds: number;
  distanceM: number;
}

export interface GeofenceAlert {
  deliveryId: number;
  pilotId: number;
  distanceM: number;
  etaSeconds: number;
  message: string;
  triggeredAt: string;
}

interface UseLiveTrackingOptions {
  deliveryId: number;
  target?: LiveTrackingTarget;
  enabled?: boolean;
}

const TOKEN_KEY = "@dropi_token";

type PositionSample = {
  stream: string;
  position: PilotPosition;
  eta: ETAInfo | null;
  liveUntil: number | null;
};

export function useLiveTracking({ deliveryId, target = "order", enabled = true }: UseLiveTrackingOptions) {
  const stream = `${target}:${deliveryId}`;
  const [sample, setSample] = useState<PositionSample | null>(null);
  const [geofenceAlert, setGeofenceAlert] = useState<GeofenceAlert | null>(null);
  const [connectedStream, setConnectedStream] = useState<string | null>(null);
  const [connectingStream, setConnectingStream] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ stream: string; message: string } | null>(null);
  const [deliveryCompleted, setDeliveryCompleted] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  const authFailedRef = useRef(false);
  const allowReconnectRef = useRef(true);
  const connectionGeneration = useRef(0);

  const markPositionStale = useCallback((key: string) => {
    setSample((current) => current?.stream === key && current.liveUntil !== null
      ? { ...current, liveUntil: null, eta: null }
      : current);
    setGeofenceAlert(null);
  }, []);

  const connect = useCallback(async () => {
    if (!enabled || !deliveryId || wsRef.current) return;

    allowReconnectRef.current = true;
    authFailedRef.current = false;
    const generation = connectionGeneration.current;
    setConnectingStream(stream);

    try {
      const token = await AsyncStorage.getItem(TOKEN_KEY);
      if (generation !== connectionGeneration.current || wsRef.current) return;
      if (!token) {
        authFailedRef.current = true;
        setConnectedStream(null);
        setConnectingStream(null);
        setSample(null);
        setFailure({ stream, message: "Authentication required for live tracking." });
        return;
      }

      const apiUrl = getRequiredApiBaseUrl("subscriber tracking websocket");
      const params = new URLSearchParams({
        target,
        deliveryId: String(deliveryId),
      });
      const wsUrl = `${apiUrl.replace(/^http/, "ws")}/ws/tracking?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      let authenticated = false;

      ws.onopen = () => {
        if (wsRef.current === ws) {
          ws.send(JSON.stringify({ type: "authenticate", mode: "subscriber", token }));
        }
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        try {
          const data = JSON.parse(event.data as string);

          if (data.type === "authenticated") {
            authenticated = true;
            setConnectedStream(stream);
            setConnectingStream(null);
            setDeliveryCompleted(false);
            setFailure(null);
            attemptRef.current = 0;
          } else if (data.type === "position") {
            const position: PilotPosition = data.data || data;
            if (position.deliveryId !== deliveryId || (position.target && position.target !== target)) return;
            const recordedAt = Date.parse(position.timestamp);
            if (!Number.isFinite(recordedAt)) return;
            // The synchronous subscription snapshot arrives before the authentication acknowledgement.
            const liveUntil = authenticated ? liveTrackingSampleDeadline(position.timestamp, Date.now()) : null;
            setSample((current) => {
              if (current?.stream === stream && recordedAt < Date.parse(current.position.timestamp)) return current;
              return { stream, position, liveUntil, eta: liveUntil === null ? null : data.eta ?? null };
            });
          } else if (data.type === "geofence_entered") {
            setGeofenceAlert({
              deliveryId: data.deliveryId,
              pilotId: data.pilotId,
              distanceM: data.distanceM,
              etaSeconds: data.etaSeconds,
              message: data.message,
              triggeredAt: new Date().toISOString(),
            });
          } else if (data.type === "pilot_disconnected") {
            markPositionStale(stream);
          } else if (data.type === "delivery_completed" || data.type === "delivery_complete") {
            allowReconnectRef.current = false;
            setSample(null);
            setGeofenceAlert(null);
            setDeliveryCompleted(true);
            ws.close();
          } else if (data.type === "error") {
            setFailure({ stream, message: data.message || "Live tracking error" });
            if (!authenticated || ["AUTH_REQUIRED", "AUTH_INVALID", "ACCOUNT_INACTIVE", "FORBIDDEN", "TARGET_NOT_FOUND"].includes(data.code)) {
              authFailedRef.current = true;
              allowReconnectRef.current = false;
              setSample(null);
              setGeofenceAlert(null);
            }
          }
        } catch {
          setFailure({ stream, message: "Invalid live tracking response." });
        }
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        setConnectedStream(null);
        setConnectingStream(null);
        markPositionStale(stream);
        wsRef.current = null;
        if (enabled && allowReconnectRef.current && !authFailedRef.current) {
          const delay = Math.min(1000 * Math.pow(2, attemptRef.current), 30000);
          attemptRef.current++;
          reconnectTimer.current = setTimeout(() => void connect(), delay);
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setFailure({ stream, message: "Connection error" });
        ws.close();
      };
    } catch (e: any) {
      if (generation !== connectionGeneration.current) return;
      setConnectingStream(null);
      setFailure({ stream, message: e.message || "Failed to connect" });
    }
  }, [deliveryId, enabled, markPositionStale, stream, target]);

  const disconnect = useCallback(() => {
    connectionGeneration.current++;
    allowReconnectRef.current = false;
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnectedStream(null);
    setConnectingStream(null);
    markPositionStale(stream);
  }, [markPositionStale, stream]);

  const retry = useCallback(() => {
    disconnect();
    attemptRef.current = 0;
    setFailure(null);
    void connect();
  }, [connect, disconnect]);

  useEffect(() => {
    if (enabled && deliveryId) {
      void connect();
    }
    return () => disconnect();
  }, [deliveryId, target, enabled, connect, disconnect]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && enabled && !wsRef.current) {
        void connect();
      } else if (state === "background") {
        disconnect();
      }
    });
    return () => sub.remove();
  }, [connect, disconnect, enabled]);

  const currentSample = enabled && sample?.stream === stream ? sample : null;
  const connected = enabled && connectedStream === stream;
  const connecting = enabled && connectingStream === stream;
  const hasLivePosition = connected && currentSample?.liveUntil != null;

  useEffect(() => {
    if (!currentSample || currentSample.liveUntil === null) return;
    const timer = setTimeout(() => {
      setSample((current) => current === currentSample ? { ...current, liveUntil: null, eta: null } : current);
      setGeofenceAlert(null);
    }, Math.max(0, currentSample.liveUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [currentSample]);

  return {
    position: currentSample?.position ?? null,
    eta: hasLivePosition ? currentSample.eta : null,
    geofenceAlert: hasLivePosition ? geofenceAlert : null,
    hasLivePosition,
    connected,
    connecting,
    error: enabled && failure?.stream === stream ? failure.message : null,
    deliveryCompleted,
    disconnect,
    retry,
  };
}
