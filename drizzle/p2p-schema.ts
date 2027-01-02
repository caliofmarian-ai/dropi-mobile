import { boolean, decimal, index, int, json, longtext, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import type { PrivateParcelLocation } from "../shared/private-parcel-policy";
import type { CommunityFoodDisclosureSnapshot } from "../shared/community-food-acknowledgement";

/**
 * C1 occasional community offers for non-commercial users.
 * This is intentionally separate from merchant stores/products: a P2P user is not a merchant storefront.
 */
export const p2pCommunityListings = mysqlTable("p2pCommunityListings", {
  id: int("id").autoincrement().primaryKey(),
  ownerId: int("ownerId").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description"),
  offerType: mysqlEnum("offerType", ["donation", "free_transfer", "fixed_price"]).notNull(),
  fixedPrice: decimal("fixedPrice", { precision: 10, scale: 2 }),
  currency: varchar("currency", { length: 3 }).default("RON").notNull(),
  zone: varchar("zone", { length: 100 }).notNull(),
  // Nullable only for legacy rows created before the governed listing gate.
  category: varchar("category", { length: 100 }),
  itemCondition: mysqlEnum("itemCondition", ["new", "used", "prepared", "other"]),
  imageUrls: json("imageUrls").$type<string[]>(),
  foodSafety: json("foodSafety").$type<{
    ingredients: string;
    allergens: string;
    storageInstructions: string;
    useByDate?: string | null;
  }>(),
  attestationData: json("attestationData").$type<Record<string, boolean>>(),
  policyVersion: varchar("policyVersion", { length: 80 }),
  attestedAt: timestamp("attestedAt"),
  status: mysqlEnum("status", ["pending_review", "approved", "rejected", "closed"]).default("pending_review").notNull(),
  moderationNote: text("moderationNote"),
  shareRejectionReason: boolean("shareRejectionReason").notNull().default(false),
  moderatedBy: int("moderatedBy"),
  moderatedAt: timestamp("moderatedAt"),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type P2pCommunityListing = typeof p2pCommunityListings.$inferSelect;
export type InsertP2pCommunityListing = typeof p2pCommunityListings.$inferInsert;

/**
 * A buyer's receipt for a specific seller disclosure. It does not reserve an
 * offer, create an order, approve a seller, or certify the safety of food.
 */
export const p2pFoodAcknowledgements = mysqlTable("p2pFoodAcknowledgements", {
  id: int("id").autoincrement().primaryKey(),
  buyerId: int("buyerId").notNull(),
  listingId: int("listingId").notNull().references(() => p2pCommunityListings.id, { onDelete: "cascade" }),
  policyVersion: varchar("policyVersion", { length: 80 }).notNull(),
  disclosureRevision: varchar("disclosureRevision", { length: 64 }).notNull(),
  snapshot: json("snapshot").$type<CommunityFoodDisclosureSnapshot>().notNull(),
  acknowledgedAt: timestamp("acknowledgedAt").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("p2pFoodAcknowledgements_buyer_revision_uidx").on(table.buyerId, table.listingId, table.policyVersion, table.disclosureRevision),
  index("p2pFoodAcknowledgements_listing_idx").on(table.listingId),
]);

export type P2pFoodAcknowledgement = typeof p2pFoodAcknowledgements.$inferSelect;

/**
 * P2P listing media persisted inside the canonical DROPi database for the
 * current pre-production runtime. The opaque media UID is the only identifier
 * exposed to clients; pending/rejected media remains access-controlled by the
 * API route and never becomes public merely because a URL exists.
 */
export const p2pListingMedia = mysqlTable("p2pListingMedia", {
  id: int("id").autoincrement().primaryKey(),
  mediaUid: varchar("mediaUid", { length: 36 }).notNull().unique(),
  listingId: int("listingId").notNull(),
  ownerId: int("ownerId").notNull(),
  contentType: varchar("contentType", { length: 40 }).notNull(),
  byteLength: int("byteLength").notNull(),
  dataBase64: longtext("dataBase64").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type P2pListingMedia = typeof p2pListingMedia.$inferSelect;
export type InsertP2pListingMedia = typeof p2pListingMedia.$inferInsert;

/**
 * Private non-commercial parcel initiation.
 * No public discovery fields are exposed and this table is not a merchant order/store substitute.
 * Operational execution can consume this request through a later governed boundary.
 */
export const p2pParcelRequests = mysqlTable("p2pParcelRequests", {
  id: int("id").autoincrement().primaryKey(),
  requestUid: varchar("requestUid", { length: 36 }).notNull().unique(),
  ownerId: int("ownerId").notNull(),
  pickupAddress: text("pickupAddress").notNull(),
  deliveryAddress: text("deliveryAddress").notNull(),
  pickupLocation: json("pickupLocation").$type<PrivateParcelLocation>(),
  deliveryLocation: json("deliveryLocation").$type<PrivateParcelLocation>(),
  packageDescription: text("packageDescription").notNull(),
  weightGrams: int("weightGrams").notNull(),
  zone: varchar("zone", { length: 100 }).notNull(),
  status: mysqlEnum("status", ["initiated", "cancelled"]).default("initiated").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type P2pParcelRequest = typeof p2pParcelRequests.$inferSelect;
export type InsertP2pParcelRequest = typeof p2pParcelRequests.$inferInsert;
