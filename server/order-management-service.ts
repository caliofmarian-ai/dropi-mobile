import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, getTableColumns, gte, inArray, isNull, or, sql } from "drizzle-orm";
import {
  auditLogs,
  orders,
  pilotProfiles,
  products,
  stores,
  users,
  verifications,
} from "../drizzle/schema";
import { createInAppNotification } from "./create-notification";
import { buildAuditAttribution, type AuditSessionLike } from "./audit-policy";
import { getDb } from "./db";
import { hasVisibleMarketplaceText } from "./marketplace-visible-text";
import { lockActiveCatalogueMerchant } from "./marketplace-merchant";
import {
  assertOrderTransitionAuthorized,
  resolveOrderActorKind,
  type OrderActor,
  type OrderStatus,
} from "./order-state-machine";
import { notifyOrderTransition } from "./order-transition-notifications";
import { hasCurrentOperationalPilotVerification } from "./user-verification-policy";
import { sendPreferenceAwarePush } from "./preference-aware-push";
import { isStorableFixedPrice, readFiatCurrency } from "../shared/fiat-currency";
import {
  evaluateMarketplaceListingVisibility,
  getMarketplaceDeliveryAddressError,
  isStorableMarketplaceWeight,
  normalizeMarketplaceZone,
  sameMarketplaceZone,
} from "../shared/marketplace-policy";
import { canActorSeeOwnerQaMission, readOwnerQaMissionMetadata } from "../shared/owner-qa-mission-fixtures";
import type { CompletionProofInput } from "../shared/operational-trace-policy";
import { appendOperationalEventWithDb, createDeliveryProofWithDb, findMatchingCompletionProof } from "./operational-trace-service";

export type MarketplaceOrderLineInput = {
  productId: number;
  quantity: number;
  acceptedPrice?: { minor: number; currency: string };
};

export type MarketplaceOrderActor = OrderActor & {
  channel?: "C1" | "C2" | "C3" | "ADMIN" | null;
  zone?: string | null;
};

// orders.totalAmount stores DECIMAL(10, 2).
const MAX_MARKETPLACE_ORDER_TOTAL_MINOR = 9_999_999_999;

// orders.packageWeight stores kilograms as DECIMAL(5, 2).
const MAX_MARKETPLACE_PACKAGE_WEIGHT_KG = 999.99;

function toNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function transitionSeverity(status: OrderStatus): "info" | "warning" | "critical" {
  if (status === "fallback") return "critical";
  if (status === "cancelled") return "warning";
  return "info";
}

function marketplaceCheckoutOrderUid(customerId: number, attemptId: string): string {
  const hex = createHash("sha256").update(`dropi:marketplace-checkout:v1:${customerId}:${attemptId}`).digest("hex");
  // Use a separate UUID version from the random IDs used by existing clients.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function findMarketplaceCheckoutOrder(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  customerId: number,
  orderUid: string,
) {
  const [order] = await db.select({ id: orders.id, zone: orders.zone }).from(orders)
    .where(and(eq(orders.orderUid, orderUid), eq(orders.customerId, customerId))).limit(1);
  return order ?? null;
}

export async function readMarketplaceCheckoutReceipt(customerId: number, attemptId: string) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Checkout receipt unavailable" });

  return db.transaction(async (tx) => {
    const [customer] = await tx.select({ id: users.id }).from(users).where(and(
      eq(users.id, customerId),
      eq(users.isActive, true),
      eq(users.dropiRole, "customer"),
      eq(users.channel, "C1"),
    )).limit(1);
    if (!customer) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Checkout receipts require an active Marketplace customer account." });
    }

    const order = await findMarketplaceCheckoutOrder(tx, customerId, marketplaceCheckoutOrderUid(customerId, attemptId));
    return order === null ? null : { orderId: order.id };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

function assertMarketplaceCheckoutCustomer(actor: Pick<MarketplaceOrderActor, "dropiRole" | "isActive" | "channel"> | undefined) {
  if (!actor?.isActive) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Inactive accounts cannot place Marketplace orders." });
  }
  if (actor.dropiRole !== "customer") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only customer accounts can place Marketplace orders." });
  }
  if (actor.channel !== "C1") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Marketplace orders require a C1 customer account." });
  }
}

export async function createMarketplaceOrder(input: {
  actor: MarketplaceOrderActor;
  storeId: number;
  items: MarketplaceOrderLineInput[];
  deliveryAddress: string;
  zone: string;
  auditSession?: AuditSessionLike;
  checkoutAttemptId?: string;
}): Promise<{
  orderId: number; orderUid: string; status: "initiated";
  recovery?: { cartMatches: boolean };
}> {
  assertMarketplaceCheckoutCustomer(input.actor);

  const deliveryAddress = input.deliveryAddress.trim();
  const deliveryAddressError = getMarketplaceDeliveryAddressError(deliveryAddress);
  if (deliveryAddressError) {
    throw new TRPCError({ code: "BAD_REQUEST", message: deliveryAddressError });
  }

  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  if (input.items.length === 0) {
    throw new Error("Order items are invalid.");
  }

  const quantityByProduct = new Map<number, number>();
  for (const { productId, quantity } of input.items) {
    if (!Number.isSafeInteger(productId) || productId <= 0 || !Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new Error("Order items are invalid.");
    }
    const total = (quantityByProduct.get(productId) ?? 0) + quantity;
    if (!Number.isSafeInteger(total)) {
      throw new Error("Order items are invalid.");
    }
    quantityByProduct.set(productId, total);
  }
  const normalizedItems = Array.from(quantityByProduct, ([productId, quantity]) => ({ productId, quantity }));
  const productIds = [...quantityByProduct.keys()];
  const requestedZone = normalizeMarketplaceZone(input.zone);
  const attempt = input.checkoutAttemptId;
  const orderUid = attempt ? marketplaceCheckoutOrderUid(input.actor.id, attempt) : randomUUID();
  const fingerprintForZone = (zone: string) => createHash("sha256").update(JSON.stringify([
    attempt, input.storeId, zone, deliveryAddress,
    input.items.map(({ productId, quantity, acceptedPrice }) => [
      productId, quantity, acceptedPrice?.minor ?? null, acceptedPrice?.currency ?? null,
    ]),
  ])).digest("hex");
  const checkoutFingerprint = attempt ? fingerprintForZone(requestedZone) : undefined;
  // Acquire product locks in the same order across overlapping carts.
  const stockUpdates = [...normalizedItems].sort((a, b) => a.productId - b.productId);
  const result = await db.transaction(async (tx) => {
    // Recheck the current customer and serialize retries before the first
    // snapshot read. This also covers clients without a recovery reference.
    const [customer] = await tx.select({
      isActive: users.isActive, dropiRole: users.dropiRole, channel: users.channel,
    }).from(users).where(eq(users.id, input.actor.id)).for("update");
    assertMarketplaceCheckoutCustomer(customer);

    if (checkoutFingerprint) {
      const previousOrder = await findMarketplaceCheckoutOrder(tx, input.actor.id, orderUid);
      if (previousOrder !== null) {
        const [audit] = await tx.select({ fingerprint: sql<string | null>`JSON_UNQUOTE(JSON_EXTRACT(${auditLogs.details}, '$.checkoutFingerprint'))` })
          .from(auditLogs).where(and(eq(auditLogs.userId, input.actor.id), eq(auditLogs.action, "order.created"),
            eq(auditLogs.resourceType, "order"), eq(auditLogs.resourceId, String(previousOrder.id)))).limit(1);

        // A saved fingerprint uses the recorded zone spelling, even when the cart
        // now expresses that same operating zone with different case or spacing.
        const savedZone = previousOrder.zone;
        const cartMatches = audit?.fingerprint === checkoutFingerprint ||
          (savedZone !== null && savedZone.trim() !== "" && sameMarketplaceZone(savedZone, requestedZone) &&
            audit?.fingerprint === fingerprintForZone(savedZone));
        return { orderId: previousOrder.id, recovery: { cartMatches } };
      }
    }

    // Current validation applies to new orders. An existing attempt can still recover its receipt.
    if (!hasVisibleMarketplaceText(deliveryAddress)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Enter the delivery address before placing the order." });
    }

    const availableStore = and(eq(stores.id, input.storeId), eq(stores.status, "active"), eq(stores.type, "internal"));
    const unavailableStore = {
      code: "BAD_REQUEST",
      message: "This store is no longer available for DROPi orders. Choose another store in Marketplace.",
    } as const;

    // Keep the merchant eligible through the order write and lock accounts
    // before stores, as catalogue writes do. Recheck ownership under lock.
    const [target] = await tx.select({ ownerId: stores.ownerId }).from(stores).where(availableStore).limit(1);
    if (!target || !await lockActiveCatalogueMerchant(tx, target.ownerId)) {
      throw new TRPCError(unavailableStore);
    }
    const [store] = await tx.select().from(stores)
      .where(and(availableStore, eq(stores.ownerId, target.ownerId))).limit(1).for("share");
    if (!store) throw new TRPCError(unavailableStore);
    if (!store.zone.trim() || !sameMarketplaceZone(requestedZone, store.zone)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "This store is unavailable in your cart's zone. Browse Marketplace and add products for your zone again.",
      });
    }

    const productRows = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.storeId, store.id),
          eq(products.status, "approved"),
          eq(products.isActive, true),
          inArray(products.id, productIds),
        ),
      )
      .orderBy(asc(products.id))
      .for("update");

    const unavailableItem = {
      code: "BAD_REQUEST",
      message: "An item in your cart is no longer available. Remove unavailable items to continue.",
    } as const;
    if (productRows.length !== productIds.length) {
      throw new TRPCError(unavailableItem);
    }

    const productsById = new Map(productRows.map((product) => [product.id, product]));
    let totalAmountMinor = 0;
    let totalWeightHundredthsOfGram = 0;
    const snapshotItems = normalizedItems.map((line) => {
      const product = productsById.get(line.productId)!;
      if (!product.zone.trim() || !hasVisibleMarketplaceText(product.name)) throw new TRPCError(unavailableItem);
      const visibility = evaluateMarketplaceListingVisibility({
        status: product.status,
        isActive: product.isActive,
        stock: product.stock,
        category: product.category,
        productZone: product.zone,
        storeZone: store.zone,
        requestedZone,
      });
      if (!visibility.purchasable) {
        throw new TRPCError(unavailableItem);
      }
      if (product.stock != null && product.stock < line.quantity) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Reduce the quantity of ${product.name} to ${product.stock} or remove it from your cart.`,
        });
      }

      const unitPrice = Number(product.price);
      const currency = readFiatCurrency(product.currency);
      if (!isStorableFixedPrice(unitPrice) || !currency) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An item in your cart has an invalid price or currency. Remove it to continue.",
        });
      }
      const unitWeightGrams = Number(product.weight);
      if (!isStorableMarketplaceWeight(unitWeightGrams)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An item in your cart has no valid shipping weight. Remove it to continue.",
        });
      }
      const unitWeightHundredthsOfGram = Math.round(unitWeightGrams * 100);
      totalAmountMinor += Math.round(unitPrice * 100) * line.quantity;
      totalWeightHundredthsOfGram += unitWeightHundredthsOfGram * line.quantity;

      return {
        productId: product.id,
        name: product.name,
        quantity: line.quantity,
        unitPrice,
        currency,
        weight: unitWeightHundredthsOfGram / 100_000,
      };
    });

    const sampleByCurrency = new Map(snapshotItems.map(({ currency, name }) => [currency, name] as const));
    if (sampleByCurrency.size > 1) {
      const pricedItems = [...sampleByCurrency]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([currency, name]) => `${currency} (${name.slice(0, 60)})`);
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Current Marketplace prices use ${pricedItems.join(", ")}. Keep items in one currency and order the others separately.`,
      });
    }

    // Installed clients that supply a price must review any change before checkout can write.
    for (const { productId, acceptedPrice } of input.items) {
      if (!acceptedPrice) continue;
      const product = productsById.get(productId)!;
      if (acceptedPrice.minor !== Math.round(toNumber(product.price) * 100) ||
          acceptedPrice.currency !== readFiatCurrency(product.currency)) {
        throw new TRPCError({ code: "CONFLICT", message: "Marketplace prices have changed. Review your cart." });
      }
    }

    if (totalAmountMinor > MAX_MARKETPLACE_ORDER_TOTAL_MINOR) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Your cart total is too high for one order. Reduce the quantities or remove an item.",
      });
    }
    // Each hundredth of a kilogram is 1,000 hundredths of a gram.
    const packageWeightKg = Math.round(totalWeightHundredthsOfGram / 1000) / 100;
    if (packageWeightKg > MAX_MARKETPLACE_PACKAGE_WEIGHT_KG) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Your cart is too heavy for one order. Reduce the quantities or remove an item.",
      });
    }

    // The conditional update prevents concurrent checkouts from selling the same final stock.
    for (const line of stockUpdates) {
      const product = productsById.get(line.productId)!;
      if (product.stock != null) {
        const updateResult = await tx
          .update(products)
          .set({
            stock: sql`${products.stock} - ${line.quantity}`,
            orderCount: sql`${products.orderCount} + 1`,
          })
          .where(and(eq(products.id, product.id), gte(products.stock, line.quantity)));
        const affectedRows = Number((updateResult as any)?.[0]?.affectedRows ?? (updateResult as any)?.affectedRows ?? 0);
        if (affectedRows !== 1) {
          throw new Error(`${product.name} no longer has enough stock.`);
        }
      } else {
        await tx.update(products)
          .set({ orderCount: sql`${products.orderCount} + 1` })
          .where(eq(products.id, product.id));
      }
    }

    const inserted = await tx
      .insert(orders)
      .values({
        orderUid,
        customerId: input.actor.id,
        merchantId: store.ownerId,
        status: "initiated",
        items: snapshotItems,
        totalAmount: (totalAmountMinor / 100).toFixed(2),
        deliveryAddress,
        pickupAddress: store.physicalAddress?.trim() || null,
        zone: requestedZone,
        packageWeight: packageWeightKg > 0 ? packageWeightKg.toFixed(2) : null,
      })
      .$returningId();

    const createdOrderId = inserted[0]?.id;
    if (!createdOrderId) throw new Error("Order could not be created.");

    const attribution = buildAuditAttribution("C1", input.auditSession);
    try {
      await tx.insert(auditLogs).values({
        userId: input.actor.id,
        userRole: input.actor.dropiRole || "customer",
        action: "order.created",
        resourceType: "order",
        resourceId: String(createdOrderId),
        details: {
          orderUid, storeId: store.id, status: "initiated", itemCount: snapshotItems.length,
          ...(checkoutFingerprint ? { checkoutFingerprint } : {}),
        },
        severity: "info",
        retentionClass: "operational",
        channel: attribution.channel,
        isPhantomMode: attribution.isPhantomMode,
        phantomAdminId: attribution.phantomAdminId,
        isAIAction: false,
      });
    } catch (cause) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "The order could not be recorded. Try again.",
        cause,
      });
    }
    return { orderId: createdOrderId, merchantId: store.ownerId };
  });

  const { orderId } = result;
  if (result.recovery) return { orderId, orderUid, status: "initiated", recovery: result.recovery };

  const { merchantId } = result;
  await sendPreferenceAwarePush({
    userId: merchantId,
    preference: "pushOrders",
    message: {
      title: "New Marketplace order",
      body: `${orderUid} is waiting for validation.`,
      data: { type: "order_created", target: "order", orderId, orderUid, status: "initiated" },
      channelId: "orders",
      priority: "high",
    },
  });
  await createInAppNotification({
    userId: merchantId,
    title: "New Marketplace order",
    body: `${orderUid} is waiting for validation.`,
    category: "orders",
    metadata: { orderId, orderUid, status: "initiated" },
  });

  return { orderId, orderUid, status: "initiated" };
}

async function notifyReadyPilots(order: typeof orders.$inferSelect): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  // Mission Radar scopes governed test missions to the recorded tester.
  const ownerQaPilotId = readOwnerQaMissionMetadata(order.items)?.targetPilotId;
  const availableProfiles = await db
    .select({ userId: pilotProfiles.userId })
    .from(pilotProfiles)
    .where(and(
      eq(pilotProfiles.isAvailable, true),
      order.pilotId === null ? undefined : eq(pilotProfiles.userId, order.pilotId),
      ownerQaPilotId === undefined ? undefined : eq(pilotProfiles.userId, ownerQaPilotId),
    ));
  const ids = [...new Set(availableProfiles.map((profile) => profile.userId))];
  if (ids.length === 0) return 0;

  const eligible = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        inArray(users.id, ids),
        eq(users.dropiRole, "delivery_partner"),
        eq(users.isVerified, true),
        eq(users.isActive, true),
        ...(order.zone ? [eq(users.zone, order.zone)] : []),
      ),
    );

  let recipients = 0;
  for (const pilot of eligible) {
    const message = `Order ${order.orderUid} is READY and available for voluntary acceptance.`;
    await sendPreferenceAwarePush({
      userId: pilot.id,
      preference: "pushMissions",
      message: {
        title: "Delivery available",
        body: message,
        data: { type: "order_ready", target: "order", orderId: order.id, orderUid: order.orderUid, status: "ready" },
        channelId: "missions",
        priority: "high",
      },
    });
    await createInAppNotification({
      userId: pilot.id,
      title: "Delivery available",
      body: message,
      category: "missions",
      metadata: { type: "order_ready", target: "order", orderId: order.id, orderUid: order.orderUid, status: "ready" },
    });
    recipients++;
  }
  return recipients;
}

const transitionAccountEligibilityMessage = {
  customer: "Cancelling a Marketplace order requires an active C1 customer account.",
  merchant: "Updating a Marketplace order requires an active C1 merchant account.",
  delivery_partner: "Updating a Marketplace delivery requires an active C1 delivery partner account.",
};

export async function transitionMarketplaceOrder(input: {
  actor: MarketplaceOrderActor;
  orderId: number;
  newStatus: OrderStatus;
  reason?: string;
  completionProof?: CompletionProofInput;
  auditSession?: AuditSessionLike;
}): Promise<{ previousStatus: OrderStatus; status: OrderStatus; pilotId: number | null; readyPilotNotifications: number; proofId: number | null }> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  const { order, previousStatus, pilotId, completionProofId, alreadyApplied } = await db.transaction(async (tx) => {
    const actorKind = resolveOrderActorKind(input.actor);
    const accountRole = actorKind === "merchant" || actorKind === "delivery_partner"
      || (actorKind === "customer" && input.newStatus === "cancelled")
      ? actorKind
      : null;
    if (accountRole) {
      // Match the account-first lock order used by erasure. Check both writes
      // and idempotent retries against the current account.
      const [account] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, input.actor.id),
        eq(users.role, "user"),
        eq(users.dropiRole, accountRole),
        eq(users.channel, "C1"),
        eq(users.isActive, true),
      )).limit(1).for("share");
      if (!account) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: transitionAccountEligibilityMessage[accountRole],
        });
      }
    }

    // Authorize against the current row while other submissions wait for this transition.
    const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).limit(1).for("update");
    if (!order) throw new Error("Order not found.");

    if (actorKind === "delivery_partner") {
      // Check the reviewed evidence after waiting for the order lock. Hold it
      // stable through the transition so a concurrent review cannot change it.
      const evidence = await tx.select({
        status: verifications.status,
        documentType: verifications.documentType,
        expiryDate: verifications.expiryDate,
      }).from(verifications).where(eq(verifications.userId, input.actor.id)).for("share");
      if (!input.actor.isVerified || !hasCurrentOperationalPilotVerification(evidence)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Marketplace delivery updates require current approved courier verification." });
      }
    }

    const previousStatus = order.status as OrderStatus;
    const ownerQaFixture = readOwnerQaMissionMetadata(order.items);
    if (
      ownerQaFixture &&
      input.actor.dropiRole === "delivery_partner" &&
      ownerQaFixture.targetPilotId !== input.actor.id
    ) {
      throw new Error("Owner QA mission is reserved for its governed TEST HUMAN Delivery Partner.");
    }
    const isCustomerCancellation = previousStatus === "cancelled" &&
      actorKind === "customer" && order.customerId === input.actor.id;
    const isMerchantProgress = actorKind === "merchant" && order.merchantId === input.actor.id &&
      (previousStatus === "validated" || previousStatus === "preparing" || previousStatus === "ready");
    const isCourierProgress = actorKind === "delivery_partner" && input.actor.isVerified &&
      order.pilotId === input.actor.id && (previousStatus === "accepted" || previousStatus === "in_execution");
    if (input.actor.isActive && input.newStatus === previousStatus &&
        (isCustomerCancellation || isMerchantProgress || isCourierProgress)) {
      return { order, previousStatus, pilotId: order.pilotId ?? null, completionProofId: null, alreadyApplied: true };
    }
    if (previousStatus === "completed" && input.newStatus === "completed" && input.completionProof &&
        input.actor.isActive && input.actor.isVerified && actorKind === "delivery_partner" &&
        order.pilotId === input.actor.id) {
      const completionProofId = await findMatchingCompletionProof(tx, {
        channel: "C1", targetType: "order", targetId: order.id,
        courierId: input.actor.id, recipientUserId: order.customerId,
      }, input.completionProof);
      if (completionProofId === null) {
        throw new TRPCError({ code: "CONFLICT", message: "This order is already completed. Open the saved proof to review it." });
      }
      return { order, previousStatus, pilotId: order.pilotId, completionProofId, alreadyApplied: true };
    }

    const authorization = assertOrderTransitionAuthorized(
      {
        customerId: order.customerId,
        merchantId: order.merchantId,
        pilotId: order.pilotId ?? null,
        status: previousStatus,
      },
      input.actor,
      input.newStatus,
    );

    if (input.newStatus === "completed" && !input.completionProof) {
      throw new Error("Proof of delivery is required before an order can be completed.");
    }

    const pilotId = authorization.assignPilotId ?? order.pilotId ?? null;
    const update: Partial<typeof orders.$inferInsert> = { status: input.newStatus };
    if (authorization.assignPilotId) update.pilotId = authorization.assignPilotId;
    if (input.newStatus === "cancelled" || input.newStatus === "fallback") {
      update.cancellationReason = input.reason?.trim() || null;
    }

    let completionProofId: number | null = null;
    await tx.update(orders).set(update).where(eq(orders.id, order.id));

    if (input.newStatus === "accepted") {
      await appendOperationalEventWithDb(tx, {
        channel: "C1",
        targetType: "order",
        targetId: order.id,
        actorUserId: input.actor.id,
        actorRole: authorization.actorKind,
        eventType: "assignment",
        custodyToUserId: pilotId,
        details: { orderUid: order.orderUid, previousStatus, newStatus: input.newStatus },
      });
    }
    if (input.newStatus === "in_execution") {
      await appendOperationalEventWithDb(tx, {
        channel: "C1",
        targetType: "order",
        targetId: order.id,
        actorUserId: input.actor.id,
        actorRole: authorization.actorKind,
        eventType: "pickup",
        custodyFromUserId: order.merchantId,
        custodyToUserId: pilotId,
        details: { orderUid: order.orderUid, previousStatus, newStatus: input.newStatus },
      });
    }
    if (input.newStatus === "fallback") {
      await appendOperationalEventWithDb(tx, {
        channel: "C1",
        targetType: "order",
        targetId: order.id,
        actorUserId: input.actor.id,
        actorRole: authorization.actorKind,
        eventType: "fallback",
        details: { orderUid: order.orderUid, previousStatus, reason: input.reason || null },
      });
    }
    if (input.newStatus === "completed" && input.completionProof) {
      const proofResult = await createDeliveryProofWithDb(tx, {
        channel: "C1",
        targetType: "order",
        targetId: order.id,
        recordedByUserId: input.actor.id,
        recordedByRole: authorization.actorKind,
        recipientUserId: order.customerId,
        proof: input.completionProof,
      });
      completionProofId = proofResult.proofId;
      await appendOperationalEventWithDb(tx, {
        channel: "C1",
        targetType: "order",
        targetId: order.id,
        actorUserId: input.actor.id,
        actorRole: authorization.actorKind,
        eventType: "delivery_completed",
        custodyFromUserId: pilotId,
        custodyToUserId: order.customerId,
        latitude: input.completionProof.latitude ?? null,
        longitude: input.completionProof.longitude ?? null,
        details: {
          orderUid: order.orderUid,
          proofId: proofResult.proofId,
          receptionMethod: input.completionProof.receptionMethod,
          previousStatus,
        },
      });
    }

    try {
      await tx.insert(auditLogs).values({
        ...buildAuditAttribution("C1", input.auditSession),
        userId: input.actor.id,
        userRole: authorization.actorKind,
        action: "order.status_transition",
        resourceType: "order",
        resourceId: String(order.id),
        details: {
          orderUid: order.orderUid,
          previousStatus,
          newStatus: input.newStatus,
          reason: input.reason || null,
          pilotId,
          completionProofId,
        },
        severity: transitionSeverity(input.newStatus),
        retentionClass: "operational",
        isAIAction: false,
      });
    } catch (cause) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "The order status could not be recorded. Try again.",
        cause,
      });
    }
    return { order, previousStatus, pilotId, completionProofId, alreadyApplied: false };
  });

  if (alreadyApplied) {
    return { previousStatus, status: previousStatus, pilotId, readyPilotNotifications: 0, proofId: completionProofId };
  }

  let readyPilotNotifications = 0;
  if (input.newStatus === "ready") {
    try {
      readyPilotNotifications = await notifyReadyPilots({ ...order, status: "ready" });
    } catch {
      // The order and its audit are already committed.
      console.warn(`[ORDERS] Could not notify couriers for READY order ${order.id}.`);
    }
  }

  // The availability alert is the READY notice for the eligible assigned courier.
  // Keep the participant status notice when no courier qualified for the availability alert.
  const statusNoticePilotId = readyPilotNotifications > 0 ? null : pilotId;
  await notifyOrderTransition({
    orderId: order.id,
    orderUid: order.orderUid,
    previousStatus,
    newStatus: input.newStatus,
    customerId: order.customerId,
    merchantId: order.merchantId,
    pilotId: statusNoticePilotId,
    actorUserId: input.actor.id,
  });

  const participantIds = [...new Set([order.customerId, order.merchantId, statusNoticePilotId].filter((id): id is number => Boolean(id && id !== input.actor.id)))];
  for (const userId of participantIds) {
    await createInAppNotification({
      userId,
      title: `Order ${input.newStatus.replace(/_/g, " ")}`,
      body: `${order.orderUid}: ${previousStatus.replace(/_/g, " ")} → ${input.newStatus.replace(/_/g, " ")}.`,
      category: userId === pilotId ? "missions" : "orders",
      metadata: { orderId: order.id, orderUid: order.orderUid, previousStatus, status: input.newStatus },
    });
  }

  return { previousStatus, status: input.newStatus, pilotId, readyPilotNotifications, proofId: completionProofId };
}

export async function getMarketplaceOrderTimeline(orderId: number, db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">) {
  return db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.channel, "C1"), eq(auditLogs.resourceType, "order"), eq(auditLogs.resourceId, String(orderId))))
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id));
}

export async function readCurrentMarketplaceCourier(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  courierId: number,
) {
  const [courier] = await db.select({ zone: users.zone }).from(users).where(and(
    eq(users.id, courierId),
    eq(users.role, "user"),
    eq(users.channel, "C1"),
    eq(users.dropiRole, "delivery_partner"),
    eq(users.isActive, true),
    eq(users.isVerified, true),
  )).limit(1);
  if (!courier) throw new TRPCError({ code: "FORBIDDEN", message: "The current account cannot open Marketplace deliveries." });
  return courier;
}

export async function listReadyMarketplaceOrders(actor: MarketplaceOrderActor) {
  if (actor.dropiRole !== "delivery_partner" || !actor.isVerified || !actor.isActive) return [];

  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Marketplace missions unavailable" });

  const rows = await db.transaction(async (tx) => {
    const courier = await readCurrentMarketplaceCourier(tx, actor.id);
    // Match the existing READY → ACCEPTED assignment check before applying the page limit.
    const filters = [
      eq(orders.status, "ready"),
      or(isNull(orders.pilotId), eq(orders.pilotId, actor.id)),
    ];
    if (courier.zone) filters.push(eq(orders.zone, courier.zone));

    return tx.select({ ...getTableColumns(orders), merchantName: users.name })
      .from(orders)
      .leftJoin(users, eq(orders.merchantId, users.id))
      .where(and(...filters))
      .orderBy(desc(orders.createdAt), desc(orders.id)).limit(100);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  return rows.filter((row) => canActorSeeOwnerQaMission(row.items, actor.id));
}
