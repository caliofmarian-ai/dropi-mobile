import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";

const db = vi.hoisted(() => ({ getDb: vi.fn(), createAuditLog: vi.fn() }));
vi.mock("../server/db", () => db);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const api = p2pRouter.createCaller({
  user: { id: 11, role: "user", dropiRole: "customer", channel: "C1", isActive: true },
  req: { headers: {} },
  res: {},
} as TrpcContext);

describe("Community Offer history", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects a viewer identifier that differs from the authenticated owner", async () => {
    await expect(api.myCommunityOffers({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
  });

  it("reports an unavailable store as a failed read", async () => {
    db.getDb.mockResolvedValueOnce(null);
    await expect(api.myCommunityOffers({ viewerId: 11 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("uses the authenticated owner filter for both current and legacy clients", async () => {
    const where = vi.fn((_condition: SQL) => ({ orderBy: async () => [] }));
    db.getDb.mockResolvedValueOnce({ select: () => ({ from: () => ({ where }) }) });
    db.getDb.mockResolvedValueOnce({ select: () => ({ from: () => ({ where }) }) });
    await expect(api.myCommunityOffers({ viewerId: 11 })).resolves.toEqual([]);
    await expect(api.myCommunityOffers()).resolves.toEqual([]);
    for (const [condition] of where.mock.calls) {
      expect(new MySqlDialect().sqlToQuery(condition)).toMatchObject({
        sql: expect.stringContaining("`ownerId` = ?"),
        params: [11],
      });
    }
    expect(where).toHaveBeenCalledTimes(2);
  });
});
