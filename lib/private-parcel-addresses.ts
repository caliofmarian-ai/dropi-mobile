export type ParcelAddresses = { pickupAddress: string; deliveryAddress: string };
export type ParcelAddressField = keyof ParcelAddresses;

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
  draft: ParcelAddresses,
  saved: ParcelAddresses,
  field?: ParcelAddressField,
) {
  const fields: ParcelAddressField[] = field ? [field] : ["pickupAddress", "deliveryAddress"];
  const changes: Partial<ParcelAddresses> = {};
  for (const key of fields) changes[key] = saved[key];

  const replacesEnteredAddress = fields.some((key) => {
    const entered = draft[key].trim();
    return entered !== "" && entered !== saved[key].trim();
  });
  return { changes, replacesEnteredAddress };
}
