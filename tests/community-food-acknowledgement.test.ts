import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { communityFoodDisclosure } from "../server/community-food-acknowledgement";
import { p2pRouter } from "../server/p2p-router";
import { COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION } from "../shared/community-food-acknowledgement";

const dbMock = vi.hoisted(() => ({ getDb: vi.fn(), createAuditLog: vi.fn() }));
vi.mock("../server/db", () => dbMock);
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const listing = {
  id: 11,
  ownerId: 9,
  title: "Rice portions",
  zone: "QA Zone",
  category: "Food & Groceries",
  itemCondition: "prepared" as const,
  offerType: "donation" as const,
  fixedPrice: null,
  currency: "PHP",
  status: "approved" as const,
  policyVersion: "marketplace-listing-v1-2026-09-05",
  attestedAt: new Date("2026-01-01T00:00:00Z"),
  attestationData: { rulesAccepted: true, truthfulListing: true, authorizedToOffer: true, notProhibitedRestricted: true, moderationAcknowledged: true },
  imageUrls: ["/api/p2p-media/00000000-0000-0000-0000-000000000001"],
  foodSafety: { ingredients: "Rice, soy", allergens: "Soy", storageInstructions: "Keep chilled", useByDate: "31 December 2099" },
  expiresAt: new Date("2100-01-01T00:00:00Z"),
};

const target = {
  listingId: listing.id,
  viewerId: 1,
  zone: listing.zone,
  disclosureRevision: communityFoodDisclosure(listing)!.revision,
  policyVersion: COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION,
};

function caller(overrides: Record<string, unknown> = {}, session: unknown = {
  userId: 1, isPhantom: false, phantomAdminId: null, expiresAt: new Date("2100-01-01T00:00:00Z"),
}) {
  return p2pRouter.createCaller({
    user: { id: 1, role: "user", dropiRole: "customer", channel: "C1", isActive: true, zone: "QA Zone", isAIAgent: false, ...overrides },
    session,
    req: { headers: {}, ip: "127.0.0.1" },
    res: {},
  } as TrpcContext);
}

describe("community food disclosure revisions", () => {
  it("changes the revision when displayed declarations or seller context change", () => {
    const base = communityFoodDisclosure(listing)!;
    for (const changed of [
      { ...listing, title: "New title" },
      { ...listing, ownerId: 10 },
      { ...listing, zone: "Another zone" },
      { ...listing, policyVersion: "updated-seller-policy" },
      { ...listing, attestedAt: new Date("2026-01-02T00:00:00Z") },
      { ...listing, expiresAt: new Date("2100-01-02T00:00:00Z") },
      { ...listing, foodSafety: { ...listing.foodSafety, allergens: "Soy, peanuts" } },
    ]) expect(communityFoodDisclosure(changed)?.revision).not.toBe(base.revision);
    expect(communityFoodDisclosure({ ...listing, foodSafety: { ...listing.foodSafety, allergens: "  Soy  " } })?.revision).toBe(base.revision);
    expect(base.snapshot).not.toHaveProperty("ownerId");
    expect(base.snapshot).not.toHaveProperty("attestationData");
  });

  it("does not offer an acknowledgement revision for unavailable or incomplete food", () => {
    for (const changed of [
      { ...listing, status: "closed" as const },
      { ...listing, status: "pending_review" as const },
      { ...listing, category: "Other" },
      { ...listing, zone: "" },
      { ...listing, zone: " \t\u00a0 " },
      { ...listing, zone: " \u200b\u2060 " },
      { ...listing, expiresAt: new Date("2020-01-01T00:00:00Z") },
      { ...listing, foodSafety: null },
      { ...listing, foodSafety: { ...listing.foodSafety, allergens: " " } },
      { ...listing, foodSafety: { ...listing.foodSafety, useByDate: " " } },
      { ...listing, imageUrls: ["https://example.test/legacy-item.jpg", "/unsupported-photo.png"] },
      { ...listing, attestedAt: new Date(NaN) },
      { ...listing, attestationData: { ...listing.attestationData, truthfulListing: false } },
      { ...listing, offerType: "fixed_price" as const, fixedPrice: null, currency: "EUR" },
      { ...listing, offerType: "fixed_price" as const, fixedPrice: "12.35", currency: "BTC" },
    ]) expect(communityFoodDisclosure(changed)).toBeNull();
  });
});

describe("community food acknowledgement routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.getDb.mockResolvedValue({ transaction: vi.fn() });
  });

  it("requires an explicit true acknowledgement and a viewer identity", async () => {
    await expect(caller().acknowledgeCommunityFood({ ...target, acknowledged: false } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const { viewerId, ...withoutViewer } = target;
    await expect(caller().acknowledgeCommunityFood({ ...withoutViewer, acknowledged: true } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects wrong account, role, activity and operating zone without a transaction", async () => {
    for (const overrides of [
      { id: 2 }, { dropiRole: "merchant" }, { isActive: false }, { zone: null }, { zone: "Another zone" },
      { dropiRole: "operations_manager", channel: "C2" },
    ]) await expect(caller(overrides).acknowledgeCommunityFood({ ...target, acknowledged: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const db = await dbMock.getDb();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("does not let Phantom or AI sessions record that the customer personally read food information", async () => {
    await expect(caller({}, { isPhantom: true, phantomAdminId: 2 }).acknowledgeCommunityFood({ ...target, acknowledged: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller({ isAIAgent: true }).acknowledgeCommunityFood({ ...target, acknowledged: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const db = await dbMock.getDb();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("fails closed when normal personal session attribution is missing, mismatched or expired", async () => {
    for (const session of [
      null,
      { userId: 1, isPhantom: false, phantomAdminId: null },
      { userId: 2, isPhantom: false, phantomAdminId: null, expiresAt: new Date("2100-01-01T00:00:00Z") },
      { userId: 1, isPhantom: false, phantomAdminId: null, expiresAt: new Date("2020-01-01T00:00:00Z") },
    ]) await expect(caller({}, session).acknowledgeCommunityFood({ ...target, acknowledged: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const db = await dbMock.getDb();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("keeps a personal receipt unavailable to delegated, expired, missing or AI sessions", async () => {
    const select = vi.fn();
    dbMock.getDb.mockResolvedValue({ select });
    const direct = { userId: 1, isPhantom: false, phantomAdminId: null, expiresAt: new Date("2100-01-01T00:00:00Z") };
    for (const session of [
      null,
      { ...direct, isPhantom: true, phantomAdminId: 2 },
      { ...direct, userId: 2 },
      { ...direct, expiresAt: new Date("2020-01-01T00:00:00Z") },
    ]) {
      await expect(caller({}, session).myCommunityFoodAcknowledgement(target)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(caller({ isAIAgent: true }, direct).myCommunityFoodAcknowledgement(target)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(select).not.toHaveBeenCalled();
  });

  it.each(["", " \t\u00a0 "])("requests an offer recheck for a blank locked zone (%j)", async (zone) => {
    const forUpdate = vi.fn()
      .mockResolvedValueOnce([{ id: target.viewerId, dropiRole: "customer", channel: "C1", isActive: true, zone: target.zone }])
      .mockResolvedValueOnce([{ ...listing, zone }]);
    const select = vi.fn(() => ({ from: () => ({ where: () => ({ limit: () => ({ for: forUpdate }) }) }) }));
    const insert = vi.fn();
    const tx = { select, insert };
    dbMock.getDb.mockResolvedValue({ transaction: (write: (connection: typeof tx) => unknown) => write(tx) });

    await expect(caller().acknowledgeCommunityFood({ ...target, acknowledged: true })).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "This community offer is unavailable in your operating zone.",
    });
    expect(forUpdate.mock.calls).toEqual([["update"], ["update"]]);
    expect(insert).not.toHaveBeenCalled();
  });

  it("rejects outdated acknowledgement wording before a transaction", async () => {
    await expect(caller().acknowledgeCommunityFood({ ...target, policyVersion: "older-policy", acknowledged: true })).rejects.toMatchObject({ code: "CONFLICT" });
    const db = await dbMock.getDb();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("returns only the public offer projection and a server revision", async () => {
    let reads = 0;
    const select = () => {
      reads += 1;
      if (reads === 1) return { from: async () => [{ epochSeconds: 1797897600 }] };
      if (reads === 2) return { from: () => ({ where: () => ({ orderBy: () => ({
        limit: () => ({ offset: async () => [listing] }),
      }) }) }) };
      if (reads === 3) return { from: () => ({ where: async () => [{ count: 1 }] }) };
      return { from: () => ({ where: async () => [{
        mediaUid: listing.imageUrls[0].split("/").at(-1),
        listingId: listing.id,
        ownerId: listing.ownerId,
      }] }) };
    };
    const transaction = vi.fn(async (read: (tx: { select: typeof select }) => Promise<unknown>) => read({ select }));
    dbMock.getDb.mockResolvedValue({ transaction });
    const result = await caller().publicCommunityOffers({ zone: listing.zone, listingId: listing.id });
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "repeatable read", accessMode: "read only",
    });
    expect(result.total).toBe(1);
    expect(result.offers[0].foodDisclosureRevision).toBe(target.disclosureRevision);
    expect(result.offers[0]).not.toHaveProperty("ownerId");
    expect(result.offers[0]).not.toHaveProperty("attestationData");
    expect(result.offers[0]).not.toHaveProperty("attestedAt");
    expect(result.offers[0]).not.toHaveProperty("status");
  });
});
