import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, getTableColumns, gt, inArray, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { p2pCommunityListings, p2pListingMedia, p2pParcelRequests } from "../drizzle/p2p-schema";
import {
  COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH,
  MARKETPLACE_LISTING_POLICY_VERSION,
  MARKETPLACE_FOOD_DECLARATION_LIMITS,
  MARKETPLACE_MAX_IMAGE_BYTES,
  MARKETPLACE_MAX_LISTING_IMAGES,
  assertMarketplaceListingAttestation,
  communityOfferApprovalBlock,
  getMarketplaceCategoryPolicy,
  isFoodMarketplaceCategory,
  normalizeMarketplaceZone,
  sameMarketplaceZone,
} from "../shared/marketplace-policy";
import { auditLogs, users } from "../drizzle/schema";
import { publicCommunityOfferPhotoUris } from "../lib/p2p-media-url";
import {
  PRIVATE_PARCEL_ADDRESS_MAX_LENGTH,
  PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH,
  PRIVATE_PARCEL_MAX_WEIGHT_GRAMS,
} from "../shared/private-parcel-policy";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
import { buildAuditAttribution } from "./audit-policy";
import { getDb } from "./db";
import { matchesMarketplaceZone } from "./marketplace-zone-sql";
import { hasVisibleMarketplaceText, visibleMarketplaceText } from "./marketplace-visible-text";
import {
  assertP2pActiveListingLimit,
  assertP2pActor,
  assertPrivateParcel,
  communityFoodTextProblem,
  communityOfferCategoryEligible,
  communityOfferPriceEligible,
  communityOfferTitleEligible,
  communityOfferZoneEligible,
  hasValidCommunityOfferPrice,
  hasPersonalParcelSession,
  hasRecordedCommunityOfferAttestation,
  normalizeP2pCommunityOffer,
  privateParcelLocationSchema,
} from "./p2p-policy";
import {
  COMMUNITY_OFFER_PHOTO_CONTENT_TYPE,
  decodeStoredCommunityOfferPhoto,
  p2pMediaPath,
  readAttachedCommunityOfferGalleries,
  renderCommunityOfferPhoto,
  sellerCommunityOfferPhotoUris,
} from "./p2p-media";
import { communityFoodDisclosure, readCommunityFoodAcknowledgement, saveCommunityFoodAcknowledgement } from "./community-food-acknowledgement";

const communityFoodAcknowledgementTargetSchema = z.object({
  listingId: z.number().int().positive(),
  viewerId: z.number().int().positive(),
  zone: z.string().trim().min(1).max(100),
  disclosureRevision: z.string().regex(/^[a-f0-9]{64}$/),
  policyVersion: z.string().trim().min(1).max(80),
});

const listingImageSchema = z.object({
  fileBase64: z.string().min(1),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  fileName: z.string().trim().min(1).max(180),
});

const listingAttestationSchema = z.object({
  rulesAccepted: z.literal(true),
  truthfulListing: z.literal(true),
  authorizedToOffer: z.literal(true),
  notProhibitedRestricted: z.literal(true),
  moderationAcknowledged: z.literal(true),
});

const foodSafetySchema = z.object({
  ingredients: z.string().trim().min(MARKETPLACE_FOOD_DECLARATION_LIMITS.minRequiredLength).max(MARKETPLACE_FOOD_DECLARATION_LIMITS.ingredients),
  allergens: z.string().trim().min(MARKETPLACE_FOOD_DECLARATION_LIMITS.minRequiredLength).max(MARKETPLACE_FOOD_DECLARATION_LIMITS.allergens),
  storageInstructions: z.string().trim().min(MARKETPLACE_FOOD_DECLARATION_LIMITS.minRequiredLength).max(MARKETPLACE_FOOD_DECLARATION_LIMITS.storageInstructions),
  useByDate: z.string().trim().max(MARKETPLACE_FOOD_DECLARATION_LIMITS.useByDate).optional(),
});

function visibleOfferDescription(value: string | null | undefined): string | null {
  return typeof value === "string" && hasVisibleMarketplaceText(value) ? value : null;
}

function readPublicFoodText(field: keyof typeof foodSafetySchema.shape, value: unknown): string | null {
  const result = foodSafetySchema.shape[field].safeParse(value);
  return result.success && result.data !== undefined && hasVisibleMarketplaceText(result.data) ? result.data : null;
}

function foodDeclarationsForModeration(offer: typeof p2pCommunityListings.$inferSelect) {
  const declarations = offer.foodSafety;
  if (!declarations || !offer.category || !isFoodMarketplaceCategory(offer.category)) return declarations;
  const readableOrEmpty = (value: string | null | undefined) =>
    value && hasVisibleMarketplaceText(value) ? value : "";
  return {
    ingredients: readableOrEmpty(declarations.ingredients),
    allergens: readableOrEmpty(declarations.allergens),
    storageInstructions: readableOrEmpty(declarations.storageInstructions),
    useByDate: offer.itemCondition === "prepared" ? readableOrEmpty(declarations.useByDate) : declarations.useByDate,
  };
}

type PreparedListingImage = {
  mediaUid: string;
  contentType: typeof COMMUNITY_OFFER_PHOTO_CONTENT_TYPE;
  byteLength: number;
  dataBase64: string;
};

function actorFromContext(user: any) {
  return {
    id: Number(user.id),
    dropiRole: user.dropiRole as string | null,
    channel: user.channel as string | null,
    isActive: Boolean(user.isActive),
    zone: user.zone as string | null,
  };
}

function assertCommunityOfferZone(recordedZone: string | null | undefined, requestedZone: string) {
  // Retain compatibility for accounts with no historical zone value.
  if (recordedZone === null || recordedZone === undefined) return;
  if (!hasVisibleMarketplaceText(recordedZone) || !sameMarketplaceZone(recordedZone, requestedZone)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Community offers must use the account operating zone." });
  }
}

async function prepareListingImages(images: z.infer<typeof listingImageSchema>[]): Promise<PreparedListingImage[]> {
  const prepared: PreparedListingImage[] = [];
  for (const [index, image] of images.entries()) {
    const label = `Photo ${index + 1}`;
    if (image.fileBase64.length > 4 * Math.ceil(MARKETPLACE_MAX_IMAGE_BYTES / 3)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `${label} exceeds 2 MB. Choose a smaller photo.` });
    }
    const buffer = Buffer.from(image.fileBase64, "base64");
    if (buffer.length <= 0 || buffer.length > MARKETPLACE_MAX_IMAGE_BYTES) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `${label} must be a readable file up to 2 MB.` });
    }

    let photo: Buffer;
    try {
      photo = await renderCommunityOfferPhoto(buffer);
    } catch (cause) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `${label} could not be prepared. Replace it with a readable JPEG, PNG or WebP photo.`,
        cause,
      });
    }
    if (photo.length > MARKETPLACE_MAX_IMAGE_BYTES) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `${label} is too large after processing. Choose a smaller photo.` });
    }
    const dataBase64 = photo.toString("base64");
    if (prepared.some((image) => image.dataBase64 === dataBase64)) continue;

    prepared.push({
      mediaUid: randomUUID(),
      contentType: COMMUNITY_OFFER_PHOTO_CONTENT_TYPE,
      byteLength: photo.length,
      dataBase64,
    });
  }
  return prepared;
}

const communityOfferSubmissionInput = z.object({
  viewerId: z.number().int().positive().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
  offerType: z.enum(["donation", "free_transfer", "fixed_price"]),
  fixedPrice: z.number().positive().optional(),
  currency: z.string().length(3).optional(),
  expiresAt: z.coerce.date(),
  zone: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(100),
  itemCondition: z.enum(["new", "used", "prepared", "other"]),
  images: z.array(listingImageSchema).min(1).max(MARKETPLACE_MAX_LISTING_IMAGES),
  foodSafety: foodSafetySchema.optional(),
  policyVersion: z.string().min(1).max(80).optional(),
  attestation: listingAttestationSchema,
});

// Released clients that omit the version displayed this exact policy.
const legacyCommunityOfferPolicyVersion = "marketplace-listing-v1-2026-09-05";

type CommunityOfferConfirmation = {
  listingId: number;
  status: typeof p2pCommunityListings.$inferSelect["status"];
  policyVersion: string | null;
  savedPrice?: { amount: string; currency: string };
  recovered?: true;
};

const p2pSubmissionAttemptId = z.string().regex(/^[a-z0-9-]{24,64}$/);

function requirePersonalP2pSubmissionViewer(ctx: TrpcContext, viewerId: number) {
  if (!hasPersonalParcelSession(ctx) || ctx.user?.id !== viewerId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Submission checks require your own account session." });
  }
  if (!ctx.user.isActive || ctx.user.channel !== "C1" || ctx.user.dropiRole !== "customer") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Submission checks require an active Channel 1 customer account." });
  }
}

function currentP2pAccount(ownerId: number) {
  return and(
    eq(users.id, ownerId),
    eq(users.isActive, true),
    eq(users.channel, "C1"),
    eq(users.dropiRole, "customer"),
  );
}

function currentPersonalP2pAccount(ownerId: number) {
  return and(currentP2pAccount(ownerId), eq(users.isAIAgent, false));
}

function currentCommunityOfferReviewer(reviewerId: number) {
  // Match the system administrator node and platform owner override in adminProcedure.
  return and(
    eq(users.id, reviewerId),
    eq(users.isActive, true),
    or(eq(users.role, "admin"), and(eq(users.dropiRole, "system_administrator"), eq(users.channel, "ADMIN"))),
  );
}

function requireCommunityOfferAttempt(ctx: TrpcContext, viewerId: number, attemptId: string) {
  requirePersonalP2pSubmissionViewer(ctx, viewerId);
  return createHash("sha256").update(`dropi:community-offer:v1:${viewerId}:${attemptId}`).digest("hex");
}

async function findCommunityOfferSubmission(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  ownerId: number,
  attemptHash: string,
): Promise<CommunityOfferConfirmation | null> {
  const [account] = await db.select({
    offer: {
      listingId: p2pCommunityListings.id,
      status: p2pCommunityListings.status,
      amount: p2pCommunityListings.fixedPrice,
      currency: p2pCommunityListings.currency,
      policyVersion: p2pCommunityListings.policyVersion,
    },
  }).from(users).leftJoin(auditLogs, and(
    eq(auditLogs.userId, users.id),
    eq(auditLogs.action, "p2p.community_offer.created"),
    eq(auditLogs.resourceType, "p2p_community_offer"),
    sql`cast(JSON_UNQUOTE(JSON_EXTRACT(${auditLogs.details}, '$.attemptHash')) as binary) = cast(${attemptHash} as binary)`,
  )).leftJoin(p2pCommunityListings, and(
    // IDs and attempt fingerprints use byte equality across database collations.
    sql`cast(${auditLogs.resourceId} as binary) = cast(${p2pCommunityListings.id} as binary)`,
    eq(p2pCommunityListings.ownerId, users.id),
  )).where(currentPersonalP2pAccount(ownerId)).orderBy(desc(p2pCommunityListings.id)).limit(1);
  if (!account) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Submission checks require your own active Channel 1 customer account." });
  }
  if (!account.offer) return null;
  const { listingId, status, amount, currency, policyVersion } = account.offer;
  return { listingId, status, policyVersion, ...(amount !== null ? { savedPrice: { amount, currency } } : {}) };
}

function communityOfferExpiredWhileSaving() {
  return new TRPCError({ code: "BAD_REQUEST", message: "The offer expiry passed while saving. Choose a future date and try again." });
}

async function createCommunityOffer(
  ctx: TrpcContext,
  input: z.infer<typeof communityOfferSubmissionInput>,
  attemptHash?: string,
): Promise<CommunityOfferConfirmation> {
  const actor = actorFromContext(ctx.user);
  assertP2pActor(actor);
  if (input.viewerId !== undefined && input.viewerId !== actor.id) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The active account changed. Start a new Community Offer from the current account." });
  }
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  if (attemptHash) {
    const saved = await findCommunityOfferSubmission(db, actor.id, attemptHash);
    if (saved) return { ...saved, recovered: true };
  }
  if (!hasVisibleMarketplaceText(input.title)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a readable title for this Community Offer." });
  }
  const policyVersion = input.policyVersion ?? legacyCommunityOfferPolicyVersion;
  if (policyVersion !== MARKETPLACE_LISTING_POLICY_VERSION) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Marketplace posting rules changed. Update DROPi and review the current rules before submitting.",
    });
  }
  if (!hasVisibleMarketplaceText(input.zone)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a readable operating zone for this Community Offer." });
  }
  const zone = normalizeMarketplaceZone(input.zone);
  const categoryPolicy = getMarketplaceCategoryPolicy(input.category);
  if (!categoryPolicy) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Choose an eligible Marketplace category for this Community Offer.",
    });
  }
  const category = categoryPolicy.label;
  assertMarketplaceListingAttestation(input.attestation);

  assertCommunityOfferZone(actor.zone, zone);
  if (isFoodMarketplaceCategory(category)) {
    if (!input.foodSafety) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Food and grocery listings require ingredients, allergen and storage information." });
    }
    const textProblem = communityFoodTextProblem(input.foodSafety, input.itemCondition);
    if (textProblem) throw new TRPCError({ code: "BAD_REQUEST", message: textProblem });
  }

  let normalized: ReturnType<typeof normalizeP2pCommunityOffer>;
  try {
    normalized = normalizeP2pCommunityOffer(input);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw new TRPCError({ code: "BAD_REQUEST", message: error.message, cause: error });
  }
  const preparedImages = await prepareListingImages(input.images);
  const imageUrls = preparedImages.map((image) => p2pMediaPath(image.mediaUid));

  return db.transaction(async (tx): Promise<CommunityOfferConfirmation> => {
    // Serialize submissions and erasure for this account before reading the active set.
    const [owner] = await tx.select({
      isActive: users.isActive,
      isAIAgent: users.isAIAgent,
      dropiRole: users.dropiRole,
      channel: users.channel,
      zone: users.zone,
    }).from(users).where(eq(users.id, actor.id)).for("update");
    if (!owner?.isActive || owner.dropiRole !== "customer" || owner.channel !== "C1") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Community offers must use the active customer account and its operating zone." });
    }

    if (attemptHash) {
      if (owner.isAIAgent) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Submission checks require your own active Channel 1 customer account." });
      }
      const saved = await findCommunityOfferSubmission(tx, actor.id, attemptHash);
      if (saved) return { ...saved, recovered: true };
    }

    assertCommunityOfferZone(owner.zone, zone);

    // Use the same database cutoff for expiry, the offer limit and the attestation.
    const [clock] = await tx.select({ epochSeconds: sql<number>`UNIX_TIMESTAMP()`.mapWith(Number) }).from(sql`dual`);
    if (!clock || !Number.isSafeInteger(clock.epochSeconds)) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The offer expiry could not be checked. Try again." });
    }
    const attestedAt = new Date(clock.epochSeconds * 1000);
    if (normalized.expiresAt <= attestedAt) throw communityOfferExpiredWhileSaving();

    const [countRow] = await tx.select({ count: sql<number>`count(*)` })
      .from(p2pCommunityListings)
      .where(and(
        eq(p2pCommunityListings.ownerId, actor.id),
        inArray(p2pCommunityListings.status, ["pending_review", "approved"]),
        gt(p2pCommunityListings.expiresAt, attestedAt),
      ));
    try {
      assertP2pActiveListingLimit(Number(countRow?.count ?? 0));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      throw new TRPCError({ code: "CONFLICT", message: error.message, cause: error });
    }

    const inserted = await tx.insert(p2pCommunityListings).values({
      ownerId: actor.id,
      title: input.title,
      description: visibleOfferDescription(input.description),
      offerType: input.offerType,
      fixedPrice: normalized.fixedPrice,
      currency: normalized.currency,
      zone,
      category,
      itemCondition: input.itemCondition,
      imageUrls,
      foodSafety: isFoodMarketplaceCategory(category) ? input.foodSafety! : null,
      attestationData: input.attestation,
      policyVersion,
      attestedAt,
      status: "pending_review",
      expiresAt: normalized.expiresAt,
    }).$returningId();
    const createdListingId = inserted[0]?.id;
    if (!createdListingId) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Offer could not be created" });
    }

    await tx.insert(p2pListingMedia).values(preparedImages.map((image) => ({
      mediaUid: image.mediaUid,
      listingId: createdListingId,
      ownerId: actor.id,
      contentType: image.contentType,
      byteLength: image.byteLength,
      dataBase64: image.dataBase64,
    })));

    try {
      await tx.insert(auditLogs).values({
        ...buildAuditAttribution("C1", ctx.session),
        userId: actor.id,
        userRole: actor.dropiRole || "customer",
        action: "p2p.community_offer.created",
        resourceType: "p2p_community_offer",
        resourceId: String(createdListingId),
        details: {
          offerType: input.offerType,
          zone,
          category,
          itemCondition: input.itemCondition,
          imageCount: imageUrls.length,
          mediaStorage: "dropi_db",
          policyVersion,
          attestedAt: attestedAt.toISOString(),
          expiresAt: normalized.expiresAt.toISOString(),
          ...(attemptHash ? { attemptHash } : {}),
        },
        severity: "info",
        retentionClass: "operational",
        isAIAction: Boolean(ctx.user?.isAIAgent),
      });
    } catch (cause) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The offer submission could not be recorded. Try again.", cause });
    }

    // Check the stored timestamp again after media and audit writes so an expired
    // submission rolls back the listing, photos and receipt together.
    const [stillActive] = await tx.select({ id: p2pCommunityListings.id }).from(p2pCommunityListings).where(and(
      eq(p2pCommunityListings.id, createdListingId),
      gt(p2pCommunityListings.expiresAt, sql`CURRENT_TIMESTAMP`),
    )).limit(1);
    if (!stillActive) throw communityOfferExpiredWhileSaving();

    return {
      listingId: createdListingId,
      status: "pending_review",
      policyVersion,
      ...(normalized.fixedPrice !== null ? {
        savedPrice: { amount: normalized.fixedPrice, currency: normalized.currency },
      } : {}),
    };
  });
}

const privateParcelInput = z.object({
  viewerId: z.number().int().positive().optional(),
  pickupAddress: z.string().trim().min(1).max(PRIVATE_PARCEL_ADDRESS_MAX_LENGTH),
  deliveryAddress: z.string().trim().min(1).max(PRIVATE_PARCEL_ADDRESS_MAX_LENGTH),
  pickupLocation: privateParcelLocationSchema.optional(),
  deliveryLocation: privateParcelLocationSchema.optional(),
  packageDescription: z.string().trim().min(1).max(PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH),
  weightGrams: z.number().int().positive().max(PRIVATE_PARCEL_MAX_WEIGHT_GRAMS),
  zone: z.string().trim().min(1).max(100),
});

function privateParcelRequestUid(ownerId: number, attemptId: string) {
  return createHash("sha256").update(`dropi:private-parcel:v1:${ownerId}:${attemptId}`).digest("hex").slice(0, 32);
}

async function createPrivateParcel(ctx: TrpcContext, input: z.infer<typeof privateParcelInput>, attemptId?: string) {
  const actor = actorFromContext(ctx.user);
  assertP2pActor(actor);
  if (input.viewerId !== undefined && input.viewerId !== actor.id) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The parcel draft belongs to a different account." });
  }
  const includesLocations = Boolean(input.pickupLocation || input.deliveryLocation);
  if (attemptId) {
    requirePersonalP2pSubmissionViewer(ctx, actor.id);
  } else if (includesLocations &&
             (input.viewerId !== actor.id || !hasPersonalParcelSession(ctx))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Parcel locations require your own account session." });
  }
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  const zone = normalizeMarketplaceZone(input.zone);
  const requestUid = attemptId
    ? privateParcelRequestUid(actor.id, attemptId)
    : randomUUID();
  // Erasure takes the same account lock before removing private parcels.
  return db.transaction(async (tx) => {
    const [owner] = await tx.select({
      isActive: users.isActive,
      isAIAgent: users.isAIAgent,
      dropiRole: users.dropiRole,
      channel: users.channel,
      zone: users.zone,
    }).from(users).where(eq(users.id, actor.id)).for("update");
    if (!owner?.isActive || owner.dropiRole !== "customer" || owner.channel !== "C1") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Private parcels require an active Marketplace customer account." });
    }
    if (owner.isAIAgent && (attemptId || includesLocations)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Private parcel submissions require your own account session." });
    }
    // Legacy null is allowed. A stored blank value cannot authorize a new request.
    const inOperatingZone = owner.zone === null || (hasVisibleMarketplaceText(owner.zone) && sameMarketplaceZone(owner.zone, zone));
    // A matching saved draft is a receipt read. The current zone still gates new requests.
    if (attemptId) {
      const [saved] = await tx.select().from(p2pParcelRequests)
        .where(and(eq(p2pParcelRequests.ownerId, actor.id), eq(p2pParcelRequests.requestUid, requestUid))).limit(1);
      if (saved) {
        const samePoint = (stored: typeof saved.pickupLocation, requested: typeof input.pickupLocation) =>
          stored?.latitude === requested?.latitude && stored?.longitude === requested?.longitude;
        const sameDraft = saved.pickupAddress === input.pickupAddress && saved.deliveryAddress === input.deliveryAddress
          && samePoint(saved.pickupLocation, input.pickupLocation) && samePoint(saved.deliveryLocation, input.deliveryLocation)
          && saved.packageDescription === input.packageDescription && saved.weightGrams === input.weightGrams
          && sameMarketplaceZone(saved.zone, zone);
        if (sameDraft) return { requestId: saved.id, requestUid, status: saved.status };
        if (inOperatingZone) {
          throw new TRPCError({ code: "CONFLICT", message: "This request reference belongs to a different parcel draft." });
        }
      }
    }
    if (!hasVisibleMarketplaceText(zone)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a readable operating zone for this private parcel." });
    }
    if (!inOperatingZone) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Private parcels require an active Marketplace customer account in its operating zone." });
    }
    // Validate new writes without invalidating the receipt for an exact retry of an older parcel.
    assertPrivateParcel(input);
    const [inserted] = await tx.insert(p2pParcelRequests).values({
      requestUid,
      ownerId: actor.id,
      pickupAddress: input.pickupAddress,
      deliveryAddress: input.deliveryAddress,
      pickupLocation: input.pickupLocation ?? null,
      deliveryLocation: input.deliveryLocation ?? null,
      packageDescription: input.packageDescription,
      weightGrams: input.weightGrams,
      zone,
      status: "initiated",
    }).$returningId();
    const requestId = inserted?.id;
    if (!requestId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Private parcel request could not be created" });
    try {
      await tx.insert(auditLogs).values({
        ...buildAuditAttribution("C1", ctx.session),
        userId: actor.id,
        userRole: actor.dropiRole || "customer",
        action: "p2p.private_parcel.created",
        resourceType: "p2p_private_parcel",
        resourceId: String(requestId),
        details: { requestUid, zone, weightGrams: input.weightGrams },
        severity: "info",
        retentionClass: "operational",
        isAIAction: Boolean(ctx.user?.isAIAgent),
      });
    } catch (cause) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Private parcel request could not be recorded", cause });
    }
    return { requestId, requestUid, status: "initiated" as const };
  });
}

export const p2pRouter = router({
  createCommunityOffer: protectedProcedure
    .input(communityOfferSubmissionInput)
    .mutation(({ ctx, input }) => createCommunityOffer(ctx, input)),

  // A separate entry point prevents older servers from silently stripping the attempt ID.
  createCommunityOfferWithReceipt: protectedProcedure
    .input(communityOfferSubmissionInput.extend({
      viewerId: z.number().int().positive(),
      attemptId: p2pSubmissionAttemptId,
    }))
    .mutation(({ ctx, input }) => createCommunityOffer(ctx, input,
      requireCommunityOfferAttempt(ctx, input.viewerId, input.attemptId),
    )),

  myCommunityOfferSubmissionReceipt: protectedProcedure
    .input(z.object({ viewerId: z.number().int().positive(), attemptId: p2pSubmissionAttemptId }))
    .query(async ({ ctx, input }) => {
      const attemptHash = requireCommunityOfferAttempt(ctx, input.viewerId, input.attemptId);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Offer submission check is unavailable." });
      return findCommunityOfferSubmission(db, input.viewerId, attemptHash);
    }),

  myCommunityOffers: protectedProcedure
    .input(z.object({ viewerId: z.number().int().positive() }).optional())
    .query(async ({ ctx, input }) => {
      const actor = actorFromContext(ctx.user);
      assertP2pActor(actor);
      if (input && input.viewerId !== actor.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Offer history belongs to the signed-in account." });
      }
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Offer history is unavailable." });
      }
      const listing = p2pCommunityListings;
      const personalOwner = hasPersonalParcelSession(ctx);
      return db.transaction(async (tx) => {
        const rows = await tx.select({
          offer: {
            id: listing.id,
            ownerId: listing.ownerId,
            title: listing.title,
            description: listing.description,
            offerType: listing.offerType,
            fixedPrice: listing.fixedPrice,
            currency: listing.currency,
            zone: listing.zone,
            category: listing.category,
            itemCondition: listing.itemCondition,
            imageUrls: listing.imageUrls,
            foodSafety: listing.foodSafety,
            attestationData: listing.attestationData,
            policyVersion: listing.policyVersion,
            attestedAt: listing.attestedAt,
            status: listing.status,
            moderatedAt: listing.moderatedAt,
            rejectionReason: sql<string | null>`case
              when ${personalOwner} and ${eq(users.isAIAgent, false)}
                and ${eq(listing.status, "rejected")} and ${eq(listing.shareRejectionReason, true)}
              then ${listing.moderationNote} else null end`,
            expiresAt: listing.expiresAt,
            createdAt: listing.createdAt,
            updatedAt: listing.updatedAt,
          },
        }).from(users)
          .leftJoin(p2pCommunityListings, eq(p2pCommunityListings.ownerId, users.id))
          .where(currentP2pAccount(actor.id))
          .orderBy(desc(p2pCommunityListings.createdAt), desc(p2pCommunityListings.id));
        if (rows.length === 0) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Offer history requires an active Channel 1 customer account." });
        }
        const offers = rows.flatMap(({ offer }) => offer ? [offer] : []);
        const galleries = await readAttachedCommunityOfferGalleries(tx, offers);
        return offers.map((offer) => ({
          ...offer,
          description: visibleOfferDescription(offer.description),
          rejectionReason: visibleOfferDescription(offer.rejectionReason),
          imageUrls: sellerCommunityOfferPhotoUris(offer.imageUrls, galleries.get(offer.id) ?? []),
        }));
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  closeCommunityOffer: protectedProcedure
    .input(z.object({ listingId: z.number().int().positive(), viewerId: z.number().int().positive().optional() }))
    .mutation(async ({ ctx, input }) => {
      const actor = actorFromContext(ctx.user);
      assertP2pActor(actor);
      if (input.viewerId !== undefined && input.viewerId !== actor.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Offer closure belongs to the account that confirmed it." });
      }
      if (!hasPersonalParcelSession(ctx)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Close this Community Offer from your own account session." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const ownerFilter = and(eq(p2pCommunityListings.id, input.listingId), eq(p2pCommunityListings.ownerId, actor.id));
      return db.transaction(async (tx) => {
        // Recheck the account under the same lock order as submission and account erasure.
        const [owner] = await tx.select({
          isActive: users.isActive,
          isAIAgent: users.isAIAgent,
          dropiRole: users.dropiRole,
          channel: users.channel,
        }).from(users).where(eq(users.id, actor.id)).for("update");
        assertP2pActor(owner ?? {});
        if (owner?.isAIAgent) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Close this Community Offer from your own account session." });
        }

        const [result] = await tx.update(p2pCommunityListings).set({ status: "closed" }).where(and(
          ownerFilter,
          inArray(p2pCommunityListings.status, ["pending_review", "approved"]),
        ));
        if (result.affectedRows !== 1) {
          const [listing] = await tx.select({ status: p2pCommunityListings.status }).from(p2pCommunityListings)
            .where(ownerFilter)
            .limit(1);
          if (!listing) throw new TRPCError({ code: "NOT_FOUND", message: "Community offer not found" });
          if (listing.status === "closed") return { success: true };
          throw new TRPCError({ code: "CONFLICT", message: "This offer has changed and can no longer be closed." });
        }

        try {
          await tx.insert(auditLogs).values({
            ...buildAuditAttribution("C1", ctx.session),
            userId: actor.id,
            userRole: actor.dropiRole || "customer",
            action: "p2p.community_offer.closed",
            resourceType: "p2p_community_offer",
            resourceId: String(input.listingId),
            severity: "info",
            retentionClass: "operational",
            isAIAction: false,
          });
        } catch (cause) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The offer closure could not be recorded. Try again.", cause });
        }
        return { success: true };
      });
    }),

  acknowledgeCommunityFood: protectedProcedure
    .input(communityFoodAcknowledgementTargetSchema.extend({ acknowledged: z.literal(true) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Food acknowledgements are unavailable." });
      return saveCommunityFoodAcknowledgement(db, ctx.user, ctx.session, input);
    }),

  myCommunityFoodAcknowledgement: protectedProcedure
    .input(communityFoodAcknowledgementTargetSchema)
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Food acknowledgements are unavailable." });
      return readCommunityFoodAcknowledgement(db, ctx.user, ctx.session, input);
    }),

  publicCommunityOffers: publicProcedure
    .input(z.object({
      zone: z.string().trim().min(1).max(100),
      listingId: z.number().int().positive().optional(),
      limit: z.number().int().min(1).max(50).default(20),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Community offers are unavailable." });
      const zone = normalizeMarketplaceZone(input.zone);
      const { offers, total, asOf, galleries } = await db.transaction(async (tx) => {
        // Use the moderation clock and keep one cutoff for the page, count and disclosure.
        const [clock] = await tx.select({ epochSeconds: sql<number>`UNIX_TIMESTAMP()`.mapWith(Number) }).from(sql`dual`);
        if (!clock || !Number.isSafeInteger(clock.epochSeconds)) {
          throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Community offers are unavailable." });
        }
        const asOf = new Date(clock.epochSeconds * 1000);
        const where = and(
          eq(p2pCommunityListings.status, "approved"),
          matchesMarketplaceZone(p2pCommunityListings.zone, zone),
          gt(p2pCommunityListings.expiresAt, asOf),
          communityOfferCategoryEligible,
          communityOfferPriceEligible,
          communityOfferTitleEligible,
          communityOfferZoneEligible,
          input.listingId === undefined ? undefined : eq(p2pCommunityListings.id, input.listingId),
        );
        const offers = await tx.select({
          id: p2pCommunityListings.id,
          title: p2pCommunityListings.title,
          description: p2pCommunityListings.description,
          offerType: p2pCommunityListings.offerType,
          fixedPrice: p2pCommunityListings.fixedPrice,
          currency: p2pCommunityListings.currency,
          zone: p2pCommunityListings.zone,
          category: p2pCommunityListings.category,
          itemCondition: p2pCommunityListings.itemCondition,
          imageUrls: p2pCommunityListings.imageUrls,
          foodSafety: p2pCommunityListings.foodSafety,
          policyVersion: p2pCommunityListings.policyVersion,
          // Required only to bind the disclosure revision. These private fields
          // are removed before returning public discovery to the client.
          ownerId: p2pCommunityListings.ownerId,
          status: p2pCommunityListings.status,
          attestedAt: p2pCommunityListings.attestedAt,
          attestationData: p2pCommunityListings.attestationData,
          expiresAt: p2pCommunityListings.expiresAt,
          createdAt: p2pCommunityListings.createdAt,
        }).from(p2pCommunityListings).where(where)
          .orderBy(desc(p2pCommunityListings.createdAt), desc(p2pCommunityListings.id))
          .limit(input.limit).offset(input.offset);
        const [countRow] = await tx.select({ count: sql<number>`count(*)` }).from(p2pCommunityListings).where(where);
        const galleries = await readAttachedCommunityOfferGalleries(tx, offers);
        return { offers, total: Number(countRow?.count ?? 0), asOf, galleries };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
      return {
        offers: offers.map((offer) => {
          const gallery = galleries.get(offer.id) ?? [];
          const foodDisclosureRevision = gallery.length ? communityFoodDisclosure(offer, asOf)?.revision ?? null : null;
          const { ownerId, status, attestedAt, attestationData, imageUrls, foodSafety, ...publicOffer } = offer;
          const declarations = foodSafety && offer.category && isFoodMarketplaceCategory(offer.category) ? {
            ingredients: readPublicFoodText("ingredients", foodSafety.ingredients),
            allergens: readPublicFoodText("allergens", foodSafety.allergens),
            storageInstructions: readPublicFoodText("storageInstructions", foodSafety.storageInstructions),
            useByDate: readPublicFoodText("useByDate", foodSafety.useByDate),
          } : null;
          return {
            ...publicOffer,
            description: visibleOfferDescription(offer.description),
            imageUrls: gallery,
            foodSafety: declarations,
            foodDisclosureRevision,
          };
        }),
        total,
      };
    }),

  createPrivateParcel: protectedProcedure
    .input(privateParcelInput)
    .mutation(({ ctx, input }) => createPrivateParcel(ctx, input)),

  // Older servers must reject this endpoint rather than silently discard its attempt ID.
  createPrivateParcelWithReference: protectedProcedure
    .input(privateParcelInput.extend({ viewerId: z.number().int().positive(), attemptId: p2pSubmissionAttemptId }))
    .mutation(({ ctx, input }) => createPrivateParcel(ctx, input, input.attemptId)),

  myPrivateParcelReceipt: protectedProcedure
    .input(z.object({ viewerId: z.number().int().positive(), attemptId: p2pSubmissionAttemptId }))
    .query(async ({ ctx, input }) => {
      requirePersonalP2pSubmissionViewer(ctx, input.viewerId);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Private parcel receipt unavailable" });
      const [account] = await db.select({
        receipt: {
          requestId: p2pParcelRequests.id,
          requestUid: p2pParcelRequests.requestUid,
          status: p2pParcelRequests.status,
        },
      }).from(users).leftJoin(p2pParcelRequests, and(
        eq(p2pParcelRequests.ownerId, users.id),
        eq(p2pParcelRequests.requestUid, privateParcelRequestUid(input.viewerId, input.attemptId)),
      )).where(currentPersonalP2pAccount(input.viewerId)).limit(1);
      if (!account) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Private parcel receipt requires your own active Channel 1 customer account." });
      }
      return account.receipt;
    }),

  myPrivateParcels: protectedProcedure
    .input(z.object({ viewerId: z.number().int().positive(), includeLocations: z.boolean().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const actor = actorFromContext(ctx.user);
      assertP2pActor(actor);
      if (input && input.viewerId !== actor.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Private parcel history belongs to the signed-in account." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Private parcels unavailable" });
      const includeLocations = input?.includeLocations && hasPersonalParcelSession(ctx);
      const projectPoint = (
        point: typeof p2pParcelRequests.pickupLocation | typeof p2pParcelRequests.deliveryLocation,
        address: typeof p2pParcelRequests.pickupAddress | typeof p2pParcelRequests.deliveryAddress,
      ) => includeLocations
        ? sql`JSON_EXTRACT(CASE WHEN ${eq(users.isAIAgent, false)} AND REGEXP_LIKE(${address}, ${visibleMarketplaceText.source}, 'c') THEN ${point} END, '$')`
        : sql`NULL`;
      const rows = await db.select({
        parcel: {
          ...getTableColumns(p2pParcelRequests),
          pickupLocation: projectPoint(p2pParcelRequests.pickupLocation, p2pParcelRequests.pickupAddress),
          deliveryLocation: projectPoint(p2pParcelRequests.deliveryLocation, p2pParcelRequests.deliveryAddress),
        },
      }).from(users)
        .leftJoin(p2pParcelRequests, eq(p2pParcelRequests.ownerId, users.id))
        .where(currentP2pAccount(actor.id))
        .orderBy(desc(p2pParcelRequests.createdAt), desc(p2pParcelRequests.id));
      if (rows.length === 0) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Private parcel history requires an active Channel 1 customer account." });
      }
      return rows.flatMap(({ parcel }) => parcel ? [{
        ...parcel,
        pickupLocation: privateParcelLocationSchema.safeParse(parcel.pickupLocation).data ?? null,
        deliveryLocation: privateParcelLocationSchema.safeParse(parcel.deliveryLocation).data ?? null,
      }] : []);
    }),

  cancelPrivateParcel: protectedProcedure
    .input(z.object({ requestId: z.number().int().positive(), viewerId: z.number().int().positive().optional() }))
    .mutation(async ({ ctx, input }) => {
      const actor = actorFromContext(ctx.user);
      assertP2pActor(actor);
      if (input.viewerId !== undefined && input.viewerId !== actor.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Cancellation belongs to a different account." });
      }
      if (!hasPersonalParcelSession(ctx)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Cancel this private parcel from your own account session." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const ownerFilter = and(eq(p2pParcelRequests.id, input.requestId), eq(p2pParcelRequests.ownerId, actor.id));
      return db.transaction(async (tx) => {
        // Match the account-first lock order used by submission and erasure.
        const [owner] = await tx.select({
          isActive: users.isActive,
          isAIAgent: users.isAIAgent,
          dropiRole: users.dropiRole,
          channel: users.channel,
        }).from(users).where(eq(users.id, actor.id)).for("update");
        assertP2pActor(owner ?? {});
        if (owner?.isAIAgent) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Cancel this private parcel from your own account session." });
        }

        const [result] = await tx.update(p2pParcelRequests).set({ status: "cancelled" }).where(and(
          ownerFilter,
          eq(p2pParcelRequests.status, "initiated"),
        ));
        if (result.affectedRows !== 1) {
          const [request] = await tx.select({ status: p2pParcelRequests.status })
            .from(p2pParcelRequests).where(ownerFilter).limit(1);
          if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Private parcel request not found" });
          if (request.status === "cancelled") return { success: true };
          throw new TRPCError({ code: "CONFLICT", message: "This private parcel changed. Check the refreshed history." });
        }

        await tx.insert(auditLogs).values({
          ...buildAuditAttribution("C1", ctx.session),
          userId: actor.id,
          userRole: actor.dropiRole || "customer",
          action: "p2p.private_parcel.cancelled",
          resourceType: "p2p_private_parcel",
          resourceId: String(input.requestId),
          severity: "warning",
          retentionClass: "operational",
          isAIAction: false,
        });
        return { success: true };
      });
    }),

  pendingCommunityOffers: adminProcedure
    .input(z.object({ viewerId: z.number().int().positive() }).optional())
    .query(async ({ ctx, input }) => {
      const reviewerId = ctx.user!.id;
      if (input && input.viewerId !== reviewerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "The moderation queue belongs to the current session." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Moderation queue unavailable" });
      return db.transaction(async (tx) => {
        const rows = await tx.select({ offer: getTableColumns(p2pCommunityListings) }).from(users)
          .leftJoin(p2pCommunityListings, eq(p2pCommunityListings.status, "pending_review"))
          .where(currentCommunityOfferReviewer(reviewerId))
          .orderBy(
            sql`CASE WHEN ${p2pCommunityListings.expiresAt} > CURRENT_TIMESTAMP THEN 0 ELSE 1 END`,
            p2pCommunityListings.createdAt,
            p2pCommunityListings.id,
          );
        if (rows.length === 0) {
          throw new TRPCError({ code: "FORBIDDEN", message: "The moderation queue requires current administrator access." });
        }

        const offers = rows.flatMap(({ offer }) => offer ? [offer] : []);
        const galleries = await readAttachedCommunityOfferGalleries(tx, offers);
        return offers.map((offer) => {
          const available = new Set((galleries.get(offer.id) ?? []).map((path) => path.toLowerCase()));
          return {
            ...offer,
            // Empty previews let the existing client preserve photo numbering and report unavailable slots.
            imageUrls: Array.isArray(offer.imageUrls) ? offer.imageUrls.map((url) => {
              const path = typeof url === "string" ? url.trim() : "";
              return available.delete(path.toLowerCase()) ? path : "";
            }) : null,
            foodSafety: foodDeclarationsForModeration(offer),
          };
        });
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  myCommunityOfferApproval: adminProcedure
    .input(z.object({ viewerId: z.number().int().positive(), listingId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      if (input.viewerId !== ctx.user?.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "The moderation decision belongs to the current session." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Approval confirmation is unavailable." });
      const [approval] = await db.select({ approvedAt: p2pCommunityListings.moderatedAt }).from(users)
        .leftJoin(p2pCommunityListings, and(
          eq(p2pCommunityListings.id, input.listingId),
          eq(p2pCommunityListings.status, "approved"),
          eq(p2pCommunityListings.moderatedBy, input.viewerId),
          gt(p2pCommunityListings.expiresAt, sql`CURRENT_TIMESTAMP`),
        )).where(currentCommunityOfferReviewer(input.viewerId)).limit(1);
      if (!approval) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Confirming a decision requires current administrator access." });
      }
      return approval.approvedAt ? { approvedAt: approval.approvedAt } : null;
    }),

  myCommunityOfferRejection: adminProcedure
    .input(z.object({ viewerId: z.number().int().positive(), listingId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      if (input.viewerId !== ctx.user?.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "The moderation decision belongs to the current session." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Rejection confirmation is unavailable." });
      const [rejection] = await db.select({
        rejectedAt: p2pCommunityListings.moderatedAt,
        reason: p2pCommunityListings.moderationNote,
        sharedWithSeller: p2pCommunityListings.shareRejectionReason,
      }).from(users).leftJoin(p2pCommunityListings, and(
        eq(p2pCommunityListings.id, input.listingId),
        eq(p2pCommunityListings.status, "rejected"),
        eq(p2pCommunityListings.moderatedBy, input.viewerId),
      )).where(currentCommunityOfferReviewer(input.viewerId)).limit(1);
      if (!rejection) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Confirming a decision requires current administrator access." });
      }
      return rejection.rejectedAt && rejection.reason ? {
        rejectedAt: rejection.rejectedAt,
        reason: rejection.reason,
        ...(rejection.sharedWithSeller ? { sharedWithSeller: true as const } : {}),
      } : null;
    }),

  moderateCommunityOffer: adminProcedure
    .input(z.object({
      viewerId: z.number().int().positive().optional(),
      listingId: z.number().int().positive(),
      action: z.enum(["approve", "reject"]),
      note: z.string().max(COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH).optional(),
      shareReasonWithSeller: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (input.viewerId !== undefined && input.viewerId !== ctx.user?.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "The moderation decision belongs to the current session." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const status = input.action === "approve" ? "approved" : "rejected";
      const reviewerId = ctx.user!.id;
      const note = (input.action === "reject" ? input.note?.trim() : input.note) || null;
      const shareReason = input.action === "reject" && input.shareReasonWithSeller === true;

      return db.transaction(async (tx) => {
        const [reviewer] = await tx.select({ dropiRole: users.dropiRole, isAIAgent: users.isAIAgent }).from(users)
          .where(currentCommunityOfferReviewer(reviewerId)).for("share");
        if (!reviewer) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Recording a decision requires current administrator access." });
        }
        let activeSeller: { id: number; zone: string | null } | undefined;
        if (input.action === "approve") {
          const [target] = await tx.select({ ownerId: p2pCommunityListings.ownerId })
            .from(p2pCommunityListings).where(eq(p2pCommunityListings.id, input.listingId)).limit(1);
          // Submission, withdrawal and erasure lock the seller before the offer.
          if (target) {
            [activeSeller] = await tx.select({ id: users.id, zone: users.zone }).from(users)
              .where(currentP2pAccount(target.ownerId)).limit(1).for("share");
          }
        }
        const [listing] = await tx.select().from(p2pCommunityListings)
          .where(eq(p2pCommunityListings.id, input.listingId)).for("update");
        if (!listing) throw new TRPCError({ code: "NOT_FOUND", message: "Community offer not found" });
        let approvalTime: Date | undefined;
        if (input.action === "approve") {
          // Sample the database clock once the listing lock has been acquired.
          const [clock] = await tx.select({ epochSeconds: sql<number>`UNIX_TIMESTAMP()`.mapWith(Number) })
            .from(p2pCommunityListings).where(eq(p2pCommunityListings.id, listing.id)).limit(1);
          if (!clock || !Number.isSafeInteger(clock.epochSeconds)) {
            throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The offer expiry could not be checked. Try again." });
          }
          approvalTime = new Date(clock.epochSeconds * 1000);
        }
        if (listing.status !== "pending_review") {
          const sameRecordedDecision = listing.status === status && Boolean(listing.moderatedAt)
            && listing.moderatedBy === reviewerId && listing.moderationNote === note
            && (input.shareReasonWithSeller === undefined || listing.shareRejectionReason === shareReason);
          const canConfirmDecision = approvalTime ? listing.expiresAt > approvalTime : note !== null;
          if (sameRecordedDecision && canConfirmDecision) {
            return { success: true, status };
          }
          throw new TRPCError({ code: "CONFLICT", message: "This offer is no longer pending review." });
        }
        if (input.action === "reject" && !hasVisibleMarketplaceText(note)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a reason before rejecting this Community Offer." });
        }
        if (approvalTime) {
          if (activeSeller?.id !== listing.ownerId) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "The seller needs an active Channel 1 customer account before this Community Offer can be approved.",
            });
          }
          const approvalBlock = communityOfferApprovalBlock(listing, approvalTime);
          if (approvalBlock) throw new TRPCError({ code: "BAD_REQUEST", message: approvalBlock });
          if (!hasRecordedCommunityOfferAttestation(listing.attestedAt, approvalTime)) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "The seller attestation time is invalid. Ask the seller to submit the offer again.",
            });
          }
          if (!hasVisibleMarketplaceText(listing.title)) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "This offer has no readable title. Ask the seller to submit the offer again with a readable title.",
            });
          }
          if (listing.foodSafety && listing.category && isFoodMarketplaceCategory(listing.category)) {
            const textProblem = communityFoodTextProblem(listing.foodSafety, listing.itemCondition);
            if (textProblem) throw new TRPCError({ code: "BAD_REQUEST", message: textProblem });
          }
          if (listing.policyVersion !== MARKETPLACE_LISTING_POLICY_VERSION) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "This offer uses a posting rules version that cannot be accepted for approval. Ask the seller to review the current rules and submit the offer again.",
            });
          }
          if (!hasVisibleMarketplaceText(listing.zone)) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "This offer has no operating zone. Ask the seller to submit the offer again in their operating zone.",
            });
          }
          assertCommunityOfferZone(activeSeller.zone, listing.zone);
          if (!hasValidCommunityOfferPrice(listing)) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: listing.offerType === "fixed_price"
                ? "The offer is missing a valid fixed price or supported currency. Ask the seller to submit the offer again with its original price and currency."
                : "A donation or free transfer cannot carry a sale price. Ask the seller to submit the offer again without a price.",
            });
          }

          // Keep the published gallery and its attachments stable until the
          // approval and its audit commit together.
          const photoPaths = publicCommunityOfferPhotoUris(listing.imageUrls, "");
          if (photoPaths.length !== listing.imageUrls?.length) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "The photo gallery has duplicate or unsupported entries. Ask the seller to submit the offer again with its original photos.",
            });
          }
          const photoIds = photoPaths.map((path) => path.slice("/api/p2p-media/".length));
          const photos = await tx.select({
            byteLength: p2pListingMedia.byteLength,
            dataBase64: p2pListingMedia.dataBase64,
          }).from(p2pListingMedia).where(and(
            eq(p2pListingMedia.listingId, listing.id),
            eq(p2pListingMedia.ownerId, listing.ownerId),
            inArray(p2pListingMedia.mediaUid, photoIds),
            gt(p2pListingMedia.byteLength, 0),
            lte(p2pListingMedia.byteLength, MARKETPLACE_MAX_IMAGE_BYTES),
          )).for("update");
          if (photos.length === 0 || photos.length !== photoIds.length) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "The item photos are missing from this offer. Ask the seller to submit the offer again with the photos attached.",
            });
          }
          // Check the locked bytes with the same renderer used to display the photos.
          for (const photo of photos) {
            try {
              const buffer = decodeStoredCommunityOfferPhoto(photo);
              if (!buffer) throw new Error("Stored media integrity mismatch");
              await renderCommunityOfferPhoto(buffer);
            } catch (cause) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "A saved item photo could not be opened. Check the photos before approving this Community Offer.",
                cause,
              });
            }
          }
        }

        const [result] = await tx.update(p2pCommunityListings).set({
          status,
          moderationNote: note,
          shareRejectionReason: shareReason,
          moderatedBy: reviewerId,
          moderatedAt: sql`CURRENT_TIMESTAMP`,
        }).where(and(
          eq(p2pCommunityListings.id, listing.id),
          eq(p2pCommunityListings.status, "pending_review"),
          input.action === "approve" ? gt(p2pCommunityListings.expiresAt, sql`CURRENT_TIMESTAMP`) : undefined,
        ));
        if (result.affectedRows !== 1) {
          throw new TRPCError({ code: "CONFLICT", message: "This offer changed or expired during review. Check the refreshed queue." });
        }

        try {
          await tx.insert(auditLogs).values({
            ...buildAuditAttribution("C1", ctx.session),
            userId: reviewerId,
            userRole: reviewer.dropiRole,
            action: `p2p.community_offer.${status}`,
            resourceType: "p2p_community_offer",
            resourceId: String(listing.id),
            details: { note, policyVersion: listing.policyVersion || "legacy-missing", ...(shareReason ? { sharedWithSeller: true } : {}) },
            severity: input.action === "reject" ? "warning" : "info",
            retentionClass: "operational",
            isAIAction: reviewer.isAIAgent,
          });
        } catch (cause) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "The decision could not be recorded. Refresh the queue before trying again.",
            cause,
          });
        }
        if (input.action === "approve") {
          // The update holds the listing lock, but time can advance while its audit is saved.
          const [stillAvailable] = await tx.select({ id: p2pCommunityListings.id }).from(p2pCommunityListings)
            .where(and(eq(p2pCommunityListings.id, listing.id), gt(p2pCommunityListings.expiresAt, sql`CURRENT_TIMESTAMP`)))
            .limit(1);
          if (!stillAvailable) {
            throw new TRPCError({ code: "CONFLICT", message: "This offer expired while saving. The approval was not recorded." });
          }
        }
        return { success: true, status };
      });
    }),
});
