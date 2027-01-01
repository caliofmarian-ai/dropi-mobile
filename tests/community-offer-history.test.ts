import { QueryClient } from "@tanstack/react-query";
import { createTRPCClient } from "@trpc/client";
import { createTRPCQueryUtils } from "@trpc/react-query";
import type { AppRouter } from "../server/routers";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs, users } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";

const db = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", () => db);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const context = {
  user: { id: 11, role: "user", dropiRole: "customer", channel: "C1", isActive: true },
  session: { userId: 11, isPhantom: false, phantomAdminId: null },
  req: { headers: {} },
  res: {},
} as TrpcContext;
const api = p2pRouter.createCaller(context);

describe("Community Offer history", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects a viewer identifier that differs from the authenticated owner", async () => {
    await expect(api.myCommunityOffers({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
  });

  it("invalidates the owner's actual tRPC query while keeping the other account's history fresh", async () => {
    const cache = new QueryClient();
    const utils = createTRPCQueryUtils({ client: createTRPCClient<AppRouter>({ links: [] }), queryClient: cache });
    const owner = { viewerId: 11 };
    const other = { viewerId: 12 };
    const history = utils.p2p.myCommunityOffers;
    history.setData(owner, []);
    history.setData(other, []);
    await history.invalidate(owner);
    expect(cache.getQueryState(history.queryOptions(owner).queryKey)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(history.queryOptions(other).queryKey)?.isInvalidated).toBe(false);
  });

  it("reports an unavailable store as a failed read", async () => {
    db.getDb.mockResolvedValueOnce(null);
    await expect(api.myCommunityOffers({ viewerId: 11 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("uses the authenticated owner filter for both current and legacy clients", async () => {
    const where = vi.fn((_condition: SQL) => ({ orderBy: async () => [{ offer: null }] }));
    const leftJoin = vi.fn((_table: unknown, _condition: SQL) => ({ where }));
    const tx = { select: () => ({ from: () => ({ leftJoin }) }) };
    const transaction = vi.fn((run: (database: typeof tx) => Promise<unknown>) => run(tx));
    db.getDb.mockResolvedValueOnce({ transaction }).mockResolvedValueOnce({ transaction });
    await expect(api.myCommunityOffers({ viewerId: 11 })).resolves.toEqual([]);
    await expect(api.myCommunityOffers()).resolves.toEqual([]);
    const dialect = new MySqlDialect();
    for (const [, condition] of leftJoin.mock.calls) {
      expect(dialect.sqlToQuery(condition).sql).toBe("`p2pCommunityListings`.`ownerId` = `users`.`id`");
    }
    for (const [condition] of where.mock.calls) {
      expect(dialect.sqlToQuery(condition)).toMatchObject({
        sql: "(`users`.`id` = ? and `users`.`isActive` = ? and `users`.`channel` = ? and `users`.`dropiRole` = ?)",
        params: [11, true, "C1", "customer"],
      });
    }
    expect(where).toHaveBeenCalledTimes(2);
    expect(transaction).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "repeatable read", accessMode: "read only" });
  });
});

describe("Community Offer closure from owner history", () => {
  beforeEach(() => vi.clearAllMocks());

  const activeOwner = { isActive: true, isAIAgent: false, dropiRole: "customer", channel: "C1" };

  function mockClosure(
    affectedRows: number,
    storedStatus?: "closed" | "rejected",
    owner: typeof activeOwner | null = activeOwner,
  ) {
    const lockOwner = vi.fn(async (_mode: string) => owner ? [owner] : []);
    const readOwner = vi.fn((_condition: SQL) => ({ for: lockOwner }));
    const write = vi.fn(async (_condition: SQL) => [{ affectedRows }]);
    const set = vi.fn((_values: { status: "closed" }) => ({ where: write }));
    const read = vi.fn((_condition: SQL) => ({
      limit: async () => storedStatus ? [{ status: storedStatus }] : [],
    }));
    const auditValues = vi.fn(async () => {});
    const transaction = {
      update: () => ({ set }),
      select: () => ({ from: (table: unknown) => ({ where: table === users ? readOwner : read }) }),
      insert: vi.fn(() => ({ values: auditValues })),
    };
    db.getDb.mockResolvedValueOnce({ transaction: (run: (tx: typeof transaction) => Promise<unknown>) => run(transaction) });
    return { write, set, read, readOwner, lockOwner, auditValues, insert: transaction.insert };
  }

  it("rejects a closure confirmed by a different account before accessing listings", async () => {
    await expect(api.closeCommunityOffer({ listingId: 7, viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
  });

  it("requires a personal seller session before reading a listing for closure", async () => {
    const phantom = p2pRouter.createCaller({
      ...context, session: { ...context.session!, isPhantom: true, phantomAdminId: 1 },
    });
    await expect(phantom.closeCommunityOffer({ listingId: 7, viewerId: 11 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(db.getDb).not.toHaveBeenCalled();
  });

  it.each([
    { ...activeOwner, isActive: false },
    { ...activeOwner, isAIAgent: true },
    { ...activeOwner, dropiRole: "merchant" },
    { ...activeOwner, channel: "C2" },
    null,
  ])("keeps the offer and its audit unchanged when the current account is ineligible (%j)", async (owner) => {
    const { write, read, lockOwner, auditValues } = mockClosure(1, undefined, owner);
    await expect(api.closeCommunityOffer({ listingId: 7, viewerId: 11 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(lockOwner).toHaveBeenCalledWith("update");
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(auditValues).not.toHaveBeenCalled();
  });

  it("writes only an eligible offer belonging to the caller and records the transition", async () => {
    const { write, set, read, readOwner, lockOwner, auditValues, insert } = mockClosure(1);
    await expect(api.closeCommunityOffer({ listingId: 7, viewerId: 11 })).resolves.toEqual({ success: true });
    expect(new MySqlDialect().sqlToQuery(readOwner.mock.calls[0][0])).toMatchObject({
      sql: expect.stringContaining("`users`.`id` = ?"),
      params: [11],
    });
    expect(lockOwner).toHaveBeenCalledWith("update");
    expect(lockOwner.mock.invocationCallOrder[0]).toBeLessThan(write.mock.invocationCallOrder[0]);
    expect(set).toHaveBeenCalledWith({ status: "closed" });
    expect(new MySqlDialect().sqlToQuery(write.mock.calls[0][0])).toMatchObject({
      sql: expect.stringContaining("`status` in (?, ?)"),
      params: [7, 11, "pending_review", "approved"],
    });
    expect(read).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledWith(auditLogs);
    expect(auditValues).toHaveBeenCalledOnce();
    expect(auditValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "p2p.community_offer.closed",
      resourceId: "7",
      userId: 11,
    }));
  });

  it("preserves a rejection that was recorded since the owner loaded history", async () => {
    const { read, auditValues } = mockClosure(0, "rejected");
    await expect(api.closeCommunityOffer({ listingId: 7 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(new MySqlDialect().sqlToQuery(read.mock.calls[0][0])).toMatchObject({
      sql: expect.stringContaining("`ownerId` = ?"),
      params: [7, 11],
    });
    expect(auditValues).not.toHaveBeenCalled();
  });

  it("acknowledges an already closed offer for a legacy client without a second transition", async () => {
    const { auditValues } = mockClosure(0, "closed");
    await expect(api.closeCommunityOffer({ listingId: 7 })).resolves.toEqual({ success: true });
    expect(auditValues).not.toHaveBeenCalled();
  });

  it("keeps a missing or foreign offer outside the caller's history", async () => {
    const { auditValues } = mockClosure(0);
    await expect(api.closeCommunityOffer({ listingId: 7 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(auditValues).not.toHaveBeenCalled();
  });
});
