import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import { setTimeout as delay } from "node:timers/promises";
import { and, eq, inArray, sql } from "drizzle-orm";
import { MySqlInsertBase, MySqlSelectBase, type AnyMySqlInsert } from "drizzle-orm/mysql-core";
import { expect, it, vi } from "vitest";
import { p2pCommunityListings, p2pListingMedia } from "../../drizzle/p2p-schema";
import { auditLogs, users } from "../../drizzle/schema";
import type { TrpcContext } from "../../server/_core/context";
import { getDb } from "../../server/db";
import { p2pRouter } from "../../server/p2p-router";
import { p2pMediaPath, registerP2pMediaRoutes } from "../../server/p2p-media";
import { communityOfferFoodFields } from "../../lib/community-offer-visibility";
import { communityOfferApprovalBlock, MARKETPLACE_LISTING_POLICY_VERSION, MARKETPLACE_MAX_LISTING_IMAGES } from "../../shared/marketplace-policy";

it("requires the offer photos and records each moderation decision together with its audit", async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toBe("/dropi_privacy_qa");
  const db = (await getDb())!;
  const suffix = randomUUID();
  const zone = "Offer QA " + suffix;
  const [seller, reviewer] = await db.insert(users).values([
    { openId: "offer-seller-" + suffix, dropiRole: "customer", channel: "C1", isActive: true, zone },
    { openId: "offer-reviewer-" + suffix, role: "admin", dropiRole: "system_administrator", channel: "ADMIN", isActive: true },
  ]).$returningId();
  const [user] = await db.select().from(users).where(eq(users.id, reviewer.id));
  const caller = p2pRouter.createCaller({
    user, req: { headers: {}, ip: "127.0.0.1" }, res: {},
  } as TrpcContext);
  const photoId = randomUUID();
  const [clock] = await db.select({ epochSeconds: sql<number>`UNIX_TIMESTAMP()`.mapWith(Number) }).from(sql`dual`);
  const listing = {
    title: "Synthetic item for review", zone, ownerId: seller.id, offerType: "donation", category: "Other",
    itemCondition: "used", policyVersion: MARKETPLACE_LISTING_POLICY_VERSION, attestedAt: new Date(clock.epochSeconds * 1000),
    expiresAt: new Date(Date.now() + 3_600_000),
    attestationData: {
      rulesAccepted: true, truthfulListing: true, authorizedToOffer: true,
      notProhibitedRestricted: true, moderationAcknowledged: true,
    },
  } as const;
  const [source, candidate] = await db.insert(p2pCommunityListings).values([
    listing, { ...listing, imageUrls: [`/api/p2p-media/${photoId}`] },
  ]).$returningId();

  const dataBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC";
  await db.insert(p2pListingMedia).values({
    mediaUid: photoId, listingId: source.id, ownerId: seller.id, contentType: "image/png",
    byteLength: Buffer.from(dataBase64, "base64").length, dataBase64,
  });

  const approve = {
    viewerId: reviewer.id, listingId: candidate.id, action: "approve", note: "Approved after governed review",
  } as const;
  const receiptScope = { viewerId: reviewer.id, listingId: candidate.id };
  const confirmation = () => caller.myCommunityOfferApproval(receiptScope);
  const candidateGallery = async () => (await caller.pendingCommunityOffers({ viewerId: reviewer.id }))
    .find(({ id }) => id === candidate.id)?.imageUrls;
  await expect(candidateGallery()).resolves.toEqual([""]);
  await expect(confirmation()).resolves.toBeNull();
  await expect(caller.myCommunityOfferApproval({ ...receiptScope, viewerId: seller.id }))
    .rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });

  await db.update(p2pListingMedia).set({ listingId: candidate.id, ownerId: reviewer.id })
    .where(eq(p2pListingMedia.mediaUid, photoId));
  await expect(candidateGallery()).resolves.toEqual([""]);
  await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({ code: "BAD_REQUEST" });

  await db.update(p2pListingMedia).set({ ownerId: seller.id }).where(eq(p2pListingMedia.mediaUid, photoId));
  await expect(candidateGallery()).resolves.toEqual([p2pMediaPath(photoId)]);
  const reject = { viewerId: reviewer.id, listingId: source.id, action: "reject", note: "  Lipsește fotografia.  " } as const;
  const readDecisionAudits = () => db.select().from(auditLogs).where(and(
    eq(auditLogs.resourceType, "p2p_community_offer"),
    eq(auditLogs.userId, reviewer.id),
  ));
  const reviewerFilter = eq(users.id, reviewer.id);
  const sellerFilter = eq(users.id, seller.id);
  const rejectionConfirmation = () => caller.myCommunityOfferRejection({ viewerId: reviewer.id, listingId: source.id });
  const denied = { code: "FORBIDDEN" };
  await db.update(users).set({ isActive: false }).where(reviewerFilter);
  try {
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject(denied);
    await expect(caller.moderateCommunityOffer(reject)).rejects.toMatchObject(denied);
    await expect(readDecisionAudits()).resolves.toEqual([]);
    const pending = await db.select({ status: p2pCommunityListings.status }).from(p2pCommunityListings)
      .where(and(eq(p2pCommunityListings.ownerId, seller.id), eq(p2pCommunityListings.status, "pending_review")));
    expect(pending).toHaveLength(2);
  } finally {
    await db.update(users).set({ isActive: true }).where(reviewerFilter);
  }
  for (const sellerChange of [{ isActive: false }, { dropiRole: "merchant" }, { channel: "C2" }] as const) {
    await db.update(users).set(sellerChange).where(sellerFilter);
    try {
      await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "The seller needs an active Channel 1 customer account before this Community Offer can be approved.",
      });
      expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
        expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
      );
      await expect(confirmation()).resolves.toBeNull();
      await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toEqual({ offers: [], total: 0 });
      await expect(readDecisionAudits()).resolves.toEqual([]);
    } finally {
      await db.update(users).set({ isActive: true, dropiRole: "customer", channel: "C1" }).where(sellerFilter);
    }
  }
  for (const changedZone of ["Another " + zone, " \t\u00a0 "]) {
    await db.update(users).set({ zone: changedZone }).where(sellerFilter);
    try {
      await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
        code: "FORBIDDEN", message: "Community offers must use the account operating zone.",
      });
      expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
        expect.objectContaining({ id: candidate.id, zone, status: "pending_review", moderatedAt: null }),
      );
      await expect(confirmation()).resolves.toBeNull();
      for (const discoveryZone of [zone, changedZone.trim() || zone]) {
        await expect(caller.publicCommunityOffers({ zone: discoveryZone, listingId: candidate.id }))
          .resolves.toEqual({ offers: [], total: 0 });
      }
      await expect(readDecisionAudits()).resolves.toEqual([]);
    } finally {
      await db.update(users).set({ zone }).where(sellerFilter);
    }
  }
  for (const note of [undefined, "  \t\n  ", "\u200b\u2060", " \u0001\ufe0f "]) {
    const { note: _, ...decision } = reject;
    await expect(caller.moderateCommunityOffer(note === undefined ? decision : { ...decision, note })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Enter a reason before rejecting this Community Offer.",
    });
  }
  expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
    expect.objectContaining({ id: source.id, status: "pending_review", moderatedBy: null, moderatedAt: null, moderationNote: null }),
  );
  await expect(rejectionConfirmation()).resolves.toBeNull();
  expect(await readDecisionAudits()).toHaveLength(0);

  const candidateFilter = eq(p2pCommunityListings.id, candidate.id);
  const title = "Cărți  pentru școală";
  const invisibleTitle = "\u200b\u2060";
  await db.update(p2pCommunityListings).set({ title: invisibleTitle }).where(candidateFilter);
  try {
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST", message: expect.stringContaining("This offer has no readable title."),
    });
    expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
      expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
    );
    await expect(confirmation()).resolves.toBeNull();
    await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toEqual({ offers: [], total: 0 });
    await expect(readDecisionAudits()).resolves.toEqual([]);
  } finally {
    await db.update(p2pCommunityListings).set({ title }).where(candidateFilter);
  }
  await db.update(p2pCommunityListings).set({
    category: "Food & Groceries", itemCondition: "prepared",
    foodSafety: { ingredients: "Rice", allergens: "\u200b\u2060", storageInstructions: "Keep chilled", useByDate: "Tomorrow" },
  }).where(candidateFilter);
  try {
    const queue = () => caller.pendingCommunityOffers({ viewerId: reviewer.id });
    const incomplete = (await queue()).find(({ id }) => id === candidate.id)!;
    expect(communityOfferFoodFields(incomplete.foodSafety, incomplete.itemCondition)).toContainEqual(
      { label: "Allergens", required: true, value: "" },
    );
    expect(communityOfferApprovalBlock(incomplete)).toBe("Food listings require complete ingredients, allergen and storage information before approval.");
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST", message: "Enter the food allergen information.",
    });
    expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
      expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
    );
    await expect(confirmation()).resolves.toBeNull();
    await expect(readDecisionAudits()).resolves.toEqual([]);

    const complete = { ingredients: "Orez", allergens: "Soia", storageInstructions: "Păstrați la rece", useByDate: "Tomorrow" };
    for (const field of ["ingredients", "allergens", "storageInstructions", "useByDate"] as const) {
      const foodSafety = { ...complete, [field]: "\u200b\u2060" };
      await db.update(p2pCommunityListings).set({ foodSafety }).where(candidateFilter);
      const queued = (await queue()).find(({ id }) => id === candidate.id)!;
      expect(queued.foodSafety).toEqual({ ...complete, [field]: "" });
      expect(communityOfferApprovalBlock(queued)).not.toBeNull();
      const [stored] = await db.select({ foodSafety: p2pCommunityListings.foodSafety }).from(p2pCommunityListings)
        .where(candidateFilter);
      expect(stored.foodSafety).toEqual(foodSafety);
    }
    await db.update(p2pCommunityListings).set({ foodSafety: complete }).where(candidateFilter);
    const reviewable = (await queue()).find(({ id }) => id === candidate.id)!;
    expect(reviewable.foodSafety).toEqual(complete);
    expect(communityOfferApprovalBlock(reviewable)).toBeNull();
  } finally {
    await db.update(p2pCommunityListings).set({ category: "Other", itemCondition: "used", foodSafety: null }).where(candidateFilter);
  }
  const blankZone = " \t\u00a0 ";
  const invisibleZone = "\u200b\u2060";
  for (const unreadableZone of [blankZone, invisibleZone]) {
    await db.update(p2pCommunityListings).set({ zone: unreadableZone }).where(candidateFilter);
    try {
      await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("This offer has no operating zone."),
      });
      expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
        expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
      );
      await expect(confirmation()).resolves.toBeNull();
      await expect(readDecisionAudits()).resolves.toEqual([]);
    } finally {
      await db.update(p2pCommunityListings).set({ zone }).where(candidateFilter);
    }
  }

  await db.update(p2pCommunityListings)
    .set({ attestedAt: sql`CURRENT_TIMESTAMP + INTERVAL 10 MINUTE` }).where(candidateFilter);
  try {
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "The seller attestation time is invalid. Ask the seller to submit the offer again.",
    });
    expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
      expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
    );
    await expect(confirmation()).resolves.toBeNull();
    await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toEqual({ offers: [], total: 0 });
    await expect(readDecisionAudits()).resolves.toEqual([]);
  } finally {
    await db.update(p2pCommunityListings).set({ attestedAt: listing.attestedAt }).where(candidateFilter);
  }

  const unknownVersion = "unknown-policy-version";
  await db.update(p2pCommunityListings).set({ policyVersion: unknownVersion }).where(candidateFilter);
  try {
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("review the current rules and submit the offer again"),
    });
    expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
      expect.objectContaining({ id: candidate.id, status: "pending_review", policyVersion: unknownVersion, moderatedAt: null }),
    );
    await expect(confirmation()).resolves.toBeNull();
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
    expect(await readDecisionAudits()).toHaveLength(0);
  } finally {
    await db.update(p2pCommunityListings).set({ policyVersion: MARKETPLACE_LISTING_POLICY_VERSION }).where(candidateFilter);
  }

  for (const pricing of [
    { fixedPrice: null, currency: "EUR" },
    { fixedPrice: "0.00", currency: "EUR" },
    { fixedPrice: "12.35", currency: "" },
    { fixedPrice: "12.35", currency: "BTC" },
  ]) {
    await db.update(p2pCommunityListings).set({ offerType: "fixed_price", ...pricing })
      .where(eq(p2pCommunityListings.id, candidate.id));
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("valid fixed price or supported currency"),
    });
  }
  for (const offerType of ["donation", "free_transfer"] as const) {
    await db.update(p2pCommunityListings).set({ offerType, fixedPrice: "12.35", currency: "EUR" })
      .where(candidateFilter);
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("cannot carry a sale price"),
    });
  }
  expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
    expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
  );
  expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
  expect(await readDecisionAudits()).toHaveLength(0);
  await db.update(p2pCommunityListings).set({ offerType: "fixed_price", fixedPrice: "12.35", currency: "EUR" })
    .where(eq(p2pCommunityListings.id, candidate.id));

  const candidatePhotoPath = p2pMediaPath(photoId);
  await db.update(p2pCommunityListings).set({ imageUrls: [p2pMediaPath(randomUUID()), candidatePhotoPath] }).where(candidateFilter);
  await expect(candidateGallery()).resolves.toEqual(["", candidatePhotoPath]);
  try {
    for (const [imageUrls, preview] of [
      [["https://legacy.example/item.jpg", candidatePhotoPath], ["", candidatePhotoPath]],
      [[candidatePhotoPath, candidatePhotoPath], [candidatePhotoPath, ""]],
      [[candidatePhotoPath, candidatePhotoPath.toUpperCase()], [candidatePhotoPath, ""]],
    ]) {
      await db.update(p2pCommunityListings).set({ imageUrls }).where(eq(p2pCommunityListings.id, candidate.id));
      await expect(candidateGallery()).resolves.toEqual(preview);
      await expect(db.select({ imageUrls: p2pCommunityListings.imageUrls }).from(p2pCommunityListings)
        .where(candidateFilter)).resolves.toEqual([{ imageUrls }]);
      await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("photo gallery has duplicate or unsupported entries"),
      });
    }
    await expect(confirmation()).resolves.toBeNull();
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
    expect(await readDecisionAudits()).toHaveLength(0);
  } finally {
    await db.update(p2pCommunityListings).set({ imageUrls: [candidatePhotoPath] }).where(eq(p2pCommunityListings.id, candidate.id));
  }

  const validLength = Buffer.from(dataBase64, "base64").length;
  const extraPhotoIds = Array.from({ length: MARKETPLACE_MAX_LISTING_IMAGES }, () => randomUUID());
  try {
    await db.insert(p2pListingMedia).values(extraPhotoIds.map((mediaUid) => ({
      mediaUid, listingId: candidate.id, ownerId: seller.id, contentType: "image/png",
      byteLength: validLength, dataBase64,
    })));
    const imageUrls = [candidatePhotoPath, ...extraPhotoIds.map(p2pMediaPath)];
    await db.update(p2pCommunityListings).set({ imageUrls }).where(eq(p2pCommunityListings.id, candidate.id));
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining(`at most ${MARKETPLACE_MAX_LISTING_IMAGES} item photos`),
    });
    expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
      expect.objectContaining({
        id: candidate.id, status: "pending_review", moderatedAt: null,
        imageUrls: [...imageUrls.slice(0, MARKETPLACE_MAX_LISTING_IMAGES), ""],
      }),
    );
    await expect(confirmation()).resolves.toBeNull();
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
    expect(await readDecisionAudits()).toHaveLength(0);
  } finally {
    await db.update(p2pCommunityListings).set({ imageUrls: [candidatePhotoPath] }).where(eq(p2pCommunityListings.id, candidate.id));
    await db.delete(p2pListingMedia).where(inArray(p2pListingMedia.mediaUid, extraPhotoIds));
  }

  const unreadable = Buffer.from("Not a photo");
  try {
    for (const damagedPhoto of [
      { byteLength: validLength + 1, dataBase64 },
      { byteLength: unreadable.length, dataBase64: unreadable.toString("base64") },
    ]) {
      await db.update(p2pListingMedia).set(damagedPhoto).where(eq(p2pListingMedia.mediaUid, photoId));
      await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("saved item photo could not be opened"),
      });
      expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
        expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
      );
      expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
      expect(await readDecisionAudits()).toHaveLength(0);
    }
  } finally {
    await db.update(p2pListingMedia).set({ byteLength: validLength, dataBase64 })
      .where(eq(p2pListingMedia.mediaUid, photoId));
  }

  const startTransaction = db.transaction.bind(db);
  const withdrawPhotoBeforeDecision = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await db.update(p2pListingMedia).set({ listingId: source.id }).where(eq(p2pListingMedia.mediaUid, photoId));
    return startTransaction(callback, config);
  });
  try {
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("item photos are missing"),
    });
    expect(await caller.pendingCommunityOffers({ viewerId: reviewer.id })).toContainEqual(
      expect.objectContaining({ id: candidate.id, status: "pending_review", moderatedAt: null }),
    );
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
    expect(await readDecisionAudits()).toHaveLength(0);
  } finally {
    withdrawPhotoBeforeDecision.mockRestore();
    await db.update(p2pListingMedia).set({ listingId: candidate.id }).where(eq(p2pListingMedia.mediaUid, photoId));
  }

  // Fail only the Domain audit inserts, leaving the generic procedure audit intact.
  await db.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT offer_review_qa_audit_failure
      CHECK (action NOT IN ('p2p.community_offer.approved', 'p2p.community_offer.rejected')
        OR userId <> ${sql.raw(String(reviewer.id))})
  `);
  try {
    for (const decision of [approve, reject]) {
      await expect(caller.moderateCommunityOffer(decision)).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: "The decision could not be recorded. Refresh the queue before trying again.",
      });
    }
    const queue = await caller.pendingCommunityOffers({ viewerId: reviewer.id });
    for (const { id } of [candidate, source]) {
      expect(queue).toContainEqual(expect.objectContaining({
        id, status: "pending_review", moderatedBy: null, moderatedAt: null, moderationNote: null,
      }));
    }
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
    expect(await readDecisionAudits()).toHaveLength(0);
  } finally {
    await db.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT offer_review_qa_audit_failure`);
  }

  const prepareInsert = MySqlInsertBase.prototype.prepare;
  const slowAudit = vi.spyOn(MySqlInsertBase.prototype, "prepare").mockImplementation(function (this: AnyMySqlInsert) {
    const prepared = prepareInsert.call(this);
    const { sql: statement, params } = this.toSQL();
    if (statement.startsWith("insert into `auditLogs`") && params.includes("p2p.community_offer.approved")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementation(async (values) => {
        const result = await execute(values);
        // Let the real audit insert finish but hold its transaction past expiry.
        await delay(4100);
        return result;
      });
    }
    return prepared;
  });
  try {
    await db.update(p2pCommunityListings).set({ expiresAt: sql`DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 4 SECOND)` })
      .where(eq(p2pCommunityListings.id, candidate.id));
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This offer expired while saving. The approval was not recorded.",
    });
    const queue = await caller.pendingCommunityOffers({ viewerId: reviewer.id });
    expect(queue).toContainEqual(expect.objectContaining({
      id: candidate.id, status: "pending_review", moderatedBy: null, moderatedAt: null, moderationNote: null,
    }));
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
    expect(await readDecisionAudits()).toHaveLength(0);
  } finally {
    slowAudit.mockRestore();
  }

  await db.update(p2pCommunityListings).set({ expiresAt: listing.expiresAt })
    .where(eq(p2pCommunityListings.id, candidate.id));
  const expectedApproval = { success: true, status: "approved" };
  const equivalentZone = zone.toUpperCase().replace("OFFER QA", "OFFER\t QA");
  await db.update(users).set({ zone: equivalentZone }).where(sellerFilter);
  try {
    vi.setSystemTime(new Date(listing.expiresAt.getTime() + 60_000));
    await expect(Promise.all([
      caller.moderateCommunityOffer(approve),
      caller.moderateCommunityOffer(approve),
    ])).resolves.toEqual([expectedApproval, expectedApproval]);
  } finally {
    vi.useRealTimers();
    await db.update(users).set({ zone }).where(sellerFilter);
  }
  const [storedApproval] = await db.select({ approvedAt: p2pCommunityListings.moderatedAt })
    .from(p2pCommunityListings).where(eq(p2pCommunityListings.id, candidate.id));
  expect(storedApproval.approvedAt).toBeInstanceOf(Date);
  expect(storedApproval.approvedAt!.getTime()).toBeLessThan(listing.expiresAt.getTime());
  await db.update(users).set({ zone: "Another " + zone }).where(sellerFilter);
  try {
    await expect(caller.moderateCommunityOffer(approve)).resolves.toEqual(expectedApproval);
    await expect(confirmation()).resolves.toEqual(storedApproval);
    expect(await readDecisionAudits()).toHaveLength(1);
  } finally {
    await db.update(users).set({ zone }).where(sellerFilter);
  }
  await db.update(users).set({ isActive: false }).where(sellerFilter);
  try {
    await expect(caller.moderateCommunityOffer(approve)).resolves.toEqual(expectedApproval);
    await expect(confirmation()).resolves.toEqual(storedApproval);
    expect(await readDecisionAudits()).toHaveLength(1);
  } finally {
    await db.update(users).set({ isActive: true }).where(sellerFilter);
  }
  await expect(caller.moderateCommunityOffer({ ...approve, note: "A different review note" }))
    .rejects.toMatchObject({ code: "CONFLICT" });
  await expect(confirmation()).resolves.toEqual(storedApproval);
  try {
    // The database still considers the offer live when the application clock is ahead.
    vi.setSystemTime(new Date(listing.expiresAt.getTime() + 60_000));
    await expect(confirmation()).resolves.toEqual(storedApproval);
    await expect(caller.publicCommunityOffers({ zone, limit: 1 }))
      .resolves.toMatchObject({ offers: [{ id: candidate.id }], total: 1 });
    await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id }))
      .resolves.toMatchObject({ offers: [{ id: candidate.id }], total: 1 });
  } finally {
    vi.useRealTimers();
  }
  expect(await readDecisionAudits()).toHaveLength(1);
  const pastExpiry = new Date(Date.now() - 60_000);
  await db.update(p2pCommunityListings).set({ expiresAt: pastExpiry }).where(eq(p2pCommunityListings.id, candidate.id));
  try {
    vi.setSystemTime(new Date(pastExpiry.getTime() - 60_000));
    await expect(confirmation()).resolves.toBeNull();
    await expect(caller.publicCommunityOffers({ zone, limit: 1 })).resolves.toEqual({ offers: [], total: 0 });
    await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toEqual({ offers: [], total: 0 });
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({ code: "CONFLICT" });
  } finally {
    vi.useRealTimers();
  }
  await expect(confirmation()).resolves.toBeNull();
  expect(await readDecisionAudits()).toHaveLength(1);
  await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({ code: "CONFLICT" });
  await db.update(p2pCommunityListings).set({ expiresAt: listing.expiresAt }).where(eq(p2pCommunityListings.id, candidate.id));
  await db.update(p2pCommunityListings).set({ moderatedBy: seller.id }).where(eq(p2pCommunityListings.id, candidate.id));
  await expect(confirmation()).resolves.toBeNull();
  await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject({ code: "CONFLICT" });
  await db.update(p2pCommunityListings).set({ moderatedBy: reviewer.id }).where(eq(p2pCommunityListings.id, candidate.id));
  const result = await caller.publicCommunityOffers({ zone, listingId: candidate.id });
  expect(result.total).toBe(1);
  expect(result.offers[0]).toMatchObject({ offerType: "fixed_price", fixedPrice: "12.35", currency: "EUR" });
  const photoPath = p2pMediaPath(photoId);
  expect(result.offers[0].imageUrls).toEqual([photoPath]);
  const legacyUrls = ["https://example.test/legacy-photo", photoPath, photoPath.toUpperCase(), `${photoPath}?legacy=private`];
  await db.update(p2pCommunityListings).set({ imageUrls: legacyUrls }).where(eq(p2pCommunityListings.id, candidate.id));
  expect(await caller.publicCommunityOffers({ zone, limit: 1 })).toEqual(result);
  expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual(result);
  const [unmodifiedGallery] = await db.select({ imageUrls: p2pCommunityListings.imageUrls })
    .from(p2pCommunityListings).where(eq(p2pCommunityListings.id, candidate.id));
  expect(unmodifiedGallery.imageUrls).toEqual(legacyUrls);
  await db.update(p2pCommunityListings).set({ imageUrls: [photoPath] }).where(eq(p2pCommunityListings.id, candidate.id));
  const app = express();
  registerP2pMediaRoutes(app);
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${photoPath}`;
    const published = await fetch(url);
    expect(published.status).toBe(200);
    expect(published.headers.get("content-type")).toBe("image/webp");
    await published.arrayBuffer();

    try {
      for (const title of ["", " \t\u00a0\u202f", "\u0001\u200b\u2060\ufe0f"]) {
        await db.update(p2pCommunityListings).set({ title }).where(candidateFilter);
        await Promise.all([
          expect(caller.publicCommunityOffers({ zone, limit: 1 })).resolves.toEqual({ offers: [], total: 0 }),
          expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toEqual({ offers: [], total: 0 }),
        ]);
        const hiddenPhoto = await fetch(url, { headers: { "If-None-Match": published.headers.get("etag")! } });
        expect(hiddenPhoto.status).toBe(401);
        expect(hiddenPhoto.headers.get("cache-control")).toBe("private, no-store");
        expect(await hiddenPhoto.text()).toBe("");
        const [saved] = await db.select({ title: p2pCommunityListings.title, status: p2pCommunityListings.status })
          .from(p2pCommunityListings).where(candidateFilter);
        expect(saved).toEqual({ title, status: "approved" });
      }
      const readableTitle = "Cărți  \u200bpentru școală";
      await db.update(p2pCommunityListings).set({ title: readableTitle }).where(candidateFilter);
      await expect(caller.publicCommunityOffers({ zone, limit: 1 })).resolves.toMatchObject({
        offers: [{ id: candidate.id, title: readableTitle }], total: 1,
      });
      const readablePhoto = await fetch(url);
      expect(readablePhoto.status).toBe(200);
      await readablePhoto.arrayBuffer();
    } finally {
      await db.update(p2pCommunityListings).set({ title }).where(candidateFilter);
    }
    await expect(confirmation()).resolves.toEqual(storedApproval);
    expect(await readDecisionAudits()).toHaveLength(1);

    // Use the same database expiry boundary as the list even when the app clock differs.
    try {
      vi.setSystemTime(new Date(listing.expiresAt.getTime() + 60_000));
      const stillPublic = await fetch(url);
      expect(stillPublic.status).toBe(200);
      await stillPublic.arrayBuffer();
    } finally {
      vi.useRealTimers();
    }
    await db.update(p2pCommunityListings).set({ expiresAt: pastExpiry }).where(eq(p2pCommunityListings.id, candidate.id));
    try {
      vi.setSystemTime(new Date(pastExpiry.getTime() - 60_000));
      const expiredPhoto = await fetch(url, { headers: { "If-None-Match": published.headers.get("etag")! } });
      expect(expiredPhoto.status).toBe(401);
      expect(expiredPhoto.headers.get("cache-control")).toBe("private, no-store");
      expect(await expiredPhoto.text()).toBe("");
    } finally {
      vi.useRealTimers();
      await db.update(p2pCommunityListings).set({ expiresAt: listing.expiresAt })
        .where(eq(p2pCommunityListings.id, candidate.id));
    }

    for (const pricing of [
      { fixedPrice: null, currency: "EUR" },
      { fixedPrice: "0.00", currency: "EUR" },
      { fixedPrice: "12.35", currency: "" },
      { fixedPrice: "12.35", currency: "BTC" },
    ]) {
      await db.update(p2pCommunityListings).set(pricing).where(eq(p2pCommunityListings.id, candidate.id));
      expect(await caller.publicCommunityOffers({ zone, limit: 1 })).toEqual({ offers: [], total: 0 });
      expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
      await expect(fetch(url)).resolves.toMatchObject({ status: 401 });
    }

    for (const offerType of ["donation", "free_transfer"] as const) {
      await db.update(p2pCommunityListings).set({ offerType, fixedPrice: "12.35", currency: "EUR" })
        .where(candidateFilter);
      await expect(caller.publicCommunityOffers({ zone, limit: 1 })).resolves.toEqual({ offers: [], total: 0 });
      await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toEqual({ offers: [], total: 0 });
      const inconsistent = await fetch(url);
      expect(inconsistent.status).toBe(401);
      await inconsistent.arrayBuffer();
      await db.update(p2pCommunityListings).set({ fixedPrice: null, currency: "" }).where(candidateFilter);
      const validFreeOffer = { offers: [{ id: candidate.id, offerType, fixedPrice: null }], total: 1 };
      await expect(caller.publicCommunityOffers({ zone, limit: 1 })).resolves.toMatchObject(validFreeOffer);
      await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toMatchObject(validFreeOffer);
      const freePhoto = await fetch(url);
      expect(freePhoto.status).toBe(200);
      await freePhoto.arrayBuffer();
    }

    await db.update(p2pCommunityListings).set({ offerType: "fixed_price", fixedPrice: "12.35", currency: "EUR" })
      .where(eq(p2pCommunityListings.id, candidate.id));
    for (const unreadableZone of [blankZone, invisibleZone]) {
      await db.update(p2pCommunityListings).set({ zone: unreadableZone }).where(candidateFilter);
      try {
        await expect(caller.publicCommunityOffers({ zone })).resolves.toEqual({ offers: [], total: 0 });
        await expect(caller.publicCommunityOffers({ zone, listingId: candidate.id })).resolves.toEqual({ offers: [], total: 0 });
        await expect(caller.publicCommunityOffers({ zone: invisibleZone, listingId: candidate.id }))
          .resolves.toEqual({ offers: [], total: 0 });
        const unzonedPhoto = await fetch(url);
        expect(unzonedPhoto.status).toBe(401);
        expect(unzonedPhoto.headers.get("cache-control")).toBe("private, no-store");
        expect(await unzonedPhoto.text()).toBe("");
      } finally {
        await db.update(p2pCommunityListings).set({ zone }).where(candidateFilter);
      }
    }
    for (const category of [null, "", "Unclassified legacy value", "Óther", "Clothİng & Fashion"]) {
      await db.update(p2pCommunityListings).set({ category }).where(eq(p2pCommunityListings.id, candidate.id));
      expect(await caller.publicCommunityOffers({ zone, limit: 1 })).toEqual({ offers: [], total: 0 });
      expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual({ offers: [], total: 0 });
      await expect(fetch(url)).resolves.toMatchObject({ status: 401 });
    }
    const savedLegacyCategory = "\tCLOTHING-FASHION\u00a0";
    await db.update(p2pCommunityListings).set({ category: savedLegacyCategory })
      .where(eq(p2pCommunityListings.id, candidate.id));
    const legacyDetail = { offers: [{ id: candidate.id, category: savedLegacyCategory, imageUrls: [photoPath] }], total: 1 };
    await expect(caller.publicCommunityOffers({ zone, limit: 1 })).resolves.toMatchObject(legacyDetail);
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id }))
      .toMatchObject(legacyDetail);
    const legacyPhoto = await fetch(url);
    expect(legacyPhoto.status).toBe(200);
    await legacyPhoto.arrayBuffer();
    const [persisted] = await db.select({ category: p2pCommunityListings.category, status: p2pCommunityListings.status })
      .from(p2pCommunityListings).where(eq(p2pCommunityListings.id, candidate.id));
    expect(persisted).toEqual({ category: savedLegacyCategory, status: "approved" });
    await db.update(p2pCommunityListings).set({ category: listing.category }).where(eq(p2pCommunityListings.id, candidate.id));
    expect(await caller.publicCommunityOffers({ zone, listingId: candidate.id })).toEqual(result);
    const restoredPhoto = await fetch(url);
    expect(restoredPhoto.status).toBe(200);
    await restoredPhoto.arrayBuffer();

    await db.update(p2pCommunityListings).set({ imageUrls: [] }).where(eq(p2pCommunityListings.id, candidate.id));
    await expect(fetch(url)).resolves.toMatchObject({ status: 401 });
    await db.update(p2pCommunityListings).set({ imageUrls: [photoPath] }).where(eq(p2pCommunityListings.id, candidate.id));

    await db.update(p2pListingMedia).set({ ownerId: reviewer.id }).where(eq(p2pListingMedia.mediaUid, photoId));
    await expect(fetch(url)).resolves.toMatchObject({ status: 404 });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.update(p2pListingMedia).set({ ownerId: seller.id }).where(eq(p2pListingMedia.mediaUid, photoId));
  }
  const expectedRejection = { success: true, status: "rejected" };
  await db.update(p2pCommunityListings).set({ title: invisibleTitle }).where(eq(p2pCommunityListings.id, source.id));
  await db.update(users).set({ isActive: false }).where(sellerFilter);
  try {
    await expect(Promise.all([
      caller.moderateCommunityOffer(reject),
      caller.moderateCommunityOffer({ ...reject, note: "Lipsește fotografia." }),
    ])).resolves.toEqual([expectedRejection, expectedRejection]);
  } finally {
    await db.update(users).set({ isActive: true }).where(sellerFilter);
  }
  const readRejection = () => db.select({
    status: p2pCommunityListings.status,
    note: p2pCommunityListings.moderationNote,
    reviewerId: p2pCommunityListings.moderatedBy,
    reviewedAt: p2pCommunityListings.moderatedAt,
  }).from(p2pCommunityListings).where(eq(p2pCommunityListings.id, source.id));
  const savedRejection = await readRejection();
  expect(savedRejection).toEqual([{ status: "rejected", note: "Lipsește fotografia.", reviewerId: reviewer.id, reviewedAt: expect.any(Date) }]);
  await expect(caller.moderateCommunityOffer(reject)).resolves.toEqual(expectedRejection);
  await expect(caller.moderateCommunityOffer({ ...reject, note: "Different reason." }))
    .rejects.toMatchObject({ code: "CONFLICT" });
  await expect(caller.moderateCommunityOffer({ ...approve, listingId: source.id }))
    .rejects.toMatchObject({ code: "CONFLICT" });
  await expect(readRejection()).resolves.toEqual(savedRejection);
  await expect(caller.publicCommunityOffers({ zone, listingId: source.id }))
    .resolves.toEqual({ offers: [], total: 0 });
  expect(await readDecisionAudits()).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: "p2p.community_offer.approved", resourceId: String(candidate.id), channel: "C1" }),
    expect.objectContaining({ action: "p2p.community_offer.rejected", resourceId: String(source.id), channel: "C1",
      details: { note: "Lipsește fotografia.", policyVersion: MARKETPLACE_LISTING_POLICY_VERSION } }),
  ]));
  expect(await readDecisionAudits()).toHaveLength(2);
  const savedRejectionConfirmation = { rejectedAt: savedRejection[0].reviewedAt, reason: "Lipsește fotografia." };
  await expect(rejectionConfirmation()).resolves.toEqual(savedRejectionConfirmation);

  // A retry can still confirm a decision recorded before visible text was required.
  const legacyReason = "\u200b\u2060";
  const sourceFilter = eq(p2pCommunityListings.id, source.id);
  await db.update(p2pCommunityListings).set({ moderationNote: legacyReason }).where(sourceFilter);
  try {
    await expect(caller.moderateCommunityOffer({ ...reject, note: legacyReason })).resolves.toEqual(expectedRejection);
    await expect(rejectionConfirmation()).resolves.toEqual({ ...savedRejectionConfirmation, reason: legacyReason });
    expect(await readDecisionAudits()).toHaveLength(2);
  } finally {
    await db.update(p2pCommunityListings).set({ moderationNote: savedRejectionConfirmation.reason }).where(sourceFilter);
  }
  await db.update(users).set({ role: "user", dropiRole: "customer", channel: "C1" }).where(reviewerFilter);
  try {
    await expect(confirmation()).rejects.toMatchObject(denied);
    await expect(rejectionConfirmation()).rejects.toMatchObject(denied);
    await expect(caller.moderateCommunityOffer(approve)).rejects.toMatchObject(denied);
    await expect(caller.moderateCommunityOffer(reject)).rejects.toMatchObject(denied);
  } finally {
    await db.update(users).set({ role: "admin", dropiRole: "system_administrator", channel: "ADMIN" }).where(reviewerFilter);
  }
  await expect(confirmation()).resolves.toEqual(storedApproval);
  await expect(rejectionConfirmation()).resolves.toEqual(savedRejectionConfirmation);
  expect(await readDecisionAudits()).toHaveLength(2);

  const [sellerAccount] = await db.select().from(users).where(eq(users.id, seller.id)).limit(1);
  const sellerContext = {
    user: sellerAccount, req: { headers: {} }, res: {},
    session: { userId: seller.id, isPhantom: false, phantomAdminId: null },
  } as TrpcContext;
  const sellerCaller = p2pRouter.createCaller(sellerContext);
  const readSellerHistory = () => sellerCaller.myCommunityOffers({ viewerId: seller.id });
  expect(await readSellerHistory()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: source.id, status: "rejected", rejectionReason: null }),
    expect.objectContaining({ id: candidate.id, status: "approved", rejectionReason: null }),
  ]));
  await expect(caller.moderateCommunityOffer({ ...reject, shareReasonWithSeller: true }))
    .rejects.toMatchObject({ code: "CONFLICT" });

  const [feedbackOffer] = await db.insert(p2pCommunityListings).values(listing).$returningId();
  const sharedRejection = { ...reject, listingId: feedbackOffer.id, shareReasonWithSeller: true };
  await expect(caller.moderateCommunityOffer(sharedRejection)).resolves.toEqual(expectedRejection);
  await expect(caller.moderateCommunityOffer(sharedRejection)).resolves.toEqual(expectedRejection);
  await expect(caller.moderateCommunityOffer({ ...sharedRejection, shareReasonWithSeller: false }))
    .rejects.toMatchObject({ code: "CONFLICT" });
  await expect(caller.myCommunityOfferRejection({ viewerId: reviewer.id, listingId: feedbackOffer.id }))
    .resolves.toMatchObject({ reason: savedRejectionConfirmation.reason, sharedWithSeller: true });
  expect((await readSellerHistory()).find(({ id }) => id === feedbackOffer.id)).toMatchObject({
    status: "rejected", rejectionReason: savedRejectionConfirmation.reason,
  });
  const phantomSeller = p2pRouter.createCaller({
    ...sellerContext,
    session: { ...sellerContext.session!, isPhantom: true, phantomAdminId: reviewer.id },
  });
  expect((await phantomSeller.myCommunityOffers({ viewerId: seller.id })).find(({ id }) => id === feedbackOffer.id))
    .toMatchObject({ rejectionReason: null });
  await expect(caller.publicCommunityOffers({ zone, listingId: feedbackOffer.id })).resolves.toEqual({ offers: [], total: 0 });
  const [sharedAudit] = await db.select({ details: auditLogs.details }).from(auditLogs).where(and(
    eq(auditLogs.action, "p2p.community_offer.rejected"), eq(auditLogs.resourceId, String(feedbackOffer.id)),
  ));
  expect(sharedAudit.details).toMatchObject({ sharedWithSeller: true });
}, 20_000);

it("keeps offer ordering stable and places expired moderation entries last", async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toBe("/dropi_privacy_qa");
  const db = (await getDb())!;
  const suffix = randomUUID();
  const zone = "Offer order QA " + suffix;
  const [seller, reviewer] = await db.insert(users).values([
    { openId: "offer-order-seller-" + suffix, dropiRole: "customer", channel: "C1", isActive: true, zone },
    { openId: "offer-order-reviewer-" + suffix, role: "admin", dropiRole: "system_administrator", channel: "ADMIN", isActive: true },
  ]).$returningId();
  const callerFor = async (id: number) => {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return p2pRouter.createCaller({ user, req: { headers: {}, ip: "127.0.0.1" }, res: {} } as TrpcContext);
  };
  const sellerCaller = await callerFor(seller.id);
  const reviewerCaller = await callerFor(reviewer.id);
  const sameSecond = new Date(Math.floor(Date.now() / 1000) * 1000);
  const earlier = new Date(sameSecond.getTime() - 1000);
  const offer = {
    title: "Synthetic item for ordering",
    category: "Other",
    zone,
    ownerId: seller.id,
    offerType: "donation",
    createdAt: sameSecond,
    expiresAt: new Date(sameSecond.getTime() + 3_600_000),
  } as const;

  const invisibleDescription = " \u0001\u200b\u2060\ufe0f ";
  const readableDescription = "Cărți  pentru școală.\nRidicare locală.";
  const firstPhoto = randomUUID();
  const secondPhoto = randomUUID();
  const legacyPhoto = "https://legacy.example/item.jpg";
  const firstGallery = [p2pMediaPath(secondPhoto), p2pMediaPath(firstPhoto), p2pMediaPath(firstPhoto.toUpperCase()), legacyPhoto];
  const [first, second, oldest, firstPending, secondPending, oldestPending, expiredPending] =
    await db.insert(p2pCommunityListings).values([
      { ...offer, description: readableDescription, imageUrls: firstGallery, status: "approved", moderatedAt: earlier, moderatedBy: reviewer.id, moderationNote: "Internal QA note" },
      { ...offer, description: invisibleDescription, imageUrls: [p2pMediaPath(randomUUID()), p2pMediaPath(secondPhoto)], status: "approved" },
      { ...offer, status: "approved", createdAt: earlier },
      { ...offer, status: "pending_review" },
      { ...offer, status: "pending_review" },
      { ...offer, status: "pending_review", createdAt: earlier },
      { ...offer, status: "pending_review", createdAt: earlier, expiresAt: earlier },
    ]).$returningId();
  const dataBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC";
  await db.insert(p2pListingMedia).values([
    { mediaUid: firstPhoto, listingId: first.id, ownerId: seller.id, contentType: "image/png", byteLength: Buffer.from(dataBase64, "base64").length, dataBase64 },
    { mediaUid: secondPhoto, listingId: second.id, ownerId: seller.id, contentType: "image/png", byteLength: Buffer.from(dataBase64, "base64").length, dataBase64 },
  ]);

  const firstPage = await sellerCaller.publicCommunityOffers({ zone, limit: 1, offset: 0 });
  const secondPage = await sellerCaller.publicCommunityOffers({ zone, limit: 2, offset: 1 });
  expect(firstPage.offers.map(({ id }) => id)).toEqual([second.id]);
  expect(secondPage.offers.map(({ id }) => id)).toEqual([first.id, oldest.id]);
  expect([firstPage.total, secondPage.total]).toEqual([3, 3]);
  expect(firstPage.offers[0].description).toBeNull();
  expect(secondPage.offers[0].description).toBe(readableDescription);
  const publicDetail = await sellerCaller.publicCommunityOffers({ zone, listingId: second.id });
  expect(publicDetail.offers).toMatchObject([{ id: second.id, description: null }]);

  const history = await sellerCaller.myCommunityOffers({ viewerId: seller.id });
  expect(history.map(({ id }) => id)).toEqual([
    secondPending.id, firstPending.id, second.id, first.id, expiredPending.id, oldestPending.id, oldest.id,
  ]);
  const decidedOffer = history.find(({ id }) => id === first.id);
  expect(decidedOffer).toMatchObject({ status: "approved", moderatedAt: earlier, description: readableDescription });
  expect(decidedOffer?.imageUrls).toEqual([p2pMediaPath(firstPhoto), legacyPhoto]);
  expect(history.find(({ id }) => id === second.id)).toMatchObject({ description: null, imageUrls: [p2pMediaPath(secondPhoto)] });
  await expect(db.select({ imageUrls: p2pCommunityListings.imageUrls }).from(p2pCommunityListings)
    .where(eq(p2pCommunityListings.id, first.id))).resolves.toEqual([{ imageUrls: firstGallery }]);
  await expect(db.select({ description: p2pCommunityListings.description }).from(p2pCommunityListings)
    .where(eq(p2pCommunityListings.id, second.id))).resolves.toEqual([{ description: invisibleDescription }]);
  expect(decidedOffer).not.toHaveProperty("moderationNote");
  expect(decidedOffer).not.toHaveProperty("moderatedBy");
  expect(await sellerCaller.myCommunityOffers()).toEqual(history);
  const [storedDecision] = await db.select({
    note: p2pCommunityListings.moderationNote,
    reviewer: p2pCommunityListings.moderatedBy,
  }).from(p2pCommunityListings).where(eq(p2pCommunityListings.id, first.id));
  expect(storedDecision).toEqual({ note: "Internal QA note", reviewer: reviewer.id });
  const readQueue = async () => (await reviewerCaller.pendingCommunityOffers({ viewerId: reviewer.id }))
    .filter(({ ownerId }) => ownerId === seller.id).map(({ id }) => id);
  const pendingOrder = [oldestPending.id, firstPending.id, secondPending.id, expiredPending.id];
  expect(await readQueue()).toEqual(pendingOrder);
  const reviewerFilter = eq(users.id, reviewer.id);
  try {
    await db.update(users).set({ isActive: false }).where(reviewerFilter);
    await expect(readQueue()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ role: "user", isActive: true }).where(reviewerFilter);
    await expect(readQueue()).resolves.toEqual(pendingOrder);
    await db.update(users).set({ channel: "C1" }).where(reviewerFilter);
    await expect(readQueue()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ dropiRole: "customer", channel: "C1" }).where(reviewerFilter);
    await expect(readQueue()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ role: "admin" }).where(reviewerFilter);
    await expect(readQueue()).resolves.toEqual(pendingOrder);
  } finally {
    await db.update(users).set({ role: "admin", dropiRole: "system_administrator", channel: "ADMIN", isActive: true })
      .where(reviewerFilter);
  }
  await expect(readQueue()).resolves.toEqual(pendingOrder);

  await db.update(p2pCommunityListings).set({ expiresAt: earlier }).where(eq(p2pCommunityListings.id, oldestPending.id));
  expect(await readQueue()).toEqual([firstPending.id, secondPending.id, oldestPending.id, expiredPending.id]);
  await expect(reviewerCaller.moderateCommunityOffer({
    viewerId: reviewer.id, listingId: expiredPending.id, action: "reject", note: "Synthetic policy decision",
  })).resolves.toEqual({ success: true, status: "rejected" });

  // Commit a seller withdrawal from a different connection after the page read
  // and before the count. The following refresh should see the withdrawal.
  const prepareSelect = MySqlSelectBase.prototype.prepare;
  const closeBeforeCount = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
    if (this.toSQL().sql.startsWith("select count(*) from `p2pCommunityListings`")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await db.update(p2pCommunityListings).set({ status: "closed" }).where(eq(p2pCommunityListings.id, second.id));
        return execute(values);
      });
    }
    return prepared;
  });
  const readFirstPage = () => sellerCaller.publicCommunityOffers({ zone, limit: 1 });
  try {
    await expect(readFirstPage()).resolves.toMatchObject({ offers: [{ id: second.id }], total: 3 });
  } finally {
    closeBeforeCount.mockRestore();
  }
  await expect(readFirstPage()).resolves.toMatchObject({ offers: [{ id: first.id }], total: 2 });
  await expect(sellerCaller.publicCommunityOffers({ zone, listingId: second.id }))
    .resolves.toEqual({ offers: [], total: 0 });
});

it("keeps accent-distinct operating zones separate in public list totals and offer details", async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toBe("/dropi_privacy_qa");
  const db = (await getDb())!;
  const suffix = randomUUID();
  const zone = "QA Valea Nouă " + suffix;
  const savedZone = "\tQA  Valea\u00a0Nouă " + suffix + "  ";
  const otherZone = "QA Valea Noua " + suffix;
  const [seller] = await db.insert(users).values({
    openId: "offer-zone-seller-" + suffix, dropiRole: "customer", channel: "C1", isActive: true, zone,
  }).$returningId();
  const offer = {
    title: "Synthetic approved offer for zone discovery",
    category: "Other",
    ownerId: seller.id,
    offerType: "donation",
    status: "approved",
    expiresAt: new Date(Date.now() + 3_600_000),
  } as const;
  const [older, newer, other] = await db.insert(p2pCommunityListings).values([
    { ...offer, zone },
    { ...offer, zone: savedZone },
    { ...offer, zone: otherZone },
  ]).$returningId();
  const caller = p2pRouter.createCaller({
    user: null, req: { headers: {}, ip: "127.0.0.1" }, res: {},
  } as TrpcContext);

  // The newest row belongs to the other zone and must never consume a page slot.
  await expect(caller.publicCommunityOffers({ zone: zone.toUpperCase(), limit: 1 }))
    .resolves.toMatchObject({ offers: [{ id: newer.id, zone: savedZone }], total: 2 });
  await expect(caller.publicCommunityOffers({ zone, limit: 1, offset: 1 }))
    .resolves.toMatchObject({ offers: [{ id: older.id, zone }], total: 2 });
  await expect(caller.publicCommunityOffers({ zone, listingId: newer.id }))
    .resolves.toMatchObject({ offers: [{ id: newer.id, zone: savedZone }], total: 1 });
  await expect(caller.publicCommunityOffers({ zone, listingId: other.id }))
    .resolves.toEqual({ offers: [], total: 0 });
  await expect(caller.publicCommunityOffers({ zone: otherZone, listingId: other.id }))
    .resolves.toMatchObject({ offers: [{ id: other.id, zone: otherZone }], total: 1 });
});
