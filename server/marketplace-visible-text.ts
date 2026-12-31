// Keep formatting inside real text while rejecting strings with no visible content.
export function hasVisibleMarketplaceText(value: unknown): boolean {
  return typeof value === "string" && /[^\s\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(value);
}
