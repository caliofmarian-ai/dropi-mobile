import type { PrivateParcelLocation } from "./private-parcel-policy";

export const SAVED_ADDRESS_LIMIT = 12;
export const SAVED_ADDRESS_LABEL_MAX_LENGTH = 48;
export const SAVED_ADDRESS_MAX_LENGTH = 1000;

export type SavedAddressSnapshot = {
  label: string;
  address: string;
  location: PrivateParcelLocation | null;
};

export function sameSavedAddressSnapshot(current: SavedAddressSnapshot | undefined, expected: SavedAddressSnapshot): boolean {
  return !!current && current.label === expected.label && current.address === expected.address &&
    current.location?.latitude === expected.location?.latitude &&
    current.location?.longitude === expected.location?.longitude;
}
