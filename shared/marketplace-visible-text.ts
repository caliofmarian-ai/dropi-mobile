// Use the same Unicode classes in JavaScript and MySQL's ICU regex engine.
// Separators, controls and default-ignorable code points cover whitespace.
export const visibleMarketplaceText = /[^\p{Z}\p{Cc}\p{Default_Ignorable_Code_Point}]/u;

export function hasVisibleMarketplaceText(value: unknown): boolean {
  return typeof value === "string" && visibleMarketplaceText.test(value);
}
