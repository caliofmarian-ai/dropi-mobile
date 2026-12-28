export const MARKETPLACE_CATEGORY_POLICIES = [
  { id: "food-groceries", label: "Food & Groceries", minPrice: 1, maxPrice: 5000 },
  { id: "electronics", label: "Electronics", minPrice: 5, maxPrice: 50000 },
  { id: "clothing-fashion", label: "Clothing & Fashion", minPrice: 5, maxPrice: 20000 },
  { id: "health-beauty", label: "Health & Beauty", minPrice: 2, maxPrice: 10000 },
  { id: "home-garden", label: "Home & Garden", minPrice: 5, maxPrice: 100000 },
  { id: "sports-outdoors", label: "Sports & Outdoors", minPrice: 5, maxPrice: 50000 },
  { id: "books-stationery", label: "Books & Stationery", minPrice: 1, maxPrice: 5000 },
  { id: "toys-games", label: "Toys & Games", minPrice: 3, maxPrice: 10000 },
  { id: "automotive", label: "Automotive", minPrice: 10, maxPrice: 200000 },
  { id: "pet-supplies", label: "Pet Supplies", minPrice: 2, maxPrice: 10000 },
  { id: "other", label: "Other", minPrice: 1, maxPrice: 50000 },
] as const;

// Catalogue package screen only. The order and its operational assignment are evaluated separately.
export const MARKETPLACE_DRONE_PARCEL_LIMITS = { weightGrams: 2000, sideCm: 30 } as const;

// products.stock is a signed MySQL INT.
const MAX_PRODUCT_STOCK = 2_147_483_647;
export const MARKETPLACE_PRODUCT_STOCK_ERROR = "Enter a whole stock quantity from 0 to 2,147,483,647 units.";

export function isStorableMarketplaceProductStock(stock: number): boolean {
  return Number.isInteger(stock) && stock >= 0 && stock <= MAX_PRODUCT_STOCK;
}

/** Undefined omits stock, while null marks supplied text that cannot be saved. */
export function parseMarketplaceProductStock(input: string): number | undefined | null {
  const text = input.trim();
  if (!text) return undefined;
  if (!/^\d+$/.test(text)) return null;

  const stock = Number(text);
  return isStorableMarketplaceProductStock(stock) ? stock : null;
}

export function getMarketplaceDeliveryAddressError(address: string): string | null {
  const length = address.trim().length;
  if (length < 3) return "Enter the delivery address before placing the order.";
  if (length > 1000) return "Shorten the delivery address to 1,000 characters or fewer.";
  return null;
}

export function isStorableMarketplaceWeight(weightGrams: number): boolean {
  if (!Number.isFinite(weightGrams)) return false;
  const storedWeight = Number(weightGrams.toFixed(2));
  return storedWeight > 0 && storedWeight <= 999999.99;
}

export function parseMarketplaceParcelInputs(fields: { weight: string; l: string; w: string; h: string }) {
  const parseMeasurement = (text: string) => {
    const value = text.trim();
    return /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value) ? Number(value.replace(",", ".")) : NaN;
  };
  const weight = parseMeasurement(fields.weight);
  const storedWeight = isStorableMarketplaceWeight(weight) ? Number(weight.toFixed(2)) : NaN;
  const hasDimensions = [fields.l, fields.w, fields.h].some((value) => value.trim() !== "");
  const sides = { l: parseMeasurement(fields.l), w: parseMeasurement(fields.w), h: parseMeasurement(fields.h) };
  const dimensions = Object.values(sides).every((side) => Number.isFinite(side) && side > 0) ? sides : null;

  return { weight, storedWeight, dimensions, invalidDimensions: hasDimensions && dimensions === null };
}

export function getMarketplaceDroneParcelFit(weightGrams: number, dimensions: unknown) {
  if (!Number.isFinite(weightGrams) || weightGrams <= 0 || !dimensions || typeof dimensions !== "object") {
    return "unavailable";
  }
  const { l, w, h } = dimensions as Record<string, unknown>;
  if (typeof l !== "number" || typeof w !== "number" || typeof h !== "number") return "unavailable";
  const sides = [l, w, h];
  if (sides.some((side) => !Number.isFinite(side) || side <= 0)) return "unavailable";
  return weightGrams <= MARKETPLACE_DRONE_PARCEL_LIMITS.weightGrams
    && sides.every((side) => side <= MARKETPLACE_DRONE_PARCEL_LIMITS.sideCm)
    ? "within_limits"
    : "outside_limits";
}

export type MarketplaceCategoryPolicy = (typeof MARKETPLACE_CATEGORY_POLICIES)[number];
export type MarketplaceCategory = MarketplaceCategoryPolicy["label"];

export function readMarketplaceOrderCurrency(items: unknown): string | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  let currency: string | null = null;
  for (const item of items) {
    const code = item?.currency;
    if (typeof code !== "string" || !/^[A-Z]{3}$/.test(code) || (currency && currency !== code)) {
      return null;
    }
    currency = code;
  }
  return currency;
}

const categoryByNormalizedKey = new Map<string, MarketplaceCategoryPolicy>();
for (const policy of MARKETPLACE_CATEGORY_POLICIES) {
  categoryByNormalizedKey.set(policy.id.toLowerCase(), policy);
  categoryByNormalizedKey.set(policy.label.toLowerCase(), policy);
}

export function getMarketplaceCategoryPolicy(value: string): MarketplaceCategoryPolicy | null {
  return categoryByNormalizedKey.get(value.trim().toLowerCase()) ?? null;
}

export function normalizeMarketplaceCategory(value: string): MarketplaceCategory {
  const policy = getMarketplaceCategoryPolicy(value);
  if (!policy) {
    throw new Error("Category is not eligible for the controlled DROPi Marketplace.");
  }
  return policy.label;
}

export function normalizeMarketplaceZone(value: string): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) throw new Error("Marketplace zone is required.");
  if (normalized.length > 100) throw new Error("Marketplace zone exceeds 100 characters.");
  return normalized;
}

export function marketplaceZoneKey(value: string): string {
  return normalizeMarketplaceZone(value).toLocaleLowerCase("en-US");
}

export function sameMarketplaceZone(left: string, right: string): boolean {
  return marketplaceZoneKey(left) === marketplaceZoneKey(right);
}

export const MARKETPLACE_REVIEWABLE_PRODUCT_STATUSES = ["draft", "rejected"] as const;
export type MarketplaceReviewableProductStatus = (typeof MARKETPLACE_REVIEWABLE_PRODUCT_STATUSES)[number];

export function isMarketplaceReviewableProductStatus(status: string): status is MarketplaceReviewableProductStatus {
  return status === "draft" || status === "rejected";
}

export type ListingVisibilityInput = {
  status: string;
  isActive: boolean;
  stock: number | null;
  category: string;
  productZone: string;
  storeZone: string;
  requestedZone: string;
};

export type ListingVisibilityResult = {
  visible: boolean;
  purchasable: boolean;
  reasons: string[];
};

export function evaluateMarketplaceListingVisibility(input: ListingVisibilityInput): ListingVisibilityResult {
  const reasons: string[] = [];
  if (input.status !== "approved") reasons.push("NOT_APPROVED");
  if (!input.isActive) reasons.push("NOT_ACTIVE");
  if (input.stock !== null && input.stock <= 0) reasons.push("OUT_OF_STOCK");
  if (!getMarketplaceCategoryPolicy(input.category)) reasons.push("CATEGORY_NOT_ELIGIBLE");
  if (!sameMarketplaceZone(input.productZone, input.storeZone)) reasons.push("STORE_PRODUCT_ZONE_MISMATCH");
  if (!sameMarketplaceZone(input.productZone, input.requestedZone)) reasons.push("OUTSIDE_REQUESTED_ZONE");

  return {
    visible: reasons.length === 0,
    purchasable: reasons.length === 0,
    reasons,
  };
}

/**
 * One versioned Marketplace listing declaration is shared by every listing surface.
 * It records the poster's declaration; it is not a substitute for moderation or legal review.
 */
export const MARKETPLACE_LISTING_POLICY_VERSION = "marketplace-listing-v1-2026-09-05" as const;
export const MARKETPLACE_MAX_LISTING_IMAGES = 3 as const;
export const COMMUNITY_OFFER_MODERATION_NOTE_MAX_LENGTH = 1000;
export const MARKETPLACE_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MARKETPLACE_ITEM_CONDITIONS = ["new", "used", "prepared", "other"] as const;
export type MarketplaceItemCondition = (typeof MARKETPLACE_ITEM_CONDITIONS)[number];

export const MARKETPLACE_FOOD_DECLARATION_LIMITS = {
  minRequiredLength: 2,
  ingredients: 3000,
  allergens: 2000,
  storageInstructions: 2000,
  useByDate: 40,
} as const;

function isValidRequiredFoodText(value: unknown, maxLength: number): boolean {
  if (typeof value !== "string") return false;
  const length = value.trim().length;
  return length >= MARKETPLACE_FOOD_DECLARATION_LIMITS.minRequiredLength && length <= maxLength;
}

export type MarketplaceListingAttestation = {
  rulesAccepted: boolean;
  truthfulListing: boolean;
  authorizedToOffer: boolean;
  notProhibitedRestricted: boolean;
  moderationAcknowledged: boolean;
};

export const MARKETPLACE_LISTING_DECLARATIONS = [
  { key: "rulesAccepted", label: "Posting rules accepted", error: "Marketplace posting rules must be accepted." },
  { key: "truthfulListing", label: "Listing information is truthful", error: "The poster must confirm that listing information is truthful." },
  { key: "authorizedToOffer", label: "Authorized to offer the item", error: "The poster must confirm authorization to offer the item." },
  { key: "notProhibitedRestricted", label: "Item is not prohibited or restricted", error: "The poster must confirm the item is not prohibited or restricted by Marketplace rules." },
  { key: "moderationAcknowledged", label: "Moderation and removal acknowledged", error: "Marketplace moderation and removal authority must be acknowledged." },
] as const satisfies readonly { key: keyof MarketplaceListingAttestation; label: string; error: string }[];

export function assertMarketplaceListingAttestation(attestation: MarketplaceListingAttestation): void {
  for (const { key, error } of MARKETPLACE_LISTING_DECLARATIONS) {
    if (attestation[key] !== true) throw new Error(error);
  }
}

export function isFoodMarketplaceCategory(category: string): boolean {
  return normalizeMarketplaceCategory(category) === "Food & Groceries";
}

export function communityOfferApprovalBlock(listing: {
  category: string | null;
  itemCondition: string | null;
  policyVersion: string | null;
  attestedAt: Date | string | null;
  attestationData: Partial<MarketplaceListingAttestation> | null;
  imageUrls: unknown;
  foodSafety: unknown;
  expiresAt: Date | string;
}, now: Date = new Date()): string | null {
  if (!listing.category || !listing.itemCondition || !listing.policyVersion || !listing.attestedAt) {
    return "Listing is missing governed submission metadata and cannot be approved.";
  }
  if (MARKETPLACE_LISTING_DECLARATIONS.some(({ key }) => listing.attestationData?.[key] !== true)) {
    return "Complete seller declarations are required before approval.";
  }
  if (!Array.isArray(listing.imageUrls) || listing.imageUrls.length < 1) {
    return "Listing must include at least one item image before approval.";
  }
  if (listing.imageUrls.length > MARKETPLACE_MAX_LISTING_IMAGES) {
    return `An offer can have at most ${MARKETPLACE_MAX_LISTING_IMAGES} item photos. Ask the seller to submit the offer again within this limit.`;
  }
  const categoryPolicy = getMarketplaceCategoryPolicy(listing.category);
  if (!categoryPolicy) return "Category is not eligible for the controlled DROPi Marketplace.";
  if (categoryPolicy.id === "food-groceries") {
    const declarations = typeof listing.foodSafety === "object" ? listing.foodSafety as Record<string, unknown> | null : null;
    const limits = MARKETPLACE_FOOD_DECLARATION_LIMITS;
    if (!declarations || !isValidRequiredFoodText(declarations.ingredients, limits.ingredients)
      || !isValidRequiredFoodText(declarations.allergens, limits.allergens)
      || !isValidRequiredFoodText(declarations.storageInstructions, limits.storageInstructions)) {
      return "Food listings require complete ingredients, allergen and storage information before approval.";
    }
    const useByDate = declarations.useByDate;
    if (useByDate != null && (typeof useByDate !== "string" || useByDate.trim().length > limits.useByDate)) {
      return "The use-by or consumption date is invalid.";
    }
    if (listing.itemCondition === "prepared" && (typeof useByDate !== "string" || !useByDate.trim())) {
      return "Prepared food listings require a use-by or consumption date before approval.";
    }
  }
  const expiry = new Date(listing.expiresAt).getTime();
  if (!Number.isFinite(expiry)) return "Listing expiry is unavailable.";
  if (expiry <= now.getTime()) return "Expired community offers cannot be approved";
  return null;
}
