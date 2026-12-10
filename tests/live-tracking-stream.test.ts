import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { initLiveTracking } from "../server/live-tracking";
import type { authorizeTrackingSession } from "../server/live-tracking-access";
import { recordTelemetrySample } from "../server/operational-trace-service";

vi.mock("../server/live-tracking-access", () => ({
  authorizeTrackingSession: vi.fn(async (request: Parameters<typeof authorizeTrackingSession>[0]) => ({
    ...request,
    pilotId: request.mode === "pilot" ? 9 : null,
  })),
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
    const pending = pilot.receive({ type: "position", lat: 1, lng: 1, vehicleType: "van" });
    expect(recordTelemetrySample).toHaveBeenCalledOnce();
    const subscriber = await connect("subscriber");
    expect(subscriber.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated"]);

    pilot.close();
    expect(subscriber.messages.at(-1)?.type).toBe("pilot_disconnected");
    finishPersistence({ recordedAt: new Date(), evidenceHash: "test-receipt" });
    await pending;
    expect(subscriber.messages.map(({ type }) => type)).toEqual(["waiting", "authenticated", "pilot_disconnected"]);

    const replacement = await connect("pilot");
    await replacement.receive({ type: "position", lat: 2, lng: 2, vehicleType: "van" });
    expect(subscriber.messages.at(-1)).toMatchObject({ type: "position", data: { lat: 2, lng: 2 } });
  } finally {
    server.close();
  }
});
