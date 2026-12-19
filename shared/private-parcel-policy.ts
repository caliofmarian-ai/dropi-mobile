export const PRIVATE_PARCEL_MAX_WEIGHT_GRAMS = 50_000;
export const PRIVATE_PARCEL_ADDRESS_MAX_LENGTH = 1000;
export const PRIVATE_PARCEL_DESCRIPTION_MAX_LENGTH = 2000;

export function isPrivateParcelWeightGrams(weight: number): boolean {
  return Number.isSafeInteger(weight) && weight >= 1 && weight <= PRIVATE_PARCEL_MAX_WEIGHT_GRAMS;
}

export function parsePrivateParcelWeightGrams(input: string): number | undefined {
  const digits = input.trim();
  if (!/^\d+$/.test(digits)) return undefined;

  const weight = Number(digits);
  return isPrivateParcelWeightGrams(weight) ? weight : undefined;
}

export type PrivateParcelLocation = { latitude: number; longitude: number };

export function normalizePrivateParcelLocation({ latitude, longitude }: PrivateParcelLocation): PrivateParcelLocation | undefined {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  return { latitude: Number(latitude.toFixed(5)), longitude: Number(longitude.toFixed(5)) };
}
