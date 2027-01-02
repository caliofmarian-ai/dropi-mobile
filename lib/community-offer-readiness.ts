import {
  getMarketplaceCategoryPolicy,
  MARKETPLACE_FOOD_DECLARATION_LIMITS,
  MARKETPLACE_LISTING_DECLARATIONS,
  MARKETPLACE_MAX_IMAGE_BYTES,
  type MarketplaceItemCondition,
  type MarketplaceListingAttestation,
} from "../shared/marketplace-policy";
import { hasVisibleMarketplaceText } from "../shared/marketplace-visible-text";
import { isFutureCommunityOfferExpiry, isSelectableCommunityOfferExpiry } from "./community-offer-expiry";
import type { CommunityOfferCurrency } from "./community-offer-pricing";
import { communityOfferPhotoLabel } from "./p2p-media-url";

type CommunityOfferDraft = {
  title: string;
  description: string;
  zone: string;
  category: string;
  itemCondition: MarketplaceItemCondition | null;
  photoCount: number;
  attestation: MarketplaceListingAttestation;
  expiresAt: Date | null;
  offerType: "donation" | "free_transfer" | "fixed_price";
  price?: number;
  currency?: CommunityOfferCurrency;
  pendingPriceCurrency?: CommunityOfferCurrency;
  ingredients: string;
  allergens: string;
  storageInstructions: string;
  useByDate: string;
};

const foodFields = [
  { field: "ingredients", label: "ingredients" },
  { field: "allergens", label: "allergen information" },
  { field: "storageInstructions", label: "storage instructions" },
] as const;

export function communityOfferPhotoReadIssue(fileBase64: string, position: number): string | null {
  const label = communityOfferPhotoLabel(position);
  if (!fileBase64) return `${label} could not be read. Remove it and attach a replacement.`;

  const padding = fileBase64.endsWith("==") ? 2 : fileBase64.endsWith("=") ? 1 : 0;
  const byteLength = fileBase64.length * 3 / 4 - padding;
  if (byteLength > MARKETPLACE_MAX_IMAGE_BYTES) {
    return `${label} exceeds ${MARKETPLACE_MAX_IMAGE_BYTES / 1024 ** 2} MB. Remove it and attach a smaller photo.`;
  }
  return null;
}

export function communityOfferRequirements(draft: CommunityOfferDraft, now: Date): string[] {
  const requirements: string[] = [];
  const titleLength = draft.title.trim().length;
  if (titleLength < 2 || titleLength > 200) {
    requirements.push("Enter an offer title with 2 to 200 characters.");
  } else if (!hasVisibleMarketplaceText(draft.title)) {
    requirements.push("Enter a readable offer title.");
  }
  if (draft.description.trim().length > 2000) requirements.push("Shorten the description to 2,000 characters.");
  if (!draft.zone.trim()) {
    requirements.push("An operating zone is required.");
  } else if (!hasVisibleMarketplaceText(draft.zone)) {
    requirements.push("Check that your operating zone contains readable text.");
  }
  if (draft.offerType === "fixed_price") {
    if (draft.price === undefined) requirements.push("Enter a valid positive price.");
    if (!draft.currency) requirements.push("Choose a currency for the offer.");
    if (draft.pendingPriceCurrency) requirements.push("Confirm or keep the current currency.");
  }
  const category = getMarketplaceCategoryPolicy(draft.category);
  if (!category) requirements.push("Choose a Marketplace category.");
  if (!draft.itemCondition) requirements.push("Choose the item condition.");
  if (draft.photoCount < 1) requirements.push("Add at least one item photo.");
  if (category?.id === "food-groceries") {
    const limits = MARKETPLACE_FOOD_DECLARATION_LIMITS;
    for (const { field, label } of foodFields) {
      const length = draft[field].trim().length;
      if (length < limits.minRequiredLength || length > limits[field]) {
        requirements.push(`Provide ${label} (${limits.minRequiredLength} to ${limits[field]} characters).`);
      } else if (!hasVisibleMarketplaceText(draft[field])) {
        requirements.push(`Enter readable ${label}.`);
      }
    }
    if (draft.itemCondition === "prepared") {
      const length = draft.useByDate.trim().length;
      if (length === 0 || length > limits.useByDate) {
        requirements.push(`Enter a use-by or consumption date for prepared food (up to ${limits.useByDate} characters).`);
      } else if (!hasVisibleMarketplaceText(draft.useByDate)) {
        requirements.push("Enter a readable use-by or consumption date for prepared food.");
      }
    }
  }
  if (!isFutureCommunityOfferExpiry(draft.expiresAt, now)) {
    requirements.push("Choose a future expiry date.");
  } else if (!isSelectableCommunityOfferExpiry(draft.expiresAt, now)) {
    requirements.push("Choose an earlier expiry date from the calendar.");
  }
  if (MARKETPLACE_LISTING_DECLARATIONS.some(({ key }) => !draft.attestation[key])) {
    requirements.push("Confirm all Marketplace posting declarations.");
  }
  return requirements;
}
