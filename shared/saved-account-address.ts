import type { PrivateParcelLocation } from "./private-parcel-policy";

export const SAVED_ADDRESS_LIMIT = 12;
export const SAVED_ADDRESS_LABEL_MAX_LENGTH = 48;
export const SAVED_ADDRESS_MAX_LENGTH = 1000;

export type SavedAddressSnapshot = {
  label: string;
  address: string;
  location: PrivateParcelLocation | null;
};

export function savedAddressStreetEdit(previousAddress: string, address: string) {
  // The server trims the street before saving. Keep the point choice for the same street.
  return previousAddress.trim() === address.trim()
    ? { address }
    : { address, location: null, capturedLocation: null };
}

export function sameSavedAddressSnapshot(current: SavedAddressSnapshot | undefined, expected: SavedAddressSnapshot): boolean {
  return !!current && current.label === expected.label && current.address === expected.address &&
    current.location?.latitude === expected.location?.latitude &&
    current.location?.longitude === expected.location?.longitude;
}
