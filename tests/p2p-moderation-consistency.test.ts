import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";

const dbMock = vi.hoisted(() => ({
  getDb: vi.fn(),
  createAuditLog: vi.fn(),
}));

vi.mock("../server/db", () => dbMock);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const listing = {
  id: 11,
  status: "pending_review",
  category: "Other",
  itemCondition: "used",
  policyVersion: "test-policy",
  attestedAt: new Date("2026-01-01T00:00:00Z"),
  attestationData: {
    rulesAccepted: true,
    truthfulListing: true,
    authorizedToOffer: true,
    notProhibitedRestricted: true,
    moderationAcknowledged: true,
  },
  imageUrls: ["/test.jpg"],
  foodSafety: null,
  expiresAt: new Date("2100-01-01T00:00:00Z"),
};

function moderator(id: number) {
  return p2pRouter.createCaller({
    user: { id, role: "admin", dropiRole: "system_administrator", channel: "ADMIN", isActive: true },
    req: { headers: {}, ip: "127.0.0.1" },
    res: {},
  } as TrpcContext);
}

function mockListingStore(row: Omit<typeof listing, "attestationData" | "foodSafety"> & {
  attestationData: Partial<typeof listing.attestationData> | null;
  foodSafety: unknown;
} = listing) {
  const where = vi.fn<(condition: SQL) => Promise<[{ affectedRows: number }]>>();
  const set = vi.fn(() => ({ where }));
  dbMock.getDb.mockResolvedValue({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }),
    update: () => ({ set }),
  });
  return where;
}

describe("Community Offer moderation consistency", () => {
  beforeEach(() => vi.clearAllMocks());

  it("binds the moderator queue and decisions to the authenticated reviewer", async () => {
    await expect(moderator(1).pendingCommunityOffers({ viewerId: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(moderator(1).moderateCommunityOffer({ viewerId: 2, listingId: 11, action: "approve" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMock.getDb).not.toHaveBeenCalled();

    dbMock.getDb.mockResolvedValue({
      select: () => ({ from: () => ({ where: () => ({ orderBy: async () => [listing] }) }) }),
    });
    await expect(moderator(1).pendingCommunityOffers({ viewerId: 1 })).resolves.toEqual([listing]);
    await expect(moderator(1).pendingCommunityOffers()).resolves.toEqual([listing]);
  });

  it("blocks approval of incomplete stored declarations before writing or auditing a decision", async () => {
    const where = mockListingStore({ ...listing, attestationData: { rulesAccepted: true } });
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Complete seller declarations are required before approval.",
    });
    expect(where).not.toHaveBeenCalled();
    expect(dbMock.createAuditLog).not.toHaveBeenCalled();
  });

  it("blocks approval of prepared food that has no stored use-by declaration", async () => {
    const where = mockListingStore({
      ...listing,
      category: "Food & Groceries",
      itemCondition: "prepared",
      foodSafety: { ingredients: "Rice", allergens: "None declared", storageInstructions: "Keep chilled" },
    });
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Prepared food listings require a use-by or consumption date before approval.",
    });
    expect(where).not.toHaveBeenCalled();
    expect(dbMock.createAuditLog).not.toHaveBeenCalled();
  });

  it("records one decision and one audit event when two pending snapshots are reviewed", async () => {
    const where = mockListingStore()
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 0 }]);

    const outcomes = await Promise.allSettled([
      moderator(1).moderateCommunityOffer({ listingId: 11, action: "reject", note: "QA reason" }),
      moderator(2).moderateCommunityOffer({ listingId: 11, action: "approve" }),
    ]);

    const accepted = outcomes.filter((result) => result.status === "fulfilled");
    expect(accepted).toHaveLength(1);
    expect(outcomes.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "CONFLICT" },
    });
    expect(dbMock.createAuditLog).toHaveBeenCalledTimes(1);
    expect(dbMock.createAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: `p2p.community_offer.${accepted[0]?.value.status}`,
    }));

    const queries = where.mock.calls.map(([condition]) => new MySqlDialect().sqlToQuery(condition));
    expect(queries).toHaveLength(2);
    for (const query of queries) {
      expect(query.sql).toMatch(/`id` = \?[\s\S]*`status` = \?/);
      expect(query.params).toEqual([11, "pending_review"]);
    }
    expect(queries.filter(({ sql }) => /`expiresAt` > CURRENT_TIMESTAMP/.test(sql))).toHaveLength(1);
  });
});
