import { hasVisibleMarketplaceText } from "../shared/marketplace-visible-text";
import { normalizePrivateParcelLocation, type PrivateParcelLocation } from "../shared/private-parcel-policy";

export type ParcelAddresses = { pickupAddress: string; deliveryAddress: string };
export type ParcelAddressField = keyof ParcelAddresses;
export const PARCEL_LOCATION_FIELDS = { pickupAddress: "pickupLocation", deliveryAddress: "deliveryLocation" } as const;
type ParcelPoints = { pickupLocation?: PrivateParcelLocation; deliveryLocation?: PrivateParcelLocation };
export type ParcelAddressDraft = ParcelAddresses & ParcelPoints;
type RecordedParcelPoints = { [K in keyof ParcelPoints]: ParcelPoints[K] | null };

function normalizeAddressSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function filterSavedParcelAddresses<T extends { label: string; address: string }>(
  addresses: readonly T[],
  query: string,
) {
  const terms = normalizeAddressSearch(query).trim().split(/\s+/).filter(Boolean);
  return addresses.filter(({ label, address }) => {
    if (!hasVisibleMarketplaceText(address)) return false;
    if (terms.length === 0) return true;
    const text = normalizeAddressSearch(`${label} ${address}`);
    return terms.every((term) => text.includes(term));
  });
}

export function canReuseParcelAddresses(parcel: ParcelAddresses, field?: ParcelAddressField): boolean {
  return field
    ? hasVisibleMarketplaceText(parcel[field])
    : hasVisibleMarketplaceText(parcel.pickupAddress) && hasVisibleMarketplaceText(parcel.deliveryAddress);
}

export function selectRecordedParcelPoints(parcel: ParcelAddresses & RecordedParcelPoints, field?: ParcelAddressField): ParcelPoints | undefined {
  if (!canReuseParcelAddresses(parcel, field)) return undefined;
  if (field) {
    const key = PARCEL_LOCATION_FIELDS[field];
    const recorded = parcel[key];
    const point = recorded && normalizePrivateParcelLocation(recorded);
    return point ? { [key]: point } : undefined;
  }

  const pickupLocation = parcel.pickupLocation && normalizePrivateParcelLocation(parcel.pickupLocation);
  const deliveryLocation = parcel.deliveryLocation && normalizePrivateParcelLocation(parcel.deliveryLocation);
  return pickupLocation && deliveryLocation ? { pickupLocation, deliveryLocation } : undefined;
}

export function parcelPointChange(current?: PrivateParcelLocation, next?: PrivateParcelLocation | null) {
  if (!current) return undefined;
  if (!next) return "remove";
  if (current.latitude !== next.latitude || current.longitude !== next.longitude) return "replace";
  return undefined;
}

export function replacesParcelAddress(current: string, next: string) {
  const entered = current.trim();
  return entered !== "" && entered !== next.trim();
}

export function planParcelAddressReuse(
  draft: ParcelAddressDraft,
  saved: ParcelAddresses,
  field?: ParcelAddressField,
  points?: ParcelPoints,
) {
  const fields: ParcelAddressField[] = field ? [field] : ["pickupAddress", "deliveryAddress"];
  const changes: Partial<ParcelAddressDraft> = {};
  let pointChange: "replace" | "remove" | undefined;
  for (const key of fields) {
    const pointKey = PARCEL_LOCATION_FIELDS[key];
    const currentPoint = draft[pointKey];
    const nextPoint = points?.[pointKey];
    changes[key] = saved[key];
    changes[pointKey] = nextPoint;
    pointChange = parcelPointChange(currentPoint, nextPoint) ?? pointChange;
  }

  const replacesEnteredAddress = fields.some((key) => replacesParcelAddress(draft[key], saved[key]));
  return { changes, replacesEnteredAddress, pointChange };
}
