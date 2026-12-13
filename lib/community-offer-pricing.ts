import { parseFixedPrice } from "../shared/fiat-currency";
export { FIAT_CURRENCIES as COMMUNITY_OFFER_CURRENCIES, parseFixedPrice as parseCommunityOfferPrice } from "../shared/fiat-currency";
export type { FiatCurrency as CommunityOfferCurrency } from "../shared/fiat-currency";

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

  const price = parseFixedPrice(amount);
  return price === undefined ? undefined : formatCommunityOfferPrice(price, code, locale);
}
