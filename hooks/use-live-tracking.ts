/**
 * Live Tracking Hook
 *
 * Authenticates with the existing DROPi session before receiving a tracking stream.
 * `target` disambiguates marketplace orders from B2B deliveries.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { AppState } from "react-native";
import { getRequiredApiBaseUrl } from "@/constants/oauth";
import { useDropiAuth } from "@/lib/auth-context";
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

type TrackingScope = symbol;

type PositionSample = {
  scope: TrackingScope;
  position: PilotPosition;
  eta: ETAInfo | null;
  liveUntil: number | null;
};

export function useLiveTracking({ deliveryId, target = "order", enabled = true }: UseLiveTrackingOptions) {
  const { user, token, loading } = useDropiAuth();
  const viewerId = user?.id;
  const stream = `${target}:${deliveryId}`;
  // Identity changes when the target or current session changes, even for the same delivery.
  const { scope, sessionToken } = useMemo(() => ({
    scope: Symbol(stream),
    sessionToken: viewerId == null ? null : token,
  }), [stream, viewerId, token]);
  const [sample, setSample] = useState<PositionSample | null>(null);
  const [geofence, setGeofence] = useState<{ scope: TrackingScope; alert: GeofenceAlert } | null>(null);
  const [connectedScope, setConnectedScope] = useState<TrackingScope | null>(null);
  const [connectingScope, setConnectingScope] = useState<TrackingScope | null>(null);
  const [failure, setFailure] = useState<{ scope: TrackingScope; message: string } | null>(null);
  const [completedScope, setCompletedScope] = useState<TrackingScope | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  const authFailedRef = useRef(false);
  const allowReconnectRef = useRef(true);

  const markPositionStale = useCallback(() => {
    setSample((current) => current?.scope === scope && current.liveUntil !== null
      ? { ...current, liveUntil: null, eta: null }
      : current);
    setGeofence((current) => current?.scope === scope ? null : current);
  }, [scope]);

  const connect = useCallback(() => {
    if (!enabled || !deliveryId || loading || wsRef.current) return;

    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }

    const token = sessionToken;
    if (!token) {
      setFailure({ scope, message: "Authentication required for live tracking." });
      return;
    }

    allowReconnectRef.current = true;
    authFailedRef.current = false;
    setConnectingScope(scope);

    try {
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
            setConnectedScope(scope);
            setConnectingScope(null);
            setCompletedScope(null);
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
              if (current?.scope === scope && recordedAt < Date.parse(current.position.timestamp)) return current;
              return { scope, position, liveUntil, eta: liveUntil === null ? null : data.eta ?? null };
            });
          } else if (data.type === "geofence_entered") {
            setGeofence({
              scope,
              alert: {
                deliveryId: data.deliveryId,
                pilotId: data.pilotId,
                distanceM: data.distanceM,
                etaSeconds: data.etaSeconds,
                message: data.message,
                triggeredAt: new Date().toISOString(),
              },
            });
          } else if (data.type === "pilot_disconnected") {
            markPositionStale();
          } else if (data.type === "delivery_completed" || data.type === "delivery_complete") {
            allowReconnectRef.current = false;
            setSample(null);
            setGeofence(null);
            setCompletedScope(scope);
            ws.close();
          } else if (data.type === "error") {
            setFailure({ scope, message: data.message || "Live tracking error" });
            if (!authenticated || ["AUTH_REQUIRED", "AUTH_INVALID", "ACCOUNT_INACTIVE", "FORBIDDEN", "TARGET_NOT_FOUND"].includes(data.code)) {
              authFailedRef.current = true;
              allowReconnectRef.current = false;
              setConnectedScope(null);
              setConnectingScope(null);
              setSample(null);
              setGeofence(null);
              ws.close();
            }
          }
        } catch {
          setFailure({ scope, message: "Invalid live tracking response." });
        }
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        setConnectedScope(null);
        setConnectingScope(null);
        markPositionStale();
        wsRef.current = null;
        if (enabled && allowReconnectRef.current && !authFailedRef.current) {
          const delay = Math.min(1000 * Math.pow(2, attemptRef.current), 30000);
          attemptRef.current++;
          reconnectTimer.current = setTimeout(() => void connect(), delay);
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setFailure({ scope, message: "Connection error" });
        ws.close();
      };
    } catch (e: any) {
      setConnectingScope(null);
      setFailure({ scope, message: e.message || "Failed to connect" });
    }
  }, [deliveryId, enabled, loading, markPositionStale, scope, sessionToken, target]);

  const disconnect = useCallback(() => {
    allowReconnectRef.current = false;
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    const socket = wsRef.current;
    wsRef.current = null;
    socket?.close();
    setConnectedScope(null);
    setConnectingScope(null);
    markPositionStale();
  }, [markPositionStale]);

  const retry = useCallback(() => {
    disconnect();
    attemptRef.current = 0;
    setFailure(null);
    void connect();
  }, [connect, disconnect]);

  useEffect(() => {
    setSample((current) => current?.scope === scope ? current : null);
    void connect();
    return () => disconnect();
  }, [connect, disconnect, scope]);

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

  const currentSample = enabled && sessionToken && sample?.scope === scope ? sample : null;
  const connected = enabled && connectedScope === scope;
  const connecting = enabled && (loading || connectingScope === scope);
  const hasLivePosition = connected && currentSample?.liveUntil != null;

  useEffect(() => {
    if (!currentSample || currentSample.liveUntil === null) return;
    const timer = setTimeout(() => {
      setSample((current) => current === currentSample ? { ...current, liveUntil: null, eta: null } : current);
      setGeofence((current) => current?.scope === currentSample.scope ? null : current);
    }, Math.max(0, currentSample.liveUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [currentSample]);

  return {
    position: currentSample?.position ?? null,
    eta: hasLivePosition ? currentSample.eta : null,
    geofenceAlert: hasLivePosition && geofence?.scope === scope ? geofence.alert : null,
    hasLivePosition,
    connected,
    connecting,
    error: enabled && failure?.scope === scope ? failure.message : null,
    deliveryCompleted: enabled && completedScope === scope,
    disconnect,
    retry,
  };
}
