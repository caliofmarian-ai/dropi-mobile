import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";

const db = vi.hoisted(() => ({ getDb: vi.fn(), createAuditLog: vi.fn() }));
vi.mock("../server/db", () => db);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const api = p2pRouter.createCaller({
  user: null,
  req: { headers: {} },
  res: {},
} as TrpcContext);

describe("Public Community Offer discovery availability", () => {
  it("reports an unavailable store as a failed read", async () => {
    db.getDb.mockResolvedValueOnce(null);
    await expect(api.publicCommunityOffers({ zone: "QA zone" })).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "Community offers are unavailable.",
    });
  });

  it("returns an empty result after a successful read and no eligible offers", async () => {
    const offersQuery = {
      from: () => offersQuery,
      where: () => offersQuery,
      orderBy: () => offersQuery,
      limit: () => offersQuery,
      offset: async () => [],
    };
    const countQuery = { from: () => countQuery, where: async () => [{ count: 0 }] };
    const select = vi.fn().mockReturnValueOnce(offersQuery).mockReturnValueOnce(countQuery);
    db.getDb.mockResolvedValueOnce({ select });
    await expect(api.publicCommunityOffers({ zone: "QA zone" })).resolves.toEqual({ offers: [], total: 0 });
  });
});
