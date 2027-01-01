import { describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { TrpcContext } from "../server/_core/context";
import { visibleMarketplaceText } from "../server/marketplace-visible-text";
import { p2pRouter } from "../server/p2p-router";
import { MARKETPLACE_CATEGORY_POLICIES } from "../shared/marketplace-policy";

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

  it("reports an unavailable clock before querying or counting offers", async () => {
    const select = vi.fn().mockReturnValueOnce({ from: async () => [] });
    db.getDb.mockResolvedValueOnce({ transaction: async (run: (tx: { select: typeof select }) => unknown) => run({ select }) });

    await expect(api.publicCommunityOffers({ zone: "QA zone" })).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "Community offers are unavailable.",
    });
    expect(select).toHaveBeenCalledOnce();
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
    const select = vi.fn()
      .mockReturnValueOnce({ from: async () => [{ epochSeconds: 1797897600 }] })
      .mockReturnValueOnce(offersQuery).mockReturnValueOnce(countQuery);
    db.getDb.mockResolvedValueOnce({ transaction: async (run: (tx: { select: typeof select }) => unknown) => run({ select }) });
    await expect(api.publicCommunityOffers({ zone: "QA zone" })).resolves.toEqual({ offers: [], total: 0 });
  });

  it("returns only bounded first-party paths with matching listing and owner attachments", async () => {
    const valid = [1, 2, 3, 4].map((id) => `/api/p2p-media/00000000-0000-0000-0000-00000000000${id}`);
    const localPathWithQuery = `${valid[1]}?legacy=private`;
    const imageUrls = ["https://example.test/legacy-photo", valid[0], valid[0].toUpperCase(), localPathWithQuery, ...valid.slice(1)];
    const offersQuery = {
      from: () => offersQuery,
      where: () => offersQuery,
      orderBy: () => offersQuery,
      limit: () => offersQuery,
      offset: async () => [{ id: 37, ownerId: 7, category: "Other", description: "\u200b\u2060", imageUrls }],
    };
    const countQuery = { from: () => countQuery, where: async () => [{ count: 1 }] };
    const attachmentQuery = { from: () => attachmentQuery, where: vi.fn(async (_condition: SQL) => [
      { mediaUid: valid[0].split("/").at(-1), listingId: 38, ownerId: 7 },
      { mediaUid: valid[1].split("/").at(-1), listingId: 37, ownerId: 8 },
      { mediaUid: valid[2].split("/").at(-1), listingId: 37, ownerId: 7 },
    ]) };
    const select = vi.fn()
      .mockReturnValueOnce({ from: async () => [{ epochSeconds: 1797897600 }] })
      .mockReturnValueOnce(offersQuery).mockReturnValueOnce(countQuery).mockReturnValueOnce(attachmentQuery);
    db.getDb.mockResolvedValueOnce({ transaction: async (run: (tx: { select: typeof select }) => unknown) => run({ select }) });

    await expect(api.publicCommunityOffers({ zone: "QA zone", listingId: 37 })).resolves.toEqual({
      offers: [{ id: 37, category: "Other", description: null, imageUrls: [valid[2]], foodSafety: null, foodDisclosureRevision: null }],
      total: 1,
    });
  });

  it("applies the same listing, zone, approval, expiry, category, price and readable-title filters to both reads", async () => {
    const offersQuery = {
      from: () => offersQuery,
      where: vi.fn((_condition: SQL) => offersQuery),
      orderBy: () => offersQuery,
      limit: () => offersQuery,
      offset: async () => [],
    };
    const countQuery = { from: () => countQuery, where: vi.fn(async (_condition: SQL) => [{ count: 0 }]) };
    const select = vi.fn()
      .mockReturnValueOnce({ from: async () => [{ epochSeconds: 1797897600 }] })
      .mockReturnValueOnce(offersQuery).mockReturnValueOnce(countQuery);
    const transaction = vi.fn(async (run: (tx: { select: typeof select }) => unknown) => run({ select }));
    db.getDb.mockResolvedValueOnce({ transaction });
    await expect(api.publicCommunityOffers({ zone: "QA zone", listingId: 37, limit: 1 })).resolves.toEqual({ offers: [], total: 0 });

    for (const [condition] of [...offersQuery.where.mock.calls, ...countQuery.where.mock.calls]) {
      const { sql, params } = new MySqlDialect().sqlToQuery(condition);
      expect(sql).toContain("`status` = ?");
      expect(sql).toContain("cast(lower(trim(regexp_replace(`p2pCommunityListings`.`zone`, ?, ' '))) as binary) = cast(lower(?) as binary)");
      expect(sql).toContain("`expiresAt` > ?");
      expect(sql).toContain("cast(lower(convert(replace(regexp_replace(`p2pCommunityListings`.`category`");
      expect(sql).toContain("`offerType` in (?, ?)");
      expect(sql).toContain("`fixedPrice` is null");
      expect(sql).toContain("`offerType` = ?");
      expect(sql).toContain("`fixedPrice` > ?");
      expect(sql).toContain("cast(upper(trim(`p2pCommunityListings`.`currency`)) as binary) in");
      expect(sql).toContain("REGEXP_LIKE(`p2pCommunityListings`.`title`, ?, 'c')");
      expect(sql).toContain("REGEXP_LIKE(`p2pCommunityListings`.`zone`, ?, 'c')");
      expect(sql).toContain("`id` = ?");
      expect(params).toEqual([
        "approved", expect.any(String), "QA zone", "2026-12-22 00:00:00.000",
        expect.any(String), expect.any(String), expect.any(String),
        ...MARKETPLACE_CATEGORY_POLICIES.flatMap(({ id, label }) => [id, label.toLowerCase()]),
        "donation", "free_transfer", "fixed_price", "0.00", "PHP", "EUR", "USD", "RON", visibleMarketplaceText.source, visibleMarketplaceText.source, 37,
      ]);
    }
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "repeatable read", accessMode: "read only",
    });
    expect(offersQuery.where.mock.calls[0][0]).toBe(countQuery.where.mock.calls[0][0]);
    expect(offersQuery.where).toHaveBeenCalledTimes(1);
    expect(countQuery.where).toHaveBeenCalledTimes(1);
  });
});
