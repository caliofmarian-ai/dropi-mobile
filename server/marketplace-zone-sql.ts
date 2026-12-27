import { sql } from "drizzle-orm";
import type { AnyMySqlColumn } from "drizzle-orm/mysql-core";

// Fold case before comparison so MySQL's default collation cannot erase diacritics.
export function matchesMarketplaceZone(column: AnyMySqlColumn, normalizedZone: string) {
  return sql`cast(lower(trim(${column})) as binary) = cast(lower(${normalizedZone}) as binary)`;
}
