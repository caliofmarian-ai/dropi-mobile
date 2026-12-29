import { inArray, sql } from "drizzle-orm";
import type { AnyMySqlColumn } from "drizzle-orm/mysql-core";
import { MARKETPLACE_CATEGORY_POLICIES, type MarketplaceCategoryPolicy } from "../shared/marketplace-policy";

const categoryWhitespace = "[\t-\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+";

export function matchesMarketplaceCategories(
  column: AnyMySqlColumn,
  categories: readonly MarketplaceCategoryPolicy[] = MARKETPLACE_CATEGORY_POLICIES,
) {
  // Match the JavaScript policy for ASCII IDs and labels. U+212A is the only
  // non-ASCII character JavaScript lowercases to an ASCII letter.
  const trimmedCategory = sql<string>`convert(replace(regexp_replace(${column},
    ${`^${categoryWhitespace}|${categoryWhitespace}$`}, ''), 'K', 'K') using utf8mb4)`;
  const key = sql<string>`case
    when char_length(${trimmedCategory}) = octet_length(${trimmedCategory})
    then cast(lower(${trimmedCategory}) as binary)
  end`;
  return inArray(key, categories.flatMap(({ id, label }) => [id, label.toLowerCase()]));
}
