import { MARKETPLACE_ITEM_CONDITIONS } from "../shared/marketplace-policy";

export function communityOfferConditionLabel(recorded: string | null | undefined): string {
  const condition = MARKETPLACE_ITEM_CONDITIONS.find((value) => value === recorded);
  return condition ? condition[0].toUpperCase() + condition.slice(1) : "Condition unavailable";
}

export function communityOfferExpiryLabel(expiresAt: Date | string): string {
  const expiry = new Date(expiresAt);
  return Number.isFinite(expiry.getTime())
    ? "Offer expires " + expiry.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "Offer expiry unavailable";
}

type CommunityOfferFoodDisclosure = {
  ingredients?: string | null;
  allergens?: string | null;
  storageInstructions?: string | null;
  useByDate?: string | null;
};

export function communityOfferFoodFields(
  declarations: CommunityOfferFoodDisclosure | null | undefined,
  itemCondition: string | null | undefined,
) {
  return [
    { label: "Ingredients", value: declarations?.ingredients, required: true },
    { label: "Allergens", value: declarations?.allergens, required: true },
    { label: "Storage and handling", value: declarations?.storageInstructions, required: true },
    { label: "Use-by or consumption date", value: declarations?.useByDate, required: itemCondition === "prepared" },
  ].map(({ label, value, required }) => ({
    label,
    required,
    value: typeof value === "string" ? value.trim() : "",
  })).filter(({ required, value }) => required || value);
}

export function visibleCommunityOffers<T extends { expiresAt: Date | string }>(
  offers: readonly T[],
  now: number,
): { offers: T[]; nextExpiry: number | null } {
  const currentOffers: T[] = [];
  let nextExpiry: number | null = null;

  for (const offer of offers) {
    const expiry = new Date(offer.expiresAt).getTime();
    if (!Number.isFinite(expiry) || expiry <= now) continue;
    currentOffers.push(offer);
    nextExpiry = nextExpiry === null ? expiry : Math.min(nextExpiry, expiry);
  }

  return { offers: currentOffers, nextExpiry };
}
