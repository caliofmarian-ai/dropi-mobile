import { and, desc, eq, getTableColumns, inArray, lt, not, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { b2bDeliveries, deliveries, orders, stores, users } from "../drizzle/schema";
import { deliveryProofAttestations, deliveryProofs } from "../drizzle/operational-trace-schema";
import { getDb } from "./db";
import { protectedProcedure, rbacProcedure, router } from "./_core/trpc";
import {
  createMarketplaceOrder,
  getMarketplaceOrderTimeline,
  listReadyMarketplaceOrders,
  readCurrentMarketplaceCourier,
  readMarketplaceCheckoutReceipt,
  transitionMarketplaceOrder,
} from "./order-management-service";
import { B2B_IN_PROGRESS_STATUSES, isB2bDeliveryInProgress } from "../shared/b2b-delivery-status";
import { RECEPTION_METHODS } from "../shared/operational-trace-policy";
import {
  loadLatestMarketplaceDeliveries,
  marketplaceDeliveryAssignmentColumns,
  readCourierTransport,
  readMarketplaceOrderTransport,
  readMarketplaceTransportAssignment,
} from "./marketplace-courier-transport";
import { attestDeliveryProofWithDb, getOperationalTrace } from "./operational-trace-service";
import { hasVisibleMarketplaceText } from "./marketplace-visible-text";
import { hasPersonalParcelSession } from "./p2p-policy";
import { readMarketplaceOrderCurrency } from "../shared/marketplace-policy";
import { isStorableFixedPrice } from "../shared/fiat-currency";

const ORDER_STATUS_VALUES = [
  "initiated",
  "validated",
  "preparing",
  "ready",
  "accepted",
  "in_execution",
  "completed",
  "cancelled",
  "fallback",
] as const;

const COMPLETION_PROOF_SCHEMA = z.object({
  receptionMethod: z.enum(RECEPTION_METHODS),
  artifactUrl: z.string().trim().max(1000).optional(),
  artifactHash: z.string().trim().min(8).max(128).optional(),
  notes: z.string().trim().max(1000).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

type MobileVehicleType = "drone" | "auto" | "van" | "ebike" | null;

function readB2bMissionTransport(recordedDeliveryMode: (typeof b2bDeliveries.$inferSelect)["deliveryMode"]) {
  return {
    recordedDeliveryMode,
    deliveryMode: recordedDeliveryMode === "drone" ? ("drone" as const) : null,
    // The B2B delivery row stores a pilot and a mode, but no concrete vehicle assignment.
    vehicleType: null as MobileVehicleType,
  };
}

async function requireCurrentTrackingParticipant(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  viewer: Pick<typeof users.$inferSelect, "id" | "dropiRole">,
) {
  const [account] = await db.select({ id: users.id }).from(users).where(and(
    eq(users.id, viewer.id),
    eq(users.isActive, true),
    eq(users.isAIAgent, false),
    eq(users.channel, "C1"),
    eq(users.dropiRole, viewer.dropiRole),
  )).limit(1);
  if (!account) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The current account cannot read delivery stops." });
  }
}

function isB2bMissionAdmin(viewer: Pick<typeof users.$inferSelect, "role" | "dropiRole">) {
  return viewer.role === "admin" || viewer.dropiRole === "system_administrator";
}

async function readB2bMissionViewer(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  viewerId: number,
) {
  const [viewer] = await db.select({ role: users.role, dropiRole: users.dropiRole }).from(users)
    .where(and(eq(users.id, viewerId), eq(users.isActive, true))).limit(1);
  if (!viewer || (!isB2bMissionAdmin(viewer) && viewer.dropiRole !== "delivery_partner")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The current account cannot open B2B missions." });
  }
  return viewer;
}

function readRecordedText(value: string | null): string | null {
  return value !== null && hasVisibleMarketplaceText(value) ? value.trim() : null;
}

function b2bStoreLabel(storeId: number, storeName: string | null) {
  return readRecordedText(storeName) ?? `Store #${storeId}`;
}

function toB2bPilotMission(row: typeof b2bDeliveries.$inferSelect & { storeName: string | null }) {
  const status = row.status === "pending"
    ? "available"
    : isB2bDeliveryInProgress(row.status) ? "in_progress" : "accepted";

  return {
    id: row.id,
    orderId: row.id,
    pickupZone: readRecordedText(row.pickupAddress) ?? "",
    deliveryZone: readRecordedText(row.deliveryAddress) ?? "",
    packageWeight: row.packageWeight ? row.packageWeight / 1000 : 0,
    distance: 0,
    estimatedTime: 0,
    merchantName: b2bStoreLabel(row.storeId, row.storeName),
    status,
    recordedDeliveryStatus: row.status,
    ...readB2bMissionTransport(row.deliveryMode),
  };
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

const orderReadViewer = z.object({ viewerId: z.number().int().positive().optional() });

function assertOrderReadViewer(viewerId: number | undefined, authenticatedUserId: number) {
  // A request sent during an account switch must never fill another account's cache key.
  if (viewerId !== undefined && viewerId !== authenticatedUserId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Order read does not match the current account" });
  }
}

function parseOrderItems(raw: unknown): Array<{ name: string; quantity: number; weight?: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      if (typeof obj.name !== "string") return null;
      const productId = obj.productId;
      const fallbackName = typeof productId === "number" && Number.isSafeInteger(productId) && productId > 0
        ? `Product #${productId}`
        : "Product name unavailable";
      return {
        name: hasVisibleMarketplaceText(obj.name) ? obj.name : fallbackName,
        quantity: toNumber(obj.quantity, 1),
        weight: obj.weight != null ? toNumber(obj.weight, 0) : undefined,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

async function readMarketplacePartyNames(db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">, userIds: number[]) {
  const people = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds));
  return new Map(people.map(({ id, name }) => [id, readRecordedText(name)]));
}

async function readMarketplaceOrderViewer(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  viewerId: number,
) {
  const [viewer] = await db.select({ role: users.role, dropiRole: users.dropiRole, channel: users.channel }).from(users)
    .where(and(eq(users.id, viewerId), eq(users.isActive, true))).limit(1);
  if (!viewer) throw new TRPCError({ code: "FORBIDDEN", message: "The current account cannot open Marketplace orders." });
  return { ...viewer, id: viewerId };
}

function canReadMarketplaceOrder(
  order: Pick<typeof orders.$inferSelect, "customerId" | "merchantId" | "pilotId">,
  viewer: Awaited<ReturnType<typeof readMarketplaceOrderViewer>>,
) {
  if (viewer.role === "admin" || viewer.dropiRole === "system_administrator") return true;
  if (viewer.channel !== "C1") return false;

  return (viewer.dropiRole === "customer" && order.customerId === viewer.id)
    || (viewer.dropiRole === "merchant" && order.merchantId === viewer.id)
    || (viewer.dropiRole === "delivery_partner" && order.pilotId === viewer.id);
}

function toMarketplacePilotCard(
  row: typeof orders.$inferSelect,
  merchantName: string,
  transport: ReturnType<typeof readCourierTransport>,
) {
  return {
    id: row.id,
    orderId: row.id,
    orderUid: row.orderUid,
    pickupZone: readRecordedText(row.pickupAddress) ?? "",
    deliveryZone: readRecordedText(row.deliveryAddress) ?? "",
    packageWeight: toNumber(row.packageWeight, 0),
    distance: 0,
    estimatedTime: row.estimatedTime ?? 0,
    merchantName,
    status: row.status,
    vehicleType: transport?.vehicleType ?? null,
    deliveryMode: transport?.vehicleType ?? null,
    vehicleId: transport?.vehicleId ?? null,
    isOwnerQaFixture: Boolean(transport?.fixture),
    ownerQaLabel: transport?.fixture?.label ?? null,
  };
}

function publicOrderTimelineDetails(details: unknown): unknown {
  if (!details || typeof details !== "object" || !("checkoutFingerprint" in details)) return details;
  const { checkoutFingerprint: _privateFingerprint, ...publicDetails } = details;
  return publicDetails;
}

const marketplaceCheckoutAttemptInput = z.object({
  id: z.string().regex(/^[a-z0-9-]{24,64}$/),
  viewerId: z.number().int().positive(),
});

const marketplaceCheckoutInput = z.object({
  storeId: z.number().int().positive(),
  items: z.array(z.object({
    productId: z.number().int().positive(),
    quantity: z.number().int().positive(),
    acceptedPrice: z.object({
      minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      currency: z.string().trim().length(3).toUpperCase(),
    }).optional(),
  })).min(1),
  deliveryAddress: z.string(),
  zone: z.string().trim().min(1).max(100),
});

export const operationsRouter = router({
  placeOrder: protectedProcedure
    .input(marketplaceCheckoutInput)
    .mutation(async ({ ctx, input }) => createMarketplaceOrder({
      ...input, actor: ctx.user!, auditSession: ctx.session,
    })),

  // Older servers must reject this request until they can guarantee recovery.
  placeOrderWithRecovery: protectedProcedure
    .input(marketplaceCheckoutInput.extend({
      checkoutAttempt: marketplaceCheckoutAttemptInput,
    }))
    .mutation(async ({ ctx, input: { checkoutAttempt, ...checkout } }) => {
      assertOrderReadViewer(checkoutAttempt.viewerId, ctx.user!.id);
      return createMarketplaceOrder({
        ...checkout, actor: ctx.user!, auditSession: ctx.session, checkoutAttemptId: checkoutAttempt.id,
      });
    }),

  myMarketplaceCheckoutReceipt: protectedProcedure
    .input(marketplaceCheckoutAttemptInput)
    .query(async ({ ctx, input }) => {
      const { user, session } = ctx;
      if (!user || user.dropiRole !== "customer" || user.channel !== "C1" ||
          !session || session.userId !== user.id || session.isPhantom) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Checkout receipts require your own customer session." });
      }
      assertOrderReadViewer(input.viewerId, user.id);
      return readMarketplaceCheckoutReceipt(user.id, input.id);
    }),

  transitionOrder: protectedProcedure
    .input(
      z.object({
        orderId: z.number().int().positive(),
        newStatus: z.enum(ORDER_STATUS_VALUES),
        reason: z.string().trim().min(1).max(500).optional(),
        completionProof: COMPLETION_PROOF_SCHEMA.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) =>
      transitionMarketplaceOrder({
        actor: ctx.user as any,
        orderId: input.orderId,
        newStatus: input.newStatus,
        reason: input.reason,
        completionProof: input.completionProof,
        auditSession: ctx.session,
      }),
    ),

  availableMarketplaceOrders: protectedProcedure
    .input(orderReadViewer.optional())
    .query(async ({ ctx, input }) => {
      assertOrderReadViewer(input?.viewerId, ctx.user!.id);
      const rows = await listReadyMarketplaceOrders(ctx.user!);
      return {
        orders: rows.map((row) => toMarketplacePilotCard(
          row, readRecordedText(row.merchantName) ?? `Merchant #${row.merchantId}`, readCourierTransport(row),
        )),
      };
    }),

  myMarketplacePilotOrders: protectedProcedure
    .input(orderReadViewer.optional())
    .query(async ({ ctx, input }) => {
      assertOrderReadViewer(input?.viewerId, ctx.user!.id);
      const user = ctx.user!;
      if (user.dropiRole !== "delivery_partner" || !user.isVerified || !user.isActive) return { orders: [] };

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Marketplace deliveries unavailable" });

      const snapshot = await db.transaction(async (tx) => {
        await readCurrentMarketplaceCourier(tx, user.id);
        const rows = await tx.select().from(orders).where(and(
          eq(orders.pilotId, user.id),
          inArray(orders.status, ["accepted", "in_execution", "fallback"]),
        )).orderBy(desc(orders.updatedAt), desc(orders.id)).limit(100);
        if (rows.length === 0) return null;

        const merchantIds = [...new Set(rows.map((row) => row.merchantId))];
        const merchantNames = await readMarketplacePartyNames(tx, merchantIds);
        const deliveryByOrderId = await loadLatestMarketplaceDeliveries(tx, rows.map((row) => row.id));
        return { rows, merchantNames, deliveryByOrderId };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
      if (!snapshot) return { orders: [] };
      const { rows, merchantNames, deliveryByOrderId } = snapshot;

      return {
        orders: rows.map((row) => toMarketplacePilotCard(
          row,
          merchantNames.get(row.merchantId) ?? `Merchant #${row.merchantId}`,
          readCourierTransport(row, deliveryByOrderId.get(row.id)),
        )),
      };
    }),

  myOrderTimeline: protectedProcedure
    .input(orderReadViewer.extend({ orderId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      assertOrderReadViewer(input.viewerId, ctx.user!.id);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Order history unavailable" });

      const events = await db.transaction(async (tx) => {
        const viewer = await readMarketplaceOrderViewer(tx, ctx.user!.id);
        const [order] = await tx.select({
          id: orders.id,
          customerId: orders.customerId,
          merchantId: orders.merchantId,
          pilotId: orders.pilotId,
        }).from(orders).where(eq(orders.id, input.orderId)).limit(1);
        if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });

        if (!canReadMarketplaceOrder(order, viewer)) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
        }

        return getMarketplaceOrderTimeline(order.id, tx);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
      return {
        events: events.map((event) => ({
          id: event.id,
          action: event.action,
          actorRole: event.userRole,
          details: publicOrderTimelineDetails(event.details),
          severity: event.severity,
          createdAt: event.createdAt.toISOString(),
        })),
      };
    }),

  myOrderTrace: protectedProcedure
    .input(orderReadViewer.extend({ orderId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      assertOrderReadViewer(input.viewerId, ctx.user!.id);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Operational evidence unavailable" });
      const trace = await db.transaction(async (tx) => {
        const viewer = await readMarketplaceOrderViewer(tx, ctx.user!.id);
        const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).limit(1);
        if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
        if (!canReadMarketplaceOrder(order, viewer) && viewer.dropiRole !== "audit_manager") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
        }
        return getOperationalTrace("C1", "order", order.id, tx);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
      return {
        events: trace.events.map((event) => ({ ...event, occurredAt: event.occurredAt.toISOString(), createdAt: event.createdAt.toISOString() })),
        telemetry: trace.telemetry.map((sample) => ({
          id: sample.id,
          pilotUserId: sample.pilotUserId,
          latitude: Number(sample.latitude),
          longitude: Number(sample.longitude),
          speed: Number(sample.speed),
          heading: Number(sample.heading),
          altitude: sample.altitude == null ? null : Number(sample.altitude),
          vehicleType: sample.vehicleType,
          recordedAt: sample.recordedAt.toISOString(),
          evidenceHash: sample.evidenceHash,
        })),
        proofs: trace.proofs.map((proof) => ({
          ...proof,
          completedAt: proof.completedAt.toISOString(),
          createdAt: proof.createdAt.toISOString(),
          latitude: proof.latitude == null ? null : Number(proof.latitude),
          longitude: proof.longitude == null ? null : Number(proof.longitude),
          attestations: proof.attestations.map((attestation) => ({
            ...attestation,
            attestedAt: attestation.attestedAt.toISOString(),
            createdAt: attestation.createdAt.toISOString(),
          })),
        })),
      };
    }),

  confirmOrderReceipt: protectedProcedure
    .input(z.object({ orderId: z.number().int().positive(), proofId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user;
      if (!user || !hasPersonalParcelSession(ctx)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Use your own customer session to confirm receipt." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Receipt confirmation is unavailable." });
      return db.transaction(async (tx) => {
        // Read current eligibility before locking the order, in the same account-first
        // order used by account erasure. Hold both locks through confirmation.
        const [customer] = await tx.select({ id: users.id }).from(users).where(and(
          eq(users.id, user.id),
          eq(users.isActive, true),
          eq(users.isAIAgent, false),
          eq(users.channel, "C1"),
          eq(users.dropiRole, "customer"),
        )).limit(1).for("share");
        if (!customer) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Receipt confirmation requires an active Marketplace customer account." });
        }

        // Keep the duplicate check and write serialized for this order.
        const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).limit(1).for("update");
        if (!order || order.customerId !== user.id || order.status !== "completed") {
          throw new Error("Only the completed order customer can confirm receipt.");
        }
        const [proof] = await tx.select({ id: deliveryProofs.id }).from(deliveryProofs).where(and(
          eq(deliveryProofs.id, input.proofId),
          eq(deliveryProofs.channel, "C1"),
          eq(deliveryProofs.targetType, "order"),
          eq(deliveryProofs.targetId, order.id),
        )).limit(1);
        if (!proof) throw new Error("Delivery proof not found for this order.");
        const [existing] = await tx.select({ id: deliveryProofAttestations.id }).from(deliveryProofAttestations).where(and(
          eq(deliveryProofAttestations.proofId, proof.id),
          eq(deliveryProofAttestations.signerUserId, user.id),
          eq(deliveryProofAttestations.attestationKind, "recipient_confirmed"),
        )).limit(1);
        if (existing) return { confirmed: true, alreadyConfirmed: true };
        await attestDeliveryProofWithDb(tx, {
          proofId: proof.id,
          signerUserId: user.id,
          signerRole: "customer",
          kind: "recipient_confirmed",
        });
        return { confirmed: true, alreadyConfirmed: false };
      });
    }),

  myOrders: protectedProcedure
    .input(orderReadViewer.extend({
      includeCompleted: z.boolean().optional(),
      view: z.enum(["history", "merchant_queue", "merchant_delivery"]).optional(),
      cursor: z.object({ createdAt: z.date(), id: z.number().int().positive() }).optional(),
    }).optional())
    .query(async ({ ctx, input }) => {
      const user = ctx.user!;
      assertOrderReadViewer(input?.viewerId, user.id);
      const view = input?.view;
      const role = user.dropiRole;
      if ((view === "merchant_queue" || view === "merchant_delivery") && role !== "merchant") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Order queue requires a merchant account" });
      }

      let roleFilter;
      if (role === "customer") {
        roleFilter = eq(orders.customerId, user.id);
      } else if (role === "merchant") {
        roleFilter = eq(orders.merchantId, user.id);
      } else {
        return { orders: [] };
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Orders unavailable" });

      const filters = [roleFilter];
      if (view === "merchant_queue") {
        filters.push(inArray(orders.status, ["initiated", "validated", "preparing", "ready"]));
      } else if (view === "merchant_delivery") {
        filters.push(inArray(orders.status, ["accepted", "in_execution", "fallback"]));
      } else if (view === "history") {
        filters.push(inArray(orders.status, ["completed", "cancelled"]));
      } else if (input?.includeCompleted === false) {
        filters.push(not(inArray(orders.status, ["completed", "cancelled"])));
      }

      const pageSize = 100;
      const paginated = view === "history" || view === "merchant_delivery";
      const cursor = paginated ? input?.cursor : undefined;
      const beforeCursor = cursor ? or(
        lt(orders.createdAt, cursor.createdAt),
        and(eq(orders.createdAt, cursor.createdAt), lt(orders.id, cursor.id)),
      ) : undefined;
      const snapshot = await db.transaction(async (tx) => {
        const [viewer] = await tx.select({ id: users.id }).from(users)
          .where(and(
            eq(users.id, user.id),
            eq(users.isActive, true),
            eq(users.role, "user"),
            eq(users.channel, "C1"),
            eq(users.dropiRole, role),
          )).limit(1);
        if (!viewer) throw new TRPCError({ code: "FORBIDDEN", message: "The current account cannot open this Marketplace order list." });

        const rows = await tx.select().from(orders)
          .where(and(...filters, beforeCursor))
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(paginated ? pageSize + 1 : pageSize);
        const orderRows = rows.slice(0, pageSize);
        if (orderRows.length === 0) return null;

        const last = orderRows[orderRows.length - 1];
        const nextCursor = rows.length > pageSize ? { createdAt: last.createdAt, id: last.id } : undefined;
        const orderIds = orderRows.map((row) => row.id);
        const merchantIds = orderRows.map((row) => row.merchantId);
        const pilotIds = orderRows.map((row) => row.pilotId).filter((id): id is number => typeof id === "number");
        const userIds = [...new Set([...merchantIds, ...pilotIds])];

        const namesByUserId = await readMarketplacePartyNames(tx, userIds);
        const deliveryByOrderId = await loadLatestMarketplaceDeliveries(tx, orderIds);
        return { orderRows, nextCursor, namesByUserId, deliveryByOrderId };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
      if (!snapshot) return { orders: [] };
      const { orderRows, nextCursor, namesByUserId, deliveryByOrderId } = snapshot;

      return {
        ...(nextCursor ? { nextCursor } : {}),
        orders: orderRows.map((row) => {
          const deliveryRow = deliveryByOrderId.get(row.id);
          const totalAmount = toNumber(row.totalAmount, 0);
          return {
            id: row.id,
            orderUid: row.orderUid,
            customerId: row.customerId,
            merchantId: row.merchantId,
            merchantName: namesByUserId.get(row.merchantId) ?? `Merchant #${row.merchantId}`,
            pilotId: row.pilotId,
            pilotName: row.pilotId == null ? null : namesByUserId.get(row.pilotId) ?? null,
            status: row.status,
            items: parseOrderItems(row.items),
            totalAmount,
            totalCurrency: isStorableFixedPrice(totalAmount) ? readMarketplaceOrderCurrency(row.items) : null,
            deliveryAddress: readRecordedText(row.deliveryAddress) ?? "",
            pickupAddress: readRecordedText(row.pickupAddress) ?? "",
            zone: row.zone || "",
            estimatedTime: row.estimatedTime ?? 0,
            packageWeight: toNumber(row.packageWeight, 0),
            createdAt: row.createdAt.toISOString(),
            ...readMarketplaceOrderTransport(row, deliveryRow),
            receptionType: null as string | null,
          };
        }),
      };
    }),

  myOrderById: protectedProcedure
    .input(orderReadViewer.extend({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      assertOrderReadViewer(input.viewerId, ctx.user!.id);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Order details unavailable" });

      const snapshot = await db.transaction(async (tx) => {
        const viewer = await readMarketplaceOrderViewer(tx, ctx.user!.id);
        const [orderRow] = await tx.select().from(orders).where(eq(orders.id, input.id)).limit(1);
        if (!orderRow) return null;

        if (!canReadMarketplaceOrder(orderRow, viewer)) return null;

        const partyIds = [orderRow.merchantId];
        if (orderRow.pilotId != null) partyIds.push(orderRow.pilotId);
        const namesByUserId = await readMarketplacePartyNames(tx, partyIds);
        const [delivery] = await tx.select(marketplaceDeliveryAssignmentColumns)
          .from(deliveries).where(eq(deliveries.orderId, orderRow.id))
          .orderBy(desc(deliveries.updatedAt), desc(deliveries.id)).limit(1);
        return { orderRow, namesByUserId, delivery };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
      if (!snapshot) return null;
      const { orderRow, namesByUserId, delivery } = snapshot;
      const totalAmount = toNumber(orderRow.totalAmount, 0);

      return {
        id: orderRow.id,
        orderUid: orderRow.orderUid,
        customerId: orderRow.customerId,
        merchantId: orderRow.merchantId,
        merchantName: namesByUserId.get(orderRow.merchantId) ?? `Merchant #${orderRow.merchantId}`,
        pilotId: orderRow.pilotId,
        pilotName: orderRow.pilotId == null ? null : namesByUserId.get(orderRow.pilotId) ?? null,
        status: orderRow.status,
        items: parseOrderItems(orderRow.items),
        totalAmount,
        totalCurrency: isStorableFixedPrice(totalAmount) ? readMarketplaceOrderCurrency(orderRow.items) : null,
        deliveryAddress: readRecordedText(orderRow.deliveryAddress) ?? "",
        pickupAddress: readRecordedText(orderRow.pickupAddress) ?? "",
        zone: orderRow.zone || "",
        estimatedTime: orderRow.estimatedTime ?? 0,
        packageWeight: toNumber(orderRow.packageWeight, 0),
        createdAt: orderRow.createdAt.toISOString(),
        ...readMarketplaceOrderTransport(orderRow, delivery),
        receptionType: null as string | null,
      };
    }),

  myMarketplaceTrackingStops: rbacProcedure({
    channels: ["C1"],
    roles: ["customer", "merchant", "delivery_partner"],
    allowPlatformAdmin: false,
  })
    .input(z.object({ orderId: z.number().int().positive(), viewerId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const viewer = ctx.user;
      if (!viewer || !hasPersonalParcelSession(ctx)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "A personal account session is required" });
      }
      assertOrderReadViewer(input.viewerId, viewer.id);
      const participantColumn = {
        customer: orders.customerId,
        merchant: orders.merchantId,
        delivery_partner: orders.pilotId,
      };
      const role = viewer.dropiRole;
      if (role !== "customer" && role !== "merchant" && role !== "delivery_partner") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Marketplace tracking requires a current participant role" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Delivery stops unavailable" });

      const [stops] = await db.transaction(async (tx) => {
        await requireCurrentTrackingParticipant(tx, viewer);
        return tx.select({
          id: orders.id,
          status: orders.status,
          pilotId: orders.pilotId,
          pickup: orders.pickupAddress,
          destination: orders.deliveryAddress,
          delivery: {
            orderId: deliveries.orderId,
            pilotId: deliveries.pilotId,
            droneId: deliveries.droneId,
            status: deliveries.status,
          },
        }).from(orders).leftJoin(deliveries, eq(deliveries.orderId, orders.id)).where(and(
          eq(orders.id, input.orderId),
          eq(orders.status, "in_execution"),
          eq(participantColumn[role], viewer.id),
        )).orderBy(desc(deliveries.updatedAt), desc(deliveries.id)).limit(1);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });

      if (!stops) return null;
      const assignment = readMarketplaceTransportAssignment(stops, stops.delivery ?? undefined);
      return {
        pickup: readRecordedText(stops.pickup),
        destination: readRecordedText(stops.destination),
        recordedDeliveryMode: assignment?.deliveryMode ?? null,
        recordedVehicleType: assignment?.vehicleType ?? null,
      };
    }),

  myB2bTrackingStops: rbacProcedure({
    channels: ["C1"],
    roles: ["merchant", "delivery_partner"],
    allowPlatformAdmin: false,
  })
    .input(z.object({ deliveryId: z.number().int().positive(), viewerId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const viewer = ctx.user;
      if (!viewer || !hasPersonalParcelSession(ctx)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "A personal account session is required" });
      }
      assertOrderReadViewer(input.viewerId, viewer.id);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Delivery stops unavailable" });

      const participant = viewer.dropiRole === "merchant"
        ? eq(stores.ownerId, viewer.id)
        : eq(b2bDeliveries.assignedPilotId, viewer.id);
      const [stops] = await db.transaction(async (tx) => {
        await requireCurrentTrackingParticipant(tx, viewer);
        return tx.select({
          pickup: b2bDeliveries.pickupAddress,
          destination: b2bDeliveries.deliveryAddress,
          recordedDeliveryMode: b2bDeliveries.deliveryMode,
        }).from(b2bDeliveries).innerJoin(stores, eq(stores.id, b2bDeliveries.storeId)).where(and(
          eq(b2bDeliveries.id, input.deliveryId),
          inArray(b2bDeliveries.status, B2B_IN_PROGRESS_STATUSES),
          participant,
        )).limit(1);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });

      if (!stops) return null;
      const { recordedDeliveryMode, vehicleType } = readB2bMissionTransport(stops.recordedDeliveryMode);
      return {
        pickup: readRecordedText(stops.pickup),
        destination: readRecordedText(stops.destination),
        recordedDeliveryMode,
        recordedVehicleType: vehicleType,
      };
    }),

  myPilotMissions: protectedProcedure
    .input(orderReadViewer.optional())
    .query(async ({ ctx, input }) => {
      assertOrderReadViewer(input?.viewerId, ctx.user!.id);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "B2B missions unavailable" });

      const user = ctx.user!;
      if (!isB2bMissionAdmin(user) && user.dropiRole !== "delivery_partner") return { missions: [] };

      const rows = await db.transaction(async (tx) => {
        await readB2bMissionViewer(tx, user.id);
        return tx.select({ ...getTableColumns(b2bDeliveries), storeName: stores.name })
          .from(b2bDeliveries)
          .leftJoin(stores, eq(b2bDeliveries.storeId, stores.id))
          .where(and(
            inArray(b2bDeliveries.status, ["assigned", ...B2B_IN_PROGRESS_STATUSES]),
            eq(b2bDeliveries.assignedPilotId, user.id),
          ))
          .orderBy(desc(b2bDeliveries.updatedAt), desc(b2bDeliveries.id))
          .limit(100);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });

      return { missions: rows.map(toB2bPilotMission) };
    }),

  myPilotMissionById: protectedProcedure
    .input(orderReadViewer.extend({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const user = ctx.user!;
      assertOrderReadViewer(input.viewerId, user.id);
      const isAdmin = isB2bMissionAdmin(user);
      if (!isAdmin && user.dropiRole !== "delivery_partner") return null;

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Mission data unavailable" });

      const [row] = await db.transaction(async (tx) => {
        const viewer = await readB2bMissionViewer(tx, user.id);
        const canReadOtherAssignments = isAdmin && isB2bMissionAdmin(viewer);

        return tx.select({ ...getTableColumns(b2bDeliveries), storeName: stores.name })
          .from(b2bDeliveries)
          .leftJoin(stores, eq(b2bDeliveries.storeId, stores.id))
          .where(and(
            eq(b2bDeliveries.id, input.id),
            canReadOtherAssignments ? undefined : eq(b2bDeliveries.assignedPilotId, user.id),
          ))
          .limit(1);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });

      if (!row) return null;
      return toB2bPilotMission(row);
    }),

  myPilotMissionHistory: protectedProcedure
    .input(orderReadViewer.extend({
      cursor: z.object({ recordedAt: z.date(), id: z.number().int().positive() }).optional(),
    }).optional())
    .query(async ({ ctx, input }) => {
      const user = ctx.user!;
      assertOrderReadViewer(input?.viewerId, user.id);
      if (user.dropiRole !== "delivery_partner") return { missions: [] };

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Mission history unavailable" });

      const pageSize = 100;
      const recordedAt = sql`coalesce(${b2bDeliveries.actualDeliveryAt}, ${b2bDeliveries.updatedAt})`;
      const cursor = input?.cursor;
      let beforeCursor: ReturnType<typeof or>;
      if (cursor) {
        const cursorDate = sql.param(cursor.recordedAt, b2bDeliveries.updatedAt);
        beforeCursor = or(
          lt(recordedAt, cursorDate),
          and(eq(recordedAt, cursorDate), lt(b2bDeliveries.id, cursor.id)),
        );
      }

      const rows = await db.transaction(async (tx) => {
        const [courier] = await tx.select({ id: users.id }).from(users).where(and(
          eq(users.id, user.id),
          eq(users.isActive, true),
          eq(users.dropiRole, "delivery_partner"),
        )).limit(1);
        if (!courier) {
          throw new TRPCError({ code: "FORBIDDEN", message: "The current account cannot open B2B mission history." });
        }

        // Installed Android clients label every row in this feed as Completed.
        return tx.select({ ...getTableColumns(b2bDeliveries), storeName: stores.name })
          .from(b2bDeliveries)
          .leftJoin(stores, eq(b2bDeliveries.storeId, stores.id))
          .where(and(eq(b2bDeliveries.assignedPilotId, user.id), eq(b2bDeliveries.status, "delivered"), beforeCursor))
          .orderBy(desc(recordedAt), desc(b2bDeliveries.id))
          .limit(pageSize + 1);
      }, { isolationLevel: "repeatable read", accessMode: "read only" });

      if (rows.length === 0) return { missions: [] };

      const missionRows = rows.slice(0, pageSize);
      const last = missionRows[missionRows.length - 1];
      const nextCursor = rows.length > pageSize
        ? { recordedAt: last.actualDeliveryAt ?? last.updatedAt, id: last.id }
        : undefined;
      return {
        ...(nextCursor ? { nextCursor } : {}),
        missions: missionRows.map((row) => {
          const { recordedDeliveryMode, vehicleType } = readB2bMissionTransport(row.deliveryMode);
          const durationMs = row.actualDeliveryAt && row.actualPickupAt
            ? row.actualDeliveryAt.getTime() - row.actualPickupAt.getTime() : 0;
          return {
            id: row.id,
            merchantName: b2bStoreLabel(row.storeId, row.storeName),
            pickupZone: readRecordedText(row.pickupAddress) ?? "",
            deliveryZone: readRecordedText(row.deliveryAddress) ?? "",
            recordedDeliveryMode,
            vehicleType,
            completedAt: row.actualDeliveryAt?.toISOString() ?? null,
            // Older APKs still expect a numeric distance and a fallback date.
            distance: 0,
            time: durationMs > 0 ? `${Math.max(1, Math.round(durationMs / 60000))} min` : "—",
            date: (row.actualDeliveryAt ?? row.updatedAt).toISOString(),
            status: row.status,
          };
        }),
      };
    }),

  orderStatusValues: protectedProcedure.query(() => ({ values: ORDER_STATUS_VALUES })),
});
