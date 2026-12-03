export const PRIVATE_PARCEL_MAX_WEIGHT_GRAMS = 50_000;

export function isPrivateParcelWeightGrams(weight: number): boolean {
  return Number.isSafeInteger(weight) && weight >= 1 && weight <= PRIVATE_PARCEL_MAX_WEIGHT_GRAMS;
}
