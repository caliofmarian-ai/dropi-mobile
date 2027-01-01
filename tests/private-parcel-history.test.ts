import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { auditLogs, users } from "../drizzle/schema";
import { p2pParcelRequests, type InsertP2pParcelRequest } from "../drizzle/p2p-schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";
import { visibleMarketplaceText } from "../server/marketplace-visible-text";

const db = vi.hoisted(() => ({ getDb: vi.fn(), createAuditLog: vi.fn() }));
vi.mock("../server/db", () => db);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

function customer(id: number, phantom = false) {
  return p2pRouter.createCaller({
    user: { id, role: "user", dropiRole: "customer", channel: "C1", isActive: true },
    session: { userId: id, isPhantom: phantom, phantomAdminId: phantom ? 1 : null },
    req: { headers: {} },
    res: {},
  } as TrpcContext);
}

describe("Private parcel history", () => {
  beforeEach(() => {
    db.getDb.mockReset();
    db.createAuditLog.mockClear();
  });

  it("rejects a history key that belongs to a different account before querying", async () => {
    await expect(customer(11).myPrivateParcels({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
  });

  it("rejects submission from a draft belonging to another account before any write", async () => {
    await expect(customer(11).createPrivateParcel({
      viewerId: 12,
      pickupAddress: "Synthetic pickup",
      deliveryAddress: "Synthetic destination",
      packageDescription: "Synthetic parcel",
      weightGrams: 250,
      zone: "QA zone",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it("queries by the authenticated owner for both keyed and legacy reads", async () => {
    const orderBy = vi.fn(async (_date: SQL, _id: SQL) => [{ parcel: null }]);
    const where = vi.fn((_condition: SQL) => ({ orderBy }));
    const leftJoin = vi.fn((_table: unknown, _condition: SQL) => ({ where }));
    db.getDb.mockResolvedValue({ select: () => ({ from: () => ({ leftJoin }) }) });

    await expect(customer(11).myPrivateParcels({ viewerId: 11 })).resolves.toEqual([]);
    await expect(customer(12).myPrivateParcels({ viewerId: 12 })).resolves.toEqual([]);
    await expect(customer(11).myPrivateParcels()).resolves.toEqual([]);
    expect(where.mock.calls.map(([condition]) => new MySqlDialect().sqlToQuery(condition))).toEqual(
      [11, 12, 11].map((id) => expect.objectContaining({
        sql: "(`users`.`id` = ? and `users`.`isActive` = ? and `users`.`channel` = ? and `users`.`dropiRole` = ?)",
        params: [id, true, "C1", "customer"],
      })),
    );
    expect(leftJoin.mock.calls.map(([, condition]) => new MySqlDialect().sqlToQuery(condition).sql))
      .toEqual(Array(3).fill("`p2pParcelRequests`.`ownerId` = `users`.`id`"));
    expect(orderBy.mock.calls.map((columns) => columns.map((column) => new MySqlDialect().sqlToQuery(column).sql)))
      .toEqual(Array.from({ length: 3 }, () => ["`p2pParcelRequests`.`createdAt` desc", "`p2pParcelRequests`.`id` desc"]));
  });

  it("only projects points with readable addresses for an opted-in personal session with a current non-agent account", async () => {
    const select = vi.fn((_shape: { parcel: { pickupLocation: SQL; deliveryLocation: SQL } }) => ({
      from: () => ({ leftJoin: () => ({ where: () => ({ orderBy: async () => [{ parcel: null }] }) }) }),
    }));
    db.getDb.mockResolvedValue({ select });
    const input = { viewerId: 11, includeLocations: true };
    await customer(11).myPrivateParcels(input);
    await customer(11, true).myPrivateParcels(input);
    await customer(11).myPrivateParcels({ viewerId: 11, includeLocations: false });
    await customer(11).myPrivateParcels();

    const project = new MySqlDialect();
    const [personal, ...restricted] = select.mock.calls.map(([{ parcel }]) =>
      [parcel.pickupLocation, parcel.deliveryLocation].map(point => project.sqlToQuery(point)),
    );
    expect(personal).toEqual(["pickup", "delivery"].map(endpoint => expect.objectContaining({
      sql: "JSON_EXTRACT(CASE WHEN `users`.`isAIAgent` = ? AND REGEXP_LIKE(`p2pParcelRequests`.`" + endpoint
        + "Address`, ?, 'c') THEN `p2pParcelRequests`.`" + endpoint + "Location` END, '$')",
      params: [false, visibleMarketplaceText.source],
    })));
    expect(restricted).toEqual(Array.from({ length: 3 }, () => Array.from({ length: 2 }, () =>
      expect.objectContaining({ sql: "NULL", params: [] }),
    )));
  });

  it.each([
    ["account was erased", { isActive: false, dropiRole: "customer", channel: "C1", zone: "Synthetic zone" }],
    ["role was changed", { isActive: true, dropiRole: "merchant", channel: "C1", zone: "Synthetic zone" }],
    ["channel was changed", { isActive: true, dropiRole: "customer", channel: "C2", zone: "Synthetic zone" }],
    ["operating zone was changed", { isActive: true, dropiRole: "customer", channel: "C1", zone: "Another zone" }],
    ["saved operating zone is empty", { isActive: true, dropiRole: "customer", channel: "C1", zone: "" }],
    ["saved operating zone is whitespace", { isActive: true, dropiRole: "customer", channel: "C1", zone: " \t\u00a0 " }],
  ])("rejects a parcel with precise locations if the %s after the request context was read", async (_reason, savedOwner) => {
    const caller = p2pRouter.createCaller({
      user: { id: 11, role: "user", dropiRole: "customer", channel: "C1", isActive: true },
      session: { userId: 11, isPhantom: false, phantomAdminId: null },
      req: { headers: {} },
      res: {},
    } as TrpcContext);
    const insert = vi.fn();
    const lock = vi.fn(async () => [savedOwner]);
    const tx = { insert, select: () => ({ from: () => ({ where: () => ({ for: lock }) }) }) };
    db.getDb.mockResolvedValue({ transaction: (callback: (connection: typeof tx) => unknown) => callback(tx) });

    await expect(caller.createPrivateParcel({
      viewerId: 11, pickupAddress: "Synthetic pickup", deliveryAddress: "Synthetic destination",
      packageDescription: "Synthetic parcel", zone: "Synthetic zone", weightGrams: 100,
      pickupLocation: { latitude: 10, longitude: 20 },
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(lock).toHaveBeenCalledWith("update");
    expect(insert).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it("acknowledges the same owner attempt without inserting or auditing twice", async () => {
    const records: Array<InsertP2pParcelRequest & { id: number }> = [];
    const selectSaved = vi.fn((condition: SQL) => ({
      limit: async () => {
        const [ownerId, requestUid] = new MySqlDialect().sqlToQuery(condition).params;
        return records.filter((row) => row.ownerId === ownerId && row.requestUid === requestUid);
      },
    }));
    const log = vi.fn(async (_input: unknown) => undefined);
    const insertParcel = vi.fn((row: InsertP2pParcelRequest) => ({
      $returningId: async () => {
        const id = records.length + 21;
        records.push({ ...row, id });
        return [{ id }];
      },
    }));
    const lockOwner = vi.fn(async () => [{ isActive: true, dropiRole: "customer", channel: "C1", zone: "QA zone" }]);
    const tx = {
      select: () => ({ from: (table: unknown) => ({
        where: (condition: SQL) => table === users ? { for: lockOwner } : selectSaved(condition),
      }) }),
      insert: (table: unknown) => ({ values: table === p2pParcelRequests ? insertParcel : log }),
    };
    db.getDb.mockResolvedValue({ transaction: (callback: (connection: typeof tx) => unknown) => callback(tx) });
    const input = {
      viewerId: 11, attemptId: "test-draft-reference-11-2222", pickupAddress: "Synthetic pickup",
      deliveryAddress: "Synthetic destination", packageDescription: "Synthetic parcel", zone: "QA zone", weightGrams: 250,
    };
    const first = await customer(11).createPrivateParcelWithReference(input);
    await expect(customer(11).createPrivateParcelWithReference(input)).resolves.toEqual(first);
    await expect(customer(11).createPrivateParcelWithReference({ ...input, weightGrams: 251 }))
      .rejects.toMatchObject({ code: "CONFLICT" });
    await expect(customer(12).createPrivateParcelWithReference(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(insertParcel).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
    expect(lockOwner).toHaveBeenCalledTimes(3);
    expect(lockOwner).toHaveBeenLastCalledWith("update");
    expect(new MySqlDialect().sqlToQuery(selectSaved.mock.calls[0][0]).params).toEqual([11, first.requestUid]);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ action: "p2p.private_parcel.created", resourceId: "21" }));

    records[0].status = "cancelled";
    await expect(customer(11).createPrivateParcelWithReference(input)).resolves.toEqual({ ...first, status: "cancelled" });
    expect(insertParcel).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();

    const independent = await customer(12).createPrivateParcelWithReference({ ...input, viewerId: 12 });
    expect(independent.requestUid).not.toBe(first.requestUid);
    expect(records.map((row) => row.ownerId)).toEqual([11, 12]);
  });

  it("reports an unavailable store without treating the history as empty", async () => {
    db.getDb.mockResolvedValueOnce(null);
    await expect(customer(11).myPrivateParcels({ viewerId: 11 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("rejects a cancellation confirmed by another account before accessing the store", async () => {
    await expect(customer(11).cancelPrivateParcel({ requestId: 21, viewerId: 12 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(db.getDb).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it("requires a personal customer session before looking up a cancellation", async () => {
    await expect(customer(11, true).cancelPrivateParcel({ requestId: 21, viewerId: 11 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(db.getDb).not.toHaveBeenCalled();
  });

  const activeCancellingAccount = { isActive: true, isAIAgent: false, dropiRole: "customer", channel: "C1" };

  function mockCancellationReads(
    readRequest: (condition: SQL) => unknown,
    owner: typeof activeCancellingAccount | null = activeCancellingAccount,
  ) {
    const lockAccount = vi.fn(async (_mode: string) => owner ? [owner] : []);
    const readAccount = vi.fn((_condition: SQL) => ({ for: lockAccount }));
    return {
      select: () => ({ from: (table: unknown) => ({ where: table === users ? readAccount : readRequest }) }),
      readAccount,
      lockAccount,
    };
  }

  it.each([
    { ...activeCancellingAccount, isActive: false },
    { ...activeCancellingAccount, isAIAgent: true },
    { ...activeCancellingAccount, dropiRole: "merchant" },
    { ...activeCancellingAccount, channel: "C2" },
    null,
  ])("leaves the parcel and its audit unchanged when the current account is ineligible (%j)", async (owner) => {
    const readRequest = vi.fn();
    const { select, lockAccount } = mockCancellationReads(readRequest, owner);
    const update = vi.fn();
    const insert = vi.fn();
    const tx = { select, update, insert };
    db.getDb.mockResolvedValue({ transaction: (callback: (connection: typeof tx) => unknown) => callback(tx) });

    await expect(customer(11).cancelPrivateParcel({ requestId: 21, viewerId: 11 }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(lockAccount).toHaveBeenCalledWith("update");
    expect(readRequest).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("confirms a repeated cancellation without writing a second domain audit", async () => {
    const where = vi.fn<(condition: SQL) => Promise<[{ affectedRows: number }]>>()
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 0 }]);
    const readOwner = vi.fn((_condition: SQL) => ({ limit: async () => [{ status: "cancelled" }] }));
    const values = vi.fn().mockResolvedValue(undefined);
    const insert = vi.fn(() => ({ values }));
    const { select, readAccount, lockAccount } = mockCancellationReads(readOwner);
    const tx = {
      insert,
      select,
      update: () => ({ set: () => ({ where }) }),
    };
    db.getDb.mockResolvedValue({ transaction: (callback: (connection: typeof tx) => unknown) => callback(tx) });

    const input = { requestId: 21, viewerId: 11 };
    await expect(customer(11).cancelPrivateParcel(input)).resolves.toEqual({ success: true });
    expect(readOwner).not.toHaveBeenCalled();
    expect(new MySqlDialect().sqlToQuery(readAccount.mock.calls[0][0])).toMatchObject({
      sql: expect.stringContaining("`users`.`id` = ?"),
      params: [11],
    });
    expect(lockAccount).toHaveBeenCalledWith("update");
    expect(lockAccount.mock.invocationCallOrder[0]).toBeLessThan(where.mock.invocationCallOrder[0]);
    await expect(customer(11).cancelPrivateParcel(input)).resolves.toEqual({ success: true });
    expect(insert).toHaveBeenCalledOnce();
    expect(insert).toHaveBeenCalledWith(auditLogs);
    expect(values).toHaveBeenCalledOnce();
    expect(values).toHaveBeenCalledWith(expect.objectContaining({
      action: "p2p.private_parcel.cancelled", resourceId: "21", userId: 11, channel: "C1", retentionClass: "operational",
    }));
    expect(readOwner).toHaveBeenCalledOnce();
    expect(new MySqlDialect().sqlToQuery(readOwner.mock.calls[0][0])).toMatchObject({
      sql: expect.stringMatching(/id.*ownerId/), params: [21, 11],
    });
  });

  it("keeps an absent or unrelated request unavailable to the cancelling account", async () => {
    const insert = vi.fn();
    const tx = {
      insert,
      select: mockCancellationReads(() => ({ limit: async () => [] })).select,
      update: () => ({ set: () => ({ where: async () => [{ affectedRows: 0 }] }) }),
    };
    db.getDb.mockResolvedValue({ transaction: (callback: (connection: typeof tx) => unknown) => callback(tx) });
    await expect(customer(12).cancelPrivateParcel({ requestId: 21, viewerId: 12 }))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(insert).not.toHaveBeenCalled();
  });

  it("only updates and audits cancellation while the owner's request is still initiated", async () => {
    const request = { id: 21, ownerId: 11, status: "initiated" };
    const where = vi.fn<(condition: SQL) => Promise<[{ affectedRows: number }]>>()
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const values = vi.fn().mockResolvedValue(undefined);
    const insert = vi.fn(() => ({ values }));
    const tx = {
      insert,
      select: mockCancellationReads(() => ({ limit: async () => [request] })).select,
      update: () => ({ set: () => ({ where }) }),
    };
    db.getDb.mockResolvedValue({ transaction: (callback: (connection: typeof tx) => unknown) => callback(tx) });

    await expect(customer(11).cancelPrivateParcel({ requestId: 21 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(insert).not.toHaveBeenCalled();
    await expect(customer(11).cancelPrivateParcel({ requestId: 21, viewerId: 11 })).resolves.toEqual({ success: true });
    expect(insert).toHaveBeenCalledOnce();

    for (const [condition] of where.mock.calls) {
      expect(new MySqlDialect().sqlToQuery(condition)).toMatchObject({
        sql: expect.stringMatching(/id.*ownerId.*status/),
        params: [21, 11, "initiated"],
      });
    }
  });
});
