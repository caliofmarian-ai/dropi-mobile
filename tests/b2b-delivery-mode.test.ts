import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { b2bDeliveries, stores, users } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";
import { operationsRouter } from "../server/operations-router";
import { b2bDeliveryModeLabel } from "../shared/b2b-delivery-mode";
import { b2bDeliveryStatusLabel, isB2bDeliveryInProgress } from "../shared/b2b-delivery-status";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("../server/db")>(),
  getDb,
}));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

function missionReader(id = 11) {
  return operationsRouter.createCaller({
    user: { id, role: "user", dropiRole: "delivery_partner", channel: "C1", isActive: true, isVerified: true } as TrpcContext["user"],
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}

function joinedMissions(rows: readonly object[]) {
  const limit = vi.fn(async (_count: number) => rows);
  const where = vi.fn((_condition: SQL) => ({ limit, orderBy: () => ({ limit }) }));
  const leftJoin = vi.fn((_table: typeof stores, _condition: SQL) => ({ where }));
  const select = vi.fn(() => ({
    from: (table: object) => table === users
      ? { where: () => ({ limit: async () => [{ role: "user", dropiRole: "delivery_partner" }] }) }
      : { leftJoin },
  }));
  const db = { select, leftJoin, where, limit };
  return { ...db, transaction: (read: (tx: typeof db) => unknown) => read(db) };
}

describe("B2B tracking context", () => {
  function trackingReader(role: "merchant" | "delivery_partner", sessionUser = 11) {
    return operationsRouter.createCaller({
      user: { id: 11, role: "user", dropiRole: role, channel: "C1", isActive: true, isVerified: true } as TrpcContext["user"],
      session: { userId: sessionUser, isPhantom: false, phantomAdminId: null } as TrpcContext["session"],
      req: {} as TrpcContext["req"],
      res: {} as TrpcContext["res"],
    });
  }

  it.each([
    ["merchant", "terrestrial", "ownerId"],
    ["delivery_partner", "drone", "assignedPilotId"],
    ["delivery_partner", null, "assignedPilotId"],
  ] as const)("returns only saved stops and transport for the %s reader (%s)", async (role, recordedDeliveryMode, participantColumn) => {
    const where = vi.fn((_condition: SQL) => ({
      limit: async () => [{ pickup: " Synthetic pickup ", destination: " ", recordedDeliveryMode }],
    }));
    const select = vi.fn(() => ({
      from: (table: object) => table === users
        ? { where: () => ({ limit: async () => [{ id: 11 }] }) }
        : { innerJoin: () => ({ where }) },
    }));
    const tx = { select };
    getDb.mockResolvedValueOnce({ transaction: (read: (connection: typeof tx) => unknown) => read(tx) });

    await expect(trackingReader(role).myB2bTrackingStops({ deliveryId: 7, viewerId: 11 })).resolves.toEqual({
      pickup: "Synthetic pickup", destination: null, recordedDeliveryMode, recordedVehicleType: null,
    });

    expect(select).toHaveBeenCalledWith({
      pickup: b2bDeliveries.pickupAddress,
      destination: b2bDeliveries.deliveryAddress,
      recordedDeliveryMode: b2bDeliveries.deliveryMode,
    });
    const sql = new MySqlDialect().sqlToQuery(where.mock.calls[0][0]);
    expect(sql.sql).toContain(`\`${participantColumn}\` = ?`);
    expect(sql.params).toContain(11);
    expect(sql.params).toContain("in_transit");
    expect(sql.params).not.toContain("delivered");
  });

  it("denies mismatched callers before accessing the tracking context", async () => {
    getDb.mockClear();
    await expect(trackingReader("merchant").myB2bTrackingStops({ deliveryId: 7, viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(trackingReader("delivery_partner", 12).myB2bTrackingStops({ deliveryId: 7, viewerId: 11 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).not.toHaveBeenCalled();
  });
});

describe("B2B delivery mode display", () => {
  it("shows a recorded category without turning it into a concrete vehicle", () => {
    expect(b2bDeliveryModeLabel("drone")).toBe("Mode: Drone");
    expect(b2bDeliveryModeLabel("terrestrial")).toBe("Mode: Terrestrial");
  });

  it("uses an unavailable state for absent and unsupported values", () => {
    for (const mode of [null, undefined, "", "auto", "van", "any"]) {
      expect(b2bDeliveryModeLabel(mode)).toBe("Delivery mode unavailable");
    }
  });

  it("uses the stored B2B mode in both role lists", () => {
    const merchantOrders = readFileSync("app/merchant/orders.tsx", "utf8");
    const activeDeliveries = readFileSync("app/(tabs)/active.tsx", "utf8");
    expect(activeDeliveries).toContain("b2bDeliveryModeLabel(mission.recordedDeliveryMode)");
    expect(merchantOrders).toContain("b2bDeliveryModeLabel(item.deliveryMode)");
    expect(merchantOrders).not.toMatch(/icon: "(🚗|🚁)"/);
  });

  it.each([
    ["assigned", "accepted", "terrestrial", "drone"],
    ["pickup_enroute", "in_progress", "terrestrial", "any"],
    ["picked_up", "in_progress", "drone", "any"],
    ["in_transit", "in_progress", null, "any"],
  ] as const)("returns persisted %s and matching transport from the list and details", async (status, legacyStatus, deliveryMode, preferredMode) => {
    const row = { id: 7, storeId: 3, assignedPilotId: 11, status, deliveryMode, preferredMode, storeName: "  QA store  " };
    const db = joinedMissions([row]);
    getDb.mockResolvedValue(db);
    const api = missionReader();
    const expected = {
      status: legacyStatus,
      recordedDeliveryStatus: status,
      recordedDeliveryMode: deliveryMode,
      deliveryMode: deliveryMode === "drone" ? "drone" : null,
      vehicleType: null,
      merchantName: "QA store",
    };
    expect(await api.myPilotMissions({ viewerId: 11 })).toMatchObject({ missions: [expected] });
    expect(await api.myPilotMissionById({ id: 7, viewerId: 11 })).toMatchObject(expected);
    expect(db.select).toHaveBeenCalledTimes(4);
    expect(db.leftJoin).toHaveBeenCalledTimes(2);
    const dialect = new MySqlDialect();
    for (const [table, condition] of db.leftJoin.mock.calls) {
      expect(table).toBe(stores);
      expect(dialect.sqlToQuery(condition).sql).toBe("`b2bDeliveries`.`storeId` = `stores`.`id`");
    }
    expect(dialect.sqlToQuery(db.where.mock.calls[0][0]).sql).toContain("`b2bDeliveries`.`assignedPilotId` = ?");
    expect(db.limit.mock.calls).toEqual([[100], [1]]);
  });

  it.each([null, " "])("shows the recorded store number in both views when the name is %j", async (storeName) => {
    const row = { id: 7, storeId: 3, assignedPilotId: 11, status: "assigned", storeName };
    getDb.mockResolvedValue(joinedMissions([row]));
    const api = missionReader();
    await expect(api.myPilotMissions()).resolves.toMatchObject({ missions: [{ merchantName: "Store #3" }] });
    await expect(api.myPilotMissionById({ id: 7 })).resolves.toMatchObject({ merchantName: "Store #3" });
  });

  it("uses the recorded delivery step for the active-list status and keeps pending offers out", () => {
    const activeDeliveries = readFileSync("app/(tabs)/active.tsx", "utf8");
    expect(activeDeliveries).toContain("b2bDeliveryStatusLabel(mission.recordedDeliveryStatus)");
    expect(activeDeliveries).toContain('mission.status !== "available"');
    expect(activeDeliveries).not.toContain("mission.status.replace");
  });

  it.each([
    { deliveryMode: null, preferredMode: "drone" },
    { deliveryMode: "terrestrial", preferredMode: "drone" },
    { deliveryMode: "drone", preferredMode: "any" },
  ])("returns $deliveryMode without a vehicle assignment for an eligible B2B reader", async ({ deliveryMode, preferredMode }) => {
    const row = { id: 7, storeId: 3, assignedPilotId: 11, status: "assigned", deliveryMode, preferredMode };
    getDb.mockResolvedValue(joinedMissions([{ ...row, storeName: "QA store" }]));
    expect(await missionReader().myPilotMissionById({ id: 7 })).toMatchObject({
      recordedDeliveryMode: deliveryMode,
      deliveryMode: deliveryMode === "drone" ? "drone" : null,
      vehicleType: null,
    });
  });

  it("reports unavailable Active Deliveries feeds instead of a confirmed empty list", async () => {
    const api = missionReader();
    getDb.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(api.myMarketplacePilotOrders()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(api.myPilotMissions()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

    const emptyDb = {
      select: () => ({
        from: (table: object) => table === users
          ? { where: () => ({ limit: async () => [{ zone: null }] }) }
          : { where: () => ({ orderBy: () => ({ limit: async () => [] }) }) },
      }),
    };
    getDb.mockResolvedValueOnce({
      transaction: (read: (tx: typeof emptyDb) => unknown) => read(emptyDb),
    }).mockResolvedValueOnce(joinedMissions([]));
    await expect(api.myMarketplacePilotOrders()).resolves.toEqual({ orders: [] });
    await expect(api.myPilotMissions()).resolves.toEqual({ missions: [] });
  });

  it("rejects both assignment feeds for a different viewer before accessing the database", async () => {
    getDb.mockClear();
    const api = missionReader(11);
    await expect(api.availableMarketplaceOrders({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.myMarketplacePilotOrders({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.myPilotMissions({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).not.toHaveBeenCalled();
  });

  it("reports a failed Marketplace assignment enrichment as unavailable", async () => {
    const tx = {
      select: vi.fn()
        .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [{ zone: null }] }) }) })
        .mockReturnValueOnce({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => [{ merchantId: 3 }] }) }) }) })
        .mockImplementationOnce(() => { throw new Error("Assignment lookup failed"); }),
    };
    getDb.mockResolvedValueOnce({ transaction: (read: (connection: typeof tx) => unknown) => read(tx) });
    await expect(missionReader().myMarketplacePilotOrders()).rejects.toThrow("Assignment lookup failed");
  });

  it("distinguishes an unavailable mission read from a genuinely missing mission", async () => {
    getDb.mockResolvedValueOnce(null);
    await expect(missionReader().myPilotMissionById({ id: 7 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

    getDb.mockResolvedValueOnce(joinedMissions([]));
    await expect(missionReader().myPilotMissionById({ id: 7 })).resolves.toBeNull();
  });

  it.each([
    ["pickup_enroute", "in_progress", "En Route to Pickup"],
    ["delivered", "accepted", "Delivered"],
    ["cancelled", "accepted", "Cancelled"],
    ["failed", "accepted", "Failed"],
  ] as const)("preserves recorded %s for mission details alongside the legacy category", async (status, legacyStatus, label) => {
    const row = { id: 7, storeId: 3, assignedPilotId: 11, status, deliveryMode: "terrestrial" };
    getDb.mockResolvedValueOnce(joinedMissions([{ ...row, storeName: "QA store" }]));
    const mission = await missionReader().myPilotMissionById({ id: 7 });
    expect(mission).toMatchObject({ status: legacyStatus, recordedDeliveryStatus: status, vehicleType: null });
    expect(b2bDeliveryStatusLabel(mission?.recordedDeliveryStatus)).toBe(label);
    expect(b2bDeliveryStatusLabel(undefined)).toBe("Status unavailable");
  });

  it("rejects a B2B mission read for a different viewer before accessing the database", async () => {
    getDb.mockClear();
    await expect(missionReader(11).myPilotMissionById({ id: 7, viewerId: 12 }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).not.toHaveBeenCalled();

    getDb.mockResolvedValueOnce(joinedMissions([]));
    await expect(missionReader(11).myPilotMissionById({ id: 7, viewerId: 11 })).resolves.toBeNull();
    expect(getDb).toHaveBeenCalledOnce();
  });

  it("filters mission details by the recorded courier assignment", async () => {
    const db = joinedMissions([]);
    getDb.mockResolvedValueOnce(db);
    await expect(missionReader(12).myPilotMissionById({ id: 7 })).resolves.toBeNull();
    const scope = new MySqlDialect().sqlToQuery(db.where.mock.calls[0][0]);
    expect(scope.sql).toContain("`b2bDeliveries`.`assignedPilotId` = ?");
    expect(scope.params).toEqual([7, 12]);
  });

  it("checks fresh mission data on open and foreground return before exposing controls", () => {
    const mission = readFileSync("app/mission/[id].tsx", "utf8");
    const fallback = mission.slice(mission.indexOf("if (!mission)"), mission.indexOf("const syncStatusToServer"));
    expect(mission).toContain("missionReadUnavailable = missionQuery.isError || missionQuery.isPaused");
    expect(mission).toMatch(/checkingMission = canReadMission && !missionQuery\.isPaused\s*&& \(missionQuery\.isFetching \|\| \(!missionReadUnavailable && !missionQuery\.isFetchedAfterMount\)\)/);
    expect(mission).toMatch(/mission = canReadMission && !checkingMission && !missionReadUnavailable && missionQuery\.isSuccess\s*\? missionQuery\.data : null/);
    expect(mission).toContain("useRefreshOnForeground(canReadMission, refreshMission)");
    expect(mission).toMatch(/const refreshMission = useCallback\(\(\) => \{ void refetchMission\(\{ cancelRefetch: false \}\)/);
    expect(mission).toContain("const canReadMission = !loading && signedIn && validMissionId;");
    expect(mission).toMatch(/myPilotMissionById\.useQuery\(\s*\{ id: missionId, viewerId \},\s*\{ enabled: canReadMission, refetchOnMount: "always", staleTime: 0 \}/);
    expect(fallback).toContain("Sign in to view the mission.");
    expect(fallback).toContain('showRetry ? "Mission data unavailable" : "Mission not found"');
    expect(fallback).toContain("const awaitingMission = loading || checkingMission;");
    expect(fallback).toContain("onPress={refreshMission}");
    expect(fallback).not.toContain("pilotUpdateStatus");
  });

  it("offers tracking only while the recorded B2B delivery is in progress", () => {
    for (const status of ["pickup_enroute", "picked_up", "in_transit"] as const) {
      expect(isB2bDeliveryInProgress(status)).toBe(true);
    }
    for (const status of [null, undefined, "pending", "assigned", "delivered", "cancelled", "failed"] as const) {
      expect(isB2bDeliveryInProgress(status)).toBe(false);
    }
  });

  it("shows store totals from the B2B list contract instead of counting the displayed page", () => {
    const orders = readFileSync("app/merchant/orders.tsx", "utf8");
    expect(orders).toContain("includeStatusSummary: true");
    expect(orders).toContain("orders?.statusSummary");
    expect(orders).toContain("statusSummary.failedOrCancelled");
    expect(orders).toContain("Order totals unavailable.");
    expect(orders).not.toContain("deliveries.filter(");
  });

  it("shows recorded merchant timestamps without deriving an assignment or event time from status", () => {
    const orders = readFileSync("app/merchant/orders.tsx", "utf8");
    expect(orders).toContain('["Pickup", item.actualPickupAt]');
    expect(orders).toContain('["Delivery", item.actualDeliveryAt]');
    expect(orders).toContain('["Last updated", item.updatedAt]');
    expect(orders).toContain('at ? new Date(at).toLocaleString() : "Not recorded"');
    expect(orders).not.toContain("Pilot Assigned");
    expect(orders).not.toContain("getTimeline");
  });

  it("uses the recorded mode and exits before rendering execution controls without an assigned vehicle", () => {
    const mission = readFileSync("app/mission/[id].tsx", "utf8");
    const blockedView = mission.slice(mission.indexOf("if (!vehicleType || !vehicleInfo || !modeInfo)"), mission.indexOf("const allChecked"));
    expect(mission).toContain("b2bDeliveryModeLabel(mission.recordedDeliveryMode)");
    expect(blockedView).toContain("{recordedMode}");
    expect(mission).toContain("b2bDeliveryStatusLabel(mission.recordedDeliveryStatus)");
    expect(blockedView).toContain("Mission status: {recordedStatus}");
    expect(blockedView).toContain("Vehicle assignment unavailable");
    expect(blockedView).toContain("hasLiveTrackingTarget && isB2bDeliveryInProgress(mission.recordedDeliveryStatus)");
    expect(blockedView).toMatch(/canOpenTracking && \([\s\S]*?pathname: "\/pilot\/live-tracking",[\s\S]*?params: \{ deliveryId: String\(liveDeliveryId\), target: "b2b" \}/);
    expect(blockedView).not.toMatch(/handleAcceptMission|handleLaunch|setPhase|syncStatusToServer|broadcast/);
    expect(mission).not.toContain("mission.deliveryMode");
  });
});
