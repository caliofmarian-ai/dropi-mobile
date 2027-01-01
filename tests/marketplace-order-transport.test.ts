import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { b2bDeliveries, deliveries, orders, stores, users, type Delivery } from "../drizzle/schema";
import { is, Subquery, type SQL } from "drizzle-orm";
import { MySqlDialect, QueryBuilder } from "drizzle-orm/mysql-core";
import type { TrpcContext } from "../server/_core/context";
import { loadLatestMarketplaceDeliveries } from "../server/marketplace-courier-transport";
import type { getDb as getDatabase } from "../server/db";
import { operationsRouter } from "../server/operations-router";
import { ORDER_STATUS_LABELS } from "../shared/types";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("../server/db")>(),
  getDb,
}));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

function caller(id = 11, dropiRole: "customer" | "merchant" | "delivery_partner" = "customer") {
  return operationsRouter.createCaller({
    user: { id, role: "user", dropiRole, channel: "C1", isActive: true, isVerified: true } as TrpcContext["user"],
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}

function useOrder(
  status: string | null,
  droneId?: string | null,
  deliveryStatus: Delivery["status"] = "completed",
  deliveryPilotId = 21,
  orderPilotId: number | null = 21,
) {
  const accounts = [
    { id: 11, role: "user", dropiRole: "customer", channel: "C1" },
    { id: 12, role: "user", dropiRole: "merchant", channel: "C1", name: "Test merchant" },
    { id: 21, role: "user", dropiRole: "delivery_partner", channel: "C1" },
    { id: 99, role: "user", dropiRole: "customer", channel: "C1" },
  ];
  const rowsByTable = new Map<object, object[]>([
    [orders, status ? [{ id: 7, orderUid: "ORDER-7", status, customerId: 11, merchantId: 12, pilotId: orderPilotId, createdAt: new Date(0) }] : []],
    [users, accounts],
    [deliveries, droneId === undefined ? [] : [{ orderId: 7, droneId, status: deliveryStatus, pilotId: deliveryPilotId }]],
  ]);
  const dialect = new MySqlDialect();
  const db = {
    select: () => ({
      from: (table: object) => ({
        where: (condition: SQL) => {
          const query = table === users ? dialect.sqlToQuery(condition) : undefined;
          const rows = query?.sql.includes("`users`.`id` = ?")
            ? accounts.filter(({ id }) => id === query.params[0])
            : rowsByTable.get(is(table, Subquery) ? deliveries : table) ?? [];
          const orderBy = () => Object.assign(Promise.resolve(rows), { limit });
          const limit = (count: number) => Promise.resolve(rows.slice(0, count));
          return Object.assign(Promise.resolve(rows), { orderBy, limit });
        },
      }),
    }),
  };
  getDb.mockResolvedValue({ ...db, transaction: (read: (tx: typeof db) => unknown) => read(db) });
}

describe("Marketplace tracking context", () => {
  function trackingReader(role: "customer" | "merchant" | "delivery_partner", sessionUser = 11) {
    return operationsRouter.createCaller({
      user: { id: 11, role: "user", dropiRole: role, channel: "C1", isActive: true, isVerified: true } as TrpcContext["user"],
      session: { userId: sessionUser, isPhantom: false, phantomAdminId: null } as TrpcContext["session"],
      req: {} as TrpcContext["req"],
      res: {} as TrpcContext["res"],
    });
  }

  it.each([
    ["customer", { orderId: 7, pilotId: 21, droneId: "Synthetic asset", status: "in_flight" }, "drone", "drone"],
    ["merchant", null, null, null],
    ["merchant", { orderId: 7, pilotId: 21, droneId: " \u200B\u2060\uFE0F ", status: "in_flight" }, null, null],
    ["delivery_partner", { orderId: 7, pilotId: 22, droneId: "Synthetic asset", status: "in_flight" }, null, null],
    ["customer", { orderId: 7, pilotId: 21, droneId: "Synthetic asset", status: "stopped" }, null, null],
  ] as const)("returns saved stops, recorded mode and a validated vehicle type for %s with delivery %j", async (role, delivery, recordedDeliveryMode, recordedVehicleType) => {
    const orderBy = vi.fn((_first: SQL, _second: SQL) => ({
      limit: async () => [{ id: 7, status: "in_execution", pilotId: 21, pickup: " Synthetic depot ", destination: "", delivery }],
    }));
    const where = vi.fn((_condition: SQL) => ({ orderBy }));
    const leftJoin = vi.fn((_table: typeof deliveries, _condition: SQL) => ({ where }));
    const tx = {
      select: () => ({
        from: (table: object) => table === users
          ? { where: () => ({ limit: async () => [{ id: 11 }] }) }
          : { leftJoin },
      }),
    };
    getDb.mockResolvedValueOnce({ transaction: (read: (connection: typeof tx) => unknown) => read(tx) });

    await expect(trackingReader(role).myMarketplaceTrackingStops({ orderId: 7, viewerId: 11 })).resolves.toEqual({
      pickup: "Synthetic depot", destination: null, recordedDeliveryMode, recordedVehicleType,
    });

    const dialect = new MySqlDialect();
    expect(leftJoin.mock.calls[0][0]).toBe(deliveries);
    expect(dialect.sqlToQuery(leftJoin.mock.calls[0][1]).sql).toBe("`deliveries`.`orderId` = `orders`.`id`");
    const sql = dialect.sqlToQuery(where.mock.calls[0][0]);
    const participantField = { customer: "customerId", merchant: "merchantId", delivery_partner: "pilotId" }[role];
    expect(sql.params).toEqual([7, "in_execution", 11]);
    expect(sql.sql).toBe(
      "(`orders`.`id` = ? and `orders`.`status` = ? and `orders`.`" + participantField + "` = ?)",
    );
    expect(orderBy.mock.calls[0].map((column) => dialect.sqlToQuery(column).sql))
      .toEqual(["`deliveries`.`updatedAt` desc", "`deliveries`.`id` desc"]);
  });

  it("denies mismatched sessions or viewers before reading transport", async () => {
    getDb.mockClear();
    await expect(trackingReader("merchant").myMarketplaceTrackingStops({ orderId: 7, viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(trackingReader("customer", 12).myMarketplaceTrackingStops({ orderId: 7, viewerId: 11 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).not.toHaveBeenCalled();
  });
});

describe("Courier completed mission history", () => {
  it("keeps the existing first page and uses a date and ID cursor for older delivered missions", async () => {
    const recordedAt = new Date("2026-12-17T10:00:00.000Z");
    const rows = Array.from({ length: 101 }, (_, index) => ({
      id: 101 - index,
      storeId: 7,
      storeName: index === 1 ? " " : index === 100 ? null : "  Synthetic store  ",
      status: "delivered",
      pickupAddress: "Synthetic pickup",
      deliveryAddress: "Synthetic destination",
      actualPickupAt: null,
      actualDeliveryAt: index < 99 ? recordedAt : null,
      updatedAt: recordedAt,
    }));
    const limit = vi.fn()
      .mockResolvedValueOnce(rows)
      .mockResolvedValueOnce(rows.slice(100));
    const orderBy = vi.fn((_date: SQL, _id: SQL) => ({ limit }));
    const where = vi.fn((_scope: SQL) => ({ orderBy }));
    const leftJoin = vi.fn((_table: typeof stores, _condition: SQL) => ({ where }));
    const select = vi.fn(() => ({
      from: (table: object) => table === users
        ? { where: () => ({ limit: async () => [{ id: 21 }] }) }
        : { leftJoin },
    }));
    const tx = { select };
    getDb.mockResolvedValue({ transaction: (read: (connection: typeof tx) => unknown) => read(tx) });

    const api = caller(21, "delivery_partner");
    const first = await api.myPilotMissionHistory({ viewerId: 21 });
    expect(first.missions).toHaveLength(100);
    expect(first.missions[0]).toMatchObject({ id: 101, merchantName: "Synthetic store" });
    expect(first.missions[1]).toMatchObject({ id: 100, merchantName: "Store #7" });
    expect(first.missions[99]).toMatchObject({ id: 2, completedAt: null, date: recordedAt.toISOString() });
    expect(first.nextCursor).toEqual({ recordedAt, id: 2 });
    const second = await api.myPilotMissionHistory({ viewerId: 21, cursor: first.nextCursor });
    expect(second.missions).toEqual([expect.objectContaining({ id: 1, merchantName: "Store #7" })]);
    expect(second.nextCursor).toBeUndefined();
    expect(limit.mock.calls).toEqual([[101], [101]]);

    const dialect = new MySqlDialect();
    expect(select).toHaveBeenCalledTimes(4);
    expect(leftJoin).toHaveBeenCalledTimes(2);
    expect(leftJoin.mock.calls[0][0]).toBe(stores);
    expect(dialect.sqlToQuery(leftJoin.mock.calls[0][1]).sql).toBe("`b2bDeliveries`.`storeId` = `stores`.`id`");
    const scope = dialect.sqlToQuery(where.mock.calls[1][0]);
    expect(scope.sql).toContain("`b2bDeliveries`.`assignedPilotId` = ? and `b2bDeliveries`.`status` = ?");
    expect(scope.sql).toContain("coalesce(`b2bDeliveries`.`actualDeliveryAt`, `b2bDeliveries`.`updatedAt`) < ?");
    expect(scope.sql).toContain("`b2bDeliveries`.`id` < ?");
    const boundDate = b2bDeliveries.updatedAt.mapToDriverValue(recordedAt);
    expect(scope.params).toEqual([21, "delivered", boundDate, boundDate, 2]);
    expect(orderBy.mock.calls[1].map((column) => dialect.sqlToQuery(column).sql)).toEqual([
      "coalesce(`b2bDeliveries`.`actualDeliveryAt`, `b2bDeliveries`.`updatedAt`) desc",
      "`b2bDeliveries`.`id` desc",
    ]);
  });

  it("keeps completed missions scoped to the current delivery partner before reading the database", async () => {
    getDb.mockClear();
    const cursor = { recordedAt: new Date("2026-12-17T10:00:00.000Z"), id: 2 };
    await expect(caller(21, "delivery_partner").myPilotMissionHistory({ viewerId: 22, cursor }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(21, "merchant").myPilotMissionHistory({ viewerId: 21, cursor }))
      .resolves.toEqual({ missions: [] });
    expect(getDb).not.toHaveBeenCalled();
  });
});

describe("Marketplace order transport authority", () => {
  it("requests only the newest recorded leg for each order in the current page", async () => {
    const where = vi.fn(async (_scope: SQL) => []);
    const from = vi.fn((_table: Subquery) => ({ where }));
    const db = { select: () => ({ from }) } as unknown as NonNullable<Awaited<ReturnType<typeof getDatabase>>>;

    await expect(loadLatestMarketplaceDeliveries(db, [7, 11])).resolves.toEqual(new Map());
    expect(from).toHaveBeenCalledOnce();
    const rankedLegs = from.mock.calls[0][0];
    const query = new QueryBuilder().select().from(rankedLegs).where(where.mock.calls[0][0]).toSQL();
    expect(query.sql.replace(/\s+/g, " ")).toContain(
      "row_number() over ( partition by `orderId` order by `updatedAt` desc, `id` desc )",
    );
    expect(query.sql).toContain("where `deliveries`.`orderId` in (?, ?)");
    expect(query.sql).toMatch(/where .*legPosition.* = \?$/);
    expect(query.params).toEqual([7, 11, 1]);
  });

  it.each([
    { status: "ready", droneId: undefined, legacyMode: "auto" },
    { status: "accepted", droneId: null, legacyMode: "auto" },
    { status: "in_execution", droneId: " ", legacyMode: "drone" },
    { status: "in_execution", droneId: " \u200B\u2060\uFE0F ", legacyMode: "drone" },
    { status: "fallback", droneId: null, legacyMode: "multimodal" },
  ])("keeps $status unassigned without persisted vehicle evidence", async ({ status, droneId, legacyMode }) => {
    useOrder(status, droneId);
    const api = caller();
    const listed = await api.myOrders();
    const detail = await api.myOrderById({ id: 7 });
    const expected = {
      deliveryMode: legacyMode, transportAssignment: null, vehicleId: null, vehicleType: null, fallbackMode: null,
    };
    expect(listed.orders[0]).toMatchObject(expected);
    expect(detail).toMatchObject(expected);
  });

  it("preserves persisted drone evidence for the customer and merchant", async () => {
    useOrder("completed", "DRONE-7");
    const assignment = { deliveryMode: "drone", vehicleType: "drone", vehicleId: "DRONE-7" };
    const expected = { ...assignment, transportAssignment: assignment, fallbackMode: null };
    for (const api of [caller(), caller(12, "merchant")]) {
      expect((await api.myOrders()).orders[0]).toMatchObject(expected);
      expect(await api.myOrderById({ id: 7 })).toMatchObject(expected);
    }
  });

  it.each([
    { status: "accepted", deliveryStatus: "pre_flight", deliveryPilotId: 21, hasAssignment: true },
    { status: "in_execution", deliveryStatus: "in_flight", deliveryPilotId: 21, hasAssignment: true },
    { status: "in_execution", deliveryStatus: "in_flight", deliveryPilotId: 22, hasAssignment: false },
    { status: "in_execution", deliveryStatus: "stopped", deliveryPilotId: 21, hasAssignment: false },
    { status: "fallback", deliveryStatus: "fallback", deliveryPilotId: 21, hasAssignment: false },
    { status: "cancelled", deliveryStatus: "in_flight", deliveryPilotId: 21, hasAssignment: false },
    { status: "completed", deliveryStatus: "fallback", deliveryPilotId: 21, hasAssignment: false },
  ] as const)("checks recorded evidence for $status with $deliveryStatus from pilot $deliveryPilotId", async ({
    status, deliveryStatus, deliveryPilotId, hasAssignment,
  }) => {
    useOrder(status, "DRONE-7", deliveryStatus, deliveryPilotId);
    const assignment = hasAssignment ? { deliveryMode: "drone", vehicleType: "drone", vehicleId: "DRONE-7" } : null;
    const expected = {
      transportAssignment: assignment,
      vehicleId: assignment?.vehicleId ?? null,
      vehicleType: assignment?.vehicleType ?? null,
      fallbackMode: null,
    };
    for (const api of [caller(), caller(12, "merchant")]) {
      expect((await api.myOrders()).orders[0]).toMatchObject(expected);
      expect(await api.myOrderById({ id: 7 })).toMatchObject(expected);
    }
  });

  it.each([22, null])("does not attribute a completed drone leg to order courier %s", async (orderPilotId) => {
    useOrder("completed", "DRONE-7", "completed", 21, orderPilotId);
    const expected = {
      transportAssignment: null, vehicleId: null, vehicleType: null, fallbackMode: null,
    };
    for (const api of [caller(), caller(12, "merchant")]) {
      expect((await api.myOrders()).orders[0]).toMatchObject(expected);
      expect(await api.myOrderById({ id: 7 })).toMatchObject(expected);
    }
  });

  it("returns the existing missing-order result outside the viewer’s order access boundary", async () => {
    useOrder("completed", "DRONE-7");
    await expect(caller(99).myOrderById({ id: 7 })).resolves.toBeNull();
  });

  it("checks order read account scope before loading any record", async () => {
    useOrder("completed", "DRONE-7");
    const api = caller();
    getDb.mockClear();
    const wrongViewer = [
      api.myOrders({ includeCompleted: true, viewerId: 12 }),
      api.myOrderById({ id: 7, viewerId: 12 }),
      api.myOrderTimeline({ orderId: 7, viewerId: 12 }),
      api.myOrderTrace({ orderId: 7, viewerId: 12 }),
    ];
    const results = await Promise.allSettled(wrongViewer);
    for (const result of results) {
      expect(result).toMatchObject({ status: "rejected", reason: { code: "FORBIDDEN" } });
    }
    expect(getDb).not.toHaveBeenCalled();

    await expect(api.myOrders({ includeCompleted: true, viewerId: 11 }))
      .resolves.toMatchObject({ orders: [{ id: 7 }] });
    await expect(caller(12, "merchant").myOrders({ includeCompleted: true, viewerId: 12 }))
      .resolves.toMatchObject({ orders: [{ id: 7 }] });
    await expect(api.myOrderById({ id: 7, viewerId: 11 })).resolves.toMatchObject({ id: 7 });
    await expect(api.myOrderTimeline({ orderId: 7, viewerId: 11 })).resolves.toEqual({ events: [] });
    await expect(api.myOrderTrace({ orderId: 7, viewerId: 11 })).resolves.toMatchObject({ proofs: [] });
    await expect(caller(12, "merchant").myOrderById({ id: 7, viewerId: 12 })).resolves.toMatchObject({ id: 7 });
  });

  it("keys Android order details and evidence by account and hides them while signed out", () => {
    const customer = readFileSync("app/order/[id].tsx", "utf8");
    const merchant = readFileSync("app/merchant-order/[id].tsx", "utf8");
    for (const view of [customer, merchant]) {
      expect(view).toContain("const viewerId = user?.id;");
      expect(view).toContain("const canReadOrder = viewerId != null");
      expect(view).toMatch(/myOrderById\.useQuery\(\s*\{ id: orderId, viewerId \},\s*\{ enabled: canReadOrder, refetchOnMount: "always" \}/);
      expect(view).toContain("if (!canReadOrder || showOrderFeedback || !order)");
    }
    for (const route of ["myOrderTimeline", "myOrderTrace"]) {
      expect(customer).toContain(`trpc.operations.${route}.useQuery(`);
      expect(customer.split(`trpc.operations.${route}.useQuery(`)[1]).toMatch(/^\s*\{ orderId, viewerId \},\s*\{ enabled: canReadOrder \}/);
    }
  });

  it("keys Android order lists by the signed-in customer or merchant", () => {
    const home = readFileSync("app/(tabs)/index.tsx", "utf8");
    const dashboards = readFileSync("components/c1-transactional-dashboards.tsx", "utf8");
    const history = readFileSync("app/(tabs)/history.tsx", "utf8");
    expect(home).toContain("<C1TransactionalDashboard role={user.dropiRole} viewerId={user.id} />");
    expect(dashboards).toContain("<CustomerDashboard viewerId={viewerId} />");
    expect(dashboards).toContain("<MerchantDashboard viewerId={viewerId} />");
    expect(dashboards).toMatch(/myOrders\.useQuery\(\s*\{ includeCompleted: false, viewerId \},\s*\{ refetchOnMount: "always" \}/);
    expect(dashboards).toMatch(/myOrders\.useInfiniteQuery\(\s*\{ view, viewerId \}/);
    expect(history).toContain("const canReadOrders = viewerId != null");
    expect(history).toMatch(/myOrders\.useInfiniteQuery\(\s*\{ view: "history", viewerId \},\s*\{\s*enabled: canReadOrders,/);
  });

  it("opens the role-specific details from scoped completed and cancelled history rows", () => {
    const history = readFileSync("app/(tabs)/history.tsx", "utf8");
    expect(history).toContain("getNextPageParam: (lastPage) => lastPage.nextCursor");
    expect(history).toContain("ordersQuery.data?.pages.flatMap((page) => page.orders)");
    expect(history).toContain("(!nextPageFailed && ordersQuery.isError)");
    expect(history).toContain('"Retry older orders" : "Load older orders"');
    expect(history).toContain('role === "merchant" ? "/merchant-order/[id]" : "/order/[id]"');
    expect(history).toMatch(/\{canReadOrders && !unavailable && \(\s*<Link href=\{\{ pathname: orderDetailsRoute, params: \{ id: String\(item\.id\) \} \}\} asChild>/);
    expect(history).toContain('return <CourierMissionHistory key={viewerId} viewerId={viewerId} />');
    const details = readFileSync("app/merchant-order/[id].tsx", "utf8");
    expect(details).toContain('const isClosed = currentStatus === "completed" || currentStatus === "cancelled"');
    expect(details).toContain('{isClosed ? "Items" : "Items to Prepare"}');
    expect(details).toMatch(/\{!isClosed && \([\s\S]*?Instructions Packaging/);
    expect(history).toContain('accessibilityRole="button"');
    expect(history).toContain(">View order</Text>");
  });

  it("only returns empty or missing orders when the database read succeeded", async () => {
    getDb.mockResolvedValue(null);
    for (const api of [caller(), caller(12, "merchant")]) {
      await expect(api.myOrders()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      await expect(api.myOrderById({ id: 7 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    }

    useOrder(null);
    for (const api of [caller(), caller(12, "merchant")]) {
      await expect(api.myOrders()).resolves.toEqual({ orders: [] });
      await expect(api.myOrderById({ id: 7 })).resolves.toBeNull();
    }
  });

  it("only returns an empty READY list after a successful read and reports an interrupted read", async () => {
    const api = caller(21, "delivery_partner");
    const viewer = { viewerId: 21 };
    getDb.mockResolvedValue(null);
    await expect(api.availableMarketplaceOrders(viewer)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

    const orderBy = () => ({ limit: async () => [] });
    const leftJoin = () => ({ where: () => ({ orderBy }) });
    const tx = {
      select: () => ({
        from: (table: object) => table === users
          ? { where: () => ({ limit: async () => [{ zone: null }] }) }
          : { leftJoin },
      }),
    };
    getDb.mockResolvedValue({ transaction: (read: (connection: typeof tx) => unknown) => read(tx) });
    await expect(api.availableMarketplaceOrders(viewer)).resolves.toEqual({ orders: [] });
  });

  it("reads READY mission cards and their merchant labels in one statement", async () => {
    const assignedOrder = { id: 7, orderUid: "ORDER-7", status: "ready", merchantId: 12, pilotId: 21, items: null };
    const openOrder = { ...assignedOrder, id: 6, orderUid: "ORDER-6", merchantId: 14, pilotId: null };
    const limit = vi.fn(async (_count: number) => [
      { ...assignedOrder, merchantName: " Test merchant " },
      { ...openOrder, merchantName: null },
    ]);
    const orderBy = vi.fn((_timestamp: SQL, _id: SQL) => ({ limit }));
    const where = vi.fn((_condition: SQL) => ({ orderBy }));
    const leftJoin = vi.fn((_table: typeof users, _condition: SQL) => ({ where }));
    const select = vi.fn(() => ({
      from: (table: object) => table === users
        ? { where: () => ({ limit: async () => [{ zone: "Synthetic current zone" }] }) }
        : { leftJoin },
    }));
    const tx = { select };
    getDb.mockClear().mockResolvedValueOnce({ transaction: (read: (connection: typeof tx) => unknown) => read(tx) })
      .mockResolvedValue(null);

    await expect(caller(21, "delivery_partner").availableMarketplaceOrders({ viewerId: 21 }))
      .resolves.toMatchObject({ orders: [
        { id: 7, merchantName: "Test merchant", vehicleType: null },
        { id: 6, merchantName: "Merchant #14", vehicleType: null },
      ] });

    const dialect = new MySqlDialect();
    expect(getDb).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledTimes(2);
    expect(leftJoin.mock.calls[0][0]).toBe(users);
    expect(dialect.sqlToQuery(leftJoin.mock.calls[0][1]).sql).toBe("`orders`.`merchantId` = `users`.`id`");
    const filter = dialect.sqlToQuery(where.mock.calls[0][0]);
    expect(filter.params).toEqual(["ready", 21, "Synthetic current zone"]);
    expect(filter.sql).toContain("(`orders`.`pilotId` is null or `orders`.`pilotId` = ?)");
    expect(orderBy.mock.calls[0].map((column) => dialect.sqlToQuery(column).sql))
      .toEqual(["`orders`.`createdAt` desc", "`orders`.`id` desc"]);
    expect(limit).toHaveBeenCalledWith(100);
  });

  it("keeps Mission Radar counts, empty states and retries tied to each feed", () => {
    const radar = readFileSync("components/c1-transactional-dashboards.tsx", "utf8").split("function DeliveryPartnerDashboard")[1];
    expect(radar).toContain('missionReadOptions = { enabled: canReadMissions, refetchOnMount: "always" }');
    expect(radar).toMatch(/availableMarketplaceOrders\.useQuery\(\{ viewerId \}, missionReadOptions\)/);
    expect(radar).toMatch(/myMarketplacePilotOrders\.useQuery\(\{ viewerId \}, missionReadOptions\)/);
    expect(radar).toMatch(/readyOrders = canReadMissions && marketplaceAvailableQuery\.isSuccess &&\s*!marketplaceAvailableQuery\.isPaused && !marketplaceAvailableQuery\.isFetching && marketplaceAvailableQuery\.isFetchedAfterMount/);
    expect(radar).toMatch(/assignedOrders = canReadMissions && marketplaceAssignedQuery\.isSuccess &&\s*!marketplaceAssignedQuery\.isPaused && !marketplaceAssignedQuery\.isFetching && marketplaceAssignedQuery\.isFetchedAfterMount/);
    expect(radar).toContain("useRefreshOnForeground(canReadMissions, onRefresh)");
    expect(radar).toContain("Promise.all([refetchAvailable({ cancelRefetch: false }), refetchAssigned({ cancelRefetch: false })])");
    expect(radar).toMatch(/\{readyOrders && \([\s\S]*?readyOrders.length/);
    expect(radar).toMatch(/readyOrders === null \? \([\s\S]*?loading=\{checkingAvailable\}[\s\S]*?Available Marketplace missions unavailable[\s\S]*?marketplaceAvailableQuery\.refetch\(\)[\s\S]*?No Marketplace missions available/);
    expect(radar).toMatch(/assignedOrders === null && \([\s\S]*?loading=\{checkingAssigned\}[\s\S]*?Assigned Marketplace deliveries unavailable[\s\S]*?marketplaceAssignedQuery\.refetch\(\)[\s\S]*?assignedOrders\?\.length === 0/);
  });

  it("reports evidence reads as unavailable when the database is down", async () => {
    getDb.mockResolvedValue(null);
    const api = caller();
    await expect(api.myOrderTimeline({ orderId: 7 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(api.myOrderTrace({ orderId: 7 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("returns empty evidence only after reading an accessible order and its evidence", async () => {
    useOrder("completed");
    const api = caller();
    await expect(api.myOrderTimeline({ orderId: 7 })).resolves.toEqual({ events: [] });
    await expect(api.myOrderTrace({ orderId: 7 })).resolves.toEqual({ events: [], telemetry: [], proofs: [] });
    const unavailableOrder = { code: "NOT_FOUND", message: "Order not found" };
    await expect(caller(99).myOrderTimeline({ orderId: 7 })).rejects.toMatchObject(unavailableOrder);
    await expect(caller(99).myOrderTrace({ orderId: 7 })).rejects.toMatchObject(unavailableOrder);

    useOrder(null);
    await expect(api.myOrderTimeline({ orderId: 7 })).rejects.toMatchObject(unavailableOrder);
    await expect(api.myOrderTrace({ orderId: 7 })).rejects.toMatchObject(unavailableOrder);
  });

  it("shows loading and retry feedback separately from empty evidence in customer order details", () => {
    const detail = readFileSync("app/order/[id].tsx", "utf8");
    expect(detail).toContain("timelineQuery.isSuccess && !timelineQuery.isPaused");
    expect(detail).toContain("traceQuery.isSuccess && !traceQuery.isPaused");
    const history = readFileSync("components/marketplace-order-history.tsx", "utf8");
    expect(detail).toMatch(/<MarketplaceOrderHistory\s+events=\{auditEvents\}[\s\S]*?timelineQuery\.refetch\(\)/);
    expect(history).toMatch(/!events \? \([\s\S]*?Order history unavailable[\s\S]*?onRetry=\{onRetry\}[\s\S]*?events.length === 0/);
    expect(detail).toMatch(/!operationalTrace \? \([\s\S]*?Operational evidence unavailable[\s\S]*?traceQuery\.refetch\(\)[\s\S]*?operationalTrace.telemetry.length/);
  });

  it.each([
    ["components/c1-transactional-dashboards.tsx", "Deliveries unavailable", "Order queue unavailable"],
    ["app/(tabs)/history.tsx", "Order history unavailable"],
    ["app/order/[id].tsx", "Order details unavailable"],
    ["app/merchant-order/[id].tsx", "Order details unavailable"],
  ])("routes failed reads in %s to retry feedback", (path, ...messages) => {
    const source = readFileSync(path, "utf8");
    if (path === "app/(tabs)/history.tsx") {
      expect(source).toMatch(/const unavailable = accessRejected \|\| ordersQuery\.isPaused \|\| \(!nextPageFailed && ordersQuery\.isError\)/);
    } else {
      expect(source).toMatch(/(?:orders|order)Query\.isError \|\| (?:orders|order)Query\.isPaused/);
    }
    expect(source).toContain("MarketplaceOrderReadFeedback");
    for (const message of messages) expect(source).toContain(message);
    if (path === "app/(tabs)/history.tsx") {
      expect(source).toContain("onRetry={refreshOrders}");
      expect(source).toMatch(/refetch: refetchOrders \} = ordersQuery[\s\S]*?refetchOrders\(\{ cancelRefetch: false \}\)/);
    } else if (path === "components/c1-transactional-dashboards.tsx") {
      const customer = source.split("function CustomerDashboard")[1].split("function MerchantDashboard")[0];
      expect(customer).toContain("onRetry={onRefresh}");
      expect(customer).toMatch(/const \{ refetch \} = ordersQuery[\s\S]*?const onRefresh = useCallback\(async \(\) => \{\s+await refetch\(\{ cancelRefetch: false \}\);/);
    } else if (path === "app/merchant-order/[id].tsx") {
      expect(source).toContain("onRetry={refreshOrder}");
      expect(source).toMatch(/refetch: refetchOrder \} = orderQuery[\s\S]*?refetchOrder\(\{ cancelRefetch: false \}\)/);
    } else {
      expect(source).toMatch(/(?:orders|order)Query\.refetch\(\)/);
    }
  });

  it("uses only the persisted assignment in the affected Android views", () => {
    const customerList = readFileSync("components/c1-transactional-dashboards.tsx", "utf8").split("function MerchantDashboard")[0];
    const views = [customerList, ...["app/order/[id].tsx", "app/merchant-order/[id].tsx"].map((path) => readFileSync(path, "utf8"))];
    for (const source of views) {
      expect(source).toContain("transportAssignment");
      expect(source).toContain("Transport assignment unavailable");
      expect(source).not.toMatch(/\b(?:order|item)\.(?:deliveryMode|fallbackMode|vehicleType|vehicleId)\b/);
    }
  });

  it("shows a verified vehicle assignment on merchant In delivery cards", () => {
    const queue = readFileSync("components/c1-transactional-dashboards.tsx", "utf8")
      .split("function MerchantDashboard")[1].split("function DeliveryPartnerDashboard")[0];
    expect(queue).toContain('refetchOnMount: "always"');
    expect(queue).toContain("useRefreshOnForeground(isDelivery, onRefresh)");
    expect(queue).toContain("checkingAssignment = !ordersQuery.isFetchedAfterMount || ordersQuery.isRefetching");
    expect(queue).toMatch(/\{isDelivery && \(\s*<Text[^>]*>\s*\{checkingAssignment\s*\? "Checking vehicle assignment…"\s*:\s*marketplaceVehicleAssignmentLabel\(order\.transportAssignment \?\? \{\}\) \?\? "Vehicle assignment unavailable"/);
    expect(queue).toContain("Retry older orders");
  });

  it("only shows the recorded customer vehicle after the current deliveries read", () => {
    const list = readFileSync("components/c1-transactional-dashboards.tsx", "utf8")
      .split("function CustomerDashboard")[1].split("function MerchantDashboard")[0];
    expect(list).toContain("checkingAssignment = !ordersQuery.isFetchedAfterMount || ordersQuery.isFetching");
    expect(list).toMatch(/\{checkingAssignment \? \(\s*<Text accessibilityLiveRegion="polite"[^>]*>Checking vehicle assignment…<\/Text>\s*\) : \(\s*<>\s*<DeliveryModeBadge mode=\{item\.transportAssignment\?\.deliveryMode \?\? null\} \/>\s*\{item\.transportAssignment && \([\s\S]*?item\.transportAssignment\.vehicleId/);
  });

  it("hides the previous vehicle until both order detail screens complete their current read", () => {
    const customer = readFileSync("app/order/[id].tsx", "utf8");
    const merchant = readFileSync("app/merchant-order/[id].tsx", "utf8");
    for (const screen of [customer, merchant]) {
      expect(screen).toMatch(/const checkingTransport = !orderQuery\.isFetchedAfterMount \|\| orderQuery\.isFetching;\s*const assignment = checkingTransport \? null : order\.transportAssignment;/);
      expect(screen).toMatch(/\{checkingTransport \? \([\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?Checking transport assignment…[\s\S]*?\) : assignment && modeInfo \? \(/);
    }
    expect(customer).toContain("getActiveDeliveryMessage(assignment?.vehicleType)");
    expect(customer).toContain('{!checkingTransport && order.status === "fallback"');
    expect(merchant).toContain('assignment?.deliveryMode === "drone"');
  });

  it("refreshes recorded assignments and customer evidence without reopening order details", () => {
    const customer = readFileSync("app/order/[id].tsx", "utf8");
    const merchant = readFileSync("app/merchant-order/[id].tsx", "utf8");
    expect(customer).toMatch(/refreshOrder = useCallback\(\(\) => \{[\s\S]*?refetchOrder\(\{ cancelRefetch: false \}\)[\s\S]*?refetchTimeline\(\{ cancelRefetch: false \}\)[\s\S]*?refetchTrace\(\{ cancelRefetch: false \}\)/);
    expect(customer).toMatch(/<RefreshControl\s+refreshing=\{orderQuery\.isFetching \|\| timelineQuery\.isFetching \|\| traceQuery\.isFetching\}\s+onRefresh=\{refreshOrder\}/);
    expect(merchant).toMatch(/refreshOrder = useCallback\(async \(\) => \{[\s\S]*?refetchOrder\(\{ cancelRefetch: false \}\)[\s\S]*?refetchTimeline\(\{ cancelRefetch: false \}\)/);
    expect(merchant).toMatch(/<RefreshControl refreshing=\{orderQuery\.isFetching \|\| timelineQuery\.isFetching\} onRefresh=\{refreshOrder\}/);
    expect(customer).toContain("useRefreshOnForeground(canReadOrder, refreshOrder)");
    expect(merchant).toContain("useRefreshOnForeground(canReadOrder, refreshOrder)");
    expect(customer).toContain("onRetry={refreshOrder}");
    expect(merchant).toContain("onRetry={refreshOrder}");
  });

  it("refreshes the focused order on foreground without leaving a background listener", () => {
    const source = readFileSync("hooks/use-refresh-on-foreground.ts", "utf8");
    expect(source).toMatch(/useFocusEffect\(useCallback\(\(\) => \{\s*if \(!enabled\) return;/);
    expect(source).toMatch(/AppState\.addEventListener\("change", \(state\) => \{\s*if \(state === "active"\) refresh\(\);/);
    expect(source).toContain("return () => subscription.remove()");
  });

  it("uses the same account-scoped history refresh on pull and foreground without cancelling older-page reads", () => {
    const history = readFileSync("app/(tabs)/history.tsx", "utf8").split("function CourierMissionHistory")[0];
    expect(history).toContain("useRefreshOnForeground(canReadOrders, refreshOrders)");
    expect(history).toMatch(/refreshControl=\{canReadOrders \? \(\s*<RefreshControl refreshing=\{ordersQuery\.isRefetching\} onRefresh=\{refreshOrders\}/);
    expect(history).toContain("ordersQuery.fetchNextPage({ cancelRefetch: false })");
    expect(history).toContain("ordersQuery.isFetchNextPageError");
    expect(history).toMatch(/const orders = canReadOrders && !accessRejected\s*\? ordersQuery\.data\?\.pages\.flatMap/);
    expect(history).toContain('errorCode === "UNAUTHORIZED" || errorCode === "FORBIDDEN"');
    expect(history).toContain("data={orders}");
    expect(history).toMatch(/ListHeaderComponent=\{canReadOrders && unavailable && orders.length > 0[\s\S]*?Showing previously loaded orders\.[\s\S]*?onRetry=\{refreshOrders\}/);
    expect(history).toContain("canReadOrders && !unavailable && ordersQuery.hasNextPage");
  });

  it("shows merchant reporting as unavailable while keeping order actions available", () => {
    const detail = readFileSync("app/merchant-order/[id].tsx", "utf8");
    expect(detail).toContain("Order issue reporting is unavailable in the app.");
    expect(detail).not.toContain("handleReportIssue");
    expect(detail).not.toContain("Issue has been reported");
    expect(detail).toContain("onPress={handleValidateOrder}");
    expect(detail).toContain("onPress={handleStartPreparing}");
    expect(detail).toContain("onPress={handleMarkReady}");
  });

  it("links both customer order views to authorized tracking without labeling a stored estimate live", () => {
    const list = readFileSync("components/c1-transactional-dashboards.tsx", "utf8").split("function MerchantDashboard")[0];
    const detail = readFileSync("app/order/[id].tsx", "utf8");
    for (const view of [list, detail]) {
      expect(view).toMatch(/status === "in_execution"[\s\S]*?pathname: "\/pilot\/live-tracking"[\s\S]*?target: "order"/);
      expect(view).toContain("Open live tracking");
      expect(view).not.toContain("estimatedTime");
    }
    expect(list).toContain("deliveryId: String(item.id)");
    expect(list).toContain('canOpenTracking && item.status === "in_execution"');
    expect(list).toMatch(/const isSignedInCustomer = [^;]*!loading[^;]*!!token[^;]*user\?\.channel === "C1"[^;]*user\.dropiRole === "customer"[^;]*user\.id === viewerId[^;]*!isDemo[^;]*!isPhantom;/);
    expect(list).toMatch(/const canOpenTracking = isSignedInCustomer && ordersQuery\.isSuccess && !checkingAssignment && !unavailable;/);
    expect(list).toContain("useRefreshOnForeground(isSignedInCustomer, onRefresh)");
    expect(list).toContain("refetch({ cancelRefetch: false })");
    expect(detail).toContain("deliveryId: String(order.id)");
    expect(detail).toContain("getActiveDeliveryMessage(assignment?.vehicleType)");
  });

  it("uses the recorded status when a linear delivery timeline cannot be inferred", () => {
    const detail = readFileSync("app/order/[id].tsx", "utf8");
    const steps = detail.match(/const TIMELINE_STEPS[^=]*= ([^;]+);/)?.[1] ?? "";
    expect(steps).toContain('"in_execution"');
    expect(steps).not.toMatch(/"cancelled"|"fallback"/);
    expect(detail).toContain('order.status === "completed" ? -1 : TIMELINE_STEPS.indexOf(order.status)');
    expect(detail).toMatch(/currentStep < 0 \? [\s\S]*?ORDER_STATUS_LABELS\[order.status\][\s\S]*?: TIMELINE_STEPS.map/);
    expect(detail).toContain("<MarketplaceOrderHistory");
    expect(ORDER_STATUS_LABELS.in_execution).toBe("In Delivery");
  });
});
