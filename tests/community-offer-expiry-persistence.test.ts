import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { p2pCommunityListings, p2pListingMedia, type InsertP2pListingMedia } from "../drizzle/p2p-schema";
import { auditLogs, users } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";
import { MARKETPLACE_LISTING_POLICY_VERSION } from "../shared/marketplace-policy";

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
  images: [{ fileBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC", contentType: "image/png", fileName: "test.png" }],
  attestation: {
    rulesAccepted: true,
    truthfulListing: true,
    authorizedToOffer: true,
    notProhibitedRestricted: true,
    moderationAcknowledged: true,
  },
} as const;

function prepareTransaction(mediaSavedAt: Date, ownerLockedAt?: Date) {
  let databaseTime = ownerLockedAt ?? new Date(expiresAt.getTime() - 2_000);
  const setDatabaseTime = (time: Date) => { databaseTime = time; };
  const mediaValues = vi.fn(async (_photos: InsertP2pListingMedia[]) => { setDatabaseTime(mediaSavedAt); });
  const listingValues = vi.fn(() => ({ $returningId: async () => [{ id: 17 }] }));
  const auditValues = vi.fn(async (_event: typeof auditLogs.$inferInsert) => {});
  const inserts = new Map<unknown, unknown>([
    [p2pCommunityListings, listingValues],
    [p2pListingMedia, mediaValues],
    [auditLogs, auditValues],
  ]);
  const insert = vi.fn((table: typeof p2pCommunityListings | typeof p2pListingMedia | typeof auditLogs) => ({
    values: inserts.get(table),
  }));
  const select = (fields: Record<string, unknown>) => ({
    from: (table: unknown) => "epochSeconds" in fields
      ? Promise.resolve([{ epochSeconds: Math.floor(databaseTime.getTime() / 1000) }])
      : ({
        where: () => table === users
          ? { for: async () => [{ isActive: true, dropiRole: "customer", channel: "C1", zone: "Test Zone" }] }
          : "id" in fields
            ? { limit: async () => databaseTime < expiresAt ? [{ id: 17 }] : [] }
            : Promise.resolve([{ count: 0 }]),
      }),
  });
  const committed = vi.fn();
  db.getDb.mockResolvedValue({
    transaction: async (run: (tx: { insert: typeof insert; select: typeof select }) => Promise<number>) => {
      const listingId = await run({ insert, select });
      committed();
      return listingId;
    },
  });
  return { listingValues, mediaValues, auditValues, committed, setDatabaseTime };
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

  it("returns a date correction before persisting an expiry outside the database range", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T00:00:00Z"));
    const transaction = vi.fn();
    db.getDb.mockResolvedValue({ transaction });
    await expect(api.createCommunityOffer({
      ...input, expiresAt: new Date("2038-01-19T03:14:08Z"), images: [...input.images],
    })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Choose an expiry no later than 19 January 2038, 03:14:07 UTC.",
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("rejects an offer that expires while waiting for the owner lock before writing anything", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt.getTime() - 2_000);
    const tx = prepareTransaction(expiresAt, expiresAt);

    await expect(api.createCommunityOffer({ ...input, images: [...input.images] })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("Choose a future date"),
    });
    expect(tx.listingValues).not.toHaveBeenCalled();
    expect(tx.mediaValues).not.toHaveBeenCalled();
    expect(tx.auditValues).not.toHaveBeenCalled();
    expect(tx.committed).not.toHaveBeenCalled();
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
    expect(tx.auditValues).toHaveBeenCalledOnce();
    expect(tx.committed).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it.each([11, undefined])("commits a timely draft in the authenticated account with viewerId %s", async (viewerId) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt.getTime() + 60_000);
    const tx = prepareTransaction(new Date(expiresAt.getTime() - 1));

    await expect(api.createCommunityOffer({ ...input, viewerId, images: [...input.images] })).resolves.toEqual({
      listingId: 17,
      status: "pending_review",
      policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
    });
    expect(tx.listingValues).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 11 }));
    expect(tx.committed).toHaveBeenCalledOnce();
    expect(tx.auditValues).toHaveBeenCalledWith(expect.objectContaining({
      action: "p2p.community_offer.created",
      resourceId: "17",
    }));
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it("aborts submission if the audit write itself reaches expiry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt.getTime() - 2_000);
    const tx = prepareTransaction(new Date(expiresAt.getTime() - 1));
    tx.auditValues.mockImplementationOnce(async () => { tx.setDatabaseTime(expiresAt); });
    await expect(api.createCommunityOffer({ ...input, images: [...input.images] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(tx.auditValues).toHaveBeenCalledOnce();
    expect(tx.committed).not.toHaveBeenCalled();
  });

  it("persists oriented metadata-free photos in the submitted order", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt.getTime() - 2_000);
    const tx = prepareTransaction(new Date(expiresAt.getTime() - 1));
    const marker = "Synthetic device owner";
    const original = await sharp({ create: { width: 40, height: 20, channels: 3, background: "blue" } })
      .withMetadata({ orientation: 6 }).withExifMerge({ IFD0: { Artist: marker } }).jpeg().toBuffer();
    expect(original.includes(marker)).toBe(true);

    await expect(api.createCommunityOffer({
      ...input,
      images: [{ fileBase64: original.toString("base64"), contentType: "image/jpeg", fileName: "rotated.jpg" }, ...input.images],
    })).resolves.toMatchObject({ status: "pending_review" });

    const [photos] = tx.mediaValues.mock.calls[0];
    expect(photos).toHaveLength(2);
    expect(tx.listingValues).toHaveBeenCalledWith(expect.objectContaining({
      status: "pending_review",
      imageUrls: photos.map((photo) => `/api/p2p-media/${photo.mediaUid}`),
    }));
    const dimensions = [[20, 40], [1, 1]];
    for (const [index, photo] of photos.entries()) {
      expect(photo).toMatchObject({ listingId: 17, ownerId: 11, contentType: "image/webp" });
      const bytes = Buffer.from(photo.dataBase64, "base64");
      expect(photo.byteLength).toBe(bytes.length);
      expect(bytes.includes(marker)).toBe(false);
      const metadata = await sharp(bytes).metadata();
      expect(metadata).toMatchObject({ format: "webp", width: dimensions[index][0], height: dimensions[index][1] });
      expect(metadata.exif).toBeUndefined();
    }
  });

  it("rejects unreadable additional photos before any listing, media or audit writes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt.getTime() - 2_000);
    const tx = prepareTransaction(new Date(expiresAt.getTime() - 1));
    await expect(api.createCommunityOffer({
      ...input,
      images: [...input.images, { fileBase64: "dGVzdA==", contentType: "image/png", fileName: "unreadable.png" }],
    })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("Photo 2 could not be prepared") });
    expect(tx.listingValues).not.toHaveBeenCalled();
    expect(tx.mediaValues).not.toHaveBeenCalled();
    expect(tx.auditValues).not.toHaveBeenCalled();
    expect(tx.committed).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });
});
