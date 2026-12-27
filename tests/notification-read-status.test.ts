import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { users } from "../drizzle/schema";
import { notificationRouter } from "../server/notification-router";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", () => ({ getDb }));
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const caller = notificationRouter.createCaller({
  user: { id: 11, role: "user", dropiRole: "customer", channel: "C1", isActive: true },
  req: { headers: {} }, res: {},
} as TrpcContext);
const input = { viewerId: 11, notificationId: 29 };
const dialect = new MySqlDialect();

describe("Marking an inbox message as read", () => {
  beforeEach(() => getDb.mockReset());

  function mockInbox(affectedRows: number, stored: Array<{ id: number }> = []) {
    const write = vi.fn(async (_where: SQL) => [{ affectedRows }]);
    const read = vi.fn((_where: SQL) => ({ limit: async () => stored }));
    const readAccount = vi.fn((_where: SQL) => ({ for: async (_lock: "update") => [{ isActive: true }] }));
    const select = () => ({ from: (table: unknown) => ({ where: table === users ? readAccount : read }) });
    getDb.mockResolvedValueOnce({
      transaction: async (run: (tx: object) => Promise<unknown>) => run({
        update: () => ({ set: () => ({ where: write }) }),
        select,
      }),
    });
    return { write, readAccount, read };
  }

  it("confirms an unread message only through the account-scoped write", async () => {
    const { write, readAccount, read } = mockInbox(1);
    await expect(caller.markAsRead(input)).resolves.toEqual({ success: true });
    expect(dialect.sqlToQuery(write.mock.calls[0][0]).params).toEqual([29, 11, false]);
    expect(dialect.sqlToQuery(readAccount.mock.calls[0][0]).params).toEqual([11]);
    expect(read).not.toHaveBeenCalled();
  });

  it("allows an idempotent retry for a message already read", async () => {
    const { read } = mockInbox(0, [{ id: 29 }]);
    await expect(caller.markAsRead(input)).resolves.toEqual({ success: true });
    expect(dialect.sqlToQuery(read.mock.calls[0][0]).params).toEqual([29, 11]);
  });

  it("returns unavailable when the owner-scoped lookup has no message", async () => {
    const { read } = mockInbox(0);
    await expect(caller.markAsRead(input)).rejects.toMatchObject({
      code: "NOT_FOUND", message: "This notification is no longer available.",
    });
    expect(dialect.sqlToQuery(read.mock.calls[0][0]).params).toEqual([29, 11]);
  });

  it("rejects a stale viewer before any database access", async () => {
    await expect(caller.markAsRead({ ...input, viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).not.toHaveBeenCalled();
  });
});
