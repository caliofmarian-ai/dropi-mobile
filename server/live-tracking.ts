/**
 * Live Tracking WebSocket Server
 *
 * Security contract:
 * - URL carries only the tracking namespace (`target`) and resource ID (`deliveryId`).
 * - The first client message MUST authenticate with the existing DROPi session token.
 * - Pilot identity is derived server-side from the authenticated session; `pilotId` is never trusted from the client.
 * - Subscriber access is checked against order/B2B ownership before a socket joins a tracking stream.
 * - `order:<id>` and `b2b:<id>` are distinct stream keys so equal numeric IDs cannot collide.
 */
import { WebSocketServer, WebSocket } from "ws";
import { URL } from "url";
import {
  authorizeTrackingSession,
  isB2bBroadcastCurrent,
  isTrackingSessionCurrent,
  isTrackingSubscriberCurrent,
  loadMarketplacePilotVehicle,
  TrackingAccessError,
  type TrackingAuthorization,
  type TrackingMode,
  type TrackingTarget,
} from "./live-tracking-access";
import { recordTelemetrySample } from "./operational-trace-service";
import { canPilotKeepBroadcasting } from "./pilot-operational-verification";
import { traceChannelForTarget } from "../shared/operational-trace-policy";

interface PositionUpdate {
  target: TrackingTarget;
  deliveryId: number;
  pilotId: number;
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  headingMeasured: boolean;
  speedMeasured: boolean;
  altitude?: number;
  vehicleType: string;
  timestamp: string;
}

interface TrackedDelivery {
  lastPosition: PositionUpdate | null;
  subscribers: Set<WebSocket>;
}

interface PilotConnection {
  pilotId: number;
  target: TrackingTarget;
  deliveryId: number;
  streamKey: string;
  notificationRecipientId: number | null;
}

type AuthenticateMessage = {
  type: "authenticate";
  token?: string;
  mode?: TrackingMode;
};

const activeDeliveries = new Map<string, TrackedDelivery>();
const pilotConnections = new Map<WebSocket, PilotConnection>();
const AUTH_TIMEOUT_MS = 10_000;
const HEARTBEAT_INTERVAL_MS = 30_000;

function streamKey(target: TrackingTarget, deliveryId: number): string {
  return `${target}:${deliveryId}`;
}

function parseTarget(value: string | null): TrackingTarget | null {
  return value === "order" || value === "b2b" ? value : null;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function closeWithPolicyError(ws: WebSocket, code: string, message: string): void {
  sendJson(ws, { type: "error", code, message });
  ws.close(1008, message.slice(0, 120));
}

function parseMessage(raw: WebSocket.RawData): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw.toString());
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function finiteNumber(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function isMeasuredReading(value: unknown, measured: unknown): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  // Older broadcasters also sent zero for missing values.
  return measured === true || (measured === undefined && value > 0);
}

function parsePositionMessage(
  msg: Record<string, unknown>,
  authorization: TrackingAuthorization,
): PositionUpdate | null {
  const { lat, lng } = msg;
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return null;
  }

  const speed = finiteNumber(msg.speed) ?? 0;
  const heading = finiteNumber(msg.heading) ?? 0;
  const altitudeValue = msg.altitude == null ? null : finiteNumber(msg.altitude);

  if (speed < 0 || speed > 200 || heading < 0 || heading > 360) {
    return null;
  }
  if (msg.altitude != null && altitudeValue == null) {
    return null;
  }

  // B2B records a transport category, but has no concrete asset assignment.
  const vehicleType = authorization.target === "order"
    ? authorization.marketplaceVehicleType
    : "unavailable";
  if (!vehicleType) return null;

  return {
    target: authorization.target,
    deliveryId: authorization.resourceId,
    pilotId: authorization.pilotId!,
    lat,
    lng,
    heading,
    speed,
    headingMeasured: isMeasuredReading(msg.heading, msg.headingMeasured),
    speedMeasured: isMeasuredReading(msg.speed, msg.speedMeasured),
    altitude: altitudeValue ?? undefined,
    vehicleType,
    timestamp: new Date().toISOString(),
  };
}

function getOrCreateDelivery(key: string): TrackedDelivery {
  let delivery = activeDeliveries.get(key);
  if (!delivery) {
    delivery = { lastPosition: null, subscribers: new Set() };
    activeDeliveries.set(key, delivery);
  }
  return delivery;
}

function hasPilotForStream(key: string): boolean {
  for (const info of pilotConnections.values()) {
    if (info.streamKey === key) return true;
  }
  return false;
}

function attachSubscriber(ws: WebSocket, authorization: TrackingAuthorization): string {
  const key = streamKey(authorization.target, authorization.resourceId);
  const delivery = getOrCreateDelivery(key);
  delivery.subscribers.add(ws);

  if (delivery.lastPosition) {
    sendJson(ws, { type: "position", data: delivery.lastPosition });
  } else {
    sendJson(ws, { type: "waiting", message: "Waiting for pilot position..." });
  }
  return key;
}

function attachPilot(ws: WebSocket, authorization: TrackingAuthorization): PilotConnection {
  const key = streamKey(authorization.target, authorization.resourceId);
  getOrCreateDelivery(key);

  const connection: PilotConnection = {
    pilotId: authorization.pilotId!,
    target: authorization.target,
    deliveryId: authorization.resourceId,
    streamKey: key,
    notificationRecipientId: authorization.notificationRecipientId,
  };
  pilotConnections.set(ws, connection);
  return connection;
}

function broadcastToSubscribers(delivery: TrackedDelivery, payload: unknown): void {
  for (const subscriber of delivery.subscribers) {
    sendJson(subscriber, payload);
  }
}

async function handlePilotMessage(
  ws: WebSocket,
  msg: Record<string, unknown>,
  authorization: TrackingAuthorization,
): Promise<void> {
  const key = streamKey(authorization.target, authorization.resourceId);
  const delivery = activeDeliveries.get(key);
  if (!delivery) {
    closeWithPolicyError(ws, "TRACKING_STATE_MISSING", "Tracking state is no longer active.");
    return;
  }

  if (msg.type === "delivery_complete") {
    // WebSocket telemetry is not authoritative completion. A proof-backed tRPC
    // transition must record the actual reception method before state completion.
    sendJson(ws, {
      type: "proof_required",
      target: authorization.target,
      deliveryId: authorization.resourceId,
      message: "Record proof of delivery before completing this mission.",
    });
    return;
  }

  if (msg.type !== "position") {
    sendJson(ws, { type: "error", code: "UNSUPPORTED_MESSAGE", message: "Unsupported pilot message type." });
    return;
  }

  const position = parsePositionMessage(msg, authorization);
  if (!position) {
    sendJson(ws, { type: "error", code: "INVALID_POSITION", message: "Position payload is invalid." });
    return;
  }

  await recordTelemetrySample({
    channel: traceChannelForTarget(authorization.target),
    targetType: authorization.target,
    targetId: authorization.resourceId,
    pilotUserId: authorization.pilotId!,
    latitude: position.lat,
    longitude: position.lng,
    speed: position.speed,
    heading: position.heading,
    altitude: position.altitude ?? null,
    vehicleType: position.vehicleType,
    recordedAt: new Date(position.timestamp),
  });

  // Persistence can finish after the broadcaster disconnects or a newer sample arrives.
  if (ws.readyState !== WebSocket.OPEN || activeDeliveries.get(key) !== delivery) return;
  if (delivery.lastPosition && position.timestamp <= delivery.lastPosition.timestamp) return;
  delivery.lastPosition = position;

  // #426 owns the recorded destination contract. Coordinates supplied by a
  // broadcaster are telemetry and cannot establish the mission's destination.
  broadcastToSubscribers(delivery, { type: "position", data: position });
}

/**
 * Initialize the authenticated tracking WebSocket handler.
 *
 * The returned server is `noServer`; the shared HTTP upgrade router mounts it at
 * `/ws/tracking` so it can coexist with notifications without upgrade collisions.
 */
export function initLiveTracking(): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const target = parseTarget(url.searchParams.get("target"));
    const deliveryId = Number.parseInt(url.searchParams.get("deliveryId") || "0", 10);

    if (!target) {
      closeWithPolicyError(ws, "TARGET_REQUIRED", "target query param must be 'order' or 'b2b'.");
      return;
    }
    if (!Number.isSafeInteger(deliveryId) || deliveryId <= 0) {
      closeWithPolicyError(ws, "DELIVERY_ID_REQUIRED", "A positive deliveryId query param is required.");
      return;
    }

    let authorization: TrackingAuthorization | null = null;
    let subscriberStreamKey: string | null = null;
    let authenticating = false;
    let checkingAccess = false;

    const authTimeout = setTimeout(() => {
      if (!authorization) {
        closeWithPolicyError(ws, "AUTH_TIMEOUT", "Live-tracking authentication timed out.");
      }
    }, AUTH_TIMEOUT_MS);

    const pingInterval = setInterval(async () => {
      if (ws.readyState !== WebSocket.OPEN) {
        clearInterval(pingInterval);
        return;
      }
      if (!authorization) return;
      if (checkingAccess) {
        closeWithPolicyError(ws, "SESSION_CHECK_UNAVAILABLE", "Live tracking could not recheck access. Retry tracking.");
        return;
      }

      checkingAccess = true;
      try {
        const current = await isTrackingSessionCurrent(authorization.session);
        if (ws.readyState !== WebSocket.OPEN) return;
        if (!current) {
          closeWithPolicyError(ws, "AUTH_INVALID", "Your live-tracking session has ended. Sign in again.");
          return;
        }
        if (authorization.mode === "subscriber") {
          const canKeepWatching = await isTrackingSubscriberCurrent(authorization);
          if (ws.readyState !== WebSocket.OPEN) return;
          if (!canKeepWatching) {
            closeWithPolicyError(ws, "FORBIDDEN", "This account no longer has access to view this delivery live.");
            return;
          }
        }
        if (authorization.target === "order" && authorization.pilotId !== null) {
          const [currentVehicle, eligible] = await Promise.all([
            loadMarketplacePilotVehicle(authorization.resourceId, authorization.pilotId).catch(() => null),
            canPilotKeepBroadcasting(authorization.pilotId),
          ]);
          if (ws.readyState !== WebSocket.OPEN) return;
          if (!eligible) {
            closeWithPolicyError(ws, "FORBIDDEN", "Live broadcasting requires an eligible delivery partner with current licence verification.");
            return;
          }
          if (!currentVehicle || currentVehicle !== authorization.marketplaceVehicleType) {
            closeWithPolicyError(
              ws,
              "VEHICLE_ASSIGNMENT_UNAVAILABLE",
              "The recorded vehicle assignment is no longer available for this broadcast. Refresh the mission before restarting.",
            );
            return;
          }
        }
        if (authorization.target === "b2b" && authorization.pilotId !== null) {
          const canBroadcast = await isB2bBroadcastCurrent(authorization.resourceId, authorization.pilotId);
          if (ws.readyState !== WebSocket.OPEN) return;
          if (!canBroadcast) {
            closeWithPolicyError(ws, "FORBIDDEN", "Live broadcasting requires an eligible delivery partner assigned to an in-progress delivery.");
            return;
          }
        }
        ws.ping();
      } catch {
        closeWithPolicyError(ws, "SESSION_CHECK_UNAVAILABLE", "Live tracking could not recheck access. Retry tracking.");
      } finally {
        checkingAccess = false;
      }
    }, HEARTBEAT_INTERVAL_MS);

    ws.on("message", async (raw) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const msg = parseMessage(raw);
      if (!msg) {
        sendJson(ws, { type: "error", code: "INVALID_JSON", message: "Invalid message format." });
        return;
      }

      if (!authorization) {
        if (authenticating) return;
        const authMessage = msg as AuthenticateMessage;
        if (authMessage.type !== "authenticate" || (authMessage.mode !== "pilot" && authMessage.mode !== "subscriber")) {
          closeWithPolicyError(ws, "AUTH_REQUIRED", "The first WebSocket message must authenticate the tracking session.");
          return;
        }

        authenticating = true;
        try {
          authorization = await authorizeTrackingSession({
            token: typeof authMessage.token === "string" ? authMessage.token : null,
            target,
            resourceId: deliveryId,
            mode: authMessage.mode,
          });
          clearTimeout(authTimeout);
          // Assignment lookup may finish after the authentication timeout or a disconnect.
          if (ws.readyState !== WebSocket.OPEN) return;

          if (authorization.mode === "subscriber") {
            subscriberStreamKey = attachSubscriber(ws, authorization);
          } else {
            attachPilot(ws, authorization);
          }

          sendJson(ws, {
            type: "authenticated",
            mode: authorization.mode,
            target: authorization.target,
            deliveryId: authorization.resourceId,
            pilotId: authorization.pilotId,
          });
        } catch (error) {
          const accessError = error instanceof TrackingAccessError
            ? error
            : new TrackingAccessError("AUTH_INVALID", "Live-tracking authorization failed.");
          closeWithPolicyError(ws, accessError.code, accessError.message);
        } finally {
          authenticating = false;
        }
        return;
      }

      if (authorization.mode !== "pilot") {
        sendJson(ws, { type: "error", code: "SUBSCRIBER_READ_ONLY", message: "Subscriber tracking sockets are read-only." });
        return;
      }

      try {
        await handlePilotMessage(ws, msg, authorization);
      } catch (error) {
        console.error("[ws] Operational trace persistence failed", error);
        closeWithPolicyError(ws, "TRACE_PERSISTENCE_FAILED", "Operational evidence could not be persisted.");
      }
    });

    ws.on("close", () => {
      clearTimeout(authTimeout);
      clearInterval(pingInterval);

      if (subscriberStreamKey) {
        const delivery = activeDeliveries.get(subscriberStreamKey);
        if (delivery) {
          delivery.subscribers.delete(ws);
          if (delivery.subscribers.size === 0 && !hasPilotForStream(subscriberStreamKey)) {
            activeDeliveries.delete(subscriberStreamKey);
          }
        }
      }

      const pilot = pilotConnections.get(ws);
      if (pilot) {
        pilotConnections.delete(ws);
        const delivery = activeDeliveries.get(pilot.streamKey);
        if (delivery && !hasPilotForStream(pilot.streamKey)) {
          // A new Marketplace viewer should wait for a current broadcaster.
          if (pilot.target === "order") delivery.lastPosition = null;
          broadcastToSubscribers(delivery, {
            type: "pilot_disconnected",
            target: pilot.target,
            deliveryId: pilot.deliveryId,
          });
          if (delivery.subscribers.size === 0) {
            activeDeliveries.delete(pilot.streamKey);
          }
        }
      }
    });
  });

  console.log("[ws] Authenticated live tracking handler initialized for /ws/tracking");
  return wss;
}

export function getTrackingStats() {
  return {
    activeDeliveries: activeDeliveries.size,
    totalSubscribers: Array.from(activeDeliveries.values()).reduce((sum, d) => sum + d.subscribers.size, 0),
    activePilots: pilotConnections.size,
  };
}
