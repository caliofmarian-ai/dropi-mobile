export const FIAT_CURRENCIES = [
  { code: "PHP", name: "Philippine peso" },
  { code: "EUR", name: "Euro" },
  { code: "USD", name: "US dollar" },
  { code: "RON", name: "Romanian leu" },
] as const;

export type FiatCurrency = (typeof FIAT_CURRENCIES)[number]["code"];

export function readFiatCurrency(value: string): FiatCurrency | null {
  const normalized = value.trim().toUpperCase();
  return FIAT_CURRENCIES.find(({ code }) => code === normalized)?.code ?? null;
}

/** Both fixed-price listing tables store DECIMAL(10, 2). */
export function isStorableFixedPrice(amount: number): boolean {
  return amount > 0 && amount < 100_000_000 && Number(amount.toFixed(2)) === amount;
}

export function parseFixedPrice(input: string): number | undefined {
  const value = input.trim();
  if (!/^(?:\d{1,8}(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(value)) return undefined;
  const amount = Number(value.replace(",", "."));
  return isStorableFixedPrice(amount) ? amount : undefined;
}

/** Device region is a suggestion only. The account receives a value after a selection. */
export function suggestsPhilippinePeso(locale: string): boolean {
  return /^[a-z]{2,3}(?:-[a-z]{4})?-PH(?:-|$)/i.test(locale);
}
