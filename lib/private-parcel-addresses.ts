export type ParcelAddresses = { pickupAddress: string; deliveryAddress: string };
export type ParcelAddressField = keyof ParcelAddresses;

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
