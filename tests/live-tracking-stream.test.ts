import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { getTrackingStats, initLiveTracking } from "../server/live-tracking";
import {
  authorizeTrackingSession,
  isB2bBroadcastCurrent,
  isTrackingSessionCurrent,
  isTrackingSubscriberCurrent,
  loadMarketplacePilotVehicle,
  type TrackingAuthorization,
} from "../server/live-tracking-access";
import { recordTelemetrySample } from "../server/operational-trace-service";
import { canPilotKeepBroadcasting } from "../server/pilot-operational-verification";

vi.mock("../server/live-tracking-access", () => ({
  authorizeTrackingSession: vi.fn(async (request: Parameters<typeof authorizeTrackingSession>[0]) => ({
    ...request,
    session: { id: 7, userId: 9, phantomAdminId: null },
    pilotId: request.mode === "pilot" ? 9 : null,
    marketplaceVehicleType: request.target === "order" && request.mode === "pilot" ? "van" : null,
  })),
  isB2bBroadcastCurrent: vi.fn(async () => true),
  isTrackingSessionCurrent: vi.fn(),
  isTrackingSubscriberCurrent: vi.fn(async () => true),
  loadMarketplacePilotVehicle: vi.fn(),
}));
vi.mock("../server/pilot-operational-verification", () => ({
  canPilotKeepBroadcasting: vi.fn(async () => true),
}));
vi.mock("../server/operational-trace-service", () => ({
  recordTelemetrySample: vi.fn(),
}));

class TrackingSocket extends EventEmitter {
  readyState: number = WebSocket.OPEN;
  messages: Array<{ type: string }> = [];

  send(message: string) {
    this.messages.push(JSON.parse(message));
  }

  ping = vi.fn();

  close() {
    if (this.readyState === WebSocket.CLOSED) return;
    this.readyState = WebSocket.CLOSED;
    this.emit("close");
  }

  async receive(message: Record<string, unknown>) {
    const [handleMessage] = this.listeners("message");
    await handleMessage(Buffer.from(JSON.stringify(message)));
  }
}

const sockets: TrackingSocket[] = [];

afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
  vi.mocked(recordTelemetrySample).mockReset();
  vi.mocked(canPilotKeepBroadcasting).mockReset().mockResolvedValue(true);
  vi.mocked(isB2bBroadcastCurrent).mockReset().mockResolvedValue(true);
  vi.mocked(isTrackingSessionCurrent).mockReset();
  vi.mocked(isTrackingSubscriberCurrent).mockReset().mockResolvedValue(true);
  vi.mocked(loadMarketplacePilotVehicle).mockReset();
  vi.useRealTimers();
});

it("keeps a pending sample out of replay and live updates after its broadcaster disconnects", async () => {
  const server = initLiveTracking();
  const connect = async (mode: "pilot" | "subscriber") => {
    const socket = new TrackingSocket();
    sockets.push(socket);
    server.emit("connection", socket, {
      url: "/ws/tracking?target=order&deliveryId=5",
      headers: { host: "localhost" },
    });
    await socket.receive({ type: "authenticate", mode, token: mode });
    return socket;
  };

  try {
    const pilot = await connect("pilot");
    type TelemetryReceipt = Awaited<ReturnType<typeof recordTelemetrySample>>;
    let finishPersistence!: (receipt: TelemetryReceipt) => void;
    const persistence = new Promise<TelemetryReceipt>((resolve) => {
      finishPersistence = resolve;
    });
    vi.mocked(recordTelemetrySample).mockReturnValueOnce(persistence);
    const pending = pilot.receive({ type: "position", lat: 1, lng: 1, vehicleType: "drone" });
    expect(recordTelemetrySample).toHaveBeenCalledOnce();
    expect(recordTelemetrySample).toHaveBeenCalledWith(expect.objectContaining({ vehicleType: "van" }));
    const subscriber = await connect("subscriber");
    expect(subscriber.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated"]);

    pilot.close();
    expect(subscriber.messages.at(-1)?.type).toBe("pilot_disconnected");
    finishPersistence({ recordedAt: new Date(), evidenceHash: "test-receipt" });
    await pending;
    expect(subscriber.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated", "pilot_disconnected"]);

    const replacement = await connect("pilot");
    await replacement.receive({ type: "position", lat: 2, lng: 2, vehicleType: "drone" });
    expect(subscriber.messages.at(-1)).toMatchObject({ type: "position", data: { lat: 2, lng: 2, vehicleType: "van" } });
  } finally {
    server.close();
  }
});

it.each(["order", "b2b"] as const)("waits for a fresh %s sample after the last broadcaster disconnects", async (target) => {
  const server = initLiveTracking();
  const connect = async (mode: "pilot" | "subscriber") => {
    const socket = new TrackingSocket();
    sockets.push(socket);
    server.emit("connection", socket, {
      url: `/ws/tracking?target=${target}&deliveryId=5`,
      headers: { host: "localhost" },
    });
    await socket.receive({ type: "authenticate", mode, token: mode });
    return socket;
  };

  try {
    const pilot = await connect("pilot");
    await pilot.receive({ type: "position", lat: 1, lng: 2 });
    const connectedViewer = await connect("subscriber");
    expect(connectedViewer.messages[0]).toMatchObject({ type: "position", data: { lat: 1, lng: 2 } });

    pilot.close();
    expect(connectedViewer.messages.at(-1)).toMatchObject({ type: "pilot_disconnected", target, deliveryId: 5 });
    const reopenedViewer = await connect("subscriber");
    expect(reopenedViewer.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated"]);
    const returningPilot = await connect("pilot");
    expect(reopenedViewer.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated"]);

    await returningPilot.receive({ type: "position", lat: 2, lng: 3 });
    for (const viewer of [connectedViewer, reopenedViewer]) {
      expect(viewer.messages.at(-1)).toMatchObject({ type: "position", data: { lat: 2, lng: 3 } });
    }
  } finally {
    server.close();
  }
});

it.each(["order", "b2b"] as const)("keeps %s tracking waiting until both coordinates are measured", async (target) => {
  const server = initLiveTracking();
  const connect = async (mode: "pilot" | "subscriber") => {
    const socket = new TrackingSocket();
    sockets.push(socket);
    server.emit("connection", socket, {
      url: `/ws/tracking?target=${target}&deliveryId=5`,
      headers: { host: "localhost" },
    });
    await socket.receive({ type: "authenticate", mode, token: mode });
    return socket;
  };

  try {
    const viewer = await connect("subscriber");
    const pilot = await connect("pilot");
    for (const coordinates of [{ lat: null, lng: 1 }, { lat: 1, lng: null }, { lat: 1, lng: "" }, { lat: 1 }]) {
      await pilot.receive({ type: "position", ...coordinates });
      expect(pilot.messages.at(-1)).toMatchObject({ type: "error", code: "INVALID_POSITION" });
    }
    expect(recordTelemetrySample).not.toHaveBeenCalled();
    expect(viewer.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated"]);
    const reconnectingViewer = await connect("subscriber");
    expect(reconnectingViewer.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated"]);

    await pilot.receive({ type: "position", lat: 0, lng: 0 });
    expect(recordTelemetrySample).toHaveBeenCalledOnce();
    expect(recordTelemetrySample).toHaveBeenCalledWith(expect.objectContaining({ latitude: 0, longitude: 0 }));
    expect(viewer.messages.at(-1)).toMatchObject({ type: "position", data: { lat: 0, lng: 0 } });
  } finally {
    server.close();
  }
});

it.each([
  { payload: {}, speed: 0, heading: 0, speedMeasured: false, headingMeasured: false },
  { payload: { speed: 0, heading: 0 }, speed: 0, heading: 0, speedMeasured: false, headingMeasured: false },
  { payload: { speed: 0, heading: 0, speedMeasured: true, headingMeasured: true }, speed: 0, heading: 0, speedMeasured: true, headingMeasured: true },
  { payload: { speed: 12, heading: 90 }, speed: 12, heading: 90, speedMeasured: true, headingMeasured: true },
  { payload: { speed: 12, heading: "90", speedMeasured: false, headingMeasured: true }, speed: 12, heading: 90, speedMeasured: false, headingMeasured: false },
])("preserves measurement availability in live and replayed samples for $payload", async ({ payload, ...measurements }) => {
  const server = initLiveTracking();
  const connect = async (mode: "pilot" | "subscriber") => {
    const socket = new TrackingSocket();
    sockets.push(socket);
    server.emit("connection", socket, {
      url: "/ws/tracking?target=order&deliveryId=5",
      headers: { host: "localhost" },
    });
    await socket.receive({ type: "authenticate", mode, token: mode });
    return socket;
  };

  try {
    const subscriber = await connect("subscriber");
    const pilot = await connect("pilot");
    await pilot.receive({ type: "position", lat: 1, lng: 2, ...payload });

    const sample = { type: "position", data: measurements };
    expect(subscriber.messages.at(-1)).toMatchObject(sample);
    const replay = await connect("subscriber");
    expect(replay.messages.find(({ type }) => type === "position")).toMatchObject(sample);
    expect(recordTelemetrySample).toHaveBeenCalledWith(expect.objectContaining({
      speed: measurements.speed,
      heading: measurements.heading,
    }));
  } finally {
    server.close();
  }
});

it("does not register a broadcaster after its assignment lookup finishes on a closed socket", async () => {
  const server = initLiveTracking();
  const socket = new TrackingSocket();
  sockets.push(socket);
  server.emit("connection", socket, { url: "/ws/tracking?target=order&deliveryId=7", headers: { host: "localhost" } });
  let finishAuthorization!: (authorization: TrackingAuthorization) => void;
  vi.mocked(authorizeTrackingSession).mockReturnValueOnce(new Promise((resolve) => {
    finishAuthorization = resolve;
  }));

  try {
    const pending = socket.receive({ type: "authenticate", mode: "pilot", token: "pilot" });
    socket.close();
    finishAuthorization({
      session: { id: 7, userId: 9, phantomAdminId: null },
      user: {} as TrackingAuthorization["user"], target: "order", resourceId: 7, mode: "pilot",
      pilotId: 9, notificationRecipientId: null, marketplaceVehicleType: "van",
    });
    await pending;
    expect(getTrackingStats()).toEqual({ activeDeliveries: 0, totalSubscribers: 0, activePilots: 0 });
  } finally {
    server.close();
  }
});

it.each([{}, { vehicleType: "auto" }, { vehicleType: "drone" }, { vehicleType: "terrestrial" }])(
  "keeps the B2B vehicle unavailable in persisted, live and replayed samples for %j",
  async (vehiclePayload) => {
    const server = initLiveTracking();
    const connect = async (mode: "pilot" | "subscriber") => {
      const socket = new TrackingSocket();
      sockets.push(socket);
      server.emit("connection", socket, {
        url: "/ws/tracking?target=b2b&deliveryId=5",
        headers: { host: "localhost" },
      });
      await socket.receive({ type: "authenticate", mode, token: mode });
      return socket;
    };

    try {
      const subscriber = await connect("subscriber");
      const pilot = await connect("pilot");
      await pilot.receive({ type: "position", lat: 1, lng: 2, ...vehiclePayload });

      expect(recordTelemetrySample).toHaveBeenCalledOnce();
      expect(recordTelemetrySample).toHaveBeenCalledWith(expect.objectContaining({
        targetType: "b2b", latitude: 1, longitude: 2, vehicleType: "unavailable",
      }));
      const position = {
        type: "position",
        data: { target: "b2b", deliveryId: 5, lat: 1, lng: 2, vehicleType: "unavailable" },
      };
      expect(subscriber.messages.at(-1)).toMatchObject(position);
      const reconnectingSubscriber = await connect("subscriber");
      expect(reconnectingSubscriber.messages).toContainEqual(expect.objectContaining({
        ...position, data: expect.objectContaining(position.data),
      }));
    } finally {
      server.close();
    }
  },
);


it.each([
  ["pilot", "order"], ["subscriber", "order"], ["pilot", "b2b"],
] as const)("closes an active %s on %s when its login ends", async (mode, target) => {
  vi.useFakeTimers();
  vi.mocked(loadMarketplacePilotVehicle).mockResolvedValue("van");
  vi.mocked(isTrackingSessionCurrent).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const server = initLiveTracking();
  const socket = new TrackingSocket();
  sockets.push(socket);
  server.emit("connection", socket, { url: `/ws/tracking?target=${target}&deliveryId=7`, headers: { host: "localhost" } });

  try {
    await socket.receive({ type: "authenticate", mode, token: mode });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isTrackingSessionCurrent).toHaveBeenCalledWith({ id: 7, userId: 9, phantomAdminId: null });
    expect(socket.ping).toHaveBeenCalledOnce();
    if (mode === "pilot" && target === "order") {
      expect(loadMarketplacePilotVehicle).toHaveBeenCalledWith(7, 9);
    } else {
      expect(loadMarketplacePilotVehicle).not.toHaveBeenCalled();
    }
    expect(socket.readyState).toBe(WebSocket.OPEN);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(socket.messages.at(-1)).toMatchObject({ type: "error", code: "AUTH_INVALID" });
    expect(socket.readyState).toBe(WebSocket.CLOSED);
    expect(getTrackingStats()).toEqual({ activeDeliveries: 0, totalSubscribers: 0, activePilots: 0 });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(isTrackingSessionCurrent).toHaveBeenCalledTimes(2);
    expect(isTrackingSubscriberCurrent).toHaveBeenCalledTimes(mode === "subscriber" ? 1 : 0);
  } finally {
    server.close();
  }
});

it.each([null, "drone", "ineligible", new Error("Assignment lookup failed")] as const)(
  "stops a Marketplace broadcast when its current eligibility or vehicle cannot be confirmed (%s)",
  async (vehicle) => {
    vi.useFakeTimers();
    vi.mocked(isTrackingSessionCurrent).mockResolvedValue(true);
    if (vehicle instanceof Error) {
      vi.mocked(loadMarketplacePilotVehicle).mockRejectedValueOnce(vehicle);
    } else if (vehicle === "ineligible") {
      vi.mocked(canPilotKeepBroadcasting).mockResolvedValueOnce(false);
      vi.mocked(loadMarketplacePilotVehicle).mockResolvedValueOnce("van");
    } else {
      vi.mocked(loadMarketplacePilotVehicle).mockResolvedValueOnce(vehicle);
    }
    const server = initLiveTracking();
    const connect = async (mode: "pilot" | "subscriber") => {
      const socket = new TrackingSocket();
      sockets.push(socket);
      server.emit("connection", socket, { url: "/ws/tracking?target=order&deliveryId=7", headers: { host: "localhost" } });
      await socket.receive({ type: "authenticate", mode, token: mode });
      return socket;
    };

    try {
      const pilot = await connect("pilot");
      const viewer = await connect("subscriber");
      await pilot.receive({ type: "position", lat: 1, lng: 1 });
      expect(viewer.messages.at(-1)).toMatchObject({ type: "position", data: { vehicleType: "van" } });

      await vi.advanceTimersByTimeAsync(30_000);
      expect(loadMarketplacePilotVehicle).toHaveBeenCalledOnce();
      expect(loadMarketplacePilotVehicle).toHaveBeenCalledWith(7, 9);
      expect(pilot.messages.at(-1)).toMatchObject({
        type: "error", code: vehicle === "ineligible" ? "FORBIDDEN" : "VEHICLE_ASSIGNMENT_UNAVAILABLE",
      });
      expect(pilot.readyState).toBe(WebSocket.CLOSED);
      expect(viewer.messages.at(-1)).toMatchObject({ type: "pilot_disconnected", target: "order", deliveryId: 7 });

      await pilot.receive({ type: "position", lat: 2, lng: 2 });
      expect(recordTelemetrySample).toHaveBeenCalledOnce();
      const newViewer = await connect("subscriber");
      expect(newViewer.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated"]);
    } finally {
      server.close();
    }
  },
);

it.each([false, new Error("Assignment lookup failed")])(
  "stops a B2B broadcast when its current eligibility cannot be confirmed (%s)",
  async (assignment) => {
    vi.useFakeTimers();
    vi.mocked(isTrackingSessionCurrent).mockResolvedValue(true);
    const assignmentCheck = vi.mocked(isB2bBroadcastCurrent);
    assignmentCheck.mockResolvedValueOnce(true);
    if (assignment instanceof Error) {
      assignmentCheck.mockRejectedValueOnce(assignment);
    } else {
      assignmentCheck.mockResolvedValueOnce(assignment);
    }

    const server = initLiveTracking();
    const connect = async (mode: "pilot" | "subscriber") => {
      const socket = new TrackingSocket();
      sockets.push(socket);
      server.emit("connection", socket, { url: "/ws/tracking?target=b2b&deliveryId=7", headers: { host: "localhost" } });
      await socket.receive({ type: "authenticate", mode, token: mode });
      return socket;
    };

    try {
      const pilot = await connect("pilot");
      const viewer = await connect("subscriber");
      await vi.advanceTimersByTimeAsync(30_000);
      expect(pilot.ping).toHaveBeenCalledOnce();
      await pilot.receive({ type: "position", lat: 1, lng: 1 });
      expect(viewer.messages.at(-1)).toMatchObject({ type: "position" });

      await vi.advanceTimersByTimeAsync(30_000);
      expect(assignmentCheck.mock.calls).toEqual([[7, 9], [7, 9]]);
      expect(pilot.messages.at(-1)).toMatchObject({
        type: "error", code: assignment instanceof Error ? "SESSION_CHECK_UNAVAILABLE" : "FORBIDDEN",
        message: assignment instanceof Error
          ? "Live tracking could not recheck access. Retry tracking."
          : "Live broadcasting requires an eligible delivery partner assigned to an in-progress delivery.",
      });
      expect(pilot.readyState).toBe(WebSocket.CLOSED);
      expect(viewer.messages.at(-1)).toMatchObject({ type: "pilot_disconnected", target: "b2b", deliveryId: 7 });

      await pilot.receive({ type: "position", lat: 2, lng: 2 });
      expect(recordTelemetrySample).toHaveBeenCalledOnce();
    } finally {
      server.close();
    }
  },
);

it.each(["order", "b2b"] as const)("removes a viewer from %s tracking when access changes", async (target) => {
  vi.useFakeTimers();
  vi.mocked(isTrackingSessionCurrent).mockResolvedValue(true);
  vi.mocked(isTrackingSubscriberCurrent).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const server = initLiveTracking();
  const socket = new TrackingSocket();
  sockets.push(socket);
  server.emit("connection", socket, { url: `/ws/tracking?target=${target}&deliveryId=7`, headers: { host: "localhost" } });

  try {
    await socket.receive({ type: "authenticate", mode: "subscriber", token: "viewer" });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isTrackingSubscriberCurrent).toHaveBeenCalledWith(expect.objectContaining({
      target, resourceId: 7, session: { id: 7, userId: 9, phantomAdminId: null },
    }));
    expect(socket.ping).toHaveBeenCalledOnce();
    expect(socket.readyState).toBe(WebSocket.OPEN);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(socket.messages.at(-1)).toMatchObject({ type: "error", code: "FORBIDDEN" });
    expect(socket.readyState).toBe(WebSocket.CLOSED);
    expect(getTrackingStats()).toEqual({ activeDeliveries: 0, totalSubscribers: 0, activePilots: 0 });
  } finally {
    server.close();
  }
});
