export const FIAT_CURRENCIES = [
  { code: "PHP", name: "Philippine peso" },
  { code: "EUR", name: "Euro" },
  { code: "USD", name: "US dollar" },
  { code: "RON", name: "Romanian leu" },
] as const;

export type FiatCurrency = (typeof FIAT_CURRENCIES)[number]["code"];

/** Device region is a suggestion only. The account receives a value after a selection. */
export function suggestsPhilippinePeso(locale: string): boolean {
  return /^[a-z]{2,3}(?:-[a-z]{4})?-PH(?:-|$)/i.test(locale);
}
