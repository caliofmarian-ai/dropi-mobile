import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hasValidTrackingCoordinates, liveTrackingPositionTime, liveTrackingSampleDeadline } from "../shared/live-tracking-freshness";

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

  it("keeps live position streaming when the mission has no recorded destination", () => {
    const server = source("server/live-tracking.ts");
    const screen = source("app/pilot/live-tracking.tsx");
    expect(server).toContain("attachPilot(ws, authorization)");
    expect(server).not.toMatch(/dropoffLat|dropoffLng|calculateETA|geofence_entered/);
    expect(server).toMatch(/await recordTelemetrySample\([\s\S]*?broadcastToSubscribers\(delivery, \{ type: "position", data: position \}\)/);
    expect(screen).toMatch(/hasLivePosition && !eta && \([\s\S]*?Estimated arrival unavailable/);
  });

  it("namespaces equal numeric IDs by order vs b2b target", () => {
    const text = source("server/live-tracking.ts");
    expect(text).toContain('return `${target}:${deliveryId}`');
    expect(text).toContain('target query param must be \'order\' or \'b2b\'');
  });
});

describe("live-tracking client wiring", () => {
  it("identifies which kind of delivery the participant opened", () => {
    const screen = source("app/pilot/live-tracking.tsx");
    const validTargetView = screen.split("const status =")[1];
    expect(screen).toMatch(/if \(!hasTrackingTarget\) \{[\s\S]*?Tracking target not selected[\s\S]*?const status =/);
    expect(validTargetView).toMatch(/const deliveryLabel = target === "order" \? "Marketplace order" : "B2B mission";/);
    expect(validTargetView).toMatch(/accessibilityRole="header"[^>]*>Live Tracking<\/Text>[\s\S]*?\{deliveryLabel\} #\{deliveryId\}/);
    expect(validTargetView).not.toContain("Delivery #{deliveryId}");
  });
  it("loads scoped Marketplace and B2B stops separately from the live telemetry socket", () => {
    const screen = source("app/pilot/live-tracking.tsx");
    const merchantOrders = source("app/merchant/orders.tsx");
    expect(screen).toMatch(/canReadStops = isFocused && !loading && user\?\.channel === "C1" && !!token && !isDemo && !isPhantom && !accessUnavailable/);
    expect(screen).toContain('const showMarketplaceStops = target === "order" && canReadStops;');
    expect(screen).toContain('const showB2bStops = target === "b2b" && canReadStops && (user.dropiRole === "merchant" || user.dropiRole === "delivery_partner");');
    expect(screen).toMatch(/\{showMarketplaceStops && \(\s*<MarketplaceTrackingStops/);
    expect(screen).toMatch(/\{showB2bStops && \(\s*<B2bTrackingStops/);
    expect(screen).toMatch(/trpc\.operations\.myMarketplaceTrackingStops\.useQuery\(\s*\{ orderId, viewerId \}/);
    expect(screen).toMatch(/trpc\.operations\.myB2bTrackingStops\.useQuery\(\s*\{ deliveryId, viewerId \}/);
    expect(screen.match(/<DeliveryTrackingStops/g)).toHaveLength(2);
    expect(screen).toMatch(/recordedDeliveryMode === "drone" \? "Mode: Drone" : "Delivery mode unavailable"/);
    expect(screen).toMatch(/transportLabel=\{b2bDeliveryModeLabel\(query.data\?\.recordedDeliveryMode\)\}/);
    expect(screen).toMatch(/Recorded transport[\s\S]*?\{transportLabel\}/);
    const stops = screen.slice(screen.indexOf("function DeliveryTrackingStops("), screen.indexOf("function MarketplaceTrackingStops("));
    expect(stops).toMatch(/!isError && !isPaused && !checking && \([\s\S]*?onPress=\{refresh\}[\s\S]*?Refresh delivery stops/);
    expect(stops).toContain("onRetry={refresh}");
    expect(stops).toContain("const checking = isFetching || isPending || !isFetchedAfterMount;");
    expect(stops).toContain("void refetch({ cancelRefetch: false })");
    expect(stops).toMatch(/checking \? \([\s\S]*?Checking delivery stops…[\s\S]*?\) : data \?/);
    const [beforeRead, readAndEmptyState] = stops.split(") : data ? (");
    const [successfulRead, emptyState] = readAndEmptyState.split(") : (");
    for (const otherState of [beforeRead, emptyState]) {
      expect(otherState).not.toContain("Pickup, destination and fallback points unavailable");
      expect(otherState).not.toContain("Assigned vehicle");
      expect(otherState).not.toContain("Stops checked");
    }
    expect(successfulRead).toMatch(/Recorded pickup[\s\S]*?Recorded destination[\s\S]*?Recorded transport[\s\S]*?Map points[\s\S]*?Pickup, destination and fallback points unavailable/);
    expect(stops).toMatch(/const vehicleType = data\?\.recordedVehicleType;\s*const assignedVehicleLabel = vehicleType \? DELIVERY_MODE_INFO\[vehicleType\]\?\.label : null;/);
    expect(successfulRead).toMatch(/Assigned vehicle[\s\S]*?\{assignedVehicleLabel \?\? "Vehicle assignment unavailable"\}/);
    expect(successfulRead).toMatch(/dataUpdatedAt > 0 && \([\s\S]*?Stops checked \{new Date\(dataUpdatedAt\)\.toLocaleString\(\)\}/);
    expect(successfulRead).not.toMatch(/position\.|STATIONS|(?:latitude|longitude)/);
    expect(screen).toMatch(/useRefreshOnForeground\(true, refresh\)/);
    expect(screen).toMatch(/isError \|\| isPaused[\s\S]*?checking[\s\S]*?data\.pickup \?\? "Pickup not recorded"/);
    expect(screen).not.toContain("LiveTrackingMap");
    expect(merchantOrders).toMatch(/canReadOrders = user\?\.channel === "C1" && user\.dropiRole === "merchant" && !!token && !isDemo && !isPhantom/);
    expect(merchantOrders).toMatch(/!loading && canReadOrders[\s\S]*?<MerchantOrders key=\{user.id\} viewerId=\{user.id\}/);
    expect(merchantOrders).toMatch(/b2bDelivery\.list\.useQuery\(\s*\{ viewerId, status:/);
    expect(merchantOrders).toMatch(/isSuccess && !isPaused \? deliveriesQuery\.data : undefined/);
    expect(merchantOrders).toMatch(/isError \|\| isPaused[\s\S]*?Retry orders[\s\S]*?No Orders Yet/);
    expect(merchantOrders).toMatch(/isB2bDeliveryInProgress\(item\.status\)[\s\S]*?pathname: "\/pilot\/live-tracking",\s*params: \{ deliveryId: String\(item\.id\), target: "b2b" \}/);
  });

  it("jumps from authorized delivery stops to either tracking position state", () => {
    const screen = source("app/pilot/live-tracking.tsx");
    const stops = screen.slice(screen.indexOf("function DeliveryTrackingStops("), screen.indexOf("function MarketplaceTrackingStops("));
    expect(stops).toMatch(/accessibilityRole="button"[^>]*onPress=\{onGoToPosition\}[\s\S]*?Go to position/);
    expect(screen).toMatch(/positionTop\.current = event\.nativeEvent\.layout\.y/);
    expect(screen).toMatch(/trackingScroll\.current\?\.scrollTo\(\{ y: positionTop\.current, animated: true \}\)/);
    expect(screen).toMatch(/<ScrollView\s+ref=\{trackingScroll\}/);
    expect(screen).toMatch(/<MarketplaceTrackingStops[^>]*onGoToPosition=\{goToPosition\}/);
    expect(screen).toMatch(/<B2bTrackingStops[^>]*onGoToPosition=\{goToPosition\}/);
    expect(screen.match(/onLayout=\{recordPositionTop\}/g)).toHaveLength(2);
  });

  it("only offers a return to the stops when the authorized stops card is rendered", () => {
    const screen = source("app/pilot/live-tracking.tsx");
    const position = screen.slice(screen.indexOf("{position ? ("), screen.indexOf("</ScrollView>"));
    expect(position).toMatch(/onLayout=\{recordPositionTop\}[\s\S]*?onLayout=\{recordPositionTop\}[\s\S]*?\{\(showMarketplaceStops \|\| showB2bStops\) && \(/);
    expect(position).toMatch(/onPress=\{\(\) => trackingScroll\.current\?\.scrollTo\(\{ y: 0, animated: true \}\)\}[\s\S]*?Back to delivery stops/);
  });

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

  it("subscriber hook authenticates with the current DROPi session token", () => {
    const text = source("hooks/use-live-tracking.ts");
    expect(text).toContain("const { user, token, loading } = useDropiAuth()");
    expect(text).toContain("const token = sessionToken");
    expect(text).not.toContain("AsyncStorage");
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
    expect(hook).toMatch(/if \(attemptRef.current \|\| AppState.currentState === "background"\) return;[\s\S]*?attemptRef.current = attempt/);
    expect(hook).toMatch(/requestForegroundPermissionsAsync\(\);\s*if \(attemptRef.current !== attempt\) return/);
    expect(hook).toMatch(/hasServicesEnabledAsync\(\);\s*if \(attemptRef.current !== attempt\) return/);
    expect(hook).toMatch(/const currentSocket = \(\) => attemptRef.current === attempt && wsRef.current === ws/);
    expect(hook).toMatch(/if \(!currentSocket\(\) \|\| ws.readyState !== WebSocket.OPEN\) return;[\s\S]*?ws.send/);
    expect(hook).toMatch(/if \(!currentSocket\(\)\) \{\s*subscriber.remove\(\);\s*return;/);
    expect(hook).toMatch(/const scope = useMemo\([\s\S]*?\[deliveryId, target, vehicleType, dropoffLat, dropoffLng, token, viewerId\]/);
    expect(hook).toMatch(/useFocusEffect\(useCallback\(\(\) => \(\) => \{\s*if \(attemptRef.current\?\.scope === scope\) stopBroadcasting\(\)/);
    expect(screen).toMatch(/if \(canStopBroadcasting\) \{\s*stopBroadcasting\(\);\s*\} else if \(isFocused && !checkingAssignment && isCurrentSession\(token\)\) \{\s*void startBroadcasting\(\)/);
  });

  it("ends the location watch in the background without an automatic restart", () => {
    const hook = source("hooks/use-pilot-broadcasting.ts");
    expect(hook).toMatch(/AppState.addEventListener\("change", \(status\) => \{\s*if \(status === "background" && attemptRef.current\) stopBroadcasting\(\)/);
    expect(hook).toMatch(/"VEHICLE_ASSIGNMENT_UNAVAILABLE"\]\.includes\(data.code\)\) \{\s*failAttempt\(error\)/);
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

  it("queues only valid GPS coordinates and distinguishes missing pilot readings from measured zero", () => {
    const hook = source("hooks/use-pilot-broadcasting.ts");
    const screen = source("app/pilot/broadcast.tsx");
    expect(hook).toMatch(/if \(!Number\.isFinite\(latitude\) \|\| Math\.abs\(latitude\) > 90 \|\|\s*!Number\.isFinite\(longitude\) \|\| Math\.abs\(longitude\) > 180\) return;[\s\S]*?ws\.send/);
    expect(hook).toContain("speed >= 0 && speed <= 200 ? speed : null");
    expect(hook).toContain("heading >= 0 && heading <= 360 ? heading : null");
    expect(hook).toContain("altitude != null && Number.isFinite(altitude) ? altitude : undefined");
    expect(hook).toMatch(/ws\.send\(JSON\.stringify\(\{[\s\S]*?speed: position\.speed \?\? 0,[\s\S]*?heading: position\.heading \?\? 0,[\s\S]*?lastPosition: position/);
    expect(screen).toContain('lastPosition.speed === null ? "Unavailable"');
    expect(screen).toContain('lastPosition.heading === null ? "Unavailable"');
    expect(hook).toContain("speedMeasured: position.speed !== null");
    expect(hook).toContain("headingMeasured: position.heading !== null");
    const subscriber = source("app/pilot/live-tracking.tsx");
    expect(subscriber).toContain('position.speedMeasured === true ? formatSpeed(position.speed) : "Unavailable"');
    expect(subscriber).toMatch(/position\.headingMeasured === true \? [^\n]+ : "Unavailable"/);
    const mission = source("app/mission/[id].tsx");
    expect(mission).toMatch(/livePosition\.speedMeasured === true \? [^\n]+ : "Unavailable"/);
    expect(mission).toMatch(/livePosition\.headingMeasured === true \? [^\n]+ : "Unavailable"/);
    expect(screen).toMatch(/lastPosition\.altitude != null[^\n]+: "Unavailable"/);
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
    expect(text).toContain('hasLivePosition ? "live position details" : "last known position details"');
    expect(text).toMatch(/Position recorded at[\s\S]*?new Date\(position.timestamp\).toLocaleString\(\)/);
    expect(text).toMatch(/showDiagnostics \? `Hide \$\{positionDetails\}` : `Show \$\{positionDetails\}`/);
    expect(text).toContain('hasLivePosition ? "LIVE" : position ? "LAST KNOWN"');
    expect(text).toContain("Waiting for a new position update.");
    expect(text).toContain('position.vehicleType || "Unavailable"');
    const details = text.slice(text.indexOf("{showDiagnostics && ("));
    expect(details).toMatch(/Vehicle in position update[\s\S]*?\{position\.vehicleType \|\| "Unavailable"\}/);
    expect(text.slice(0, text.indexOf("{showDiagnostics && ("))).not.toContain("position.vehicleType");
    expect(text).toMatch(/Recorded transport[\s\S]*?\{transportLabel\}/);
    expect(text).not.toContain("Pilot in Flight");
    expect(text).not.toContain('position.vehicleType || "Drone"');
  });

  it("keeps recorded diagnostics legible and pairs each accessible reading with its value", () => {
    const screen = source("app/pilot/live-tracking.tsx");
    const details = screen.slice(screen.indexOf("{showDiagnostics && ("), screen.indexOf("Back to delivery stops</Text>"));
    expect(details).toContain('{ label: "Latitude", value: position.lat.toFixed(6) }');
    expect(details).toContain('{ label: "Longitude", value: position.lng.toFixed(6) }');
    expect(details).toContain('position.speedMeasured === true ? formatSpeed(position.speed) : "Unavailable"');
    expect(details).toContain('position.headingMeasured === true ? `${position.heading}° ${headingToCompass(position.heading)}` : "Unavailable"');
    expect(details).toContain('position.altitude != null ? `${position.altitude.toFixed(0)} m` : "Unavailable"');
    expect(details).toContain('accessible accessibilityLabel={`${label}: ${value}`}');
    expect(details).toContain("flex-row flex-wrap justify-between");
  });

  it("expires a live sample after 30 seconds and bounds server-clock skew", () => {
    const now = Date.parse("2026-11-30T05:00:00Z");
    const sampleAt = (offset: number) => new Date(now + offset).toISOString();
    expect(liveTrackingSampleDeadline(sampleAt(-29_999), now)).toBe(now + 1);
    expect(liveTrackingSampleDeadline(sampleAt(-30_000), now)).toBeNull();
    expect(liveTrackingSampleDeadline(sampleAt(5_000), now)).toBe(now + 30_000);
    expect(liveTrackingSampleDeadline(sampleAt(5_001), now)).toBeNull();
    expect(liveTrackingSampleDeadline("invalid sample time", now)).toBeNull();
  });

  it("keeps malformed position samples out of subscriber freshness and diagnostics", () => {
    for (const [lat, lng] of [[0, 0], [90, 180], [-90, -180]]) {
      expect(hasValidTrackingCoordinates(lat, lng)).toBe(true);
    }
    for (const [lat, lng] of [[null, 0], [0, undefined], ["0", 0], [0, "0"], [NaN, 0], [0, Infinity], [90.000001, 0], [0, -180.000001]]) {
      expect(hasValidTrackingCoordinates(lat, lng)).toBe(false);
    }

    const now = Date.parse("2026-12-18T18:00:00Z");
    expect(liveTrackingPositionTime(now, now)).toBeNull();
    expect(liveTrackingPositionTime(["2026-12-18T18:00:00Z"], now)).toBeNull();
    const hook = source("hooks/use-live-tracking.ts");
    expect(hook).toMatch(/if \(!hasValidTrackingCoordinates\(position\.lat, position\.lng\)\) return;\s*const now = Date\.now\(\);[\s\S]*?latestPosition\.current = \{ scope, recordedAt \}/);
  });

  it("ignores delayed and duplicate positions before changing interruption or freshness", () => {
    const now = Date.parse("2026-12-04T10:00:00Z");
    const previous = now - 1000;
    const timestamp = (at: number) => new Date(at).toISOString();
    expect(liveTrackingPositionTime(timestamp(previous - 1), now, previous)).toBeNull();
    expect(liveTrackingPositionTime(timestamp(previous), now, previous)).toBeNull();
    expect(liveTrackingPositionTime(timestamp(previous + 1), now, previous)).toBe(previous + 1);
    expect(liveTrackingPositionTime(timestamp(now + 5001), now, previous)).toBeNull();

    const hook = source("hooks/use-live-tracking.ts");
    const auth = hook.split('if (data.type === "authenticated")')[1].split('else if (data.type === "position")')[0];
    expect(auth).not.toContain("setPilotInterruptedScope");
    expect(hook).toMatch(/liveTrackingPositionTime\(position\.timestamp, now, previous\?\.scope === scope \? previous\.recordedAt : undefined\);\s*if \(recordedAt === null\) return;\s*latestPosition\.current = \{ scope, recordedAt \};[\s\S]*?if \(liveUntil !== null\) setPilotInterruptedScope\(null\);/);
  });

  it("opens the merchant's active Marketplace order in the existing authenticated tracker", () => {
    const screen = source("app/merchant-order/[id].tsx");
    expect(screen).toMatch(/canReadTimeline = canReadOrder && orderQuery\.isSuccess && !unavailable &&\s*user\?\.dropiRole === "merchant" && order\?\.merchantId === viewerId/);
    expect(screen).toMatch(/canOpenTracking = canReadTimeline && !loading && !!token && user\?\.channel === "C1"\s*&& !isDemo && !isPhantom && !checkingTransport && currentStatus === "in_execution"/);
    expect(screen).toMatch(/\{canOpenTracking && \([\s\S]*?accessibilityRole="button"[\s\S]*?pathname: "\/pilot\/live-tracking",\s*params: \{ deliveryId: String\(order\.id\), target: "order" \}[\s\S]*?Open live tracking/);
  });

  it("opens customer Marketplace tracking only for the current authorized order read", () => {
    const screen = source("app/order/[id].tsx");
    expect(screen).toMatch(/const canOpenTracking = !loading && !!token && user\?\.channel === "C1"\s*&& user\.dropiRole === "customer" && order\.customerId === viewerId && !isDemo && !isPhantom\s*&& orderQuery\.isSuccess && orderQuery\.isFetchedAfterMount && !checkingTransport\s*&& order\.status === "in_execution"/);
    expect(screen).toMatch(/\{canOpenTracking && \([\s\S]*?accessibilityRole="button"[\s\S]*?pathname: "\/pilot\/live-tracking",\s*params: \{ deliveryId: String\(order\.id\), target: "order" \}[\s\S]*?Open live tracking/);
  });

  it("opens tracking only for an explicit order or B2B delivery and keeps raw coordinates in details", () => {
    const screen = source("app/pilot/live-tracking.tsx");
    expect(screen).not.toContain("parseInt(");
    expect(screen).toContain('params.target === "b2b" || params.target === "order"');
    expect(screen).toContain("target !== undefined && Number.isSafeInteger(deliveryId) && deliveryId > 0");
    expect(screen).toContain("enabled: hasTrackingTarget");
    expect(screen).toMatch(/showDiagnostics && \([\s\S]*?position\.lat\.toFixed/);
    expect(screen).not.toContain("setTrail");
  });

  it("retries offline tracking by replacing the socket and rereading the authenticated session", () => {
    const screen = source("app/pilot/live-tracking.tsx");
    const hook = source("hooks/use-live-tracking.ts");
    const [headerControls, scrollContent] = screen.split("<ScrollView\n");
    expect(headerControls).toMatch(/!connected && !connecting && !accessUnavailable && \([\s\S]*?accessibilityRole="button"[\s\S]*?onPress=\{retry\}[\s\S]*?Retry tracking/);
    expect(scrollContent).not.toContain("onPress={retry}");
    expect(hook).toMatch(/const retry = useCallback\(\(\) => \{\s*disconnect\(\);[\s\S]*?void connect\(\);/);
    expect(hook).toMatch(/clearTimeout\(reconnectTimer.current\)/);
    expect(hook).toMatch(/const token = sessionToken;\s*if \(!token\)[\s\S]*?return;[\s\S]*?new WebSocket/);
    expect(hook).toContain("enabled && failure?.scope === scope");
  });

  it("bounds a stalled subscriber handshake and exposes manual recovery", () => {
    const hook = source("hooks/use-live-tracking.ts");
    const screen = source("app/pilot/live-tracking.tsx");
    expect(hook).toContain("TRACKING_HANDSHAKE_TIMEOUT_MS = 15_000");
    expect(hook).toMatch(/handshakeTimer\.current = setTimeout\(\(\) => \{\s*if \(wsRef\.current !== ws \|\| authenticated\) return;\s*allowReconnectRef\.current = false;[\s\S]*?connection timed out[\s\S]*?finishConnection\(\);\s*ws\.close\(\);\s*\}, TRACKING_HANDSHAKE_TIMEOUT_MS\)/);
    expect(hook).toMatch(/const finishConnection = \(\) => \{\s*if \(wsRef\.current !== ws\) return;\s*clearHandshakeTimer\(\);\s*wsRef\.current = null;\s*setConnectedScope\(null\);\s*setConnectingScope\(null\);\s*markPositionStale\(\);/);
    expect(hook).toMatch(/data\.type === "authenticated"\) \{\s*authenticated = true;\s*clearHandshakeTimer\(\);/);
    expect(hook).toMatch(/const disconnect = useCallback\(\(\) => \{\s*allowReconnectRef\.current = false;\s*clearHandshakeTimer\(\);/);
    expect(hook).toContain("ws.onclose = finishConnection;");
    expect(screen).toContain('error ?? "Tracking connection offline."');
    expect(screen).toMatch(/!connected && !connecting[\s\S]*?onPress=\{retry\}/);
  });

  it("only keeps a subscriber connection on the focused tracking screen", () => {
    const hook = source("hooks/use-live-tracking.ts");
    expect(hook).toContain("const isFocused = useIsFocused()");
    expect(hook).toMatch(/const connect = useCallback\(\(\) => \{\s*if \(!enabled \|\| !isFocused[\s\S]*?AppState\.currentState === "background"\) return;/);
    expect(hook).toMatch(/\[clearHandshakeTimer, deliveryId, enabled, isFocused,[^\]]+\]/);
    expect(hook).toMatch(/void connect\(\);\s*return \(\) => disconnect\(\);\s*\}, \[connect, disconnect, scope\]/);
    expect(hook).toMatch(/if \(!isFocused\) return;\s*const sub = AppState\.addEventListener\("change"/);
    expect(hook).toContain("enabled && connectedScope === scope && isFocused");
  });

  it("clears the previous tracking connection and hides its data on a session change", () => {
    const hook = source("hooks/use-live-tracking.ts");
    expect(hook).toMatch(/const \{ scope, sessionToken \} = useMemo\([\s\S]*?scope: Symbol\(stream\)[\s\S]*?\[stream, viewerId, token\]\)/);
    expect(hook).toContain("enabled && sessionToken && sample?.scope === scope");
    expect(hook).toContain("hasLivePosition && geofence?.scope === scope");
    expect(hook).toContain("enabled && connectedScope === scope");
    expect(hook).toContain("enabled && completedScope === scope");
    expect(hook).toContain("setSample((current) => current?.scope === scope ? current : null)");
    expect(hook).toMatch(/const socket = wsRef.current;\s*wsRef.current = null;\s*socket\?\.close/);
    expect(hook).toMatch(/return \(\) => disconnect\(\);\s*\}, \[connect, disconnect, scope\]/);
    expect(hook).toMatch(/if \(!authenticated \|\| accessUnavailable \|\| accessUnverified\) \{[\s\S]*?setSample\(null\);[\s\S]*?ws.close\(\)/);
  });

  it("distinguishes unavailable tracking access from a retryable connection failure", () => {
    const hook = source("hooks/use-live-tracking.ts");
    const screen = source("app/pilot/live-tracking.tsx");
    const mission = source("app/mission/[id].tsx");
    const accessCodes = hook.match(/const accessUnavailable = \[(.+?)\]\.includes\(data.code\)/)?.[1];
    expect(accessCodes).toBe('"AUTH_REQUIRED", "AUTH_INVALID", "ACCOUNT_INACTIVE", "FORBIDDEN", "TARGET_NOT_FOUND"');
    expect(hook).toContain("enabled && failure?.scope === scope && failure.accessUnavailable === true");
    expect(screen).toContain('accessUnverified || accessUnavailable ? "UNAVAILABLE" : "OFFLINE"');
    expect(screen).toMatch(/!connected && !connecting && !accessUnavailable && \([\s\S]*?onPress=\{retry\}/);
    expect(mission).toContain('liveTrackingAccessUnavailable ? "UNAVAILABLE" : "OFFLINE"');
    expect(mission).toMatch(/!liveConnecting && !liveTrackingAccessUnavailable && \([\s\S]*?onPress=\{retryLiveTracking\}/);
  });

  it("hides private tracking details until a failed session recheck is authenticated again", () => {
    const server = source("server/live-tracking.ts");
    const hook = source("hooks/use-live-tracking.ts");
    const screen = source("app/pilot/live-tracking.tsx");
    expect(server).toContain('closeWithPolicyError(ws, "SESSION_CHECK_UNAVAILABLE"');
    expect(hook).toMatch(/const accessUnverified = data.code === "SESSION_CHECK_UNAVAILABLE";\s*if \(accessUnverified\) setUnverifiedScope\(scope\);/);
    expect(hook).toMatch(/if \(!authenticated \|\| accessUnavailable \|\| accessUnverified\) \{\s*authFailedRef.current = true;\s*allowReconnectRef.current = false;[\s\S]*?setSample\(null\);\s*setGeofence\(null\);\s*finishConnection\(\);\s*ws.close\(\);/);
    expect(hook.match(/setUnverifiedScope\(null\)/g)).toHaveLength(1);
    expect(hook).toMatch(/if \(data.type === "authenticated"\) \{[^}]*setUnverifiedScope\(null\);/);
    expect(hook).toContain("enabled && unverifiedScope === scope");
    expect(hook).toContain("sample?.scope === scope && !accessUnverified");
    expect(screen).toContain("!accessUnavailable && !accessUnverified");
    expect(screen).toContain("Tracking access couldn’t be verified");
    expect(screen).toMatch(/!connected && !connecting && !accessUnavailable && \([\s\S]*?onPress=\{retry\}/);
  });

  it("uses a separate freshness signal for both order and B2B tracking", () => {
    const server = source("server/live-tracking.ts");
    const hook = source("hooks/use-live-tracking.ts");
    const mission = source("app/mission/[id].tsx");
    expect(server).toMatch(/subscriberStreamKey = attachSubscriber[\s\S]*?type: "authenticated"/);
    expect(hook).toContain("authenticated ? liveTrackingSampleDeadline(position.timestamp, now) : null");
    expect(hook).toMatch(/data\.type === "pilot_disconnected"\) \{[\s\S]*?markPositionStale\(\)/);
    expect(hook).toContain("sample?.scope === scope");
    expect(hook).toContain("position.deliveryId !== deliveryId");
    expect(hook).toContain("eta: hasLivePosition ? currentSample.eta : null");
    expect(mission).toContain('hasLivePosition ? "LIVE" : livePosition ? "LAST KNOWN"');
  });

  it("reports a pilot interruption only for its authenticated stream and clears it on a fresh broadcast", () => {
    const server = source("server/live-tracking.ts");
    const hook = source("hooks/use-live-tracking.ts");
    const screen = source("app/pilot/live-tracking.tsx");
    expect(server).toMatch(/pilotConnections\.delete\(ws\);[\s\S]*?if \(delivery && !hasPilotForStream\(pilot.streamKey\)\) \{[\s\S]*?broadcastToSubscribers\(delivery, \{\s*type: "pilot_disconnected"/);
    expect(hook).toMatch(/data\.type === "pilot_disconnected"\) \{\s*if \(!authenticated \|\| data\.deliveryId !== deliveryId \|\| data\.target !== target\) return;\s*setPilotInterruptedScope\(scope\);\s*markPositionStale\(\)/);
    expect(hook).toMatch(/const liveUntil = authenticated \? liveTrackingSampleDeadline[\s\S]*?if \(liveUntil !== null\) setPilotInterruptedScope\(null\)/);
    expect(hook).toContain("pilotInterrupted: connected && !hasLivePosition && pilotInterruptedScope === scope");
    expect(screen).toContain('pilotInterrupted ? "Pilot connection interrupted. Waiting for new telemetry."');
    expect(screen).toContain('connected ? waitingMessage ?? "Waiting for a new position update."');
  });

  it("allows mission supervision to recover tracking for a recorded target", () => {
    const mission = source("app/mission/[id].tsx");
    expect(mission).toContain("const hasLiveTrackingTarget = Number.isSafeInteger(liveDeliveryId) && liveDeliveryId > 0;");
    expect(mission).toContain("&& hasLiveTrackingTarget,");
    expect(mission).toContain("connecting: liveConnecting");
    expect(mission).toContain("retry: retryLiveTracking");
    expect(mission).toContain('else if (pilotInterrupted) telemetryNotice = "Pilot connection interrupted. Waiting for new telemetry.";');
    expect(mission).toMatch(/hasLiveTrackingTarget && !liveConnected && !liveConnecting && !liveTrackingAccessUnavailable && \([\s\S]*?onPress=\{retryLiveTracking\}[\s\S]*?Retry tracking/);
  });

  it("delivery-partner dashboard no longer contains debug tracking IDs", () => {
    const text = source("components/c1-transactional-dashboards.tsx");
    expect(text).not.toContain("deliveryId: '1', pilotId: '1'");
    expect(text).not.toContain("params: { deliveryId: '1' }");
  });

  it("routes active C1 Marketplace pilots to real order broadcasting with the persisted vehicle type", () => {
    const text = source("components/c1-transactional-dashboards.tsx");
    expect(text).toContain('item.status === "in_execution" && marketplaceVehicleAssignmentLabel(item)');
    expect(text).toContain('pathname: "/pilot/broadcast"');
    expect(text).toContain('deliveryId: String(item.id)');
    expect(text).toContain('target: "order"');
    expect(text).not.toContain('vehicleType || "auto"');
    expect(text).toContain("📡 Broadcast Position");
    const screen = source("app/pilot/broadcast.tsx");
    expect(screen).toContain("myMarketplacePilotOrders.useQuery({ viewerId }, {");
    expect(screen).toContain("enabled: canReadMarketplace");
    expect(screen).toContain("Vehicle assignment unavailable");
    const server = source("server/live-tracking.ts");
    expect(server).toMatch(/authorization.target === "order"\s*\? authorization.marketplaceVehicleType/);
  });

  it("retries the Marketplace vehicle read before exposing GPS controls", () => {
    const screen = source("app/pilot/broadcast.tsx");
    const unavailable = screen.slice(screen.indexOf("if (!signedIn || !vehicleType ||"), screen.indexOf("{/* Main Control Button */}"));
    expect(screen).toMatch(/const activeOrder = canReadMarketplace && marketplaceOrders\.isSuccess && !marketplaceOrders\.isPaused\s*\? marketplaceOrders\.data\.orders\.find/);
    expect(screen).toMatch(/order\.id === deliveryId && order\.status === "in_execution"/);
    expect(screen).toMatch(/const vehicleType = target === "order"\s*\? marketplaceVehicle\s*:\s*activeB2bMission\?\.vehicleType/);
    expect(screen).not.toContain("params.vehicleType");
    expect(unavailable).toMatch(/canReadAssignment && \([\s\S]*?disabled=\{checkingAssignment\}[\s\S]*?assignmentQuery\.refetch\(\{ cancelRefetch: false \}\)[\s\S]*?Retry vehicle assignment/);
    expect(unavailable).not.toContain("startBroadcasting");
  });

  it("keeps GPS start behind a fresh assignment check without hiding Stop", () => {
    const screen = source("app/pilot/broadcast.tsx");
    expect(screen).toMatch(/refetchOnMount: "always"/);
    expect(screen).toMatch(/const checkingAssignment = canReadAssignment && !assignmentQuery\.isPaused && \(\s*checkedAssignment !== assignmentScope \|\| assignmentQuery\.isFetching/);
    expect(screen).toMatch(/if \(!signedIn \|\| !vehicleType \|\| \(checkingAssignment && !canStopBroadcasting\)\) \{[\s\S]*?Checking vehicle assignment/);
    expect(screen).toMatch(/if \(canStopBroadcasting\) \{\s*stopBroadcasting\(\);\s*\} else if \(isFocused && !checkingAssignment && isCurrentSession\(token\)\) \{\s*void startBroadcasting\(\)/);
  });

  it("checks the assignment for the current focus and foreground visit before starting GPS", () => {
    const screen = source("app/pilot/broadcast.tsx");
    expect(screen).toMatch(/const assignmentScope = useMemo\(\(\) => \(\{\s*deliveryId, target, token, viewerId, foregroundReads/);
    expect(screen).toMatch(/useRefreshOnForeground\(canReadAssignment, refreshOnForeground\)/);
    expect(screen).toMatch(/setCheckedAssignment\(null\);\s*if \(!isFocused \|\| !canReadAssignment \|\| !isCurrentSession\(assignmentScope\.token\)\) return/);
    expect(screen).toMatch(/refetchAssignment\(\{ cancelRefetch: true \}\)\.then\(\(\) => \{\s*if \(active && isCurrentSession\(assignmentScope\.token\)\) setCheckedAssignment\(assignmentScope\);\s*\}\);\s*return \(\) => \{ active = false; \};/);
  });

  it("requires a fresh recorded in-progress B2B vehicle instead of taking one from navigation", () => {
    const screen = source("app/pilot/broadcast.tsx");
    const mission = source("app/mission/[id].tsx");
    expect(screen).toMatch(/canReadB2b = target === "b2b" && validDeliveryId && signedIn && user\?\.dropiRole === "delivery_partner"/);
    expect(screen).toMatch(/myPilotMissionById\.useQuery\(\{ id: deliveryId, viewerId \}, \{[\s\S]*?enabled: canReadB2b,[\s\S]*?refetchOnMount: "always"/);
    expect(screen).toMatch(/activeB2bMission = canReadB2b && b2bMission\.isSuccess && b2bMission\.isFetchedAfterMount &&\s*!b2bMission\.isPaused && b2bMission\.data\?\.id === deliveryId &&\s*isB2bDeliveryInProgress\(b2bMission\.data\.recordedDeliveryStatus\)/);
    expect(mission).toMatch(/pathname: '\/pilot\/broadcast', params: \{ deliveryId: String\(mission\.orderId\), target: 'b2b' \}/);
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
