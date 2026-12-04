/** A DROPi disclosure receipt, separate from seller posting rules and acquisition. */
export const COMMUNITY_FOOD_ACKNOWLEDGEMENT_POLICY_VERSION = "community-food-acknowledgement-v1-2026-12-04" as const;

export const COMMUNITY_FOOD_ACKNOWLEDGEMENT_TEXT = "I have read the seller's ingredients, allergen and storage information and any use-by information shown." as const;

/** Only information shown to the buyer and the seller declaration version are retained. */
export type CommunityFoodDisclosureSnapshot = {
  schemaVersion: 1;
  listingId: number;
  title: string;
  zone: string;
  category: string;
  itemCondition: string;
  offerType: string;
  fixedPrice: string | null;
  currency: string;
  expiresAt: string;
  sellerPolicyVersion: string;
  sellerAttestedAt: string;
  foodSafety: {
    ingredients: string;
    allergens: string;
    storageInstructions: string;
    useByDate: string | null;
  };
};

export type CommunityFoodAcknowledgementReceipt = {
  id: number;
  listingId: number;
  disclosureRevision: string;
  policyVersion: string;
  acknowledgedAt: Date;
};
