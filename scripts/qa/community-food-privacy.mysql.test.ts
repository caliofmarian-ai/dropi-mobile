import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { p2pCommunityListings, p2pFoodAcknowledgements, p2pListingMedia } from "../../drizzle/p2p-schema";
import { auditLogs, sessions, type Session } from "../../drizzle/schema";
import type { TrpcContext } from "../../server/_core/context";
import { communityFoodDisclosure } from "../../server/community-food-acknowledgement";
import { createUser, getDb, getUserById } from "../../server/db";
import { p2pRouter } from "../../server/p2p-router";
import { privacyRouter } from "../../server/privacy-router";
import {
  COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION,
} from "../../shared/community-food-acknowledgement";
import { MARKETPLACE_LISTING_POLICY_VERSION } from "../../shared/marketplace-policy";

it("exports only the buyer's receipts and erases buyer or seller snapshots without affecting unrelated receipts", async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(["/dropi_food_ack_qa", "/dropi_privacy_qa"]).toContain(database.pathname);
  if (database.pathname === "/dropi_food_ack_qa") expect(database.port).toBe("33437");
  const db = (await getDb())!;
  const password = randomUUID();
  const passwordHash = await bcrypt.hash(password, 4);
  const suffix = randomUUID();
  const zone = `food-privacy-${suffix}`;
  const identities = await Promise.all(["buyer", "other-buyer", "seller", "other-seller"].map(async (name) => {
    const identity = await createUser({
      email: `${name}-${suffix}@example.invalid`,
      name: `Food privacy QA ${name}`,
      passwordHash,
      dropiRole: "customer",
      channel: "C1",
      zone,
    });
    return (await getUserById(identity.id))!;
  }));
  const [buyer, otherBuyer, seller, otherSeller] = identities;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 3_600_000);
  const sessionByUser = new Map<number, Session>();
  for (const identity of identities) {
    const [inserted] = await db.insert(sessions).values({
      userId: identity.id,
      token: `privacy-qa-${randomUUID()}`,
      isPhantom: false,
      expiresAt,
    }).$returningId();
    const [session] = await db.select().from(sessions).where(eq(sessions.id, inserted.id));
    sessionByUser.set(identity.id, session);
  }

  async function createListing(ownerId: number, title: string) {
    const mediaUid = randomUUID();
    const [listing] = await db.insert(p2pCommunityListings).values({
      ownerId,
      title,
      offerType: "donation",
      zone,
      category: "Food & Groceries",
      itemCondition: "new",
      imageUrls: [`/api/p2p-media/${mediaUid}`],
      foodSafety: { ingredients: "Rice", allergens: "None declared", storageInstructions: "Keep dry" },
      policyVersion: MARKETPLACE_LISTING_POLICY_VERSION,
      attestedAt: sql`CURRENT_TIMESTAMP`,
      attestationData: {
        rulesAccepted: true,
        truthfulListing: true,
        authorizedToOffer: true,
        notProhibitedRestricted: true,
        moderationAcknowledged: true,
      },
      status: "approved",
      expiresAt,
    }).$returningId();
    const dataBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQmPYBAAJoAZ/uQxFeAAAAAElFTkSuQmCC";
    await db.insert(p2pListingMedia).values({
      mediaUid, listingId: listing.id, ownerId, contentType: "image/png",
      byteLength: Buffer.from(dataBase64, "base64").length, dataBase64,
    });
    const [persisted] = await db.select().from(p2pCommunityListings).where(eq(p2pCommunityListings.id, listing.id));
    const [clock] = await db.select({ epochSeconds: sql<number>`UNIX_TIMESTAMP()`.mapWith(Number) }).from(sql`dual`);
    const disclosure = communityFoodDisclosure(persisted, new Date(clock.epochSeconds * 1000));
    expect(disclosure).not.toBeNull();
    return { id: listing.id, ...disclosure! };
  }

  function context(user: typeof buyer) {
    return {
      user,
      session: sessionByUser.get(user.id),
      sessionToken: sessionByUser.get(user.id)!.token,
      req: { headers: {}, ip: "127.0.0.1" },
      res: {},
    } as TrpcContext;
  }
  const firstListing = await createListing(seller.id, "First privacy fixture");
  const secondListing = await createListing(otherSeller.id, "Unrelated privacy fixture");
  const receiptIds = new Map<number, number[]>();
  for (const consumer of [buyer, otherBuyer]) {
    const p2pCaller = p2pRouter.createCaller(context(consumer));
    const ids: number[] = [];
    for (const listing of [firstListing, secondListing]) {
      const saved = await p2pCaller.acknowledgeCommunityFood({
        viewerId: consumer.id,
        listingId: listing.id,
        zone,
        policyVersion: COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION,
        disclosureRevision: listing.revision,
        acknowledged: true,
      });
      ids.push(saved.id);
    }
    receiptIds.set(consumer.id, ids);
  }

  function caller(user: typeof buyer) {
    return privacyRouter.createCaller(context(user));
  }

  const buyerExport = JSON.parse((await caller(buyer).subjectExport()).content);
  expect(buyerExport.subjectId).toBe(buyer.id);
  expect(buyerExport.p2p.foodAcknowledgements.map((row: { id: number }) => row.id).sort())
    .toEqual(receiptIds.get(buyer.id)!.sort());
  for (const receipt of buyerExport.p2p.foodAcknowledgements) {
    expect(Object.keys(receipt).sort()).toEqual([
      "acknowledgedAt", "disclosureRevision", "id", "listingId", "policyVersion", "snapshot",
    ]);
  }
  const sellerExport = JSON.parse((await caller(seller).subjectExport()).content);
  expect(sellerExport.p2p.foodAcknowledgements).toEqual([]);

  const erasedBuyer = await caller(buyer).eraseAccount({ confirm: "ERASE_MY_DROPI_ACCOUNT", currentPassword: password });
  expect(erasedBuyer.success).toBe(true);
  expect(await db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.buyerId, buyer.id))).toHaveLength(0);
  expect(await db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.buyerId, otherBuyer.id))).toHaveLength(2);
  expect(await db.select().from(p2pCommunityListings).where(inArray(p2pCommunityListings.id, [firstListing.id, secondListing.id]))).toHaveLength(2);
  expect(await getUserById(buyer.id)).toMatchObject({ isActive: false, name: null, email: null, username: null, passwordHash: null });
  const retainedAudit = await db.select().from(auditLogs).where(and(
    eq(auditLogs.userId, buyer.id),
    eq(auditLogs.action, "p2p.community_food.acknowledged"),
  ));
  expect(retainedAudit).toHaveLength(2);
  for (const event of retainedAudit) {
    expect(event).toMatchObject({ userId: buyer.id, ipAddress: null, userAgent: null, sessionId: null, latitude: null, longitude: null });
    expect(event.details).toMatchObject({ policyVersion: COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION });
    expect(Object.keys(event.details as object).sort()).toEqual(["disclosureRevision", "listingId", "policyVersion"]);
  }

  const erasedSeller = await caller(seller).eraseAccount({ confirm: "ERASE_MY_DROPI_ACCOUNT", currentPassword: password });
  expect(erasedSeller.success).toBe(true);
  expect(await db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, firstListing.id))).toHaveLength(0);
  expect(await db.select().from(p2pCommunityListings).where(eq(p2pCommunityListings.id, firstListing.id))).toHaveLength(0);
  const unrelated = await db.select().from(p2pFoodAcknowledgements).where(eq(p2pFoodAcknowledgements.listingId, secondListing.id));
  expect(unrelated).toHaveLength(1);
  expect(unrelated[0]).toMatchObject({ buyerId: otherBuyer.id, snapshot: secondListing.snapshot });
  expect((await getUserById(otherBuyer.id))?.isActive).toBe(true);
  expect((await getUserById(otherSeller.id))?.isActive).toBe(true);
});
