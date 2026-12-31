import { and, eq } from "drizzle-orm";
import { users } from "../drizzle/schema";
import type { getDb } from "./db";

export async function lockActiveCatalogueMerchant(
  tx: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  userId: number,
): Promise<boolean> {
  const [account] = await tx.select({ id: users.id }).from(users).where(and(
    eq(users.id, userId),
    eq(users.role, "user"),
    eq(users.dropiRole, "merchant"),
    eq(users.channel, "C1"),
    eq(users.isActive, true),
  )).limit(1).for("share");
  return account !== undefined;
}
