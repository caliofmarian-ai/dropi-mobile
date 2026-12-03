import { afterEach, describe, expect, it, vi } from "vitest";
import { p2pCommunityListings, p2pListingMedia } from "../drizzle/p2p-schema";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";

const db = vi.hoisted(() => ({ getDb: vi.fn(), createAuditLog: vi.fn() }));
vi.mock("../server/db", () => db);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const api = p2pRouter.createCaller({
  user: { id: 11, role: "user", dropiRole: "customer", channel: "C1", isActive: true, zone: "Test Zone" },
  req: { headers: {} },
  res: {},
} as TrpcContext);

const expiresAt = new Date("2026-12-01T23:59:59Z");
const input = {
  title: "Synthetic test offer",
  offerType: "donation",
  expiresAt,
  zone: "Test Zone",
  category: "Other",
  itemCondition: "used",
  images: [{ fileBase64: "dGVzdA==", contentType: "image/png", fileName: "test.png" }],
  attestation: {
    rulesAccepted: true,
    truthfulListing: true,
    authorizedToOffer: true,
    notProhibitedRestricted: true,
    moderationAcknowledged: true,
  },
} as const;

function prepareTransaction(mediaSavedAt: Date) {
  const mediaValues = vi.fn(async () => { vi.setSystemTime(mediaSavedAt); });
  const listingValues = vi.fn(() => ({ $returningId: async () => [{ id: 17 }] }));
  const insert = vi.fn((table: typeof p2pCommunityListings | typeof p2pListingMedia) => ({
    values: table === p2pCommunityListings ? listingValues : mediaValues,
  }));
  const committed = vi.fn();
  db.getDb.mockResolvedValue({
    select: () => ({ from: () => ({ where: async () => [{ count: 0 }] }) }),
    transaction: async (run: (tx: { insert: typeof insert }) => Promise<number>) => {
      const listingId = await run({ insert });
      committed();
      return listingId;
    },
  });
  return { listingValues, mediaValues, committed };
}

describe("Community Offer expiry during persistence", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("rejects a draft prepared for another account before accessing the database", async () => {
    await expect(api.createCommunityOffer({ ...input, viewerId: 12, images: [...input.images] }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it("aborts the transaction when saving photos reaches the expiry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt.getTime() - 2_000);
    const tx = prepareTransaction(expiresAt);

    await expect(api.createCommunityOffer({ ...input, images: [...input.images] })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("Choose a future date"),
    });
    expect(tx.listingValues).toHaveBeenCalledWith(expect.objectContaining({ expiresAt }));
    expect(tx.mediaValues).toHaveBeenCalledOnce();
    expect(tx.committed).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it.each([11, undefined])("commits a timely draft in the authenticated account with viewerId %s", async (viewerId) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt.getTime() - 2_000);
    const tx = prepareTransaction(new Date(expiresAt.getTime() - 1));

    await expect(api.createCommunityOffer({ ...input, viewerId, images: [...input.images] })).resolves.toEqual({
      listingId: 17,
      status: "pending_review",
    });
    expect(tx.listingValues).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 11 }));
    expect(tx.committed).toHaveBeenCalledOnce();
    expect(db.createAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: "p2p.community_offer.created",
      resourceId: "17",
    }));
  });
});
