import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("live-tracking server wiring", () => {
  it("requires an authenticate handshake and delegates ownership to the access contract", () => {
    const text = source("server/live-tracking.ts");
    expect(text).toContain('authMessage.type !== "authenticate"');
    expect(text).toContain("authorizeTrackingSession({");
    expect(text).toContain("target,");
    expect(text).toContain("resourceId: deliveryId");
    expect(text).toContain("mode: authMessage.mode");
  });

  it("does not trust pilotId or customerId from WebSocket query/message input", () => {
    const text = source("server/live-tracking.ts");
    expect(text).not.toContain('searchParams.get("pilotId")');
    expect(text).not.toContain("msg.customerId");
    expect(text).toContain("pilotId: authorization.pilotId");
    expect(text).toContain("authorization.notificationRecipientId");
  });

  it("namespaces equal numeric IDs by order vs b2b target", () => {
    const text = source("server/live-tracking.ts");
    expect(text).toContain('return `${target}:${deliveryId}`');
    expect(text).toContain('target query param must be \'order\' or \'b2b\'');
  });
});

describe("live-tracking client wiring", () => {
  it("distinguishes GPS startup, the first queued sample, and unexpected closure", () => {
    const hook = source("hooks/use-pilot-broadcasting.ts");
    const screen = source("app/pilot/broadcast.tsx");
    expect(screen).toContain('isStarting ? "STARTING" : isBroadcasting ? lastPosition ? "GPS ON" : "WAITING FOR GPS" : "OFF"');
    expect(screen).toContain("Updates queued");
    expect(screen).toContain("Last position queued");
    expect(screen).not.toContain('"LIVE"');
    expect(screen).not.toContain("Current Position");
    expect(hook).toMatch(/ws\.onclose = \(\) => \{\s*if \(currentSocket\(\)\) failAttempt\("Tracking connection closed/);
    expect(hook).toMatch(/wsRef\.current = null;\s*socket\?\.close\(\)/);
  });

  it("subscriber hook authenticates with the stored DROPi session token", () => {
    const text = source("hooks/use-live-tracking.ts");
    expect(text).toContain('AsyncStorage.getItem(TOKEN_KEY)');
    expect(text).toContain('type: "authenticate", mode: "subscriber", token');
    expect(text).toContain("target,");
  });

  it("pilot broadcasting authenticates without accepting a pilotId option", () => {
    const text = source("hooks/use-pilot-broadcasting.ts");
    expect(text).toContain("const { token, user } = useDropiAuth()");
    expect(text).toContain('type: "authenticate", mode: "pilot", token');
    expect(text).not.toContain("pilotId: number;");
    expect(text).not.toContain("customerId?: number;");
    expect(text).not.toContain("customerId }));");
  });

  it("cancels pending GPS startup and only sends updates from the current socket", () => {
    const hook = source("hooks/use-pilot-broadcasting.ts");
    const screen = source("app/pilot/broadcast.tsx");
    expect(hook).toMatch(/if \(attemptRef.current\) return;[\s\S]*?attemptRef.current = attempt/);
    expect(hook).toMatch(/requestForegroundPermissionsAsync\(\);\s*if \(attemptRef.current !== attempt\) return/);
    expect(hook).toMatch(/hasServicesEnabledAsync\(\);\s*if \(attemptRef.current !== attempt\) return/);
    expect(hook).toMatch(/const currentSocket = \(\) => attemptRef.current === attempt && wsRef.current === ws/);
    expect(hook).toMatch(/if \(!currentSocket\(\) \|\| ws.readyState !== WebSocket.OPEN\) return;[\s\S]*?ws.send/);
    expect(hook).toMatch(/if \(!currentSocket\(\)\) \{\s*subscriber.remove\(\);\s*return;/);
    expect(hook).toMatch(/const scope = useMemo\([\s\S]*?\[deliveryId, target, vehicleType, dropoffLat, dropoffLng, token, viewerId\]/);
    expect(hook).toMatch(/useFocusEffect\(useCallback\(\(\) => \(\) => \{\s*if \(attemptRef.current\?\.scope === scope\) stopBroadcasting\(\)/);
    expect(screen).toContain("onPress={canStopBroadcasting ? stopBroadcasting : startBroadcasting}");
  });

  it("releases a stalled broadcast start and removes a late location watch", () => {
    const hook = source("hooks/use-pilot-broadcasting.ts");
    const screen = source("app/pilot/broadcast.tsx");
    expect(hook).toContain("BROADCAST_START_TIMEOUT_MS = 15_000");
    expect(hook).toMatch(/attempt\.timeout = setTimeout\(\(\) => \{\s*if \(currentSocket\(\)\) failAttempt\("GPS startup timed out/);
    expect(hook).toMatch(/const failAttempt = \(error: string\) => \{\s*if \(attemptRef\.current !== attempt\) return;\s*stopBroadcasting\(\)/);
    expect(hook).toMatch(/const timeout = attemptRef\.current\?\.timeout;\s*if \(timeout != null\) clearTimeout\(timeout\);\s*attemptRef\.current = null/);
    expect(hook).toMatch(/if \(!currentSocket\(\)\) \{\s*subscriber\.remove\(\);\s*return;\s*\}\s*if \(attempt\.timeout != null\) clearTimeout\(attempt\.timeout\);\s*attempt\.timeout = null;\s*locationSubRef\.current = subscriber/);
    expect(screen).toMatch(/accessibilityLiveRegion="polite"[^>]*>\{error\}/);
  });

  it("clears the previous GPS sample on stop or disconnect and shows recovery guidance near Start", () => {
    const hook = source("hooks/use-pilot-broadcasting.ts");
    const screen = source("app/pilot/broadcast.tsx");
    expect(hook).toMatch(/const INITIAL_BROADCAST_STATE[\s\S]*?lastPosition: null,[\s\S]*?updateCount: 0/);
    expect(hook).toMatch(/socket\?\.close\(\);\s*setState\(INITIAL_BROADCAST_STATE\)/);
    expect(hook).toMatch(/stopBroadcasting\(\);\s*setState\(\(s\) => \(\{ \.\.\.s, error \}\)\)/);
    expect(screen).toMatch(/isBroadcasting && lastPosition && \([\s\S]*?Last position queued/);
    expect(screen).toMatch(/\{\/\* Main Control Button \*\/\}[\s\S]*?\{error && \([\s\S]*?accessibilityLiveRegion="polite"[^>]*>\{error\}[\s\S]*?\{\/\* Connection Status \*\/\}/);
  });

  it("pilot broadcast route has no fallback deliveryId=1 or pilotId route parameter", () => {
    const text = source("app/pilot/broadcast.tsx");
    expect(text).not.toContain('params.deliveryId || "1"');
    expect(text).not.toContain('params.pilotId || "1"');
    expect(text).not.toContain("pilotId, vehicleType");
  });

  it("live tracking does not invent drone identity or label stale telemetry as live", () => {
    const text = source("app/pilot/live-tracking.tsx");
    expect(text).toContain("Active Delivery Position");
    expect(text).toContain("Last Known Delivery Position");
    expect(text).toContain("not live telemetry");
    expect(text).toContain('position.vehicleType || "Unavailable"');
    expect(text).not.toContain("Pilot in Flight");
    expect(text).not.toContain('position.vehicleType || "Drone"');
  });

  it("delivery-partner dashboard no longer contains debug tracking IDs", () => {
    const text = source("components/c1-transactional-dashboards.tsx");
    expect(text).not.toContain("deliveryId: '1', pilotId: '1'");
    expect(text).not.toContain("params: { deliveryId: '1' }");
  });

  it("routes active C1 Marketplace pilots to real order broadcasting with the persisted vehicle type", () => {
    const text = source("components/c1-transactional-dashboards.tsx");
    expect(text).toContain('item.status === "in_execution" && item.vehicleType');
    expect(text).toContain('pathname: "/pilot/broadcast"');
    expect(text).toContain('deliveryId: String(item.id)');
    expect(text).toContain('target: "order"');
    expect(text).not.toContain('vehicleType || "auto"');
    expect(text).toContain("📡 Broadcast Position");
    const screen = source("app/pilot/broadcast.tsx");
    expect(screen).toContain("trpc.operations.myMarketplacePilotOrders.useQuery");
    expect(screen).toContain("Vehicle assignment unavailable");
    const server = source("server/live-tracking.ts");
    expect(server).toMatch(/authorization.target === "order"\s*\? authorization.marketplaceVehicleType/);
  });

  it("retries the Marketplace vehicle read before exposing GPS controls", () => {
    const screen = source("app/pilot/broadcast.tsx");
    const unavailable = screen.slice(screen.indexOf("if (!vehicleType ||"), screen.indexOf("{/* Main Control Button */}"));
    expect(screen).toMatch(/const activeOrder = marketplaceOrders\.isSuccess && !marketplaceOrders\.isPaused\s*\? marketplaceOrders\.data\.orders\.find/);
    expect(screen).toMatch(/order\.id === deliveryId && order\.status === "in_execution"/);
    expect(screen).toMatch(/const vehicleType = target === "order"\s*\? marketplaceVehicle\s*:\s*params\.vehicleType/);
    expect(unavailable).toMatch(/target === "order" && \([\s\S]*?disabled=\{checkingMarketplaceAssignment\}[\s\S]*?marketplaceOrders\.refetch\(\{ cancelRefetch: false \}\)[\s\S]*?Retry vehicle assignment/);
    expect(unavailable).not.toContain("startBroadcasting");
  });

  it("keeps Marketplace start behind a fresh assignment check without hiding Stop", () => {
    const screen = source("app/pilot/broadcast.tsx");
    expect(screen).toMatch(/refetchOnMount: "always"/);
    expect(screen).toMatch(/const checkingMarketplaceAssignment = target === "order" && \([\s\S]*?marketplaceOrders\.isFetching \|\|\s*\(!marketplaceOrders\.isFetchedAfterMount && !marketplaceOrders\.isError && !marketplaceOrders\.isPaused\)/);
    expect(screen).toMatch(/if \(!vehicleType \|\| \(checkingMarketplaceAssignment && !canStopBroadcasting\)\) \{[\s\S]*?Checking vehicle assignment/);
    expect(screen).toContain("onPress={canStopBroadcasting ? stopBroadcasting : startBroadcasting}");
  });

  it("routes Marketplace and B2B delivery completion through their proof forms", () => {
    const dashboard = source("components/c1-transactional-dashboards.tsx");
    const broadcaster = source("app/pilot/broadcast.tsx");
    expect(dashboard).toContain("Record proof & complete");
    expect(dashboard).toContain('pathname: "/pilot/complete-order"');
    expect(broadcaster).toContain('isBroadcasting && target === "b2b"');
    expect(broadcaster).toContain("Record delivery proof");
    expect(broadcaster).toMatch(/pathname: "\/pilot\/complete-mission", params: \{ deliveryId: String\(deliveryId\) \}/);
    expect(broadcaster).not.toContain("Delivery Completed!");
    expect(broadcaster).not.toContain("notifies the customer");
    expect(source("hooks/use-pilot-broadcasting.ts")).not.toMatch(/completion_confirmed|delivery_complete/);
  });

  it("mission inflight actions route using the real B2B mission identifier", () => {
    const text = source("app/mission/[id].tsx");
    expect(text).toContain("deliveryId: String(mission.orderId)");
    expect(text).toContain("target: 'b2b'");
  });
});
