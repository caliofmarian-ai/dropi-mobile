/** Real router + migrated SQL tests. Authenticated contexts use isolated synthetic identities. */
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { and, eq, sql } from "drizzle-orm";
import { MySqlInsertBase, MySqlSelectBase, type AnyMySqlInsert } from "drizzle-orm/mysql-core";
import { beforeAll, expect, it, vi } from "vitest";
import { p2pCommunityListings, p2pFoodAcknowledgements, p2pListingMedia } from "../../drizzle/p2p-schema";
import { auditLogs, users } from "../../drizzle/schema";
import type { TrpcContext } from "../../server/_core/context";
import { getDb } from "../../server/db";
import { p2pRouter } from "../../server/p2p-router";
import { COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION } from "../../shared/community-food-acknowledgement";
import { MARKETPLACE_LISTING_POLICY_VERSION } from "../../shared/marketplace-policy";

beforeAll(() => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(["/dropi_food_ack_qa", "/dropi_privacy_qa"]).toContain(database.pathname);
  if (database.pathname === "/dropi_food_ack_qa") expect(database.port).toBe("33437");
});

async function fixture() {
  const db = (await getDb())!;
  const suffix = randomUUID();
  const zone = `food-ack-${suffix}`;
  const identities = await Promise.all(["seller", "buyer", "second-buyer"].map(async (name) => {
    const [inserted] = await db.insert(users).values({
      openId: `${name}-${suffix}`,
      name: `Food acknowledgement QA ${name}`,
      dropiRole: "customer",
      channel: "C1",
      zone,
      isActive: true,
      isAIAgent: false,
    }).$returningId();
    const [user] = await db.select().from(users).where(eq(users.id, inserted.id));
    return user;
  }));
  const [seller, buyer, otherBuyer] = identities;
  const foodSafety = { ingredients: "Rice, soy", allergens: "Soy", storageInstructions: "Keep chilled", useByDate: "31 December 2099" };
  const mediaUid = randomUUID();
  const [insertedListing] = await db.insert(p2pCommunityListings).values({
    ownerId: seller.id,
    title: "Synthetic rice portions",
    offerType: "donation",
    currency: "PHP",
    zone,
    category: "Food & Groceries",
    itemCondition: "prepared",
    imageUrls: [`/api/p2p-media/${mediaUid}`],
    foodSafety,
    attestationData: { rulesAccepted: true, truthfulListing: true, authorizedToOffer: true, notProhibitedRestricted: true, moderationAcknowledged: true },
    policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
    attestedAt: sql`CURRENT_TIMESTAMP`,
    status: "approved",
    expiresAt: new Date(Date.now() + 3_600_000),
  }).$returningId();

  const dataBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC";
  await db.insert(p2pListingMedia).values({
    mediaUid, listingId: insertedListing.id, ownerId: seller.id, contentType: "image/png",
    byteLength: Buffer.from(dataBase64, "base64").length, dataBase64,
  });

  function caller(user = buyer, delegatedBy: number | null = null) {
    const session = { userId: user.id, isPhantom: delegatedBy !== null, phantomAdminId: delegatedBy, expiresAt: new Date(Date.now() + 3_600_000) };
    return p2pRouter.createCaller({ user, session, req: { headers: {}, ip: "127.0.0.1" }, res: {} } as TrpcContext);
  }
  const api = caller();
  const [offer] = (await api.publicCommunityOffers({ zone, listingId: insertedListing.id })).offers;
  expect(offer.foodDisclosureRevision).toMatch(/^[a-f0-9]{64}$/);
  const target = {
    listingId: insertedListing.id,
    viewerId: buyer.id,
    zone,
    disclosureRevision: offer.foodDisclosureRevision!,
    policyVersion: COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION,
  };
  return { db, seller, buyer, otherBuyer, caller, api, offer, target, foodSafety, mediaUid };
}

it("stores one receipt and one domain audit for concurrent identical acknowledgements", async () => {
  const f = await fixture();
  const receipts = await Promise.all([
    f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true }),
    f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true }),
  ]);
  expect(receipts[0]).toEqual(receipts[1]);
  expect(await f.api.myCommunityFoodAcknowledgement(f.target)).toEqual(receipts[0]);
  expect(await f.api.myCommunityFoodAcknowledgement({ ...f.target, policyVersion: f.target.policyVersion.toUpperCase() })).toBeNull();
  const rows = await f.db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId));
  expect(rows).toHaveLength(1);
  expect(rows[0].snapshot.foodSafety.allergens).toBe("Soy");
  expect(rows[0].snapshot).not.toHaveProperty("ownerId");
  const audit = await f.db.select().from(auditLogs).where(and(eq(auditLogs.action, "p2p.community_food.acknowledged"), eq(auditLogs.userId, f.buyer.id)));
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ channel: "C1", isPhantomMode: false, isAIAction: false, resourceId: String(receipts[0].id) });
  expect(audit[0].details).toEqual({ listingId: f.target.listingId, policyVersion: f.target.policyVersion, disclosureRevision: f.target.disclosureRevision });
  expect((await f.db.select().from(p2pCommunityListings).where(eq(p2pCommunityListings.id, f.target.listingId)))[0].status).toBe("approved");
  expect(f.offer).not.toHaveProperty("ownerId");
  expect(f.offer).not.toHaveProperty("attestationData");
});

it("limits public food details to the declared fields and preserves partial legacy information", async () => {
  const f = await fixture();
  const listing = eq(p2pCommunityListings.id, f.target.listingId);
  const details = () => f.api.publicCommunityOffers({ zone: f.target.zone, listingId: f.target.listingId });
  const clean = f.foodSafety;
  const legacy = { ...clean, ingredients: " Rice, soy ", internalNote: "Synthetic non-public metadata" };
  await f.db.update(p2pCommunityListings).set({ foodSafety: legacy }).where(listing);
  const first = await details();
  expect(first).toMatchObject({ offers: [{ id: f.target.listingId, foodDisclosureRevision: f.target.disclosureRevision }], total: 1 });
  expect(first.offers[0].foodSafety).toEqual(clean);

  const partial = { ...legacy, allergens: "\u200b\u2060", useByDate: "x".repeat(41) };
  await f.db.update(p2pCommunityListings).set({ foodSafety: partial }).where(listing);
  const second = await details();
  expect(second).toMatchObject({ offers: [{ id: f.target.listingId, foodDisclosureRevision: null }], total: 1 });
  expect(second.offers[0].foodSafety).toEqual({ ...clean, allergens: null, useByDate: null });

  // Even with a valid date, the legacy blank allergen declaration must not authorize a new acknowledgement.
  await f.db.update(p2pCommunityListings).set({ foodSafety: { ...partial, useByDate: clean.useByDate } }).where(listing);
  expect((await details()).offers[0]).toMatchObject({ foodDisclosureRevision: null, foodSafety: { allergens: null } });
  await expect(f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true })).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(f.api.myCommunityFoodAcknowledgement(f.target)).resolves.toBeNull();
  await f.db.update(p2pCommunityListings).set({ foodSafety: partial }).where(listing);

  await f.db.update(p2pCommunityListings).set({ category: "Other" }).where(listing);
  expect((await details()).offers[0].foodSafety).toBeNull();
  const [stored] = await f.db.select({ foodSafety: p2pCommunityListings.foodSafety }).from(p2pCommunityListings).where(listing);
  expect(stored.foodSafety).toEqual(partial);
});

it("blocks a new food acknowledgement when the seller attestation is in the future", async () => {
  const f = await fixture();
  const saved = await f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true });
  const listing = eq(p2pCommunityListings.id, f.target.listingId);
  await f.db.update(p2pCommunityListings).set({ attestedAt: sql`CURRENT_TIMESTAMP + INTERVAL 10 MINUTE` }).where(listing);

  await expect(f.api.publicCommunityOffers({ zone: f.target.zone, listingId: f.target.listingId })).resolves.toMatchObject({
    offers: [{ id: f.target.listingId, foodDisclosureRevision: null, foodSafety: f.foodSafety }], total: 1,
  });
  const otherTarget = { ...f.target, viewerId: f.otherBuyer.id };
  await expect(f.caller(f.otherBuyer).acknowledgeCommunityFood({ ...otherTarget, acknowledged: true })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This offer is unavailable or its food declarations are incomplete. Refresh the offer.",
  });
  await expect(f.api.myCommunityFoodAcknowledgement(f.target)).resolves.toEqual(saved);
  await expect(f.caller(f.otherBuyer).myCommunityFoodAcknowledgement(otherTarget)).resolves.toBeNull();
  const rows = await f.db.select({ id: p2pFoodAcknowledgements.id }).from(p2pFoodAcknowledgements)
    .where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId));
  expect(rows).toEqual([{ id: saved.id }]);
});

it("keeps receipts private and recovers a saved response after withdrawal without accepting a new buyer", async () => {
  const f = await fixture();
  const recover = () => f.api.myCommunityFoodAcknowledgement(f.target);
  const save = () => f.caller().acknowledgeCommunityFood({ ...f.target, acknowledged: true });
  const buyerAccount = eq(users.id, f.buyer.id);
  let saved: Awaited<ReturnType<typeof save>> | undefined;
  let committedDuringRead = false;
  const prepareSelect = MySqlSelectBase.prototype.prepare;
  const interleaveReceipt = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
    if (!committedDuringRead && this.toSQL().sql.includes('from `p2pFoodAcknowledgements`')) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        committedDuringRead = true;
        try {
          vi.setSystemTime(new Date(f.offer.expiresAt.getTime() + 60_000));
          saved = await save();
        } finally {
          vi.useRealTimers();
        }
        await f.db.update(users).set({ zone: "Another zone" }).where(buyerAccount);
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    try {
      // The recovery and its buyer check must see the same committed state.
      await expect(recover()).resolves.toBeNull();
      expect(saved).toBeDefined();
      expect(saved!.acknowledgedAt.getTime()).toBeLessThan(f.offer.expiresAt.getTime());
    } finally {
      interleaveReceipt.mockRestore();
    }
    await expect(recover()).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await f.db.update(users).set({ zone: f.target.zone }).where(buyerAccount);
  }
  await expect(recover()).resolves.toEqual(saved);
  const otherTarget = { ...f.target, viewerId: f.otherBuyer.id };
  expect(await f.caller(f.otherBuyer).myCommunityFoodAcknowledgement(otherTarget)).toBeNull();
  await expect(f.caller(f.otherBuyer).myCommunityFoodAcknowledgement(f.target)).rejects.toMatchObject({ code: "FORBIDDEN" });
  const listingFilter = eq(p2pCommunityListings.id, f.target.listingId);
  for (const zone of ["", " \t\u00a0 "]) {
    await f.db.update(p2pCommunityListings).set({ zone }).where(listingFilter);
    await expect(f.caller(f.otherBuyer).acknowledgeCommunityFood({ ...otherTarget, acknowledged: true }))
      .rejects.toMatchObject({ code: "NOT_FOUND", message: "This community offer is unavailable in your operating zone." });
    await expect(f.api.publicCommunityOffers({ zone: f.target.zone, listingId: f.target.listingId }))
      .resolves.toEqual({ offers: [], total: 0 });
    await expect(recover()).resolves.toEqual(saved);
    await expect(f.caller(f.otherBuyer).myCommunityFoodAcknowledgement(otherTarget)).resolves.toBeNull();
  }
  await f.db.update(p2pCommunityListings).set({ zone: f.target.zone, title: "\u200b\u2060" }).where(listingFilter);
  await expect(f.caller(f.otherBuyer).acknowledgeCommunityFood({ ...otherTarget, acknowledged: true }))
    .rejects.toMatchObject({
      code: "CONFLICT",
      message: "This offer is unavailable or its food declarations are incomplete. Refresh the offer.",
    });
  await expect(recover()).resolves.toEqual(saved);
  await expect(f.caller(f.otherBuyer).myCommunityFoodAcknowledgement(otherTarget)).resolves.toBeNull();

  await f.db.update(p2pCommunityListings).set({ title: f.offer.title, status: "closed" }).where(listingFilter);
  expect(await f.api.myCommunityFoodAcknowledgement(f.target)).toEqual(saved);
  await expect(f.caller(f.buyer, f.otherBuyer.id).myCommunityFoodAcknowledgement(f.target))
    .rejects.toMatchObject({ code: "FORBIDDEN" });
  await f.db.update(users).set({ isAIAgent: true }).where(eq(users.id, f.buyer.id));
  await expect(f.api.myCommunityFoodAcknowledgement(f.target)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await f.db.update(users).set({ isAIAgent: false }).where(eq(users.id, f.buyer.id));
  expect(await f.api.myCommunityFoodAcknowledgement(f.target)).toEqual(saved);
  await expect(f.caller(f.otherBuyer).acknowledgeCommunityFood({ ...otherTarget, acknowledged: true })).rejects.toMatchObject({ code: "CONFLICT" });

  const expiredAt = new Date(Date.now() - 60_000);
  await f.db.update(p2pCommunityListings).set({ status: "approved", expiresAt: expiredAt })
    .where(eq(p2pCommunityListings.id, f.target.listingId));
  try {
    vi.setSystemTime(new Date(expiredAt.getTime() - 60_000));
    await expect(f.caller(f.otherBuyer).acknowledgeCommunityFood({ ...otherTarget, acknowledged: true })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This offer is unavailable or its food declarations are incomplete. Refresh the offer.",
    });
  } finally {
    vi.useRealTimers();
  }
  await expect(recover()).resolves.toEqual(saved);
  const receipts = await f.db.select().from(p2pFoodAcknowledgements)
    .where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId));
  expect(receipts.map(row => row.buyerId)).toEqual([f.buyer.id]);
  const receiptAudits = await f.db.select({ id: auditLogs.id }).from(auditLogs).where(and(
    eq(auditLogs.action, "p2p.community_food.acknowledged"),
    eq(auditLogs.userId, f.otherBuyer.id),
  ));
  expect(receiptAudits).toHaveLength(0);
});

it("rejects a stale disclosure revision and requires reviewing the changed stored food information", async () => {
  const f = await fixture();
  await f.db.update(p2pCommunityListings).set({ foodSafety: { ...f.foodSafety, allergens: "Soy, peanuts" } }).where(eq(p2pCommunityListings.id, f.target.listingId));
  await expect(f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true })).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await f.db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId))).toHaveLength(0);
  const current = (await f.api.publicCommunityOffers({ zone: f.target.zone, listingId: f.target.listingId })).offers[0];
  expect(current.foodDisclosureRevision).not.toBe(f.target.disclosureRevision);
  const saved = await f.api.acknowledgeCommunityFood({ ...f.target, disclosureRevision: current.foodDisclosureRevision!, acknowledged: true });
  expect(saved.disclosureRevision).toBe(current.foodDisclosureRevision);
});

it("rechecks the persisted buyer after account, role or zone changes and rejects the seller", async () => {
  const f = await fixture();
  for (const patch of [
    { zone: "Another zone" },
    { zone: f.target.zone, isActive: false },
    { isActive: true, dropiRole: "merchant" as const },
    { dropiRole: "customer" as const, isAIAgent: true },
  ]) {
    await f.db.update(users).set(patch).where(eq(users.id, f.buyer.id));
    await expect(f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  await expect(f.caller(f.seller).acknowledgeCommunityFood({ ...f.target, viewerId: f.seller.id, acknowledged: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await f.db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId))).toHaveLength(0);
});

it("rejects incomplete or expired declarations without a receipt", async () => {
  const f = await fixture();
  await f.db.update(p2pCommunityListings).set({ foodSafety: { ...f.foodSafety, useByDate: "" } }).where(eq(p2pCommunityListings.id, f.target.listingId));
  expect((await f.api.publicCommunityOffers({ zone: f.target.zone, listingId: f.target.listingId })).offers[0].foodDisclosureRevision).toBeNull();
  await expect(f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true })).rejects.toMatchObject({ code: "CONFLICT" });
  await f.db.update(p2pCommunityListings).set({ foodSafety: f.foodSafety, expiresAt: new Date(Date.now() - 1000) }).where(eq(p2pCommunityListings.id, f.target.listingId));
  await expect(f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true })).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await f.db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId))).toHaveLength(0);
});

it("requires a matching public photo attachment for a new acknowledgement and preserves the earlier receipt", async () => {
  const f = await fixture();
  const saved = await f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true });
  const listing = eq(p2pCommunityListings.id, f.target.listingId);

  const detail = () => f.api.publicCommunityOffers({ zone: f.target.zone, listingId: f.target.listingId });
  const image = f.offer.imageUrls[0];
  const missingImage = `/api/p2p-media/${randomUUID()}`;
  await f.db.update(p2pCommunityListings).set({ imageUrls: [missingImage, image] }).where(listing);
  await expect(detail()).resolves.toMatchObject({
    offers: [{ imageUrls: [image], foodDisclosureRevision: f.target.disclosureRevision }], total: 1,
  });

  async function expectUnavailableGallery() {
    await expect(detail()).resolves.toMatchObject({
      offers: [{ id: f.target.listingId, imageUrls: [], foodDisclosureRevision: null, foodSafety: f.foodSafety }], total: 1,
    });
    await expect(f.caller(f.otherBuyer).acknowledgeCommunityFood({
      ...f.target, viewerId: f.otherBuyer.id, acknowledged: true,
    })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(f.api.myCommunityFoodAcknowledgement(f.target)).resolves.toEqual(saved);
  }

  for (const path of ["https://example.test/legacy-item.jpg", missingImage]) {
    await f.db.update(p2pCommunityListings).set({ imageUrls: [path] }).where(listing);
    await expectUnavailableGallery();
  }

  await f.db.update(p2pCommunityListings).set({ imageUrls: [image] }).where(listing);
  const photo = eq(p2pListingMedia.mediaUid, f.mediaUid);
  await f.db.update(p2pListingMedia).set({ ownerId: f.otherBuyer.id }).where(photo);
  await expectUnavailableGallery();
  const [unrelated] = await f.db.insert(p2pCommunityListings).values({
    ownerId: f.seller.id, zone: f.target.zone, title: "Unrelated closed photo fixture", offerType: "donation",
    status: "closed", expiresAt: new Date(Date.now() + 3_600_000),
  }).$returningId();
  await f.db.update(p2pListingMedia).set({ ownerId: f.seller.id, listingId: unrelated.id }).where(photo);
  await expectUnavailableGallery();
  await f.db.update(p2pListingMedia).set({ listingId: f.target.listingId, byteLength: 0 }).where(photo);
  await expectUnavailableGallery();

  const receipts = await f.db.select({ buyerId: p2pFoodAcknowledgements.buyerId })
    .from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId));
  expect(receipts).toEqual([{ buyerId: f.buyer.id }]);
});

it("rolls back the receipt when the required domain audit insert fails", async () => {
  const f = await fixture();
  await f.db.execute(sql.raw(`
    ALTER TABLE auditLogs ADD CONSTRAINT food_ack_qa_audit_failure
      CHECK (action <> 'p2p.community_food.acknowledged' OR userId <> ${f.buyer.id})
  `));
  try {
    await expect(f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true })).rejects.toThrow();
    expect(await f.db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId))).toHaveLength(0);
  } finally {
    await f.db.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT food_ack_qa_audit_failure`);
  }
});

it("rolls back receipt and domain audit if the offer expires while the writes run", async () => {
  const f = await fixture();
  const prepareInsert = MySqlInsertBase.prototype.prepare;
  const slowAudit = vi.spyOn(MySqlInsertBase.prototype, "prepare").mockImplementation(function (this: AnyMySqlInsert) {
    const prepared = prepareInsert.call(this);
    const { sql: statement, params } = this.toSQL();
    if (statement.startsWith("insert into `auditLogs`") && params.includes("p2p.community_food.acknowledged")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementation(async (values) => {
        const result = await execute(values);
        await delay(4100);
        return result;
      });
    }
    return prepared;
  });
  try {
    await f.db.update(p2pCommunityListings).set({ expiresAt: sql`DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 4 SECOND)` })
      .where(eq(p2pCommunityListings.id, f.target.listingId));
    const offer = (await f.api.publicCommunityOffers({ zone: f.target.zone, listingId: f.target.listingId })).offers[0];
    await expect(f.api.acknowledgeCommunityFood({ ...f.target, disclosureRevision: offer.foodDisclosureRevision!, acknowledged: true }))
      .rejects.toMatchObject({ code: "CONFLICT", message: "This offer expired while saving. The acknowledgement was not recorded." });
    expect(await f.db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId))).toHaveLength(0);
    expect(await f.db.select().from(auditLogs).where(and(eq(auditLogs.action, "p2p.community_food.acknowledged"), eq(auditLogs.userId, f.buyer.id)))).toHaveLength(0);
  } finally {
    slowAudit.mockRestore();
  }
}, 20_000);

it("serializes a seller withdrawal with an acknowledgement waiting for the listing", async () => {
  const f = await fixture();
  let pending: ReturnType<typeof f.api.acknowledgeCommunityFood> | undefined;
  await f.db.transaction(async (tx) => {
    await tx.select().from(p2pCommunityListings).where(eq(p2pCommunityListings.id, f.target.listingId)).limit(1).for("update");
    pending = f.api.acknowledgeCommunityFood({ ...f.target, acknowledged: true });
    await tx.update(p2pCommunityListings).set({ status: "closed" }).where(eq(p2pCommunityListings.id, f.target.listingId));
  });
  await expect(pending!).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await f.db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, f.target.listingId))).toHaveLength(0);
});
