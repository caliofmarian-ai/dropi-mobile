import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";

const db = vi.hoisted(() => ({ getDb: vi.fn(), createAuditLog: vi.fn() }));
vi.mock("../server/db", () => db);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

function customer(id: number) {
  return p2pRouter.createCaller({
    user: { id, role: "user", dropiRole: "customer", channel: "C1", isActive: true },
    req: { headers: {} },
    res: {},
  } as TrpcContext);
}

describe("Private parcel history", () => {
  beforeEach(() => {
    db.getDb.mockReset();
  });

  it("rejects a history key that belongs to a different account before querying", async () => {
    await expect(customer(11).myPrivateParcels({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
  });

  it("queries by the authenticated owner for both keyed and legacy reads", async () => {
    const where = vi.fn((_condition: SQL) => ({ orderBy: async () => [] }));
    db.getDb.mockResolvedValue({ select: () => ({ from: () => ({ where }) }) });

    await expect(customer(11).myPrivateParcels({ viewerId: 11 })).resolves.toEqual([]);
    await expect(customer(12).myPrivateParcels({ viewerId: 12 })).resolves.toEqual([]);
    await expect(customer(11).myPrivateParcels()).resolves.toEqual([]);
    expect(where.mock.calls.map(([condition]) => new MySqlDialect().sqlToQuery(condition))).toEqual(
      [11, 12, 11].map((id) => expect.objectContaining({
        sql: expect.stringContaining("`ownerId` = ?"),
        params: [id],
      })),
    );
  });

  it("reports an unavailable store without treating the history as empty", async () => {
    db.getDb.mockResolvedValueOnce(null);
    await expect(customer(11).myPrivateParcels({ viewerId: 11 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
