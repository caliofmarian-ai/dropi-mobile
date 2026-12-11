import type { PrivateParcelLocation } from "../shared/private-parcel-policy";

export type ParcelAddresses = { pickupAddress: string; deliveryAddress: string };
export type ParcelAddressField = keyof ParcelAddresses;
export const PARCEL_LOCATION_FIELDS = { pickupAddress: "pickupLocation", deliveryAddress: "deliveryLocation" } as const;
export type ParcelAddressDraft = ParcelAddresses & {
  pickupLocation?: PrivateParcelLocation;
  deliveryLocation?: PrivateParcelLocation;
};

function normalizeAddressSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function filterSavedParcelAddresses<T extends { label: string; address: string }>(
  addresses: readonly T[],
  query: string,
) {
  const terms = normalizeAddressSearch(query).trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return addresses;
  return addresses.filter(({ label, address }) => {
    const text = normalizeAddressSearch(`${label} ${address}`);
    return terms.every((term) => text.includes(term));
  });
}

export function planParcelAddressReuse(
  draft: ParcelAddressDraft,
  saved: ParcelAddresses,
  field?: ParcelAddressField,
  location?: PrivateParcelLocation,
) {
  const fields: ParcelAddressField[] = field ? [field] : ["pickupAddress", "deliveryAddress"];
  const changes: Partial<ParcelAddressDraft> = {};
  let pointChange: "replace" | "remove" | undefined;
  for (const key of fields) {
    const pointKey = PARCEL_LOCATION_FIELDS[key];
    const currentPoint = draft[pointKey];
    const nextPoint = key === field ? location : undefined;
    changes[key] = saved[key];
    changes[pointKey] = nextPoint;
    if (currentPoint && (currentPoint.latitude !== nextPoint?.latitude || currentPoint.longitude !== nextPoint?.longitude)) {
      pointChange = nextPoint ? "replace" : "remove";
    }
  }

  const replacesEnteredAddress = fields.some((key) => {
    const entered = draft[key].trim();
    return entered !== "" && entered !== saved[key].trim();
  });
  return { changes, replacesEnteredAddress, pointChange };
}
