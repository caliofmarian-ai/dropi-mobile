/**
 * DROPi Marketplace Router — Sprint A Foundation
 * 
 * CRUD endpoints for stores and products.
 * Conforms to Blueprint:
 * - Merchants can create/manage their store (internal or external type)
 * - Products go through moderation (draft → pending_review → approved/rejected)
 * - Delivery badges are auto-calculated from product weight/dimensions
 * - Admin can moderate products, suspend stores
 * - All mutations are auto-audited via the audit middleware in protectedProcedure/adminProcedure
 */

import { router, protectedProcedure, adminProcedure, publicProcedure } from "./_core/trpc";
import { getDb } from "./db";
import { hasVisibleMarketplaceText, visibleMarketplaceText } from "./marketplace-visible-text";
import { matchesMarketplaceCategories } from "./marketplace-category-sql";
import { matchesMarketplaceZone, normalizedMarketplaceZoneColumn } from "./marketplace-zone-sql";
import { dropiAccountMedia } from "../drizzle/account-media-schema";
import { isMarketplaceProductPhotoPath, marketplaceProductPhotoKey, marketplaceProductPhotoPath } from "../shared/marketplace-product-photo";
import { renderMarketplacePhoto } from "./marketplace-photo";
import { catalogueStoreHasActiveMerchant, lockActiveCatalogueMerchant } from "./marketplace-merchant";
import { prepareDropiMediaRow } from "./storage";
import { auditLogs, stores, products, productReviews, sellerBadges, deliveryBadges, storeAnalytics, orders, users, type DeliveryBadge } from "../drizzle/schema";
import { eq, and, asc, desc, getTableColumns, sql, or, gt, gte, lte, isNull, inArray, exists, count, sum, lt, between, type SQL } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import crypto from "crypto";
import { moderateProduct, formatViolationsForNote, type ProductForModeration, type StoreContext } from "./moderation-engine";
import { notifyOwner } from "./_core/notification";
import { buildAuditAttribution } from "./audit-policy";
import {
  MARKETPLACE_DRONE_PARCEL_LIMITS,
  MARKETPLACE_PRODUCT_STOCK_ERROR,
  MARKETPLACE_MAX_IMAGE_BYTES,
  MARKETPLACE_REVIEWABLE_PRODUCT_STATUSES,
  isMarketplaceReviewableProductStatus,
  getMarketplaceCategoryPolicy,
  getMarketplaceDroneParcelFit,
  isStorableMarketplaceProductStock,
  isStorableMarketplaceWeight,
  normalizeMarketplaceCategory,
  normalizeMarketplaceZone,
  sameMarketplaceZone,
  type MarketplaceCategoryPolicy,
} from "../shared/marketplace-policy";
import { assertVerifiedMarketplaceReview } from "./marketplace-review-policy";
import { updateStoreTrustScore } from "./trust-engine";
import { getMerchantPortfolioSummary } from "./merchant-portfolio-service";
import { FIAT_CURRENCIES, isStorableFixedPrice } from "../shared/fiat-currency";
import { evaluateRbacAccess, systemAdministratorRequirement } from "./rbac-policy";

const nextModerationRevision = sql`${products.moderationRevision} + 1`;

const INTERNAL_CATALOGUE_REQUIRED = "Only stores that sell inside DROPi can list Marketplace products.";

const publicStoreProfile = {
  id: stores.id,
  name: stores.name,
  description: stores.description,
  logoUrl: stores.logoUrl,
  coverImageUrl: stores.coverImageUrl,
  type: stores.type,
  externalUrl: stores.externalUrl,
  zone: normalizedMarketplaceZoneColumn(stores.zone),
  category: stores.category,
  status: stores.status,
  trustScore: stores.trustScore,
  totalOrders: stores.totalOrders,
  totalReviews: stores.totalReviews,
  workingHours: stores.workingHours,
  physicalAddress: stores.physicalAddress,
};

function publicStoreAvailability(zone: string) {
  return and(
    eq(stores.status, "active"),
    matchesMarketplaceZone(stores.zone, zone),
    or(eq(stores.type, "external"), catalogueStoreHasActiveMerchant),
  );
}

const publicProductCurrency = sql<string>`upper(trim(${products.currency}))`;

const publicProductListing = {
  id: products.id,
  storeId: products.storeId,
  name: products.name,
  description: products.description,
  price: products.price,
  currency: publicProductCurrency,
  images: products.images,
  category: products.category,
  subcategory: products.subcategory,
  weight: products.weight,
  dimensions: products.dimensions,
  deliveryModes: products.deliveryModes,
  cancellationPolicy: products.cancellationPolicy,
  stock: products.stock,
  zone: normalizedMarketplaceZoneColumn(products.zone),
  status: products.status,
  isActive: products.isActive,
  isFragile: products.isFragile,
  requiresSpecialPackaging: products.requiresSpecialPackaging,
  viewCount: products.viewCount,
  orderCount: products.orderCount,
  createdAt: products.createdAt,
  updatedAt: products.updatedAt,
};

const publicProductReview = {
  id: productReviews.id,
  productId: productReviews.productId,
  storeId: productReviews.storeId,
  overallRating: productReviews.overallRating,
  qualityRating: productReviews.qualityRating,
  comment: productReviews.comment,
  isVerifiedPurchase: productReviews.isVerifiedPurchase,
  createdAt: productReviews.createdAt,
};

const recentProductReviewOrder = [desc(productReviews.createdAt), desc(productReviews.id)];

const publicProductCategoryWhere = matchesMarketplaceCategories(products.category);

const commercialListingWhere = and(
  gt(products.price, "0.00"),
  gt(products.weight, "0.00"),
  inArray(sql`cast(${publicProductCurrency} as binary)`, FIAT_CURRENCIES.map(({ code }) => code)),
);

function publicProductAvailability(zone: string, category?: MarketplaceCategoryPolicy) {
  return and(
    eq(products.status, "approved"),
    eq(products.isActive, true),
    eq(stores.status, "active"),
    eq(stores.type, "internal"),
    catalogueStoreHasActiveMerchant,
    matchesMarketplaceZone(products.zone, zone),
    matchesMarketplaceZone(stores.zone, zone),
    category ? matchesMarketplaceCategories(products.category, [category]) : publicProductCategoryWhere,
    or(isNull(products.stock), gt(products.stock, 0)),
    commercialListingWhere,
    sql`REGEXP_LIKE(${products.name}, ${visibleMarketplaceText.source}, 'c')`,
  );
}

function productReviewScope(product: { id: number; storeId: number }) {
  return and(eq(productReviews.productId, product.id), eq(productReviews.storeId, product.storeId));
}

function productNameIncludes(search: string) {
  const pattern = `%${search.replace(/[!%_]/g, "!$&")}%`;
  return sql`${products.name} LIKE ${pattern} ESCAPE '!'`;
}

function assertReadableProductName(name: string | undefined) {
  if (name !== undefined && !hasVisibleMarketplaceText(name)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a readable product name." });
  }
}

const productPriceSchema = z.number()
  .refine(isStorableFixedPrice, "Enter a positive price with up to eight whole digits and two decimals.");

const productWeightSchema = z.number()
  .refine(isStorableMarketplaceWeight, "Enter a positive weight below 1,000,000 grams.");

function assertProductStock(stock: number | undefined) {
  if (stock !== undefined && !isStorableMarketplaceProductStock(stock)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: MARKETPLACE_PRODUCT_STOCK_ERROR });
  }
}

const productDimensionsSchema = z.object({
  l: z.number().positive(),
  w: z.number().positive(),
  h: z.number().positive(),
});

const legacyProductImages = z.array(z.string().refine(
  (url) => !url.toLowerCase().includes("/api/dropi-media/product/"),
  "Managed product photos must be attached to a draft using its photo action.",
));

function calculateDeliveryModes(storedWeightGrams: number, dimensions: unknown) {
  return getMarketplaceDroneParcelFit(storedWeightGrams, dimensions) === "within_limits"
    ? ["terrestrial", "drone", "multimodal"]
    : ["terrestrial"];
}

const measuredDroneSide = {
  type: "number", minimum: 0, exclusiveMinimum: true, maximum: MARKETPLACE_DRONE_PARCEL_LIMITS.sideCm,
};
const droneCatalogueDimensions = JSON.stringify({
  type: "object",
  required: ["l", "w", "h"],
  properties: { l: measuredDroneSide, w: measuredDroneSide, h: measuredDroneSide },
});

// ===== STORE ROUTER =====
// The stores.contactPhone column is VARCHAR(20).
const STORE_CONTACT_PHONE_MAX_LENGTH = 20;

function normalizeStoreContactPhone(value: string | null | undefined) {
  if (value == null) return value;
  const phone = value.trim();
  if ([...phone].length > STORE_CONTACT_PHONE_MAX_LENGTH) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Enter a contact phone number with at most ${STORE_CONTACT_PHONE_MAX_LENGTH} characters.` });
  }
  return phone || null;
}

function normalizeStoreOperatingZone(value: string) {
  try {
    return normalizeMarketplaceZone(value);
  } catch (cause) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: cause instanceof Error ? cause.message : "Enter a valid operating zone.",
      cause,
    });
  }
}

const marketplaceAdministratorIdentity = {
  id: users.id,
  role: users.role,
  channel: users.channel,
  dropiRole: users.dropiRole,
  isActive: users.isActive,
  isAIAgent: users.isAIAgent,
};

type MarketplaceAdministrator = Pick<typeof users.$inferSelect, keyof typeof marketplaceAdministratorIdentity>;

function assertCurrentMarketplaceAdministrator(
  identity: MarketplaceAdministrator | undefined,
  operation: "Product moderation" | "Store summary" | "Store directory",
): asserts identity is MarketplaceAdministrator {
  if (!identity || !evaluateRbacAccess(identity, systemAdministratorRequirement).allowed) {
    throw new TRPCError({ code: "FORBIDDEN", message: `${operation} requires current administrator access.` });
  }
}

function countMatching(condition: SQL) {
  return sql<number>`count(case when ${condition} then 1 end)`.mapWith(Number);
}

export const storeRouter = router({
  // Real merchant portfolio summary across the complete catalog and order lifecycle.
  portfolioSummary: protectedProcedure.input(z.object({ viewerId: z.number().int().positive() }).optional()).query(async ({ ctx, input }) => {
    const user = ctx.user!;
    if (user.dropiRole !== "merchant" || !user.isActive) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Store statistics require an active merchant account." });
    }
    if (input && input.viewerId !== user.id) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Portfolio does not match the current account" });
    }
    return getMerchantPortfolioSummary(user.id);
  }),

  // Create a new store (merchant only)
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(2).max(200),
      description: z.string().optional(),
      type: z.enum(["internal", "external"]),
      externalUrl: z.string().url().optional(),
      zone: z.string(),
      category: z.string().min(1).max(100),
      workingHours: z.any().optional(),
      physicalAddress: z.string().optional(),
      contactPhone: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user;
      if (user?.dropiRole !== "merchant") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only merchants can create stores." });
      }
      const zone = normalizeStoreOperatingZone(input.zone);
      const contactPhone = normalizeStoreContactPhone(input.contactPhone);
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      await db.transaction(async (tx) => {
        // Serialize first-store saves on the owner row, even before a store exists.
        const [owner] = await tx.select({ isActive: users.isActive, dropiRole: users.dropiRole })
          .from(users).where(eq(users.id, user.id)).for("update");
        if (!owner?.isActive || owner.dropiRole !== "merchant") {
          throw new TRPCError({ code: "FORBIDDEN", message: "An active merchant account is required to create a store." });
        }

        const [existing] = await tx.select({ id: stores.id })
          .from(stores).where(eq(stores.ownerId, user.id)).limit(1);
        if (existing) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "You already have a store. Reopen Store Setup to edit it.",
          });
        }

        await tx.insert(stores).values({
          ownerId: user.id,
          name: input.name,
          description: input.description || null,
          type: input.type,
          externalUrl: input.externalUrl || null,
          apiKey: input.type === "external" ? crypto.randomBytes(32).toString("hex") : null,
          zone,
          category: normalizeMarketplaceCategory(input.category),
          status: "pending",
          workingHours: input.workingHours || null,
          physicalAddress: input.physicalAddress || null,
          contactPhone: contactPhone ?? null,
        });
      });

      return { success: true, message: "Store created. Pending admin approval." };
    }),

  // Update store details
  update: protectedProcedure
    .input(z.object({
      name: z.string().min(2).max(200).optional(),
      description: z.string().optional(),
      externalUrl: z.string().url().optional(),
      zone: z.string().optional(),
      category: z.string().optional(),
      workingHours: z.any().optional(),
      physicalAddress: z.string().trim().nullish(),
      contactPhone: z.string().trim().nullish(),
      logoUrl: z.string().optional(),
      coverImageUrl: z.string().optional(),
      webhookUrl: z.string().url().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const contactPhone = normalizeStoreContactPhone(input.contactPhone);
      const zone = input.zone === undefined ? undefined : normalizeStoreOperatingZone(input.zone);
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      const ownerId = ctx.user!.id;
      const updateData: Partial<typeof stores.$inferInsert> = {};
      if (input.name) updateData.name = input.name;
      if (input.description !== undefined) updateData.description = input.description;
      if (input.externalUrl !== undefined) updateData.externalUrl = input.externalUrl;
      if (zone !== undefined) updateData.zone = zone;
      if (input.category) updateData.category = normalizeMarketplaceCategory(input.category);
      if (input.workingHours !== undefined) updateData.workingHours = input.workingHours;
      if (input.physicalAddress !== undefined) updateData.physicalAddress = input.physicalAddress || null;
      if (contactPhone !== undefined) updateData.contactPhone = contactPhone;
      if (input.logoUrl !== undefined) updateData.logoUrl = input.logoUrl;
      if (input.coverImageUrl !== undefined) updateData.coverImageUrl = input.coverImageUrl;
      if (input.webhookUrl !== undefined) updateData.webhookUrl = input.webhookUrl;

      try {
        await db.transaction(async (tx) => {
          // Keep the account active through the store and catalogue writes.
          const [owner] = await tx.select({ id: users.id }).from(users)
            .where(and(eq(users.id, ownerId), eq(users.isActive, true))).for("share");
          if (!owner) throw new TRPCError({ code: "FORBIDDEN", message: "An active account is required to edit this store." });

          const [store] = await tx.select({ id: stores.id, zone: stores.zone }).from(stores)
            .where(eq(stores.ownerId, ownerId)).limit(1).for("update");
          if (!store) throw new TRPCError({ code: "NOT_FOUND", message: "Store not found." });

          await tx.update(stores).set(updateData).where(eq(stores.id, store.id));
          if (updateData.zone && (!store.zone.trim() || !sameMarketplaceZone(updateData.zone, store.zone))) {
            // Move current drafts and review records before adding approved products to the queue.
            // Each affected product advances its review revision once.
            await tx.update(products)
              .set({ zone: updateData.zone, moderationRevision: nextModerationRevision })
              .where(and(eq(products.storeId, store.id), inArray(products.status, ["draft", "pending_review", "rejected", "suspended"])));
            await tx.update(products)
              .set({ zone: updateData.zone, status: "pending_review", isActive: false, moderationRevision: nextModerationRevision })
              .where(and(eq(products.storeId, store.id), eq(products.status, "approved")));
          }
        });
      } catch (cause) {
        if (cause instanceof TRPCError) throw cause;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Store changes could not be saved. Reopen Store Setup before trying again.",
          cause,
        });
      }
      return { success: true };
    }),

  // Get my store (current merchant)
  getMyStore: protectedProcedure
    .input(z.object({ viewerId: z.number().int().positive() }).optional())
    .query(async ({ ctx, input }) => {
      const ownerId = ctx.user!.id;
      if (input?.viewerId !== undefined && input.viewerId !== ownerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This store read belongs to another account." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Your store could not be loaded." });

      const [owner] = await db.select({ store: getTableColumns(stores) }).from(users)
        .leftJoin(stores, eq(stores.ownerId, users.id))
        .where(and(eq(users.id, ownerId), eq(users.isActive, true))).limit(1);
      if (!owner) throw new TRPCError({ code: "FORBIDDEN", message: "An active account is required to open this store." });
      return owner.store;
    }),

  // Get a public storefront in the requested zone
  getById: publicProcedure
    .input(z.object({ id: z.number(), zone: z.string().min(1).max(100) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Marketplace store could not be loaded." });
      const zone = normalizeMarketplaceZone(input.zone);

      const [store] = await db.select(publicStoreProfile).from(stores).where(and(
        eq(stores.id, input.id),
        publicStoreAvailability(zone),
      )).limit(1);
      return store || null;
    }),

  // List public storefronts in the requested zone
  listActive: publicProcedure
    .input(z.object({
      zone: z.string().min(1).max(100),
      category: z.string().optional(),
      limit: z.number().min(1).max(50).default(20),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { stores: [], total: 0 };

      const zone = normalizeMarketplaceZone(input.zone);
      const where = and(
        publicStoreAvailability(zone),
        input.category ? eq(stores.category, normalizeMarketplaceCategory(input.category)) : undefined,
      );

      return db.transaction(async (tx) => {
        const results = await tx.select(publicStoreProfile).from(stores)
          .where(where).orderBy(desc(stores.trustScore), desc(stores.id)).limit(input.limit).offset(input.offset);
        const [countResult] = await tx.select({ count: sql<number>`count(*)` }).from(stores).where(where);

        return { stores: results, total: countResult?.count || 0 };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  adminSummary: adminProcedure
    .input(z.object({ viewerId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const viewer = ctx.user!;
      if (input.viewerId !== undefined && input.viewerId !== viewer.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This store summary belongs to another account." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Marketplace store summary unavailable." });

      return db.transaction(async (tx) => {
        const [administrator] = await tx.select(marketplaceAdministratorIdentity).from(users)
          .where(eq(users.id, viewer.id)).limit(1);
        assertCurrentMarketplaceAdministrator(administrator, "Store summary");

        const [summary] = await tx.select({
          total: count(),
          active: countMatching(eq(stores.status, "active")),
          pending: countMatching(eq(stores.status, "pending")),
          suspended: countMatching(eq(stores.status, "suspended")),
          closed: countMatching(eq(stores.status, "closed")),
          trustTotal: sum(stores.trustScore),
          lowTrust: countMatching(lt(stores.trustScore, 40)),
          excellent: countMatching(between(stores.trustScore, 80, 100)),
          good: countMatching(between(stores.trustScore, 60, 79)),
          fair: countMatching(between(stores.trustScore, 40, 59)),
          poor: countMatching(between(stores.trustScore, 20, 39)),
          critical: countMatching(between(stores.trustScore, 0, 19)),
        }).from(stores);
        const { trustTotal, excellent, good, fair, poor, critical, ...counts } = summary;
        return {
          ...counts,
          averageTrust: counts.total === 0 ? null : Math.round(Number(trustTotal) / counts.total),
          trustDistribution: { excellent, good, fair, poor, critical },
        };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  // Admin: Review the recorded status of Marketplace stores.
  adminList: adminProcedure
    .input(z.object({
      viewerId: z.number().int().positive().optional(),
      status: z.enum(["pending", "active", "suspended", "closed"]).optional(),
      limit: z.number().int().min(1).max(100).default(50),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ ctx, input }) => {
      const viewer = ctx.user!;
      if (input.viewerId !== undefined && input.viewerId !== viewer.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This store list belongs to another account." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Marketplace stores could not be loaded." });

      const where = input.status ? eq(stores.status, input.status) : undefined;
      return db.transaction(async (tx) => {
        const [administrator] = await tx.select(marketplaceAdministratorIdentity).from(users)
          .where(eq(users.id, viewer.id)).limit(1);
        assertCurrentMarketplaceAdministrator(administrator, "Store directory");

        const results = await tx.select({
          id: stores.id,
          name: stores.name,
          type: stores.type,
          zone: stores.zone,
          category: stores.category,
          status: stores.status,
          trustScore: stores.trustScore,
          createdAt: stores.createdAt,
        }).from(stores).where(where)
          .orderBy(desc(stores.createdAt), desc(stores.id)).limit(input.limit).offset(input.offset);
        const [countResult] = await tx.select({ count: sql<number>`count(*)` }).from(stores).where(where);
        return { stores: results, total: Number(countResult?.count ?? 0) };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  // Admin: Approve store
  approve: adminProcedure
    .input(z.object({ storeId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      await db.update(stores).set({ status: "active" }).where(eq(stores.id, input.storeId));
      return { success: true };
    }),

  // Admin: Suspend store
  suspend: adminProcedure
    .input(z.object({ storeId: z.number(), reason: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      await db.update(stores).set({
        status: "suspended",
        suspendedAt: new Date(),
        suspensionReason: input.reason,
      }).where(eq(stores.id, input.storeId));
      return { success: true };
    }),

  // Regenerate API key (for external stores)
  regenerateApiKey: protectedProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");

    const user = ctx.user as any;
    const [store] = await db.select().from(stores).where(eq(stores.ownerId, user.id)).limit(1);
    if (!store) throw new Error("Store not found");
    if (store.type !== "external") throw new Error("API key only for external stores");

    const newKey = crypto.randomBytes(32).toString("hex");
    await db.update(stores).set({ apiKey: newKey }).where(eq(stores.id, store.id));
    return { success: true, apiKey: newKey };
  }),
});

// ===== PRODUCT ROUTER =====
type OwnedStoreReader = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">;

async function requireActiveCatalogueMerchant(tx: OwnedStoreReader, userId: number, message: string) {
  // Keep the merchant role and channel current through the catalogue write.
  if (!await lockActiveCatalogueMerchant(tx, userId)) throw new TRPCError({ code: "FORBIDDEN", message });
}

async function readActiveOwnerStoreId(db: OwnedStoreReader, ownerId: number) {
  const [owner] = await db.select({ storeId: stores.id }).from(users)
    .leftJoin(stores, eq(stores.ownerId, users.id))
    .where(and(eq(users.id, ownerId), eq(users.isActive, true))).limit(1);
  if (!owner) throw new TRPCError({ code: "FORBIDDEN", message: "An active account is required to open this store." });
  return owner.storeId;
}

export const productRouter = router({
  // Create a new product (merchant only)
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(2).max(300),
      description: z.string().optional(),
      price: productPriceSchema,
      // Earlier standalone builds show Price (RON) and omit the currency field.
      currency: z.string().trim().toUpperCase().pipe(z.enum(FIAT_CURRENCIES.map(({ code }) => code))).default("RON"),
      images: legacyProductImages.optional(),
      category: z.string().min(1).max(100),
      subcategory: z.string().optional(),
      weight: productWeightSchema,
      dimensions: productDimensionsSchema.optional(),
      stock: z.number().optional(),
      zone: z.string().min(1).max(100).optional(),
      isFragile: z.boolean().default(false),
      requiresSpecialPackaging: z.boolean().default(false),
      cancellationPolicy: z.any().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      assertReadableProductName(input.name);
      assertProductStock(input.stock);
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      const user = ctx.user;
      if (!user) throw new TRPCError({ code: "UNAUTHORIZED" });

      return db.transaction(async (tx) => {
        await requireActiveCatalogueMerchant(tx, user.id, "Adding a product requires an active C1 merchant account.");
        const [ownedStore] = await tx.select({ id: stores.id }).from(stores).where(eq(stores.ownerId, user.id)).limit(1);
        if (!ownedStore) throw new Error("You must create a store first");

        // Lock only this store and read its zone after any current relocation commits.
        const [store] = await tx.select({ id: stores.id, type: stores.type, status: stores.status, zone: stores.zone })
          .from(stores).where(and(eq(stores.id, ownedStore.id), eq(stores.ownerId, user.id))).for("update");
        if (!store) throw new Error("You must create a store first");
        if (store.status !== "active") throw new Error("Your store must be active to add products");
        if (store.type !== "internal") {
          throw new TRPCError({ code: "FORBIDDEN", message: INTERNAL_CATALOGUE_REQUIRED });
        }

        if (!store.zone.trim()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Set your operating zone in Store Setup before adding a product." });
        }

        const normalizedCategory = normalizeMarketplaceCategory(input.category);
        const storeZone = normalizeMarketplaceZone(store.zone);
        if (input.zone && !sameMarketplaceZone(input.zone, storeZone)) {
          throw new Error("Product zone must match the merchant store operating zone.");
        }

        // Calculate delivery modes
        const storedWeight = input.weight.toFixed(2);
        const deliveryModes = calculateDeliveryModes(Number(storedWeight), input.dimensions);

        const [{ id: productId }] = await tx.insert(products).values({
          storeId: store.id,
          name: input.name,
          description: input.description || null,
          price: input.price.toFixed(2),
          currency: input.currency,
          images: input.images || [],
          category: normalizedCategory,
          subcategory: input.subcategory || null,
          weight: storedWeight,
          dimensions: input.dimensions || null,
          deliveryModes,
          stock: input.stock ?? null,
          zone: storeZone,
          isFragile: input.isFragile,
          requiresSpecialPackaging: input.requiresSpecialPackaging,
          cancellationPolicy: input.cancellationPolicy || null,
          status: "draft",
          isActive: false,
        }).$returningId();

        const { weightGrams, sideCm } = MARKETPLACE_DRONE_PARCEL_LIMITS;

        const badgeModes = ["drone", "terrestrial", "multimodal"] as const;
        await tx.insert(deliveryBadges).values(badgeModes.map((mode) => ({
          productId,
          mode,
          isEligible: deliveryModes.includes(mode),
          conditions: mode === "drone" ? `Weight ≤${weightGrams / 1000} kg, each side ≤${sideCm} cm` : null,
        })));

        return { success: true, productId };
      });
    }),

  // Update product
  update: protectedProcedure
    .input(z.object({
      productId: z.number(),
      viewerId: z.number().int().positive().optional(),
      expectedStatus: z.enum(MARKETPLACE_REVIEWABLE_PRODUCT_STATUSES).optional(),
      name: z.string().min(2).max(300).optional(),
      description: z.string().optional(),
      price: productPriceSchema.optional(),
      images: legacyProductImages.optional(),
      category: z.string().optional(),
      subcategory: z.string().optional(),
      weight: productWeightSchema.optional(),
      dimensions: productDimensionsSchema.nullable().optional(),
      stock: z.number().optional(),
      isFragile: z.boolean().optional(),
      requiresSpecialPackaging: z.boolean().optional(),
      cancellationPolicy: z.any().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      assertReadableProductName(input.name);
      assertProductStock(input.stock);
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      const user = ctx.user;
      if (!user) throw new TRPCError({ code: "UNAUTHORIZED" });
      if (input.viewerId !== undefined && user.id !== input.viewerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This product edit belongs to another account." });
      }

      return db.transaction(async (tx) => {
        await requireActiveCatalogueMerchant(tx, user.id, "Editing a product requires an active C1 merchant account.");
        const [store] = await tx.select().from(stores).where(eq(stores.ownerId, user.id)).limit(1);
        if (!store) throw new Error("Store not found");

        // Serialize edits that merge a new measurement with the saved parcel.
        const [product] = await tx.select().from(products)
          .where(and(eq(products.id, input.productId), eq(products.storeId, store.id)))
          .for("update");
        if (!product) throw new Error("Product not found or does not belong to your store");
        if (input.expectedStatus && product.status !== input.expectedStatus) {
          throw new TRPCError({ code: "CONFLICT", message: "The product status changed. Refresh before trying again." });
        }

        const updateData: Partial<typeof products.$inferInsert> = {};
        if (input.name) updateData.name = input.name;
        if (input.description !== undefined) updateData.description = input.description;
        if (input.price) updateData.price = input.price.toFixed(2);
        if (input.images) {
          const managed = Array.isArray(product.images) ? product.images.filter(isMarketplaceProductPhotoPath) : [];
          updateData.images = [...managed, ...input.images];
        }
        if (input.category) updateData.category = normalizeMarketplaceCategory(input.category);
        if (input.subcategory !== undefined) updateData.subcategory = input.subcategory;
        if (input.stock !== undefined) updateData.stock = input.stock;
        if (input.isFragile !== undefined) updateData.isFragile = input.isFragile;
        if (input.requiresSpecialPackaging !== undefined) updateData.requiresSpecialPackaging = input.requiresSpecialPackaging;
        if (input.cancellationPolicy !== undefined) updateData.cancellationPolicy = input.cancellationPolicy;

        const weight = input.weight?.toFixed(2);
        const dimensions = input.dimensions === undefined ? product.dimensions : input.dimensions;
        const deliveryModes = weight !== undefined || input.dimensions !== undefined
          ? calculateDeliveryModes(Number(weight ?? product.weight), dimensions)
          : undefined;
        if (deliveryModes) {
          if (weight !== undefined) updateData.weight = weight;
          if (input.dimensions !== undefined) updateData.dimensions = input.dimensions;
          updateData.deliveryModes = deliveryModes;
        }

        // If product was approved and key fields changed, reset to pending_review
        if (product.status === "approved" && (input.name || input.description || input.price || input.category || deliveryModes)) {
          updateData.status = "pending_review";
          updateData.isActive = false;
        }

        const activeStore = tx.select({ id: stores.id }).from(stores).where(and(
          eq(stores.id, store.id), eq(stores.ownerId, user.id), eq(stores.status, "active"),
        ));
        const [write] = await tx.update(products).set({ ...updateData, moderationRevision: nextModerationRevision }).where(and(
          eq(products.id, product.id),
          input.expectedStatus ? exists(activeStore) : undefined,
        ));
        if (input.expectedStatus && write.affectedRows !== 1) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Your store must be active to edit this product." });
        }
        if (deliveryModes) {
          const calculatedAt = new Date();
          for (const mode of ["drone", "terrestrial", "multimodal"] as const) {
            await tx.update(deliveryBadges)
              .set({ isEligible: deliveryModes.includes(mode), calculatedAt })
              .where(and(eq(deliveryBadges.productId, product.id), eq(deliveryBadges.mode, mode)));
          }
        }
        return { success: true };
      });
    }),

  saveDraftPhoto: protectedProcedure
    .input(z.object({
      productId: z.number().int().positive(),
      viewerId: z.number().int().positive(),
      expectedStatus: z.enum(MARKETPLACE_REVIEWABLE_PRODUCT_STATUSES).default("draft"),
      fileBase64: z.string().min(1).max(4 * Math.ceil(MARKETPLACE_MAX_IMAGE_BYTES / 3)).nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user;
      if (!user || user.id !== input.viewerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This product photo belongs to another account." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable." });

      const [draft] = await db.select({ storeId: products.storeId }).from(products)
        .innerJoin(stores, eq(stores.id, products.storeId))
        .where(and(eq(products.id, input.productId), eq(stores.ownerId, user.id), eq(stores.status, "active"), eq(products.status, input.expectedStatus)));
      if (!draft) {
        throw new TRPCError({ code: "FORBIDDEN", message: "An active store owner can edit the photo on their own draft or rejected product." });
      }

      const key = marketplaceProductPhotoKey(input.productId);
      let photo: ReturnType<typeof prepareDropiMediaRow> | undefined;
      if (input.fileBase64 !== null) {
        const inputBytes = Buffer.from(input.fileBase64, "base64");
        if (!inputBytes.length || inputBytes.length > MARKETPLACE_MAX_IMAGE_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a photo up to 2 MB." });
        }
        let rendered: Buffer;
        try {
          rendered = await renderMarketplacePhoto(inputBytes);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a readable JPEG, PNG or WebP photo." });
        }
        if (rendered.length > MARKETPLACE_MAX_IMAGE_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a smaller photo." });
        }
        photo = prepareDropiMediaRow(key, user.id, "private_asset", rendered, "image/webp");
      }

      return db.transaction(async (tx) => {
        await requireActiveCatalogueMerchant(tx, user.id, "Changing a product photo requires an active C1 merchant account.");

        const [product] = await tx.select({ status: products.status, images: products.images }).from(products)
          .where(and(eq(products.id, input.productId), eq(products.storeId, draft.storeId))).for("update");
        if (!product || product.status !== input.expectedStatus) {
          throw new TRPCError({ code: "CONFLICT", message: "The product status changed. Refresh before trying again." });
        }

        const legacyImages = Array.isArray(product.images)
          ? product.images.filter((url) => !isMarketplaceProductPhotoPath(url))
          : [];
        const images = photo ? [marketplaceProductPhotoPath(photo.mediaUid, photo.sha256), ...legacyImages] : legacyImages;
        const activeStore = tx.select({ id: stores.id }).from(stores).where(and(
          eq(stores.id, draft.storeId), eq(stores.ownerId, user.id), eq(stores.status, "active"),
        ));
        const [write] = await tx.update(products).set({ images }).where(and(
          eq(products.id, input.productId), exists(activeStore),
        ));
        if (write.affectedRows !== 1) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Your store must be active to edit this product." });
        }
        await tx.delete(dropiAccountMedia).where(and(
          eq(dropiAccountMedia.ownerId, user.id), eq(dropiAccountMedia.purpose, "private_asset"),
          eq(dropiAccountMedia.sourceKey, key),
        ));
        if (photo) await tx.insert(dropiAccountMedia).values(photo);
        return { photoUrl: photo ? marketplaceProductPhotoPath(photo.mediaUid, photo.sha256) : null };
      });
    }),

  // Submit product for review (with auto-moderation)
  submitForReview: protectedProcedure
    .input(z.object({
      productId: z.number(),
      viewerId: z.number().int().positive().optional(),
      expectedStatus: z.enum(MARKETPLACE_REVIEWABLE_PRODUCT_STATUSES).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      const user = ctx.user;
      if (!user) throw new TRPCError({ code: "UNAUTHORIZED" });
      if (input.viewerId !== undefined && user.id !== input.viewerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This product submission belongs to another account." });
      }
      const { result, productName, storeName } = await db.transaction(async (tx) => {
        await requireActiveCatalogueMerchant(tx, user.id, "Submitting a product for review requires an active C1 merchant account.");

        // Match Store Setup's store-before-product lock order during a zone change.
        const [store] = await tx.select().from(stores).where(eq(stores.ownerId, user.id)).limit(1).for("share");
        if (!store) throw new Error("Store not found");

        // Use the committed draft for the moderation checks.
        const [product] = await tx.select().from(products)
          .where(and(eq(products.id, input.productId), eq(products.storeId, store.id)))
          .for("update");
        if (!product) throw new Error("Product not found");
        if (store.status !== "active") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Your store must be active to submit products." });
        }
        if (store.type !== "internal") {
          throw new TRPCError({ code: "FORBIDDEN", message: INTERNAL_CATALOGUE_REQUIRED });
        }
        if (!isMarketplaceReviewableProductStatus(product.status)) {
          throw new TRPCError({ code: "CONFLICT", message: "Only draft or rejected products can be submitted for review." });
        }

        if (input.expectedStatus && product.status !== input.expectedStatus) {
          throw new TRPCError({ code: "CONFLICT", message: "The product status changed. Refresh before trying again." });
        }

        if (!store.zone.trim() || !product.zone.trim() || !sameMarketplaceZone(store.zone, product.zone)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "The store and product need the same recorded operating zone before submission.",
          });
        }

        assertReadableProductName(product.name);

        // === AUTO-MODERATION ENGINE ===
        // Count previous rejections for this store
        const [rejCount] = await tx.select({ count: sql<number>`count(*)` })
          .from(products)
          .where(and(eq(products.storeId, store.id), eq(products.status, "rejected")));

        const productData: ProductForModeration = {
          name: product.name,
          description: product.description,
          price: parseFloat(product.price as any),
          currency: product.currency,
          category: product.category,
          weight: parseFloat(product.weight as any),
          dimensions: product.dimensions as any,
          images: product.images as string[] | null,
          isFragile: product.isFragile,
          requiresSpecialPackaging: product.requiresSpecialPackaging,
          stock: product.stock,
        };

        const storeContext: StoreContext = {
          trustScore: store.trustScore,
          totalOrders: store.totalOrders,
          previousRejections: Math.max(rejCount?.count ?? 0, product.status === "rejected" ? 1 : 0),
        };

        const moderationResult = moderateProduct(productData, storeContext);
        const moderationNote = formatViolationsForNote(moderationResult);

        const actions = { review: "pending_review", approve: "approved", reject: "rejected" } as const;
        const action = actions[moderationResult.autoAction];
        const autoModerated = action !== "pending_review";
        const result = {
          success: action !== "rejected",
          autoModerated,
          action,
          reason: moderationResult.reason,
          violations: action === "approved" ? [] : moderationResult.violations,
        };

        // An unsuccessful retry should leave the last recorded rejection available to the merchant.
        if (input.expectedStatus === "rejected" && action === "rejected") {
          return { result, productName: product.name, storeName: store.name };
        }

        const activeStore = tx.select({ id: stores.id }).from(stores).where(and(
          eq(stores.id, store.id), eq(stores.ownerId, user.id), eq(stores.status, "active"),
          eq(stores.type, "internal"),
        ));
        const [write] = await tx.update(products).set({
          status: action,
          moderationRevision: nextModerationRevision,
          isActive: action === "approved",
          moderationNote: moderationResult.violations.length > 0 || autoModerated ? moderationNote : null,
          ...(autoModerated ? { moderatedBy: null, moderatedAt: new Date() } : {}),
        }).where(and(
          eq(products.id, product.id),
          eq(products.storeId, store.id),
          eq(products.status, product.status),
          exists(activeStore),
        ));
        if (write.affectedRows !== 1) {
          throw new TRPCError({ code: "CONFLICT", message: "The product or store status changed. Refresh before submitting again." });
        }

        if (action === "pending_review") {
          try {
            await tx.insert(auditLogs).values({
              ...buildAuditAttribution("C1", ctx.session),
              userId: user.id,
              userRole: user.dropiRole ?? user.role,
              action: "marketplace.product.submitted_for_review",
              resourceType: "product",
              resourceId: String(product.id),
              details: { storeId: store.id, previousStatus: product.status, newStatus: action },
              severity: "info",
              isAIAction: user.isAIAgent,
            });
          } catch (cause) {
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: "The submission could not be recorded. Refresh the product before trying again.",
              cause,
            });
          }
        }

        return { result, productName: product.name, storeName: store.name };
      });

      if (result.action === "pending_review") {
        try {
          await notifyOwner({
            title: "Product Pending Review",
            content: `"${productName}" from store "${storeName}" needs review. ${result.violations.length} warning(s) detected.`,
          });
        } catch { /* Notification failure does not undo the saved moderation status. */ }
      }

      return result;
    }),

  // Delete product (soft — set to draft and inactive)
  remove: protectedProcedure
    .input(z.object({ productId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      const user = ctx.user!;
      return db.transaction(async (tx) => {
        await requireActiveCatalogueMerchant(tx, user.id, "Withdrawing a product requires an active C1 merchant account.");

        const ownedStore = tx.select({ id: stores.id }).from(stores).where(and(
          eq(stores.id, products.storeId), eq(stores.ownerId, user.id),
        ));
        const [product] = await tx.select({
          id: products.id, storeId: products.storeId, status: products.status, isActive: products.isActive,
        }).from(products).where(and(
          eq(products.id, input.productId), exists(ownedStore),
        )).for("update");
        if (!product) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Product not found in your store." });
        }
        if (product.status === "suspended") {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This product is already unavailable because its listing is suspended.",
          });
        }
        if (product.status === "draft" && !product.isActive) return { success: true };

        await tx.update(products).set({
          status: "draft",
          isActive: false,
          moderationRevision: nextModerationRevision,
        }).where(eq(products.id, product.id));

        try {
          await tx.insert(auditLogs).values({
            ...buildAuditAttribution("C1", ctx.session),
            userId: user.id,
            userRole: user.dropiRole ?? user.role,
            action: "marketplace.product.deleted",
            resourceType: "product",
            resourceId: String(product.id),
            details: {
              storeId: product.storeId, previousStatus: product.status, newStatus: "draft", reason: "merchant_requested",
            },
            severity: "warning",
            isAIAction: user.isAIAgent,
          });
        } catch (cause) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "The product could not be deactivated. Refresh the product before trying again.",
            cause,
          });
        }
        return { success: true };
      });
    }),

  // Get products for my store
  myProducts: protectedProcedure
    .input(z.object({
      viewerId: z.number().int().positive().optional(),
      status: z.enum(["draft", "pending_review", "approved", "rejected", "suspended"]).optional(),
      search: z.string().optional(),
      limit: z.number().min(1).max(100).default(20),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ ctx, input }) => {
      const user = ctx.user;
      if (!user) throw new TRPCError({ code: "UNAUTHORIZED" });
      if (input.viewerId !== undefined && user.id !== input.viewerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This product list belongs to another account." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable." });

      return db.transaction(async (tx) => {
        const storeId = await readActiveOwnerStoreId(tx, user.id);
        if (storeId === null) return { products: [], total: 0 };

        const where = and(
          eq(products.storeId, storeId),
          input.status ? eq(products.status, input.status) : undefined,
          input.search ? productNameIncludes(input.search) : undefined,
        );
        const results = await tx.select().from(products).where(where)
          .orderBy(desc(products.updatedAt), desc(products.id)).limit(input.limit).offset(input.offset);
        const [countResult] = await tx.select({ count: sql<number>`count(*)` }).from(products).where(where);
        return { products: results, total: Number(countResult?.count ?? 0) };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  // Get single owned product by ID (merchant private view)
  getOwnedById: protectedProcedure
    .input(z.object({ id: z.number(), viewerId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable." });
      const user = ctx.user!;
      if (input.viewerId !== undefined && user.id !== input.viewerId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This product view belongs to another account." });
      }
      return db.transaction(async (tx) => {
        const storeId = await readActiveOwnerStoreId(tx, user.id);
        if (storeId === null) return null;
        const [product] = await tx.select().from(products)
          .where(and(eq(products.id, input.id), eq(products.storeId, storeId))).limit(1);
        if (!product) return null;

        const badges = await tx.select().from(deliveryBadges).where(eq(deliveryBadges.productId, product.id));
        const reviews = await tx.select().from(productReviews).where(productReviewScope(product))
          .orderBy(...recentProductReviewOrder).limit(10);
        return { ...product, deliveryBadges: badges, reviews };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  // Get single product by ID (public marketplace view — approved, active, stocked and zone-scoped)
  getById: publicProcedure
    .input(z.object({ id: z.number(), zone: z.string().min(1).max(100) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Product availability could not be checked." });
      const zone = normalizeMarketplaceZone(input.zone);

      return db.transaction(async (tx) => {
        const [product] = await tx.select(publicProductListing).from(products)
          .innerJoin(stores, eq(products.storeId, stores.id))
          .where(and(
            eq(products.id, input.id),
            publicProductAvailability(zone),
          )).limit(1);
        if (!product) return null;

        const badges = await tx.select().from(deliveryBadges).where(eq(deliveryBadges.productId, input.id))
          .orderBy(asc(deliveryBadges.calculatedAt), asc(deliveryBadges.id));
        const reviews = await tx.select(publicProductReview).from(productReviews).where(productReviewScope(product))
          .orderBy(...recentProductReviewOrder).limit(10);
        const catalogueModes = Array.isArray(product.deliveryModes) ? product.deliveryModes : [];
        const modesForRecordedParcel = calculateDeliveryModes(Number(product.weight), product.dimensions);
        const latestBadgeByMode = new Map<DeliveryBadge["mode"], DeliveryBadge>();
        for (const badge of badges) latestBadgeByMode.set(badge.mode, badge);
        return {
          ...product,
          category: normalizeMarketplaceCategory(product.category),
          deliveryBadges: Array.from(latestBadgeByMode.values(), (badge) => ({
            ...badge,
            isEligible: badge.isEligible && catalogueModes.includes(badge.mode) && modesForRecordedParcel.includes(badge.mode),
          })),
          reviews,
        };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  // List active products (public marketplace)
  listActive: publicProcedure
    .input(z.object({
      storeId: z.number().optional(),
      zone: z.string().min(1).max(100),
      category: z.string().optional(),
      search: z.string().optional(),
      minPrice: z.number().optional(),
      maxPrice: z.number().optional(),
      deliveryMode: z.enum(["drone", "terrestrial", "multimodal"]).optional(),
      limit: z.number().min(1).max(50).default(20),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Marketplace products could not be loaded." });

      const zone = normalizeMarketplaceZone(input.zone);
      const category = input.category ? getMarketplaceCategoryPolicy(input.category) : undefined;
      if (category === null) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Category is not eligible for the controlled DROPi Marketplace." });
      }
      const conditions = [publicProductAvailability(zone, category)];
      if (input.storeId) conditions.push(eq(products.storeId, input.storeId));
      if (input.search) conditions.push(productNameIncludes(input.search));
      if (input.minPrice !== undefined) conditions.push(gte(products.price, input.minPrice.toFixed(2)));
      if (input.maxPrice !== undefined) conditions.push(lte(products.price, input.maxPrice.toFixed(2)));
      if (input.deliveryMode) {
        conditions.push(sql`JSON_TYPE(${products.deliveryModes}) = 'ARRAY'`);
        conditions.push(sql`JSON_OVERLAPS(${products.deliveryModes}, ${JSON.stringify([input.deliveryMode])})`);
        if (input.deliveryMode !== "terrestrial") {
          conditions.push(lte(products.weight, String(MARKETPLACE_DRONE_PARCEL_LIMITS.weightGrams)));
          conditions.push(sql`JSON_SCHEMA_VALID(${droneCatalogueDimensions}, ${products.dimensions})`);
        }
      }

      const where = and(...conditions);
      return db.transaction(async (tx) => {
        const listings = await tx.select(publicProductListing).from(products)
          .innerJoin(stores, eq(products.storeId, stores.id))
          .where(where)
          .orderBy(desc(products.orderCount), desc(products.id))
          .limit(input.limit)
          .offset(input.offset);
        const [countResult] = await tx.select({ count: sql<number>`count(*)` }).from(products)
          .innerJoin(stores, eq(products.storeId, stores.id))
          .where(where);

        return {
          products: listings.map((product) => {
            const parcelModes = calculateDeliveryModes(Number(product.weight), product.dimensions);
            const deliveryModes = Array.isArray(product.deliveryModes)
              ? product.deliveryModes.filter(mode => parcelModes.includes(mode))
              : null;
            return { ...product, category: normalizeMarketplaceCategory(product.category), deliveryModes };
          }),
          total: countResult?.count || 0,
        };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  // Admin: Moderate product (approve/reject)
  moderate: adminProcedure
    .input(z.object({
      viewerId: z.number().int().positive().optional(),
      productId: z.number(),
      action: z.enum(["approve", "reject"]),
      expectedStatus: z.literal("pending_review").optional(),
      expectedRevision: z.number().int().min(0).max(4_294_967_295).optional(),
      note: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (input.viewerId !== undefined && input.viewerId !== ctx.user?.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "The moderation decision belongs to the current session." });
      }
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      return db.transaction(async (tx) => {
        const [moderator] = await tx.select(marketplaceAdministratorIdentity).from(users)
          .where(eq(users.id, ctx.user!.id)).for("share");
        assertCurrentMarketplaceAdministrator(moderator, "Product moderation");

        let approvalStoreId: number | undefined;
        let approvalStore: typeof stores.$inferSelect | undefined;
        if (input.action === "approve") {
          const [target] = await tx.select({ storeId: stores.id, ownerId: stores.ownerId }).from(products)
            .innerJoin(stores, eq(products.storeId, stores.id))
            .where(eq(products.id, input.productId)).limit(1);
          if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Product no longer available. Refresh the review queue." });

          // Match the catalogue write lock order: merchant, store, then product.
          await requireActiveCatalogueMerchant(tx, target.ownerId,
            "The store owner needs an active Channel 1 merchant account before this product can be approved.");
          approvalStoreId = target.storeId;
          [approvalStore] = await tx.select().from(stores).where(and(
            eq(stores.id, approvalStoreId), eq(stores.ownerId, target.ownerId),
          )).for("update");
          if (!approvalStore) {
            throw new TRPCError({ code: "CONFLICT", message: "The store changed. Refresh the review queue before approving this product." });
          }
        }

        const [product] = await tx.select().from(products).where(and(
          eq(products.id, input.productId),
          approvalStoreId === undefined ? undefined : eq(products.storeId, approvalStoreId),
        )).for("update");
        if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product no longer available. Refresh the review queue." });
        const requiresPendingReview = input.action === "approve" ||
          input.expectedStatus !== undefined || input.expectedRevision !== undefined;
        if (requiresPendingReview && product.status !== "pending_review") {
          throw new TRPCError({ code: "CONFLICT", message: "This product is no longer pending review." });
        }
        if (input.expectedRevision !== undefined && product.moderationRevision !== input.expectedRevision) {
          throw new TRPCError({ code: "CONFLICT", message: "This listing changed. Refresh and review it again." });
        }

        const moderationNote = input.action === "reject" ? input.note?.trim() : input.note;
        if (input.action === "reject" && !moderationNote) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a reason before rejecting this product." });
        }

        if (input.action === "approve") {
          const store = approvalStore;
          if (!store || store.status !== "active") {
            throw new TRPCError({ code: "CONFLICT", message: "The store is no longer active. Refresh the review queue before approving this product." });
          }
          if (store.type !== "internal") {
            throw new TRPCError({ code: "BAD_REQUEST", message: INTERNAL_CATALOGUE_REQUIRED });
          }
          if (!store.zone.trim() || !product.zone.trim()) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "The store and product both need a recorded operating zone before approval.",
            });
          }
          if (!sameMarketplaceZone(product.zone, store.zone)) {
            throw new TRPCError({ code: "CONFLICT", message: "The product no longer matches the store's zone. Refresh the review queue." });
          }
          assertReadableProductName(product.name);
          const [rejCount] = await tx.select({ count: sql<number>`count(*)` }).from(products)
            .where(and(eq(products.storeId, store.id), eq(products.status, "rejected")));
          const policyCheck = moderateProduct({
            name: product.name,
            description: product.description,
            price: parseFloat(product.price as any),
            currency: product.currency,
            category: product.category,
            weight: parseFloat(product.weight as any),
            dimensions: product.dimensions as any,
            images: product.images as string[] | null,
            isFragile: product.isFragile,
            requiresSpecialPackaging: product.requiresSpecialPackaging,
            stock: product.stock,
          }, { trustScore: store.trustScore, totalOrders: store.totalOrders, previousRejections: rejCount?.count || 0 });
          if (policyCheck.violations.some((violation) => violation.severity === "critical")) {
            throw new Error(formatViolationsForNote(policyCheck));
          }
          const missingImage = policyCheck.violations.find((violation) => violation.rule === "NO_IMAGES");
          if (missingImage) {
            throw new TRPCError({ code: "BAD_REQUEST", message: missingImage.message });
          }
        }

        const newStatus = input.action === "approve" ? "approved" : "rejected";

        await tx.update(products).set({
          status: newStatus,
          moderationRevision: nextModerationRevision,
          isActive: input.action === "approve",
          moderationNote: moderationNote || null,
          moderatedBy: moderator.id,
          moderatedAt: new Date(),
        }).where(eq(products.id, input.productId));

        try {
          await tx.insert(auditLogs).values({
            ...buildAuditAttribution("ADMIN", ctx.session),
            userId: moderator.id,
            userRole: moderator.dropiRole ?? moderator.role,
            action: "marketplace.product.moderation_decision",
            resourceType: "product",
            resourceId: String(product.id),
            details: { previousStatus: product.status, newStatus },
            severity: input.action === "reject" ? "warning" : "info",
            isAIAction: moderator.isAIAgent,
          });
        } catch (cause) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "The decision could not be recorded. Refresh the queue before trying again.",
            cause,
          });
        }

        return { success: true };
      });
    }),

  // Keep the pending-review default for existing clients and dashboard counts.
  pendingReview: adminProcedure
    .input(z.object({
      viewerId: z.number().int().positive().optional(),
      status: z.enum(["pending_review", "approved", "rejected"]).default("pending_review"),
      limit: z.number().int().min(1).max(100).default(50),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ ctx, input }) => {
      if (input.viewerId !== undefined && input.viewerId !== ctx.user?.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "The moderation queue belongs to the current session." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Product moderation queue unavailable." });

      const status = eq(products.status, input.status);
      const reviewed = input.status !== "pending_review";
      return db.transaction(async (tx) => {
        const [moderator] = await tx.select(marketplaceAdministratorIdentity).from(users)
          .where(eq(users.id, ctx.user!.id)).limit(1);
        assertCurrentMarketplaceAdministrator(moderator, "Product moderation");

        const results = await tx.select().from(products).where(status)
          .orderBy(
            reviewed ? desc(products.moderatedAt) : products.createdAt,
            reviewed ? desc(products.id) : products.id,
          ).limit(input.limit).offset(input.offset);
        const [countResult] = await tx.select({ count: sql<number>`count(*)` }).from(products).where(status);
        return { products: results, total: Number(countResult?.count ?? 0) };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),
});

// ===== REVIEWS ROUTER =====
export const reviewRouter = router({
  // Submit a review (only after confirmed delivery)
  submit: protectedProcedure
    .input(z.object({
      productId: z.number(),
      orderId: z.number(),
      overallRating: z.number().int().min(1).max(5),
      qualityRating: z.number().int().min(1).max(5),
      comment: z.string().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database unavailable");

      const user = ctx.user as any;

      // One verified review per order, enforced for the authenticated customer.
      const existing = await db.select().from(productReviews)
        .where(and(eq(productReviews.orderId, input.orderId), eq(productReviews.userId, user.id)))
        .limit(1);
      if (existing.length > 0) throw new Error("You already reviewed this order");

      const [[product], [order]] = await Promise.all([
        db.select().from(products).where(eq(products.id, input.productId)).limit(1),
        db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1),
      ]);
      if (!product) throw new Error("Product not found");
      if (!order) throw new Error("Order not found");

      const [store] = await db.select().from(stores).where(eq(stores.id, product.storeId)).limit(1);
      if (!store) throw new Error("Product store not found");

      assertVerifiedMarketplaceReview({
        actor: { id: user.id, dropiRole: user.dropiRole, isActive: user.isActive },
        order: {
          id: order.id,
          customerId: order.customerId,
          merchantId: order.merchantId,
          status: order.status,
          items: order.items,
        },
        product: { id: product.id, storeOwnerId: store.ownerId },
      });

      await db.insert(productReviews).values({
        productId: input.productId,
        storeId: product.storeId,
        orderId: input.orderId,
        userId: user.id,
        overallRating: input.overallRating,
        qualityRating: input.qualityRating,
        comment: input.comment || null,
        isVerifiedPurchase: true,
      });

      const [reviewCount] = await db.select({ count: sql<number>`COUNT(*)` })
        .from(productReviews)
        .where(eq(productReviews.storeId, product.storeId));
      await db.update(stores).set({ totalReviews: reviewCount?.count || 0 }).where(eq(stores.id, product.storeId));

      // Reuse the canonical weighted Trust Score engine; never replace it with a simple rating average.
      const trust = await updateStoreTrustScore(product.storeId);

      return { success: true, trustScore: trust.score, badge: trust.badge };
    }),

  // Get public reviews only while the product is discoverable in the requested zone.
  getForProduct: publicProcedure
    .input(z.object({
      productId: z.number(),
      zone: z.string().trim().min(1).max(100).optional(),
      limit: z.number().min(1).max(50).default(10),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ ctx, input }) => {
      const requestedZone = input.zone ?? ctx.user?.zone?.trim();
      if (!requestedZone) return { reviews: [], total: 0 };

      const db = await getDb();
      if (!db) return { reviews: [], total: 0 };
      const zone = normalizeMarketplaceZone(requestedZone);

      return db.transaction(async (tx) => {
        const [product] = await tx.select({ id: products.id, storeId: products.storeId }).from(products)
          .innerJoin(stores, eq(products.storeId, stores.id))
          .where(and(eq(products.id, input.productId), publicProductAvailability(zone))).limit(1);
        if (!product) return { reviews: [], total: 0 };

        const where = productReviewScope(product);
        const reviews = await tx.select(publicProductReview).from(productReviews).where(where)
          .orderBy(...recentProductReviewOrder)
          .limit(input.limit).offset(input.offset);
        const [countResult] = await tx.select({ count: sql<number>`count(*)` }).from(productReviews).where(where);
        return { reviews, total: Number(countResult?.count ?? 0) };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),

  // Get reviews and rating totals for the signed-in store owner.
  myStoreReviews: protectedProcedure
    .input(z.object({
      viewerId: z.number().int().positive().optional(),
      limit: z.number().int().min(1).max(50).default(20),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ ctx, input }) => {
      const user = ctx.user;
      if (!user || (input.viewerId !== undefined && input.viewerId !== user.id)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Store reviews belong to the signed-in account." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Store reviews could not be loaded." });

      return db.transaction(async (tx) => {
        const storeId = await readActiveOwnerStoreId(tx, user.id);
        if (storeId === null) {
          return { reviews: [], total: 0, summary: { averageRating: null, ratedTotal: 0, ratingCounts: [] } };
        }
        const where = eq(productReviews.storeId, storeId);
        const reviews = await tx.select().from(productReviews).where(where)
          .orderBy(...recentProductReviewOrder)
          .limit(input.limit).offset(input.offset);
        const groups = await tx.select({
          rating: productReviews.overallRating, count: sql<number>`count(*)`,
        }).from(productReviews).where(where).groupBy(productReviews.overallRating);
        const counts = groups.map(({ rating, count }) => ({ rating, count: Number(count) }));
        const total = counts.reduce((sum, group) => sum + group.count, 0);
        const ratingCounts = counts.filter(({ rating }) => rating >= 1 && rating <= 5);
        const ratedTotal = ratingCounts.reduce((sum, group) => sum + group.count, 0);
        const ratingSum = ratingCounts.reduce((sum, group) => sum + group.rating * group.count, 0);
        const averageRating = ratedTotal ? ratingSum / ratedTotal : null;
        return { reviews, total, summary: { averageRating, ratedTotal, ratingCounts } };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    }),
});
