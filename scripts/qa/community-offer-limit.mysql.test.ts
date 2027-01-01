import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { p2pCommunityListings, p2pListingMedia } from "../../drizzle/p2p-schema";
import { auditLogs, users } from "../../drizzle/schema";
import type { TrpcContext } from "../../server/_core/context";
import { getDb } from "../../server/db";
import { p2pRouter } from "../../server/p2p-router";
import { MARKETPLACE_LISTING_POLICY_VERSION } from "../../shared/marketplace-policy";

it("keeps the active Community Offer limit and rolls back submission or withdrawal if its audit fails", async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toBe("/dropi_privacy_qa");
  const db = (await getDb())!;
  const suffix = randomUUID();
  const zone = "Offer QA " + suffix;
  const [{ id: ownerId }] = await db.insert(users).values({
    openId: "offer-qa-" + suffix, dropiRole: "customer", channel: "C1", isActive: true, zone,
  }).$returningId();
  const [user] = await db.select().from(users).where(eq(users.id, ownerId));
  const caller = p2pRouter.createCaller({
    user, req: { headers: {}, ip: "127.0.0.1" }, res: {},
  } as TrpcContext);
  const personalContext = {
    user, req: { headers: {}, ip: "127.0.0.1" }, res: {},
    session: { userId: ownerId, isPhantom: false, phantomAdminId: null },
  } as TrpcContext;
  const personal = p2pRouter.createCaller(personalContext);
  const phantom = p2pRouter.createCaller({
    ...personalContext, session: { ...personalContext.session!, isPhantom: true, phantomAdminId: ownerId },
  });
  const readHistory = () => caller.myCommunityOffers({ viewerId: ownerId });
  await expect(readHistory()).resolves.toEqual([]);
  const persistedExpiry = new Date(Math.floor(Date.now() / 1000) * 1000 + 3_600_000);
  const expiresAt = new Date(persistedExpiry.getTime() + 999);
  const [first, second] = await db.insert(p2pCommunityListings).values([
    { ownerId, zone, title: "Existing approved fixture", offerType: "donation", status: "approved", category: "Other", expiresAt },
    { ownerId, zone, title: "Existing pending fixture", offerType: "donation", status: "pending_review", expiresAt },
    { ownerId, zone, title: "Closed fixture", offerType: "donation", status: "closed", expiresAt },
    { ownerId, zone, title: "Expired fixture", offerType: "donation", status: "approved", expiresAt: new Date(Date.now() - 3_600_000) },
  ]).$returningId();

  const draft = {
    viewerId: ownerId,
    offerType: "donation",
    expiresAt,
    zone,
    category: "Other",
    itemCondition: "used",
    images: [{
      fileBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC",
      fileName: "synthetic.png",
      contentType: "image/png",
    }],
    attestation: {
      rulesAccepted: true, truthfulListing: true, authorizedToOffer: true,
      notProhibitedRestricted: true, moderationAcknowledged: true,
    },
  } as const;

  const secondaryPhoto = await sharp({
    create: { width: 3, height: 2, channels: 3, background: "#92400e" },
  }).png().toBuffer();
  const receiptPhotos = [
    draft.images[0],
    { ...draft.images[0], fileBase64: secondaryPhoto.toString("base64"), fileName: "secondary.png" },
    { ...draft.images[0], fileName: "copy-of-primary.png" },
  ];
  const attempt = { viewerId: ownerId, attemptId: randomUUID() };
  const title = "Cărți  pentru școală";
  const submitWithReceipt = (policyVersion: string = MARKETPLACE_LISTING_POLICY_VERSION, offerTitle = title) => personal.createCommunityOfferWithReceipt({
    ...draft, ...attempt, title: offerTitle, offerType: "fixed_price",
    fixedPrice: 15.75, currency: "RON", images: receiptPhotos, policyVersion,
  });
  const readReceipt = () => personal.myCommunityOfferSubmissionReceipt(attempt);

  const invisibleTitle = "\u200b\u2060";
  const titleError = { code: "BAD_REQUEST", message: "Enter a readable title for this Community Offer." };
  await expect(caller.createCommunityOffer({
    ...draft, title: invisibleTitle, images: [...draft.images],
  })).rejects.toMatchObject(titleError);
  await expect(submitWithReceipt(MARKETPLACE_LISTING_POLICY_VERSION, invisibleTitle)).rejects.toMatchObject(titleError);

  const staleVersion = "marketplace-listing-historical-qa";
  const versionError = {
    code: "BAD_REQUEST",
    message: "Marketplace posting rules changed. Update DROPi and review the current rules before submitting.",
  };
  await expect(submitWithReceipt(staleVersion)).rejects.toMatchObject(versionError);
  await expect(caller.createCommunityOffer({
    ...draft, title: "Stale rules draft", images: [...draft.images], policyVersion: staleVersion,
  })).rejects.toMatchObject(versionError);

  const invalidCategory = {
    ...draft, title: "Unknown category draft", category: "Unlisted category", images: [...draft.images],
  };
  const invalidCategoryError = {
    code: "BAD_REQUEST",
    message: "Choose an eligible Marketplace category for this Community Offer.",
  };
  await expect(caller.createCommunityOffer(invalidCategory)).rejects.toMatchObject(invalidCategoryError);
  await expect(personal.createCommunityOfferWithReceipt({ ...invalidCategory, ...attempt }))
    .rejects.toMatchObject(invalidCategoryError);

  const foodDraft = {
    ...draft, title: "Synthetic food draft", category: "Food & Groceries", itemCondition: "prepared" as const,
    images: [...draft.images], foodSafety: {
      ingredients: "Rice, soy", allergens: "Soy", storageInstructions: "Keep chilled", useByDate: "Tomorrow",
    },
  };
  for (const [field, message] of [
    ["ingredients", "Enter the food ingredients."],
    ["allergens", "Enter the food allergen information."],
    ["storageInstructions", "Enter the food storage instructions."],
    ["useByDate", "Prepared food listings require a use-by or consumption date."],
  ] as const) {
    const unreadable = { ...foodDraft, foodSafety: { ...foodDraft.foodSafety, [field]: " \u200b\u2060 " } };
    const error = { code: "BAD_REQUEST", message };
    await expect(caller.createCommunityOffer(unreadable)).rejects.toMatchObject(error);
    await expect(personal.createCommunityOfferWithReceipt({ ...unreadable, ...attempt })).rejects.toMatchObject(error);
  }
  await expect(readReceipt()).resolves.toBeNull();
  expect(await caller.myCommunityOffers({ viewerId: ownerId })).toHaveLength(4);
  expect(await db.select().from(p2pListingMedia).where(eq(p2pListingMedia.ownerId, ownerId))).toHaveLength(0);
  expect(await db.select().from(auditLogs).where(and(
    eq(auditLogs.userId, ownerId), eq(auditLogs.action, "p2p.community_offer.created"),
  ))).toHaveLength(0);

  const expiredDraftAt = new Date(Date.now() - 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(expiredDraftAt.getTime() - 60_000);
  try {
    await expect(personal.createCommunityOfferWithReceipt({
      ...draft, ...attempt, title: "Expired test draft", expiresAt: expiredDraftAt, images: [...draft.images],
      policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
    })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("Choose a future date") });
    await expect(readReceipt()).resolves.toBeNull();
    expect(await readHistory()).toHaveLength(4);
  } finally {
    vi.useRealTimers();
  }

  await db.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT community_submit_qa_audit_failure
    CHECK (userId <> ${sql.raw(String(ownerId))} OR action <> 'p2p.community_offer.created')
  `);
  try {
    await expect(submitWithReceipt())
      .rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "The offer submission could not be recorded. Try again." });
    await expect(readReceipt()).resolves.toBeNull();
    const history = await caller.myCommunityOffers({ viewerId: ownerId });
    expect(history).toHaveLength(4);
    expect(await db.select().from(p2pListingMedia).where(eq(p2pListingMedia.ownerId, ownerId))).toHaveLength(0);
    expect(await db.select().from(auditLogs).where(and(
      eq(auditLogs.userId, ownerId), eq(auditLogs.action, "p2p.community_offer.created"),
    ))).toHaveLength(0);
  } finally {
    await db.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT community_submit_qa_audit_failure`);
  }

  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(expiresAt.getTime() + 60_000);
  const results = await Promise.allSettled(["First draft", "Second draft", "Third draft"].map((title) =>
    caller.createCommunityOffer({
      ...draft, title, description: "\u200b\u2060", images: [draft.images[0], { ...draft.images[0], fileName: "duplicate.png" }],
    }),
  )).finally(() => vi.useRealTimers());
  const saved = results.filter((result) => result.status === "fulfilled");
  const rejected = results.filter((result) => result.status === "rejected");
  expect(saved).toHaveLength(1);
  expect(rejected).toHaveLength(2);
  for (const result of rejected) {
    expect(result.reason).toMatchObject({ code: "CONFLICT", message: expect.stringContaining("at most 3") });
  }
  expect(saved[0].value.status).toBe("pending_review");
  expect(saved[0].value.policyVersion).toBe("marketplace-listing-v1-2026-09-05");
  const [accepted] = await db.select().from(p2pCommunityListings)
    .where(eq(p2pCommunityListings.id, saved[0].value.listingId));
  expect(accepted.attestedAt!.getTime()).toBeLessThan(persistedExpiry.getTime());
  expect(accepted.expiresAt).toEqual(persistedExpiry);
  expect(accepted.description).toBeNull();
  const photos = await db.select().from(p2pListingMedia).where(eq(p2pListingMedia.ownerId, ownerId));
  expect(photos.map((photo) => photo.listingId)).toEqual([saved[0].value.listingId]);
  const audit = await db.select().from(auditLogs).where(and(
    eq(auditLogs.userId, ownerId), eq(auditLogs.action, "p2p.community_offer.created"),
  ));
  expect(audit.map((event) => event.resourceId)).toEqual([String(saved[0].value.listingId)]);
  expect(audit[0]).toMatchObject({
    retentionClass: "operational",
    details: {
      imageCount: 1,
      mediaStorage: "dropi_db",
      policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
      attestedAt: expect.any(String),
      expiresAt: persistedExpiry.toISOString(),
    },
  });

  const startTransaction = db.transaction.bind(db);
  const changeBeforeLock = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await db.update(users).set({ isAIAgent: true }).where(eq(users.id, ownerId));
    return startTransaction(callback, config);
  });
  try {
    await expect(submitWithReceipt()).rejects.toMatchObject({
      code: "FORBIDDEN", message: "Submission checks require your own active Channel 1 customer account.",
    });
  } finally {
    changeBeforeLock.mockRestore();
    await db.update(users).set({ isAIAgent: false }).where(eq(users.id, ownerId));
  }
  await expect(readReceipt()).resolves.toBeNull();

  const closeOffer = () => personal.closeCommunityOffer({ listingId: first.id, viewerId: ownerId });
  const readPublicOffer = () => caller.publicCommunityOffers({ zone, listingId: first.id });
  const closeAudit = () => db.select().from(auditLogs).where(and(
    eq(auditLogs.userId, ownerId),
    eq(auditLogs.action, "p2p.community_offer.closed"),
    eq(auditLogs.resourceId, String(first.id)),
  ));
  const closureDenied = { code: "FORBIDDEN", message: "Close this Community Offer from your own account session." };
  await expect(phantom.closeCommunityOffer({ listingId: first.id, viewerId: ownerId }))
    .rejects.toMatchObject(closureDenied);
  await expect(phantom.closeCommunityOffer({ listingId: first.id })).rejects.toMatchObject(closureDenied);
  try {
    await db.update(users).set({ isAIAgent: true }).where(eq(users.id, ownerId));
    await expect(closeOffer()).rejects.toMatchObject(closureDenied);
  } finally {
    await db.update(users).set({ isAIAgent: false }).where(eq(users.id, ownerId));
  }
  await expect(readHistory()).resolves.toContainEqual(expect.objectContaining({ id: first.id, status: "approved" }));
  await expect(readPublicOffer()).resolves.toMatchObject({ offers: [{ id: first.id }], total: 1 });
  expect(await closeAudit()).toHaveLength(0);

  await db.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT community_close_qa_audit_failure
    CHECK (userId <> ${sql.raw(String(ownerId))} OR action <> 'p2p.community_offer.closed')
  `);
  try {
    await expect(closeOffer()).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "The offer closure could not be recorded. Try again.",
    });
    const history = await caller.myCommunityOffers({ viewerId: ownerId });
    expect(history.find((offer) => offer.id === first.id)?.status).toBe("approved");
    await expect(readPublicOffer()).resolves.toMatchObject({ offers: [{ id: first.id }], total: 1 });
    expect(await closeAudit()).toHaveLength(0);
  } finally {
    await db.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT community_close_qa_audit_failure`);
  }

  await expect(Promise.all([
    closeOffer(), personal.closeCommunityOffer({ listingId: first.id }),
  ])).resolves.toEqual([{ success: true }, { success: true }]);
  await expect(closeOffer()).resolves.toEqual({ success: true });
  await expect(readPublicOffer()).resolves.toEqual({ offers: [], total: 0 });
  expect(await closeAudit()).toMatchObject([{ resourceId: String(first.id), retentionClass: "operational" }]);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(expiredDraftAt.getTime() - 60_000);
  try {
    await expect(caller.createCommunityOffer({ ...draft, title: "Retry retained draft", images: [...draft.images] }))
      .resolves.toMatchObject({ status: "pending_review" });
  } finally {
    vi.useRealTimers();
  }
  const history = await caller.myCommunityOffers({ viewerId: ownerId });
  expect(history.find((offer) => offer.id === first.id)?.status).toBe("closed");
  expect(history.find((offer) => offer.id === second.id)?.status).toBe("pending_review");
  await personal.closeCommunityOffer({ listingId: second.id, viewerId: ownerId });
  await expect(readReceipt()).resolves.toBeNull();
  const receipts = await Promise.all([submitWithReceipt(), submitWithReceipt()]);
  const { listingId } = receipts[0];
  const receipt = { listingId, status: "pending_review", policyVersion: MARKETPLACE_LISTING_POLICY_VERSION, savedPrice: { amount: "15.75", currency: "RON" } };
  expect(receipts).toEqual(expect.arrayContaining([receipt, { ...receipt, recovered: true }]));
  await expect(readHistory()).resolves.toContainEqual(expect.objectContaining({ id: listingId, title }));
  await expect(readReceipt()).resolves.toEqual(receipt);
  await expect(submitWithReceipt()).resolves.toEqual({ ...receipt, recovered: true });
  await expect(submitWithReceipt(staleVersion)).resolves.toEqual({ ...receipt, recovered: true });
  await expect(personal.myCommunityOfferSubmissionReceipt({ ...attempt, attemptId: randomUUID() })).resolves.toBeNull();
  await expect(personal.myCommunityOfferSubmissionReceipt({ ...attempt, viewerId: ownerId + 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(caller.myCommunityOfferSubmissionReceipt(attempt)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(phantom.myCommunityOfferSubmissionReceipt(attempt)).rejects.toMatchObject({ code: "FORBIDDEN" });
  const anonymous = p2pRouter.createCaller({ ...personalContext, user: null, session: null });
  await expect(anonymous.myCommunityOfferSubmissionReceipt(attempt)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await expect(caller.publicCommunityOffers({ zone, listingId })).resolves.toEqual({ offers: [], total: 0 });
  const receiptMedia = await db.select().from(p2pListingMedia).where(eq(p2pListingMedia.listingId, listingId));
  expect(receiptMedia).toHaveLength(2);
  const recordedGallery = (await readHistory()).find((offer) => offer.id === listingId)?.imageUrls;
  expect(recordedGallery).toHaveLength(2);
  const mediaByPath = new Map(receiptMedia.map((photo) => [`/api/p2p-media/${photo.mediaUid}`, photo]));
  const dimensions = await Promise.all(recordedGallery!.map((path) =>
    sharp(Buffer.from(mediaByPath.get(path)!.dataBase64, "base64")).metadata(),
  ));
  expect(dimensions.map(({ width, height }) => ({ width, height }))).toEqual([
    { width: 1, height: 1 },
    { width: 3, height: 2 },
  ]);
  expect(await db.select().from(auditLogs).where(and(
    eq(auditLogs.userId, ownerId), eq(auditLogs.action, "p2p.community_offer.created"),
  ))).toHaveLength(3);
  await personal.closeCommunityOffer({ listingId, viewerId: ownerId });
  await expect(readReceipt()).resolves.toEqual({ ...receipt, status: "closed" });
  await expect(submitWithReceipt()).resolves.toEqual({ ...receipt, status: "closed", recovered: true });

  await db.update(users).set({ isAIAgent: true }).where(eq(users.id, ownerId));
  try {
    await expect(readReceipt()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(submitWithReceipt()).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await db.update(users).set({ isAIAgent: false }).where(eq(users.id, ownerId));
  }
  await expect(readReceipt()).resolves.toEqual({ ...receipt, status: "closed" });
  const existingHistory = await readHistory();
  expect(existingHistory[0]).toMatchObject({ id: listingId, status: "closed" });
  const ownerFilter = eq(users.id, ownerId);
  const forbidden = { code: "FORBIDDEN" };
  const blankZoneError = { ...forbidden, message: "Community offers must use the account operating zone." };
  const newOffer = { ...draft, title: "Offer after clearing recorded zone", images: [...draft.images] };
  const newAttempt = { viewerId: ownerId, attemptId: randomUUID() };
  const ownerMedia = () => db.select().from(p2pListingMedia).where(eq(p2pListingMedia.ownerId, ownerId));
  const ownerCreationAudit = () => db.select().from(auditLogs).where(and(
    eq(auditLogs.userId, ownerId), eq(auditLogs.action, "p2p.community_offer.created"),
  ));
  const [mediaBefore, auditBefore] = await Promise.all([ownerMedia(), ownerCreationAudit()]);
  const invisibleZone = "\u200b\u2060";
  const invalidRequestedZone = {
    code: "BAD_REQUEST", message: "Enter a readable operating zone for this Community Offer.",
  };
  await expect(caller.createCommunityOffer({ ...newOffer, zone: invisibleZone })).rejects.toMatchObject(invalidRequestedZone);
  await expect(personal.createCommunityOfferWithReceipt({ ...newOffer, ...newAttempt, zone: invisibleZone }))
    .rejects.toMatchObject(invalidRequestedZone);
  await expect(personal.myCommunityOfferSubmissionReceipt(newAttempt)).resolves.toBeNull();
  try {
    for (const blankZone of ["", " \t\u00a0 ", invisibleZone]) {
      await db.update(users).set({ zone: blankZone }).where(ownerFilter);
      await expect(caller.createCommunityOffer(newOffer)).rejects.toMatchObject(blankZoneError);
      await expect(personal.createCommunityOfferWithReceipt({ ...newOffer, ...newAttempt }))
        .rejects.toMatchObject(blankZoneError);
      await expect(personal.myCommunityOfferSubmissionReceipt(newAttempt)).resolves.toBeNull();
      await expect(readReceipt()).resolves.toEqual({ ...receipt, status: "closed" });
      await expect(submitWithReceipt()).resolves.toEqual({ ...receipt, status: "closed", recovered: true });
    }
  } finally {
    await db.update(users).set({ zone }).where(ownerFilter);
  }
  await expect(readHistory()).resolves.toEqual(existingHistory);
  await expect(ownerMedia()).resolves.toHaveLength(mediaBefore.length);
  await expect(ownerCreationAudit()).resolves.toHaveLength(auditBefore.length);

  await db.update(users).set({ dropiRole: "merchant" }).where(ownerFilter);
  await expect(readHistory()).rejects.toMatchObject(forbidden);
  await db.update(users).set({ dropiRole: "customer", channel: "C2" }).where(ownerFilter);
  await expect(readHistory()).rejects.toMatchObject(forbidden);
  await db.update(users).set({ channel: "C1", isActive: false }).where(ownerFilter);
  await expect(readHistory()).rejects.toMatchObject(forbidden);
  await expect(caller.createCommunityOffer({ ...draft, title: "Inactive seller draft", images: [...draft.images] }))
    .rejects.toMatchObject(forbidden);
  await db.update(users).set({ isActive: true }).where(ownerFilter);
  await expect(readHistory()).resolves.toEqual(existingHistory);

  await db.update(p2pCommunityListings).set({ policyVersion: staleVersion, title: invisibleTitle })
    .where(eq(p2pCommunityListings.id, listingId));
  const historicalReceipt = { ...receipt, status: "closed", policyVersion: staleVersion };
  await expect(readReceipt()).resolves.toEqual(historicalReceipt);
  await expect(submitWithReceipt(staleVersion, invisibleTitle)).resolves.toEqual({ ...historicalReceipt, recovered: true });
});
