import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { p2pListingMedia } from "../drizzle/p2p-schema";
import { auditLogs, users } from "../drizzle/schema";
import { COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH, MARKETPLACE_MAX_IMAGE_BYTES, MARKETPLACE_MAX_LISTING_IMAGES, MARKETPLACE_LISTING_POLICY_VERSION } from "../shared/marketplace-policy";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";

const dbMock = vi.hoisted(() => ({
  getDb: vi.fn(),
  createAuditLog: vi.fn(),
}));

vi.mock("../server/db", () => dbMock);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const mediaUid = "1f682440-0c44-4e56-a15b-9fd636071741";
const photoPath = `/api/p2p-media/${mediaUid}`;
const dataBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC";
const byteLength = Buffer.from(dataBase64, "base64").length;

const listing = {
  id: 11,
  ownerId: 55,
  title: "Cărți pentru școală",
  status: "pending_review",
  offerType: "donation",
  fixedPrice: null,
  currency: "RON",
  zone: "QA operating zone",
  category: "Other",
  itemCondition: "used",
  policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
  attestedAt: new Date("2026-01-01T00:00:00Z"),
  attestationData: {
    rulesAccepted: true,
    truthfulListing: true,
    authorizedToOffer: true,
    notProhibitedRestricted: true,
    moderationAcknowledged: true,
  },
  imageUrls: [photoPath],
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

function mockListingStore(row: Omit<typeof listing, "attestationData" | "foodSafety" | "policyVersion"> & {
  policyVersion: string;
  attestationData: Partial<typeof listing.attestationData> | null;
  foodSafety: unknown;
  moderatedBy?: number;
  moderationNote?: string;
  moderatedAt?: Date;
} = listing, photoCount = 1) {
  const where = vi.fn<(condition: SQL) => Promise<[{ affectedRows: number }]>>();
  const set = vi.fn(() => ({ where }));
  const auditValues = vi.fn().mockResolvedValue(undefined);
  const approvalRead = vi.fn(async () => [{ id: row.id }]);
  const clockRead = vi.fn(async () => [{ epochSeconds: Math.floor(Date.now() / 1000) }]);
  const listingLock = vi.fn(async (_mode: string) => [row]);
  const reviewerLock = vi.fn(async (_mode: string) => [{ dropiRole: "system_administrator", isAIAgent: false }]);
  const sellerLock = vi.fn(async (_mode: string): Promise<Array<{ id: number; zone: string | null }>> => [
    { id: row.ownerId, zone: row.zone },
  ]);
  const photoLock = vi.fn(async (_mode: string) => Array.from({ length: photoCount }, () => ({ byteLength, dataBase64 })));
  const photoFilter = vi.fn((_condition: SQL) => ({ for: photoLock }));
  const tx = {
    update: () => ({ set }),
    insert: vi.fn(() => ({ values: auditValues })),
    select: (fields?: Record<string, unknown>) => ({
      from: (table: unknown) => ({
        where: table === p2pListingMedia ? photoFilter
          : () => ({
            for: table === users ? reviewerLock : listingLock,
            limit: fields && "ownerId" in fields ? async () => [{ ownerId: row.ownerId }]
              : table === users && fields && "id" in fields ? () => ({ for: sellerLock })
              : fields && "epochSeconds" in fields ? clockRead : approvalRead,
          }),
      }),
    }),
  };
  dbMock.getDb.mockResolvedValue({
    transaction: (callback: (connection: typeof tx) => unknown) => callback(tx),
  });
  return Object.assign(where, { set, listingLock, reviewerLock, sellerLock, photoFilter, photoLock, auditValues, approvalRead, clockRead, insert: tx.insert });
}

describe("Community Offer moderation consistency", () => {
  beforeEach(() => vi.clearAllMocks());

  it("binds the moderator queue and decisions to the authenticated reviewer", async () => {
    await expect(moderator(1).pendingCommunityOffers({ viewerId: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(moderator(1).moderateCommunityOffer({ viewerId: 2, listingId: 11, action: "approve" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMock.getDb).not.toHaveBeenCalled();

    const orderBy = vi.fn().mockResolvedValue([{ offer: listing }]);
    const where = () => ({ orderBy });
    const leftJoin = () => ({ where });
    const database = {
      select: () => ({
        from: (table: unknown) => table === p2pListingMedia
          ? { where: async () => [{ mediaUid, listingId: listing.id, ownerId: listing.ownerId }] }
          : { leftJoin },
      }),
    };
    dbMock.getDb.mockResolvedValue({ transaction: (callback: (connection: typeof database) => unknown) => callback(database) });
    await expect(moderator(1).pendingCommunityOffers({ viewerId: 1 })).resolves.toEqual([listing]);
    await expect(moderator(1).pendingCommunityOffers()).resolves.toEqual([listing]);
    orderBy.mockResolvedValueOnce([{ offer: { ...listing, imageUrls: [
      "https://legacy.example/item.jpg", photoPath, photoPath.toUpperCase(),
    ] } }]);
    await expect(moderator(1).pendingCommunityOffers()).resolves.toEqual([
      { ...listing, imageUrls: ["", photoPath, ""] },
    ]);
    orderBy.mockResolvedValueOnce([{ offer: null }]);
    await expect(moderator(1).pendingCommunityOffers()).resolves.toEqual([]);
    orderBy.mockResolvedValueOnce([]);
    await expect(moderator(1).pendingCommunityOffers()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("checks the active seller before locking the offer for a new approval", async () => {
    const store = mockListingStore();
    store.sellerLock.mockResolvedValueOnce([]);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "The seller needs an active Channel 1 customer account before this Community Offer can be approved.",
    });
    expect(store.sellerLock).toHaveBeenCalledWith("share");
    expect(store.sellerLock.mock.invocationCallOrder[0]).toBeLessThan(store.listingLock.mock.invocationCallOrder[0]);
    expect(store.photoLock).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
    expect(store.insert).not.toHaveBeenCalled();
  });

  it.each(["Another operating zone", " \t\u00a0 "])("blocks new approval when the seller zone is %j", async (zone) => {
    const store = mockListingStore();
    store.sellerLock.mockResolvedValueOnce([{ id: listing.ownerId, zone }]);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "FORBIDDEN", message: "Community offers must use the account operating zone.",
    });
    expect(store.photoLock).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
    expect(store.insert).not.toHaveBeenCalled();
  });

  it("blocks approval of an invisible-only title before reading photos or writing", async () => {
    const store = mockListingStore({ ...listing, title: "\u200b\u2060" });
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("This offer has no readable title."),
    });
    expect(store.photoLock).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
    expect(store.insert).not.toHaveBeenCalled();
  });

  it("blocks a first approval for an unrecognized seller policy before touching photos or writing", async () => {
    const store = mockListingStore({ ...listing, policyVersion: "unknown-policy-version" });
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("review the current rules and submit the offer again"),
    });
    expect(store.photoLock).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
    expect(store.insert).not.toHaveBeenCalled();
  });

  it("allows a moderator to reject an offer with an unrecognized seller policy", async () => {
    const store = mockListingStore({ ...listing, policyVersion: "unknown-policy-version" })
      .mockResolvedValue([{ affectedRows: 1 }]);
    await expect(moderator(1).moderateCommunityOffer({
      listingId: 11, action: "reject", note: "Please submit under the current rules.",
    })).resolves.toEqual({ success: true, status: "rejected" });
    expect(store.photoLock).not.toHaveBeenCalled();
    expect(store.auditValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "p2p.community_offer.rejected",
      details: { note: "Please submit under the current rules.", policyVersion: "unknown-policy-version" },
    }));
  });

  it("blocks approval of incomplete stored declarations before writing or auditing a decision", async () => {
    const where = mockListingStore({ ...listing, attestationData: { rulesAccepted: true } });
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Complete seller declarations are required before approval.",
    });
    expect(where).not.toHaveBeenCalled();
    expect(where.insert).not.toHaveBeenCalled();
  });

  it.each(["", " \t\n\u00a0"])("keeps an offer without an operating zone pending (%j)", async (zone) => {
    const where = mockListingStore({ ...listing, zone }, 1);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("This offer has no operating zone."),
    });
    expect(where.photoFilter).not.toHaveBeenCalled();
    expect(where).not.toHaveBeenCalled();
    expect(where.insert).not.toHaveBeenCalled();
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
    expect(where.insert).not.toHaveBeenCalled();
  });

  it.each([
    { imageUrls: ["https://legacy.example/item.jpg"] },
    { imageUrls: ["https://legacy.example/item.jpg", photoPath] },
    { imageUrls: [photoPath, photoPath] },
    { imageUrls: [photoPath, photoPath.toUpperCase()] },
  ])("blocks approval of a gallery with unsupported or duplicate photos (%j)", async ({ imageUrls }) => {
    const where = mockListingStore({ ...listing, imageUrls }, 1);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("photo gallery has duplicate or unsupported entries"),
    });
    expect(where.photoFilter).not.toHaveBeenCalled();
    expect(where).not.toHaveBeenCalled();
    expect(where.insert).not.toHaveBeenCalled();
  });

  it.each([
    { imageUrls: [photoPath], photoCount: 0 },
    { imageUrls: [photoPath, "/api/p2p-media/8c30d9aa-6e26-49d5-9696-3ba645535e9e"], photoCount: 1 },
  ])("blocks approval when the public photo list lacks its stored evidence (%j)", async ({ imageUrls, photoCount }) => {
    const where = mockListingStore({ ...listing, imageUrls }, photoCount);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("photos are missing from this offer"),
    });
    expect(where).not.toHaveBeenCalled();
    expect(where.insert).not.toHaveBeenCalled();
  });

  it("approves a gallery at the photo limit when each photo matches the listing and seller", async () => {
    const galleryIds = Array.from({ length: MARKETPLACE_MAX_LISTING_IMAGES }, (_, index) =>
      `1f682440-0c44-4e56-a15b-9fd63607174${index}`);
    const imageUrls = galleryIds.map((id) => `/api/p2p-media/${id}`);
    const where = mockListingStore({ ...listing, imageUrls }, galleryIds.length)
      .mockResolvedValue([{ affectedRows: 1 }]);

    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" }))
      .resolves.toEqual({ success: true, status: "approved" });
    expect(where.listingLock).toHaveBeenCalledWith("update");
    expect(where.photoFilter).toHaveBeenCalledOnce();
    expect(where.photoLock).toHaveBeenCalledWith("update");
    expect(where.photoLock.mock.invocationCallOrder[0]).toBeLessThan(where.mock.invocationCallOrder[0]);
    const [condition] = where.photoFilter.mock.calls[0];
    const query = new MySqlDialect().sqlToQuery(condition);
    expect(query.sql).toMatch(/listingId.*ownerId.*mediaUid.*byteLength/);
    expect(query.params).toEqual([11, 55, ...galleryIds, 0, MARKETPLACE_MAX_IMAGE_BYTES]);
    expect(where.insert).toHaveBeenCalledOnce();
    expect(where.insert).toHaveBeenCalledWith(auditLogs);
  });

  it("blocks approval before writing if a stored photo cannot be decoded for display", async () => {
    const where = mockListingStore();
    const unreadable = Buffer.from("Not a photo");
    where.photoLock.mockResolvedValueOnce([{
      byteLength: unreadable.length,
      dataBase64: unreadable.toString("base64"),
    }]);

    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "A saved item photo could not be opened. Check the photos before approving this Community Offer.",
    });
    expect(where).not.toHaveBeenCalled();
    expect(where.insert).not.toHaveBeenCalled();
  });

  it("allows rejection when the offer lacks a governed photo", async () => {
    const where = mockListingStore({ ...listing, imageUrls: ["https://legacy.example/item.jpg"] }, 0)
      .mockResolvedValue([{ affectedRows: 1 }]);

    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "reject", note: "Missing item photo" }))
      .resolves.toEqual({ success: true, status: "rejected" });
    expect(where.photoFilter).not.toHaveBeenCalled();
    expect(where.approvalRead).not.toHaveBeenCalled();
  });

  it("rejects an oversized moderation reason before opening the database", async () => {
    const note = "x".repeat(COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH + 1);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "reject", note }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(dbMock.getDb).not.toHaveBeenCalled();
  });

  it("records a rejection reason at the maximum length without truncation", async () => {
    const where = mockListingStore().mockResolvedValue([{ affectedRows: 1 }]);
    const note = "x".repeat(COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "reject", note }))
      .resolves.toEqual({ success: true, status: "rejected" });
    expect(where.set).toHaveBeenCalledWith(expect.objectContaining({ moderationNote: note }));
    expect(where).toHaveBeenCalledOnce();
    expect(where.insert).toHaveBeenCalledOnce();
  });

  it("confirms the saved rejection only for its reviewer and original reason", async () => {
    const where = mockListingStore({
      ...listing, status: "rejected", moderatedBy: 1, moderationNote: "Missing item photo",
      moderatedAt: new Date("2026-01-03T11:00:00Z"),
    });
    const retry = { listingId: 11, action: "reject", note: "  Missing item photo  " } as const;

    await expect(moderator(1).moderateCommunityOffer(retry)).resolves.toEqual({ success: true, status: "rejected" });
    await expect(moderator(2).moderateCommunityOffer(retry)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(moderator(1).moderateCommunityOffer({ ...retry, note: "" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(moderator(1).moderateCommunityOffer({ ...retry, note: "Different reason" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(where).not.toHaveBeenCalled();
    expect(where.insert).not.toHaveBeenCalled();
  });

  it("reads only a recorded rejection belonging to the authenticated reviewer", async () => {
    const input = { viewerId: 1, listingId: 11 };
    await expect(moderator(2).myCommunityOfferRejection(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMock.getDb).not.toHaveBeenCalled();

    const rejectedAt = new Date("2026-01-03T11:00:00Z");
    const limit = vi.fn()
      .mockResolvedValueOnce([{ rejectedAt, reason: "Missing item photo" }])
      .mockResolvedValueOnce([{ rejectedAt: null, reason: null }])
      .mockResolvedValueOnce([{ rejectedAt: null, reason: "Missing item photo" }])
      .mockResolvedValueOnce([{ rejectedAt, reason: null }])
      .mockResolvedValueOnce([]);
    const where = () => ({ limit });
    const leftJoin = vi.fn((_table: unknown, _condition: SQL | undefined) => ({ where }));
    const db = { select: () => ({ from: () => ({ leftJoin }) }), update: vi.fn(), insert: vi.fn() };
    dbMock.getDb.mockResolvedValue(db);

    await expect(moderator(1).myCommunityOfferRejection(input))
      .resolves.toEqual({ rejectedAt, reason: "Missing item photo" });
    await expect(moderator(1).myCommunityOfferRejection(input)).resolves.toBeNull();
    await expect(moderator(1).myCommunityOfferRejection(input)).resolves.toBeNull();
    await expect(moderator(1).myCommunityOfferRejection(input)).resolves.toBeNull();
    await expect(moderator(1).myCommunityOfferRejection(input)).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(leftJoin).toHaveBeenCalledTimes(5);
    for (const [, condition] of leftJoin.mock.calls) {
      const query = new MySqlDialect().sqlToQuery(condition!);
      expect(query.sql).toMatch(/`id` = \?[\s\S]*`status` = \?[\s\S]*`moderatedBy` = \?/);
      expect(query.params).toEqual([11, "rejected", 1]);
    }
    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(dbMock.createAuditLog).not.toHaveBeenCalled();
  });

  it("checks current administrator access before locking the offer or recording its decision", async () => {
    const store = mockListingStore();
    store.reviewerLock.mockResolvedValueOnce([]);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(store.reviewerLock).toHaveBeenCalledWith("share");
    expect(store.listingLock).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
    expect(store.insert).not.toHaveBeenCalled();
  });

  it("fails the approval when the final read reports that the listing expired", async () => {
    const where = mockListingStore().mockResolvedValue([{ affectedRows: 1 }]);
    where.approvalRead.mockResolvedValue([]);

    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This offer expired while saving. The approval was not recorded.",
    });
    expect(where.auditValues).toHaveBeenCalledOnce();
    expect(where.approvalRead).toHaveBeenCalledOnce();
    expect(where.auditValues.mock.invocationCallOrder[0]).toBeLessThan(where.approvalRead.mock.invocationCallOrder[0]);
  });

  it("fails closed if the database clock cannot confirm expiry after locking the listing", async () => {
    const store = mockListingStore();
    store.clockRead.mockResolvedValueOnce([]);
    await expect(moderator(1).moderateCommunityOffer({ listingId: 11, action: "approve" }))
      .rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(store.listingLock.mock.invocationCallOrder[0]).toBeLessThan(store.clockRead.mock.invocationCallOrder[0]);
    expect(store.photoLock).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
    expect(store.insert).not.toHaveBeenCalled();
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
    expect(where.auditValues).toHaveBeenCalledTimes(1);
    expect(where.auditValues).toHaveBeenCalledWith(expect.objectContaining({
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
