import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { p2pCommunityListings } from "../drizzle/p2p-schema";
import { users } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";
import { p2pRouter } from "../server/p2p-router";
import { MARKETPLACE_LISTING_POLICY_VERSION } from "../shared/marketplace-policy";

const db = vi.hoisted(() => ({ getDb: vi.fn(), createAuditLog: vi.fn() }));
vi.mock("../server/db", () => db);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const input = {
  title: "QA item",
  offerType: "fixed_price" as const,
  fixedPrice: 125.5,
  expiresAt: new Date("2027-01-01T00:00:00Z"),
  zone: "QA zone",
  category: "Other",
  itemCondition: "used" as const,
  images: [{ fileBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC", contentType: "image/png" as const, fileName: "qa.png" }],
  attestation: {
    rulesAccepted: true,
    truthfulListing: true,
    authorizedToOffer: true,
    notProhibitedRestricted: true,
    moderationAcknowledged: true,
  } as const,
};

function customer(zone: string | null = "QA zone") {
  return p2pRouter.createCaller({
    user: { id: 11, role: "user", dropiRole: "customer", channel: "C1", isActive: true, zone },
    req: { headers: {}, ip: "127.0.0.1" },
    res: {},
  } as TrpcContext);
}

function mockListingStore(recordedZone: string | null = "QA zone") {
  const listingValues = vi.fn(() => ({ $returningId: async () => [{ id: 7 }] }));
  const select = (fields: Record<string, unknown>) => ({
    from: (table: unknown) => "epochSeconds" in fields
      ? Promise.resolve([{ epochSeconds: Math.floor(Date.now() / 1000) }])
      : ({
      where: () => table === users
        ? { for: async () => [{ isActive: true, dropiRole: "customer", channel: "C1", zone: recordedZone }] }
        : "id" in fields
          ? { limit: async () => [{ id: 7 }] }
          : Promise.resolve([{ count: 0 }]),
    }),
  });
  const transaction = vi.fn(async (run) => run({
    select,
    insert: (table: unknown) => ({ values: table === p2pCommunityListings ? listingValues : vi.fn() }),
  }));
  db.getDb.mockResolvedValue({
    transaction,
  });
  return { transaction, listingValues };
}

describe("Community Offer currency at submission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T00:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("blocks a legacy fixed-price request without currency before opening a write transaction", async () => {
    const { transaction } = mockListingStore();
    await expect(customer().createCommunityOffer(input)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringMatching(/select a currency/i),
    });
    expect(transaction).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });

  it.each(["", " \t\u00a0 "])("denies a new offer when the account zone is blank (%j)", async zone => {
    const { transaction, listingValues } = mockListingStore();
    await expect(customer(zone).createCommunityOffer({ ...input, currency: "PHP" })).rejects.toMatchObject({
      code: "FORBIDDEN", message: expect.stringContaining("account operating zone"),
    });
    expect(transaction).not.toHaveBeenCalled();
    expect(listingValues).not.toHaveBeenCalled();
  });

  it.each(["", " \t\u00a0 "])("denies a new offer when the zone read under lock is blank (%j)", async zone => {
    const { transaction, listingValues } = mockListingStore(zone);
    await expect(customer().createCommunityOffer({ ...input, currency: "PHP" })).rejects.toMatchObject({
      code: "FORBIDDEN", message: expect.stringContaining("account operating zone"),
    });
    expect(transaction).toHaveBeenCalledOnce();
    expect(listingValues).not.toHaveBeenCalled();
  });

  it("persists the selected currency and decimal amount", async () => {
    const { listingValues } = mockListingStore();
    await expect(customer().createCommunityOffer({ ...input, currency: "PHP" })).resolves.toEqual({
      listingId: 7,
      status: "pending_review",
      policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
      savedPrice: { amount: "125.50", currency: "PHP" },
    });
    expect(listingValues).toHaveBeenCalledWith(expect.objectContaining({ fixedPrice: "125.50", currency: "PHP" }));
  });

  it("acknowledges an unpriced offer without a saved price", async () => {
    const { listingValues } = mockListingStore();
    await expect(customer().createCommunityOffer({ ...input, offerType: "donation", fixedPrice: undefined })).resolves.toEqual({
      listingId: 7,
      status: "pending_review",
      policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
    });
    expect(listingValues).toHaveBeenCalledWith(expect.objectContaining({ fixedPrice: null }));
  });

  it("rejects a currency absent from the Android selector before writing a new offer", async () => {
    const { transaction, listingValues } = mockListingStore();
    await expect(customer().createCommunityOffer({ ...input, currency: "GBP" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringMatching(/supported currency/i),
    });
    expect(transaction).not.toHaveBeenCalled();
    expect(listingValues).not.toHaveBeenCalled();
    expect(db.createAuditLog).not.toHaveBeenCalled();
  });
});
