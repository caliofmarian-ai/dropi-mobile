import { TRPCError } from "@trpc/server";
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { p2pCommunityListings } from "../drizzle/p2p-schema";
import { MARKETPLACE_CATEGORY_POLICIES } from "../shared/marketplace-policy";
import type { TrpcContext } from "./_core/context";
import { COMMUNITY_OFFER_CURRENCIES } from "../lib/community-offer-pricing";
import { parseFixedPrice, readFiatCurrency } from "../shared/fiat-currency";
import { isPrivateParcelWeightGrams, normalizePrivateParcelLocation, PRIVATE_PARCEL_MAX_WEIGHT_GRAMS } from "../shared/private-parcel-policy";

export const privateParcelLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}).transform((location) => normalizePrivateParcelLocation(location)!);

export const P2P_MAX_ACTIVE_COMMUNITY_LISTINGS = 3 as const;

// Match the governed category IDs and labels also accepted by moderation.
// Binary comparison prevents an accent-insensitive collation from admitting other values.
export const communityOfferCategoryEligible = inArray(
  sql`cast(lower(trim(${p2pCommunityListings.category})) as binary)`,
  MARKETPLACE_CATEGORY_POLICIES.flatMap(({ id, label }) => [id, label.toLowerCase()]),
).mapWith(Number);

export type P2pOfferType = "donation" | "free_transfer" | "fixed_price";

export function hasValidCommunityOfferPrice(offer: {
  offerType: P2pOfferType;
  fixedPrice: string | null;
  currency: string;
}): boolean {
  return offer.offerType !== "fixed_price"
    || (parseFixedPrice(offer.fixedPrice ?? "") !== undefined && readFiatCurrency(offer.currency) !== null);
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

// The expiresAt column is a MySQL TIMESTAMP without fractional precision.
const MAX_COMMUNITY_OFFER_EXPIRY = new Date("2038-01-19T03:14:07Z");

export function normalizeP2pCommunityOffer(input: {
  offerType: P2pOfferType;
  fixedPrice?: number | null;
  currency?: string;
  expiresAt: Date;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  if (!(input.expiresAt instanceof Date) || Number.isNaN(input.expiresAt.getTime()) || input.expiresAt <= now) {
    throw new Error("Community offers must have a future expiry time.");
  }
  if (input.expiresAt > MAX_COMMUNITY_OFFER_EXPIRY) {
    throw new Error("Choose an expiry no later than 19 January 2038, 03:14:07 UTC.");
  }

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
    expiresAt: input.expiresAt,
  };
}

export function assertP2pActiveListingLimit(activeCount: number) {
  if (!Number.isSafeInteger(activeCount) || activeCount < 0) throw new Error("Invalid active listing count.");
  if (activeCount >= P2P_MAX_ACTIVE_COMMUNITY_LISTINGS) {
    throw new Error(`P2P users may have at most ${P2P_MAX_ACTIVE_COMMUNITY_LISTINGS} active community offers.`);
  }
}

export function assertPrivateParcel(input: {
  pickupAddress: string;
  deliveryAddress: string;
  packageDescription: string;
  weightGrams: number;
}) {
  if (!input.pickupAddress.trim() || !input.deliveryAddress.trim()) throw new Error("Pickup and delivery addresses are required.");
  if (!input.packageDescription.trim()) throw new Error("Package description is required.");
  if (!isPrivateParcelWeightGrams(input.weightGrams)) {
    throw new Error(`Package weight must be between 1 and ${PRIVATE_PARCEL_MAX_WEIGHT_GRAMS} grams.`);
  }
}


export function hasPersonalParcelSession({ user, session }: TrpcContext): boolean {
  return !!user && !user.isAIAgent && !!session && session.userId === user.id
    && session.isPhantom === false && session.phantomAdminId === null;
}
