import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, gt, sql } from "drizzle-orm";
import { p2pCommunityListings, p2pFoodAcknowledgements, type P2pCommunityListing, type P2pFoodAcknowledgement } from "../drizzle/p2p-schema";
import { auditLogs, users, type Session } from "../drizzle/schema";
import {
  COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION,
  type CommunityFoodAcknowledgementReceipt,
  type CommunityFoodDisclosureSnapshot,
} from "../shared/community-food-acknowledgement";
import { communityOfferApprovalBlock, getMarketplaceCategoryPolicy, normalizeMarketplaceZone, sameMarketplaceZone } from "../shared/marketplace-policy";
import { publicCommunityOfferPhotoUris } from "../lib/p2p-media-url";
import { buildAuditAttribution } from "./audit-policy";
import { readAttachedCommunityOfferGalleries } from "./p2p-media";
import type { getDb } from "./db";
import { assertP2pActor, communityFoodTextProblem, hasRecordedCommunityOfferAttestation, hasValidCommunityOfferPrice } from "./p2p-policy";
import { hasVisibleMarketplaceText } from "./marketplace-visible-text";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Buyer = {
  id: number;
  dropiRole?: string | null;
  channel?: string | null;
  isActive?: boolean | null;
  zone?: string | null;
  isAIAgent?: boolean | null;
};
type AcknowledgementSession = Pick<Session, "userId" | "isPhantom" | "phantomAdminId" | "expiresAt"> | null | undefined;

export type CommunityFoodAcknowledgementTarget = {
  listingId: number;
  viewerId: number;
  zone: string;
  disclosureRevision: string;
  policyVersion: string;
};

type DisclosureListing = Pick<P2pCommunityListing,
  "id" | "ownerId" | "title" | "zone" | "category" | "itemCondition" | "offerType" | "fixedPrice" | "currency"
  | "expiresAt" | "status" | "foodSafety" | "policyVersion" | "attestedAt" | "attestationData" | "imageUrls"
>;

/** Hash the exact normalized disclosure, not a mutable timestamp or client-provided text. */
export function communityFoodDisclosure(listing: DisclosureListing, now: Date = new Date()): {
  revision: string;
  snapshot: CommunityFoodDisclosureSnapshot;
} | null {
  if (listing.status !== "approved" || !hasVisibleMarketplaceText(listing.title) || !hasVisibleMarketplaceText(listing.zone) || !listing.category
    || getMarketplaceCategoryPolicy(listing.category)?.id !== "food-groceries"
    || !hasValidCommunityOfferPrice(listing)
    || communityOfferApprovalBlock(listing, now)
    || !listing.foodSafety || communityFoodTextProblem(listing.foodSafety, listing.itemCondition)
    || publicCommunityOfferPhotoUris(listing.imageUrls, "").length === 0) return null;

  const { attestedAt } = listing;
  if (!hasRecordedCommunityOfferAttestation(attestedAt, now)) return null;
  const declarations = listing.foodSafety;
  const snapshot: CommunityFoodDisclosureSnapshot = {
    schemaVersion: 1,
    listingId: listing.id,
    title: listing.title.trim(),
    zone: normalizeMarketplaceZone(listing.zone),
    category: getMarketplaceCategoryPolicy(listing.category)!.label,
    itemCondition: listing.itemCondition!,
    offerType: listing.offerType,
    fixedPrice: listing.fixedPrice,
    currency: listing.currency,
    expiresAt: new Date(listing.expiresAt).toISOString(),
    sellerPolicyVersion: listing.policyVersion!,
    sellerAttestedAt: attestedAt.toISOString(),
    foodSafety: {
      ingredients: declarations.ingredients.trim(),
      allergens: declarations.allergens.trim(),
      storageInstructions: declarations.storageInstructions.trim(),
      useByDate: declarations.useByDate?.trim() || null,
    },
  };
  // The seller identity/attestation bind the revision but are never public or
  // copied into the buyer's snapshot. All five attestations have been validated.
  const revision = createHash("sha256").update(JSON.stringify({ snapshot, sellerId: listing.ownerId })).digest("hex");
  return { revision, snapshot };
}

function requireBuyer(user: Buyer | null | undefined, target: CommunityFoodAcknowledgementTarget): asserts user is Buyer {
  if (!user || target.viewerId !== user.id) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The food acknowledgement belongs to the account that reviewed it." });
  }
  try {
    assertP2pActor(user);
  } catch {
    throw new TRPCError({ code: "FORBIDDEN", message: "An active C1 customer account is required." });
  }
  if (!user.zone?.trim() || !sameMarketplaceZone(user.zone, target.zone)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The food acknowledgement must use the current account operating zone." });
  }
}

function requirePersonalSession(session: AcknowledgementSession, buyer: Buyer): void {
  const expiry = session ? new Date(session.expiresAt).getTime() : NaN;
  if (buyer.isAIAgent || !session || session.isPhantom !== false || session.phantomAdminId !== null
    || session.userId !== buyer.id || !Number.isFinite(expiry) || expiry <= Date.now()) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Food acknowledgements require your own active account session." });
  }
}

const buyerColumns = {
  id: users.id,
  dropiRole: users.dropiRole,
  channel: users.channel,
  isActive: users.isActive,
  zone: users.zone,
  isAIAgent: users.isAIAgent,
};

function receipt(row: Pick<P2pFoodAcknowledgement, "id" | "listingId" | "disclosureRevision" | "policyVersion" | "acknowledgedAt">): CommunityFoodAcknowledgementReceipt {
  return {
    id: row.id,
    listingId: row.listingId,
    disclosureRevision: row.disclosureRevision,
    policyVersion: row.policyVersion,
    acknowledgedAt: row.acknowledgedAt,
  };
}

function receiptFilter(buyerId: number, target: CommunityFoodAcknowledgementTarget) {
  return and(
    eq(p2pFoodAcknowledgements.buyerId, buyerId),
    eq(p2pFoodAcknowledgements.listingId, target.listingId),
    eq(p2pFoodAcknowledgements.policyVersion, target.policyVersion),
    eq(p2pFoodAcknowledgements.disclosureRevision, target.disclosureRevision),
  );
}

/** Recovery reads report a saved receipt even if the offer has since closed or expired. */
export async function readCommunityFoodAcknowledgement(db: Database, user: Buyer | null, session: AcknowledgementSession, target: CommunityFoodAcknowledgementTarget): Promise<CommunityFoodAcknowledgementReceipt | null> {
  requireBuyer(user, target);
  requirePersonalSession(session, user);
  return db.transaction(async (tx) => {
    const [buyer] = await tx.select(buyerColumns).from(users).where(eq(users.id, user.id)).limit(1);
    requireBuyer(buyer, target);
    requirePersonalSession(session, buyer);
    const [saved] = await tx.select().from(p2pFoodAcknowledgements).where(receiptFilter(buyer.id, target)).limit(1);
    // MySQL's default text collation can ignore case; policy/revision identity is exact.
    if (!saved || saved.policyVersion !== target.policyVersion || saved.disclosureRevision !== target.disclosureRevision
      || !sameMarketplaceZone(saved.snapshot.zone, target.zone)) return null;
    return receipt(saved);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function saveCommunityFoodAcknowledgement(db: Database, user: Buyer | null, session: AcknowledgementSession, target: CommunityFoodAcknowledgementTarget): Promise<CommunityFoodAcknowledgementReceipt> {
  requireBuyer(user, target);
  requirePersonalSession(session, user);
  if (target.policyVersion !== COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION) {
    throw new TRPCError({ code: "CONFLICT", message: "The acknowledgement wording changed. Reopen the food declarations before continuing." });
  }

  return db.transaction(async (tx) => {
    // Both account erasure and acknowledgement lock the buyer before listings.
    // Recheck persisted role/zone/activation after acquiring the lock: ctx may
    // have been authenticated before an account change completed.
    const [buyer] = await tx.select(buyerColumns).from(users).where(eq(users.id, user.id)).limit(1).for("update");
    requireBuyer(buyer, target);
    requirePersonalSession(session, buyer);
    const [listing] = await tx.select().from(p2pCommunityListings).where(eq(p2pCommunityListings.id, target.listingId)).limit(1).for("update");
    if (!listing?.zone.trim() || !sameMarketplaceZone(listing.zone, target.zone)) {
      throw new TRPCError({ code: "NOT_FOUND", message: "This community offer is unavailable in your operating zone." });
    }
    if (listing.ownerId === buyer.id) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A seller cannot record a buyer acknowledgement for their own offer." });
    }
    // Sample after acquiring the listing lock, which may have waited.
    const [clock] = await tx.select({ epochSeconds: sql<number>`UNIX_TIMESTAMP()`.mapWith(Number) }).from(sql`dual`);
    if (!clock || !Number.isSafeInteger(clock.epochSeconds)) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The offer expiry could not be checked. Try again." });
    }
    const acknowledgedAt = new Date(clock.epochSeconds * 1000);
    const disclosure = communityFoodDisclosure(listing, acknowledgedAt);
    if (!disclosure) {
      throw new TRPCError({ code: "CONFLICT", message: "This offer is unavailable or its food declarations are incomplete. Refresh the offer." });
    }
    if (disclosure.revision !== target.disclosureRevision) {
      throw new TRPCError({ code: "CONFLICT", message: "The seller's food declarations changed. Review the current information before continuing." });
    }
    const galleries = await readAttachedCommunityOfferGalleries(tx, [listing]);
    if (!galleries.get(listing.id)?.length) {
      throw new TRPCError({ code: "CONFLICT", message: "The offer's item photos are unavailable. Refresh the offer." });
    }

    const [saved] = await tx.select().from(p2pFoodAcknowledgements).where(receiptFilter(buyer.id, target)).limit(1);
    if (saved) return receipt(saved);

    const [inserted] = await tx.insert(p2pFoodAcknowledgements).values({
      buyerId: buyer.id,
      listingId: listing.id,
      policyVersion: target.policyVersion,
      disclosureRevision: disclosure.revision,
      snapshot: disclosure.snapshot,
      acknowledgedAt,
    }).$returningId();
    if (!inserted?.id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The food acknowledgement could not be saved." });

    const attribution = buildAuditAttribution("C1", session);
    // Required domain evidence is in the transaction. The generic audit helper
    // is best-effort and must not turn a failed evidence write into success.
    await tx.insert(auditLogs).values({
      userId: buyer.id,
      userRole: buyer.dropiRole,
      action: "p2p.community_food.acknowledged",
      resourceType: "p2p_food_acknowledgement",
      resourceId: String(inserted.id),
      details: { listingId: listing.id, policyVersion: target.policyVersion, disclosureRevision: disclosure.revision },
      severity: "info",
      channel: attribution.channel,
      isPhantomMode: attribution.isPhantomMode,
      phantomAdminId: attribution.phantomAdminId,
      isAIAction: buyer.isAIAgent,
      retentionClass: "operational",
    });

    // The row lock serializes withdrawal and erasure; time can still advance
    // while the writes run. Recheck the database cutoff before commit so a
    // late receipt and its audit roll back together.
    const [stillAvailable] = await tx.select({ id: p2pCommunityListings.id }).from(p2pCommunityListings).where(and(
      eq(p2pCommunityListings.id, listing.id),
      eq(p2pCommunityListings.status, "approved"),
      gt(p2pCommunityListings.expiresAt, sql`CURRENT_TIMESTAMP`),
    )).limit(1);
    if (!stillAvailable) {
      throw new TRPCError({ code: "CONFLICT", message: "This offer expired while saving. The acknowledgement was not recorded." });
    }
    requirePersonalSession(session, buyer);
    return receipt({ id: inserted.id, listingId: listing.id, disclosureRevision: disclosure.revision, policyVersion: target.policyVersion, acknowledgedAt });
  });
}
