import type { PrivateParcelLocation } from "./private-parcel-policy";

export const SAVED_ADDRESS_LIMIT = 12;
export const SAVED_ADDRESS_LABEL_MAX_LENGTH = 48;
export const SAVED_ADDRESS_MAX_LENGTH = 1000;

export type SavedAddressSnapshot = {
  label: string;
  address: string;
  location: PrivateParcelLocation | null;
};
