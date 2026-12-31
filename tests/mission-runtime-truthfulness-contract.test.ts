import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatMarketplaceMissionMeasurements, formatMarketplaceOrderStops, formatRecordedPackageWeight, marketplaceVehicleAssignmentLabel } from "../lib/marketplace-data";

const missionSource = () => readFileSync("app/mission/[id].tsx", "utf8");

test("Active shows independent read errors and requires both feeds to confirm an empty list", () => {
  const active = readFileSync("app/(tabs)/active.tsx", "utf8");

  for (const procedure of ["myMarketplacePilotOrders", "myPilotMissions"]) {
    assert.ok(active.includes(`${procedure}.useQuery(
    { viewerId }, ASSIGNED_DELIVERIES_READ_OPTIONS,`));
  }
  assert.match(active, /if \(!isFocused\) return null;[\s\S]*?if \(loading \|\| !token \|\| viewerId == null\)[\s\S]*?<AssignedDeliveries key=\{viewerId\} viewerId=\{viewerId\}/);
  assert.match(active, /gcTime: 0,[\s\S]*?refetchOnMount: "always"/);
  assert.match(active, /refetchMarketplace\(\{ cancelRefetch: false \}\);[\s\S]*?refetchB2b\(\{ cancelRefetch: false \}\);[\s\S]*?useRefreshOnForeground\(true, refresh\)/);
  assert.match(active, /marketplaceUnavailable = marketplaceQuery\.isError \|\| marketplaceQuery\.isPaused/);
  assert.match(active, /b2bUnavailable = b2bQuery\.isError \|\| b2bQuery\.isPaused/);
  assert.match(active, /hasMarketplaceResult = marketplaceQuery\.isSuccess && !marketplaceUnavailable && !marketplaceQuery\.isFetching/);
  assert.match(active, /hasB2bResult = b2bQuery\.isSuccess && !b2bUnavailable && !b2bQuery\.isFetching/);
  assert.match(active, /marketplaceDeliveries = hasMarketplaceResult \? marketplaceQuery\.data\.orders : \[\]/);
  assert.match(active, /b2bMissions = hasB2bResult\s*\? b2bQuery\.data\.missions\.filter[\s\S]*?: \[\]/);
  assert.match(active, /hasCompleteResult = hasMarketplaceResult && hasB2bResult/);
  assert.match(active, /hasCompleteResult && assignedCount === 0[\s\S]*?No Active Delivery/);
  assert.match(active, /label="Marketplace deliveries"[\s\S]*?onRetry=\{\(\) => void marketplaceQuery\.refetch/);
  assert.match(active, /label="B2B missions"[\s\S]*?onRetry=\{\(\) => void b2bQuery\.refetch/);
});

test("mission supervision cannot present demo telemetry as LIVE operational state", () => {
  const mission = missionSource();

  assert.match(mission, /useLiveTracking\(\{/);
  assert.match(mission, /target: "b2b"/);
  assert.match(mission, /Waiting for live telemetry/);
  assert.match(mission, /DROPi will not substitute simulated telemetry/);

  assert.doesNotMatch(mission, /createDemoRoute/);
  assert.doesNotMatch(mission, /<DeliveryMap/);
  assert.doesNotMatch(mission, /Battery: 74%/);
  assert.doesNotMatch(mission, /Alt: 85m/);
  assert.doesNotMatch(mission, /Speed: 65 km\/h/);
  assert.doesNotMatch(mission, /mission\.estimatedTime \* 0\.6/);
  assert.doesNotMatch(mission, /mission\.distance \* 0\.6/);
});

test("Marketplace courier views share recorded vehicle labels", () => {
  const active = readFileSync("app/(tabs)/active.tsx", "utf8");
  const marketplaceCards = active.split("{marketplaceDeliveries.map((item) => {")[1]
    .split("{b2bMissions.length > 0")[0];
  const radar = readFileSync("components/c1-transactional-dashboards.tsx", "utf8");
  assert.match(marketplaceCards, /vehicleLabel = marketplaceVehicleAssignmentLabel\(item\)/);
  assert.match(marketplaceCards, /vehicleLabel \?\? "Vehicle assignment unavailable"/);
  assert.match(radar, /marketplaceVehicleAssignmentLabel\(item\) \?\? "Vehicle assignment unavailable"/);
  assert.match(radar, /marketplaceVehicleAssignmentLabel\(item\) \?\? "Vehicle assignment pending"/);
  assert.doesNotMatch(marketplaceCards, /item\.(deliveryMode|fallbackMode)/);
});

test("Marketplace vehicle labels require a supported concrete type and nonblank asset ID", () => {
  assert.equal(marketplaceVehicleAssignmentLabel({ vehicleType: "van", vehicleId: "qa-1" }), "Assigned vehicle: Van");
  assert.equal(marketplaceVehicleAssignmentLabel({ vehicleType: "auto", vehicleId: "qa-2", isOwnerQaFixture: true }), "Test vehicle: Car");
  assert.equal(marketplaceVehicleAssignmentLabel({ vehicleType: "auto", vehicleId: " " }), null);
  assert.equal(marketplaceVehicleAssignmentLabel({ vehicleId: "qa-3" }), null);
  assert.equal(marketplaceVehicleAssignmentLabel({ vehicleType: "multimodal", vehicleId: "qa-4" }), null);
});

test("Marketplace READY shows unavailable measurements and stops when the feed has none", () => {
  assert.equal(formatMarketplaceMissionMeasurements({ packageWeight: 0, estimatedTime: 0 }), "Weight unavailable · ETA unavailable");
  assert.equal(formatMarketplaceMissionMeasurements({ packageWeight: 1.25, estimatedTime: 8 }), "1.25 kg · ETA 8 min");
  assert.equal(formatMarketplaceMissionMeasurements({ packageWeight: 1.25, estimatedTime: -1 }), "1.25 kg · ETA unavailable");
  assert.equal(formatMarketplaceMissionMeasurements({ packageWeight: Infinity, estimatedTime: 8 }), "Weight unavailable · ETA 8 min");

  const radar = readFileSync("components/c1-transactional-dashboards.tsx", "utf8");
  assert.match(radar, /formatMarketplaceMissionMeasurements\(item\)/);
  assert.match(radar, /item\.pickupZone\.trim\(\) \|\| "Pickup unavailable"/);
  assert.match(radar, /item\.deliveryZone\.trim\(\) \|\| "Destination unavailable"/);
});

test("customer and merchant order details label each missing Marketplace stop and weight", () => {
  assert.deepEqual(formatMarketplaceOrderStops({
    pickupAddress: "  Store A ",
    deliveryAddress: " ",
  }), { pickup: "Store A", destination: "Unavailable" });
  assert.deepEqual(formatMarketplaceOrderStops({
    pickupAddress: null,
    deliveryAddress: "  Destination B  ",
  }), { pickup: "Unavailable", destination: "Destination B" });
  assert.deepEqual(formatMarketplaceOrderStops({}), { pickup: "Unavailable", destination: "Unavailable" });

  for (const screen of ["app/order/[id].tsx", "app/merchant-order/[id].tsx"]) {
    const source = readFileSync(screen, "utf8");
    assert.match(source, /formatMarketplaceOrderStops\(order\)/);
    assert.match(source, /Pickup from: \{stops\.pickup\}/);
    assert.match(source, /Delivery to: \{stops\.destination\}/);
    assert.match(source, /formatRecordedPackageWeight\(order\.packageWeight\)/);
  }
});

test("assigned B2B cards and mission details show recorded route and weight without vehicle authority", () => {
  assert.equal(formatRecordedPackageWeight(2.5), "2.5 kg");
  for (const weight of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(formatRecordedPackageWeight(weight), "Weight unavailable");
  }

  const active = readFileSync("app/(tabs)/active.tsx", "utf8");
  assert.match(active, /formatRecordedPackageWeight\(mission\.packageWeight\)/);
  const b2bCards = active.slice(active.indexOf("b2bMissions.map("));
  assert.match(b2bCards, /const assignedVehicleLabel = mission\.vehicleType \? DELIVERY_MODE_INFO\[mission\.vehicleType\]\?\.label : null/);
  assert.match(b2bCards, /b2bDeliveryModeLabel\(mission\.recordedDeliveryMode\)[\s\S]*?\{assignedVehicleLabel \? [^\n]+ : "Vehicle assignment unavailable"\}/);
  assert.doesNotMatch(b2bCards, /DELIVERY_MODE_INFO\[mission\.recordedDeliveryMode\]|mission\.vehicleType\s*(\?\?|\|\|)/);
  const mission = missionSource();
  const routeDetails = mission.split("function MissionRouteDetails")[1].split("export default")[0];
  assert.match(routeDetails, /pickupZone\.trim\(\) \|\| "Unavailable"/);
  assert.match(routeDetails, /deliveryZone\.trim\(\) \|\| "Unavailable"/);
  assert.match(routeDetails, /formatRecordedPackageWeight\(packageWeight\)/);
  const withoutVehicle = mission.split("if (!vehicleType || !vehicleInfo || !modeInfo)")[1].split("const allChecked")[0];
  assert.match(withoutVehicle, /<MissionRouteDetails mission=\{mission\} \/>/);
  assert.doesNotMatch(withoutVehicle, /handleAcceptMission|handleLaunch/);
  const withVehicle = mission.split("{/* Vehicle & Delivery Mode */}")[1].split("// PRE-FLIGHT")[0];
  assert.match(withVehicle, /<MissionRouteDetails mission=\{mission\} \/>/);
  assert.match(withVehicle, /mission\.distance > 0[^\n]+"Unavailable"/);
  assert.match(withVehicle, /mission\.estimatedTime > 0[^\n]+"Unavailable"/);
});

test("courier mission history distinguishes failure from an empty read and uses recorded facts", () => {
  const screen = readFileSync("app/(tabs)/history.tsx", "utf8");
  const history = screen.split("function CourierMissionHistory")[1];
  assert.match(screen, /!isFocused \|\| loading \|\| !token \|\| viewerId == null[\s\S]*?<CourierMissionHistory key=\{viewerId\}/);
  assert.match(history, /myPilotMissionHistory\.useInfiniteQuery\(\{ viewerId \}/);
  assert.match(history, /useRefreshOnForeground\(true, refresh\)/);
  assert.match(history, /getNextPageParam: \(lastPage\) => lastPage\.nextCursor/);
  assert.match(history, /const errorCode = historyQuery.error\?\.data\?\.code/);
  assert.match(history, /const accessRejected = errorCode === "UNAUTHORIZED" \|\| errorCode === "FORBIDDEN"/);
  assert.match(history, /const completedMissions = !accessRejected\s*\? historyQuery\.data\?\.pages\.flatMap/);
  assert.match(history, /const unavailable = accessRejected \|\| historyQuery\.isPaused \|\| \(!nextPageFailed && historyQuery\.isError\)/);
  assert.match(history, /ListHeaderComponent=\{completedMissions\.length > 0 && \(unavailable \|\| historyQuery\.isRefetching\) \? \(/);
  assert.match(history, /loading=\{historyQuery\.isFetching\}[\s\S]*?loadingMessage="Refreshing mission history\. Showing previously loaded missions\."[\s\S]*?unavailableMessage="Could not refresh\. Showing previously loaded missions\."[\s\S]*?onRetry=\{refresh\}/);
  assert.match(history, /ListFooterComponent=\{!unavailable && historyQuery.hasNextPage[\s\S]*?disabled=\{historyQuery.isFetching\}/);
  assert.match(history, /historyQuery\.fetchNextPage\(\{ cancelRefetch: false \}\)/);
  assert.match(history, /Retry older missions/);
  assert.match(history, /ListEmptyComponent=\{unavailable \|\| loadingHistory \? \([\s\S]*?Mission history unavailable[\s\S]*?No completed missions/);
  assert.match(history, /missionCompletionLabel\(item\.completedAt\)/);
  const completionLabel = screen.split("function missionCompletionLabel")[1]?.split("function CourierMissionHistory")[0];
  assert.ok(completionLabel);
  assert.match(completionLabel, /completedAt \? new Date\(completedAt\) : null/);
  assert.match(completionLabel, /Number\.isFinite\(completion\.getTime\(\)\)[\s\S]*?dateStyle: "medium", timeStyle: "short"[\s\S]*?Completion time unavailable/);
  assert.doesNotMatch(history, /item\.(distance|date)\b/);
});

test("completed B2B mission history separates recorded mode from concrete vehicle assignment", () => {
  const screen = readFileSync("app/(tabs)/history.tsx", "utf8").split("function CourierMissionHistory")[1];
  const router = readFileSync("server/operations-router.ts", "utf8");
  const history = router.split("myPilotMissionHistory: protectedProcedure")[1].split("orderStatusValues:")[0];
  assert.match(history, /eq\(b2bDeliveries.assignedPilotId, user.id\)[\s\S]*?eq\(b2bDeliveries.status, "delivered"\)/);
  assert.match(history, /const \{ recordedDeliveryMode, vehicleType \} = readB2bMissionTransport\(row.deliveryMode\)/);
  assert.match(history, /pickupZone: readRecordedStop\(row\.pickupAddress\) \?\? "",/);
  assert.match(history, /deliveryZone: readRecordedStop\(row\.deliveryAddress\) \?\? "",\s*recordedDeliveryMode,\s*vehicleType,/);
  assert.match(router, /function readB2bMissionTransport[\s\S]*?vehicleType: null as MobileVehicleType/);
  assert.match(screen, /b2bDeliveryModeLabel\(item.recordedDeliveryMode\)/);
  assert.match(screen, /item.vehicleType && DELIVERY_MODE_INFO\[item.vehicleType\]\?\.label\) \|\| "Unavailable"/);
  assert.doesNotMatch(screen, /DELIVERY_MODE_INFO\[item.recordedDeliveryMode\]/);
});

test("mission hooks remain stable across loading and resolved renders", () => {
  const mission = missionSource();
  const mutationHook = mission.indexOf("trpc.b2bDelivery.pilotUpdateStatus.useMutation");
  const trackingHook = mission.indexOf("useLiveTracking({");
  const checklistEffect = mission.indexOf("useEffect(() => {");
  const unavailableMissionReturn = mission.indexOf("if (!mission)");

  assert.ok(mutationHook >= 0, "pilot status mutation hook must exist");
  assert.ok(trackingHook >= 0, "live tracking hook must exist");
  assert.ok(checklistEffect >= 0, "checklist effect must exist");
  assert.ok(unavailableMissionReturn >= 0, "mission read guard must exist");
  assert.ok(mutationHook < unavailableMissionReturn, "mutation hook must be declared before the mission read return");
  assert.ok(trackingHook < unavailableMissionReturn, "tracking hook must be declared before the mission read return");
  assert.ok(checklistEffect < unavailableMissionReturn, "checklist effect must be declared before the mission read return");
});

test("preflight checklist resets from the resolved mission vehicle", () => {
  const mission = missionSource();

  assert.match(mission, /if \(!vehicleType\) \{/);
  assert.match(mission, /setChecks\(\[\]\)/);
  assert.match(mission, /vehicleType === "drone" \? DRONE_PREFLIGHT : TERRESTRIAL_PREFLIGHT/);
  assert.match(mission, /setChecks\(template\.map/);
  assert.match(mission, /checks\.length > 0 && checks\.every/);
});

test("mission never invents drone authority when vehicle type is missing or unsupported", () => {
  const mission = missionSource();

  assert.match(mission, /isSupportedVehicleType\(mission\?\.vehicleType\)/);
  assert.match(mission, /Vehicle assignment unavailable/);
  assert.match(mission, /supported vehicle type from the server/);
  assert.doesNotMatch(mission, /mission\?\.vehicleType\s*\|\|\s*["']drone["']/);
  assert.doesNotMatch(mission, /mission\.vehicleType\s*\|\|\s*["']drone["']/);
  assert.doesNotMatch(mission, /vehicleType:\s*mission\.vehicleType\s*\|\|/);
  assert.match(mission, /pathname: '\/pilot\/broadcast', params: \{ deliveryId: String\(mission\.orderId\), target: 'b2b' \}/);
});

test("mission state transitions fail closed without a persisted B2B delivery id", () => {
  const mission = missionSource();

  assert.match(mission, /Number\.isSafeInteger\(deliveryId\)/);
  assert.match(mission, /Mission is missing a persisted B2B delivery identifier/);
  assert.doesNotMatch(mission, /if \(!mission\?\.orderId\) return/);
});

test("mission incident feedback reflects the recorded failed status", () => {
  const mission = missionSource();
  assert.match(mission, /await syncStatusToServer\("failed", \{ failureReason: "Emergency stop reported by pilot", incidentType: "stop" \}\);\s*setPhase\("incidentRecorded"\);/);
  assert.match(mission, /await syncStatusToServer\("failed", \{\s*failureReason: "Fallback reported by pilot",\s*incidentType: "fallback",\s*\}\);\s*setPhase\("incidentRecorded"\);/);
  assert.match(mission, /Mission marked failed[\s\S]*?The incident was recorded for this mission/);
  assert.match(mission, /pathname: "\/pilot\/complete-mission"/);
  assert.doesNotMatch(mission, /Vehicle Stopped|immediately stop the|will return to|Mission Complete|Post-mission report/);
});
