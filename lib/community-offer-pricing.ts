export const COMMUNITY_OFFER_CURRENCIES = [
  { code: "PHP", name: "Philippine peso" },
  { code: "EUR", name: "Euro" },
  { code: "USD", name: "US dollar" },
  { code: "RON", name: "Romanian leu" },
] as const;

export type CommunityOfferCurrency = (typeof COMMUNITY_OFFER_CURRENCIES)[number]["code"];

export function parseCommunityOfferPrice(input: string): number | undefined {
  const value = input.trim();
  if (!/^(?:\d{1,8}(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(value)) return undefined;

  const amount = Number(value.replace(",", "."));
  // The existing fixedPrice column stores DECIMAL(10, 2).
  return amount > 0 && amount < 100_000_000 ? amount : undefined;
}

export function formatCommunityOfferPrice(amount: number, currency: string, locale?: string): string {
  const formattedAmount = amount.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  });
  return `${currency} ${formattedAmount}`;
}

export function formatStoredCommunityOfferPrice(
  amount: string | null,
  currency: string | null,
  locale?: string,
): string | undefined {
  const code = currency?.trim().toUpperCase();
  if (!code || !/^[A-Z]{3}$/.test(code) || !amount || !/^\d{1,8}(?:\.\d{1,2})?$/.test(amount)) return undefined;

  const price = parseCommunityOfferPrice(amount);
  return price === undefined ? undefined : formatCommunityOfferPrice(price, code, locale);
}
