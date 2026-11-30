export const COMMUNITY_OFFER_CURRENCIES = [
  { code: "PHP", name: "Philippine peso" },
  { code: "EUR", name: "Euro" },
  { code: "USD", name: "US dollar" },
  { code: "RON", name: "Romanian leu" },
] as const;

export type CommunityOfferCurrency = (typeof COMMUNITY_OFFER_CURRENCIES)[number]["code"];

export function parseCommunityOfferPrice(input: string): number | undefined {
  const value = input.trim();
  if (!/^(?:\d+(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(value)) return undefined;

  const amount = Number(value.replace(",", "."));
  // The existing fixedPrice column stores DECIMAL(10, 2).
  return amount > 0 && amount < 100_000_000 ? amount : undefined;
}
