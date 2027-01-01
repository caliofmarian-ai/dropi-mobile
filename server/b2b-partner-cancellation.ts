import { and, eq } from "drizzle-orm";
import { b2bDeliveries } from "../drizzle/schema";
import type { getDb } from "./db";
import { notifyB2bDeliveryTransition } from "./b2b-transition-notifications";
import { buildWebhookPayload, getWebhookEvents, triggerWebhooks } from "./webhook-trigger";

const CANCELLABLE_STATUSES = new Set(["pending", "assigned", "pickup_enroute"]);

export async function cancelB2bPartnerDelivery(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  store: { id: number; ownerId: number },
  deliveryId: number,
  reason: string,
) {
  const result = await db.transaction(async (tx) => {
    const scope = and(eq(b2bDeliveries.id, deliveryId), eq(b2bDeliveries.storeId, store.id));
    const [delivery] = await tx.select({
      status: b2bDeliveries.status,
      assignedPilotId: b2bDeliveries.assignedPilotId,
      externalOrderId: b2bDeliveries.externalOrderId,
      trackingCode: b2bDeliveries.trackingCode,
    }).from(b2bDeliveries).where(scope).limit(1).for("update");

    if (!delivery) return { kind: "not_found", message: "Delivery not found" } as const;
    if (!CANCELLABLE_STATUSES.has(delivery.status)) {
      return {
        kind: "invalid_state",
        message: `Cannot cancel delivery in status "${delivery.status}". Only pending, assigned, or pickup_enroute deliveries can be cancelled.`,
      } as const;
    }

    await tx.update(b2bDeliveries)
      .set({ status: "cancelled", cancelledBy: "partner", cancellationReason: reason })
      .where(scope);
    return { kind: "cancelled", delivery } as const;
  });

  if (result.kind !== "cancelled") return result;
  const { delivery } = result;

  const payload = buildWebhookPayload(
    "delivery.cancelled",
    { id: deliveryId, externalOrderId: delivery.externalOrderId, trackingCode: delivery.trackingCode, status: "cancelled" },
    delivery.status,
    { cancelledBy: "partner", reason },
  );
  for (const event of getWebhookEvents("cancelled")) {
    triggerWebhooks(store.id, deliveryId, event, { ...payload, event });
  }

  await notifyB2bDeliveryTransition({
    deliveryId,
    trackingCode: delivery.trackingCode,
    previousStatus: delivery.status,
    newStatus: "cancelled",
    storeOwnerId: store.ownerId,
    assignedPilotId: delivery.assignedPilotId,
    actorUserId: store.ownerId,
  });

  return { kind: "cancelled" } as const;
}
