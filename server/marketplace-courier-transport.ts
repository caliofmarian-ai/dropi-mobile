import { desc, inArray } from "drizzle-orm";
import { deliveries, type Delivery, type Order } from "../drizzle/schema";
import { OWNER_QA_MISSION_UIDS, readOwnerQaMissionMetadata } from "../shared/owner-qa-mission-fixtures";
import type { getDb } from "./db";

type CourierOrder = Pick<Order, "id" | "items" | "orderUid" | "pilotId" | "status">;
type DeliveryAssignment = Pick<Delivery, "orderId" | "pilotId" | "droneId" | "status">;

export const marketplaceDeliveryAssignmentColumns = {
  orderId: deliveries.orderId,
  pilotId: deliveries.pilotId,
  droneId: deliveries.droneId,
  status: deliveries.status,
};

export function readMarketplaceTransportAssignment(
  order: Pick<Order, "id" | "status" | "pilotId">,
  delivery?: DeliveryAssignment,
) {
  const droneId = delivery?.droneId?.trim();
  if (!delivery || delivery.orderId !== order.id || !droneId ||
      order.pilotId === null || delivery.pilotId !== order.pilotId) return null;

  const completedLeg = order.status === "completed" && delivery.status === "completed";
  const assignedLeg =
    (order.status === "accepted" && delivery.status === "pre_flight") ||
    (order.status === "in_execution" && delivery.status === "in_flight");
  if (!completedLeg && !assignedLeg) return null;

  return { deliveryMode: "drone", vehicleType: "drone", vehicleId: droneId } as const;
}

export function readMarketplaceOrderTransport(
  order: Pick<Order, "id" | "status" | "pilotId">,
  delivery?: DeliveryAssignment,
) {
  const transportAssignment = readMarketplaceTransportAssignment(order, delivery);
  // Older Android builds render this required mode without a null guard.
  const deliveryMode = delivery?.droneId ? "drone" : order.status === "fallback" ? "multimodal" : "auto";

  return {
    transportAssignment,
    deliveryMode,
    fallbackMode: null,
    vehicleId: transportAssignment?.vehicleId ?? null,
    vehicleType: transportAssignment?.vehicleType ?? null,
  };
}

export function readCourierTransport(order: CourierOrder, delivery?: DeliveryAssignment) {
  const fixture = readOwnerQaMissionMetadata(order.items);
  const assigned = order.status === "accepted" || order.status === "in_execution";
  if (fixture && order.orderUid === OWNER_QA_MISSION_UIDS[fixture.kind] &&
    (order.status === "ready" || (assigned && fixture.targetPilotId === order.pilotId))) {
    return { vehicleType: fixture.vehicleType, vehicleId: fixture.vehicleId, fixture };
  }

  const assignment = readMarketplaceTransportAssignment(order, delivery);
  return assignment ? { vehicleType: assignment.vehicleType, vehicleId: assignment.vehicleId, fixture: null } : null;
}

export async function loadLatestMarketplaceDeliveries(
  database: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  orderIds: number[],
) {
  const byOrderId = new Map<number, DeliveryAssignment>();
  if (orderIds.length === 0) return byOrderId;

  const rows = await database
    .select(marketplaceDeliveryAssignmentColumns)
    .from(deliveries)
    .where(inArray(deliveries.orderId, orderIds))
    .orderBy(desc(deliveries.updatedAt), desc(deliveries.id));
  for (const row of rows) {
    if (!byOrderId.has(row.orderId)) byOrderId.set(row.orderId, row);
  }
  return byOrderId;
}
