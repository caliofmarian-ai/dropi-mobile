import { sql } from "drizzle-orm";
import type { AnyMySqlColumn } from "drizzle-orm/mysql-core";

// Match the ECMAScript whitespace collapsed by normalizeMarketplaceZone.
const marketplaceZoneWhitespace = "[\t-\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+";

export function normalizedMarketplaceZoneColumn(column: AnyMySqlColumn) {
  return sql<string>`trim(regexp_replace(${column}, ${marketplaceZoneWhitespace}, ' '))`;
}

// Fold case before comparison so MySQL's default collation cannot erase diacritics.
export function matchesMarketplaceZone(column: AnyMySqlColumn, normalizedZone: string) {
  return sql`cast(lower(${normalizedMarketplaceZoneColumn(column)}) as binary) = cast(lower(${normalizedZone}) as binary)`;
}
