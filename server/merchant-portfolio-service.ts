import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { orders, products, stores, users } from "../drizzle/schema";
import { isStorableFixedPrice } from "../shared/fiat-currency";
import { readMarketplaceOrderCurrency } from "../shared/marketplace-policy";
import { getDb } from "./db";
import { activeCatalogueMerchantWhere } from "./marketplace-merchant";

export type MerchantPortfolioProduct = {
  status: string;
  isActive: boolean;
  stock: number | null;
};

export type MerchantPortfolioOrder = {
  status: string;
  totalAmount: unknown;
  items?: unknown;
};

export function buildMerchantPortfolioSummary(input: {
  products: MerchantPortfolioProduct[];
  orders: MerchantPortfolioOrder[];
}) {
  const productCounts = {
    total: input.products.length,
    live: 0,
    pendingReview: 0,
    drafts: 0,
    rejected: 0,
    suspended: 0,
    outOfStock: 0,
  };

  let needsAttention = 0;
  for (const product of input.products) {
    if (product.status === "approved" && product.isActive) productCounts.live++;
    if (product.status === "pending_review") productCounts.pendingReview++;
    if (product.status === "draft") productCounts.drafts++;
    if (product.status === "rejected") productCounts.rejected++;
    if (product.status === "suspended") productCounts.suspended++;
    const outOfStock = product.stock !== null && product.stock <= 0;
    if (outOfStock) productCounts.outOfStock++;
    if (outOfStock || product.status === "rejected" || product.status === "suspended") needsAttention++;
  }

  const orderCounts = {
    total: input.orders.length,
    new: 0,
    preparing: 0,
    ready: 0,
    accepted: 0,
    inExecution: 0,
    completed: 0,
    cancelled: 0,
    fallback: 0,
  };
  let completedRevenue = 0;
  let unavailableOrders = 0;
  const completedMinorByCurrency = new Map<string, number>();

  for (const order of input.orders) {
    if (order.status === "initiated" || order.status === "validated") orderCounts.new++;
    if (order.status === "preparing") orderCounts.preparing++;
    if (order.status === "ready") orderCounts.ready++;
    if (order.status === "accepted") orderCounts.accepted++;
    if (order.status === "in_execution") orderCounts.inExecution++;
    if (order.status === "completed") {
      orderCounts.completed++;
      const amount = typeof order.totalAmount === "number" ||
        (typeof order.totalAmount === "string" && order.totalAmount.trim())
        ? Number(order.totalAmount) : NaN;
      if (Number.isFinite(amount)) completedRevenue += amount;
      const currency = readMarketplaceOrderCurrency(order.items);
      if (currency && isStorableFixedPrice(amount)) {
        const minor = Math.round(amount * 100);
        completedMinorByCurrency.set(currency, (completedMinorByCurrency.get(currency) ?? 0) + minor);
      } else {
        unavailableOrders++;
      }
    }
    if (order.status === "cancelled") orderCounts.cancelled++;
    if (order.status === "fallback") orderCounts.fallback++;
  }

  const reviewedListings = productCounts.live + productCounts.rejected + productCounts.suspended;
  const approvalRate = reviewedListings > 0
    ? Math.round((productCounts.live / reviewedListings) * 100)
    : null;

  return {
    products: productCounts,
    orders: orderCounts,
    completedRevenue: Math.round(completedRevenue * 100) / 100,
    completedOrderTotals: {
      byCurrency: Array.from(completedMinorByCurrency.keys()).sort().map((currency) => ({
        totalCurrency: currency,
        totalAmount: completedMinorByCurrency.get(currency)! / 100,
      })),
      unavailableOrders,
    },
    listingQuality: {
      approvalRate,
      needsAttention,
    },
  };
}

export async function getMerchantPortfolioSummary(ownerId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Store statistics could not be loaded." });

  const snapshot = await db.transaction(async (tx) => {
    const [merchant] = await tx.select({
      store: {
        id: stores.id,
        name: stores.name,
        zone: stores.zone,
        category: stores.category,
        status: stores.status,
        type: stores.type,
        trustScore: stores.trustScore,
        totalReviews: stores.totalReviews,
      },
    }).from(users)
      .leftJoin(stores, eq(stores.ownerId, users.id))
      .where(activeCatalogueMerchantWhere(ownerId)).limit(1);
    if (!merchant) throw new TRPCError({ code: "FORBIDDEN", message: "Store statistics require an active merchant account." });
    const { store } = merchant;
    if (!store) return null;

    const productRows = await tx.select({ status: products.status, isActive: products.isActive, stock: products.stock })
      .from(products)
      .where(eq(products.storeId, store.id));
    const orderRows = await tx.select({ status: orders.status, totalAmount: orders.totalAmount, items: orders.items })
      .from(orders)
      .where(eq(orders.merchantId, ownerId));
    return { store, productRows, orderRows };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  if (!snapshot) return null;

  const { store, productRows, orderRows } = snapshot;
  return {
    store,
    ...buildMerchantPortfolioSummary({ products: productRows, orders: orderRows }),
  };
}
