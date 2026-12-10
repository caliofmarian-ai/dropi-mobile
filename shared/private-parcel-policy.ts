export const PRIVATE_PARCEL_MAX_WEIGHT_GRAMS = 50_000;

export function isPrivateParcelWeightGrams(weight: number): boolean {
  return Number.isSafeInteger(weight) && weight >= 1 && weight <= PRIVATE_PARCEL_MAX_WEIGHT_GRAMS;
}

export function parsePrivateParcelWeightGrams(input: string): number | undefined {
  const digits = input.trim();
  if (!/^\d+$/.test(digits)) return undefined;

  const weight = Number(digits);
  return isPrivateParcelWeightGrams(weight) ? weight : undefined;
}
