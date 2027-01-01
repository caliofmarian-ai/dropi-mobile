import { TRPCError } from "@trpc/server";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { p2pCommunityListings } from "../drizzle/p2p-schema";
import { matchesMarketplaceCategories } from "./marketplace-category-sql";
import type { TrpcContext } from "./_core/context";
import { hasVisibleMarketplaceText, visibleMarketplaceText } from "./marketplace-visible-text";
import { MAX_COMMUNITY_OFFER_EXPIRY_MS } from "../lib/community-offer-expiry";
import { COMMUNITY_OFFER_CURRENCIES } from "../lib/community-offer-pricing";
import { parseFixedPrice, readFiatCurrency } from "../shared/fiat-currency";
import { isPrivateParcelWeightGrams, normalizePrivateParcelLocation, PRIVATE_PARCEL_MAX_WEIGHT_GRAMS } from "../shared/private-parcel-policy";

export const privateParcelLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}).transform((location) => normalizePrivateParcelLocation(location)!);

export const P2P_MAX_ACTIVE_COMMUNITY_LISTINGS = 3 as const;

// The discovery query and public photo route use the same eligibility rule.
export const communityOfferCategoryEligible = matchesMarketplaceCategories(p2pCommunityListings.category).mapWith(Number);
export const communityOfferTitleEligible = sql<number>`REGEXP_LIKE(${p2pCommunityListings.title}, ${visibleMarketplaceText.source}, 'c')`.mapWith(Number);
export const communityOfferZoneEligible = sql<number>`REGEXP_LIKE(${p2pCommunityListings.zone}, ${visibleMarketplaceText.source}, 'c')`.mapWith(Number);

export type P2pOfferType = "donation" | "free_transfer" | "fixed_price";

const noPriceOfferTypes = ["donation", "free_transfer"] as const;
const { offerType, fixedPrice, currency } = p2pCommunityListings;

// DECIMAL(10, 2) already enforces precision. Filter before counting or paging.
export const communityOfferPriceEligible = or(
  and(inArray(offerType, [...noPriceOfferTypes]), isNull(fixedPrice)),
  and(
    eq(offerType, "fixed_price"),
    gt(fixedPrice, "0.00"),
    inArray(sql`cast(upper(trim(${currency})) as binary)`, COMMUNITY_OFFER_CURRENCIES.map(({ code }) => code)),
  ),
);

export function hasValidCommunityOfferPrice(offer: {
  offerType: P2pOfferType;
  fixedPrice: string | null;
  currency: string;
}): boolean {
  return offer.offerType === "fixed_price"
    ? parseFixedPrice(offer.fixedPrice ?? "") !== undefined && readFiatCurrency(offer.currency) !== null
    : noPriceOfferTypes.some((type) => type === offer.offerType) && offer.fixedPrice === null;
}

export function assertP2pActor(actor: {
  dropiRole?: string | null;
  channel?: string | null;
  isActive?: boolean | null;
}) {
  if (!actor.isActive) throw new TRPCError({ code: "FORBIDDEN", message: "Inactive accounts cannot use P2P." });
  if (actor.channel !== "C1") throw new TRPCError({ code: "FORBIDDEN", message: "P2P is available only in Channel 1." });
  if (actor.dropiRole !== "customer") {
    throw new TRPCError({ code: "FORBIDDEN", message: "P2P is a non-commercial customer capability, not a merchant storefront." });
  }
}

export function normalizeP2pCommunityOffer(input: {
  offerType: P2pOfferType;
  fixedPrice?: number | null;
  currency?: string;
  expiresAt: Date;
}) {
  if (!(input.expiresAt instanceof Date) || Number.isNaN(input.expiresAt.getTime())) {
    throw new Error("Community offers must have a valid expiry time.");
  }
  if (input.expiresAt.getTime() > MAX_COMMUNITY_OFFER_EXPIRY_MS) {
    throw new Error("Choose an expiry no later than 19 January 2038, 03:14:07 UTC.");
  }

  // Match the second precision of the stored deadline before comparing it with the database clock.
  const expiresAt = new Date(Math.floor(input.expiresAt.getTime() / 1000) * 1000);
  const currency = input.currency ? input.currency.trim().toUpperCase() : undefined;
  let fixedPrice: string | null = null;
  if (input.offerType === "fixed_price") {
    const amount = input.fixedPrice;
    if (amount == null || !Number.isFinite(amount) || amount <= 0) {
      throw new Error("Occasional fixed-price offers require a positive fixed price.");
    }
    if (!currency) {
      throw new Error("Select a currency for this fixed-price offer. Update DROPi if the currency selector is unavailable.");
    }
    if (!COMMUNITY_OFFER_CURRENCIES.some(({ code }) => code === currency)) {
      throw new Error("Select a supported currency for this fixed-price offer: PHP, EUR, USD or RON.");
    }
    fixedPrice = amount.toFixed(2);
    if (amount >= 100_000_000 || Number(fixedPrice) !== amount) {
      throw new Error("Fixed prices must fit eight whole digits and two decimal places.");
    }
  } else if (input.fixedPrice != null) {
    throw new Error("Donation and free-transfer offers cannot carry a sale price.");
  }

  if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Currency must use a 3-letter code.");
  }

  return {
    fixedPrice,
    // The existing non-null column still needs a value for offers without a price.
    currency: currency ?? "RON",
    expiresAt,
  };
}

export function assertP2pActiveListingLimit(activeCount: number) {
  if (!Number.isSafeInteger(activeCount) || activeCount < 0) throw new Error("Invalid active listing count.");
  if (activeCount >= P2P_MAX_ACTIVE_COMMUNITY_LISTINGS) {
    throw new Error(`P2P users may have at most ${P2P_MAX_ACTIVE_COMMUNITY_LISTINGS} active community offers.`);
  }
}

export function hasRecordedCommunityOfferAttestation(attestedAt: Date | null, asOf: Date): attestedAt is Date {
  return attestedAt !== null && attestedAt.getTime() <= asOf.getTime();
}

export function communityFoodTextProblem(
  declaration: NonNullable<typeof p2pCommunityListings.$inferSelect["foodSafety"]>,
  itemCondition: string | null,
): string | null {
  if (!hasVisibleMarketplaceText(declaration.ingredients)) return "Enter the food ingredients.";
  if (!hasVisibleMarketplaceText(declaration.allergens)) return "Enter the food allergen information.";
  if (!hasVisibleMarketplaceText(declaration.storageInstructions)) return "Enter the food storage instructions.";
  if (!hasVisibleMarketplaceText(declaration.useByDate)) {
    if (itemCondition === "prepared") return "Prepared food listings require a use-by or consumption date.";
    if (declaration.useByDate?.trim()) return "Enter a readable use-by or consumption date, or leave it empty.";
  }
  return null;
}

export function assertPrivateParcel(input: {
  pickupAddress: string;
  deliveryAddress: string;
  packageDescription: string;
  weightGrams: number;
}) {
  if (!hasVisibleMarketplaceText(input.pickupAddress)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a pickup address." });
  }
  if (!hasVisibleMarketplaceText(input.deliveryAddress)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a delivery address." });
  }
  if (!hasVisibleMarketplaceText(input.packageDescription)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a package description." });
  }
  if (!isPrivateParcelWeightGrams(input.weightGrams)) {
    throw new Error(`Package weight must be between 1 and ${PRIVATE_PARCEL_MAX_WEIGHT_GRAMS} grams.`);
  }
}


export function hasPersonalParcelSession({ user, session }: TrpcContext): boolean {
  return !!user && !user.isAIAgent && !!session && session.userId === user.id
    && session.isPhantom === false && session.phantomAdminId === null;
}
