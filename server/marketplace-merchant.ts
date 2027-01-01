import { and, eq, sql, type SQLWrapper } from "drizzle-orm";
import { stores, users } from "../drizzle/schema";
import type { getDb } from "./db";

export function activeCatalogueMerchantWhere(userId: number | SQLWrapper) {
  return and(
    eq(users.id, userId),
    eq(users.role, "user"),
    eq(users.dropiRole, "merchant"),
    eq(users.channel, "C1"),
    eq(users.isActive, true),
  );
}

export const catalogueStoreHasActiveMerchant = sql`exists (select 1 from ${users} where ${activeCatalogueMerchantWhere(stores.ownerId)})`;

export async function lockActiveCatalogueMerchant(
  tx: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  userId: number,
  lock: "share" | "update" = "share",
): Promise<boolean> {
  const [account] = await tx.select({ id: users.id }).from(users)
    .where(activeCatalogueMerchantWhere(userId)).limit(1).for(lock);
  return account !== undefined;
}
