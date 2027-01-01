import { eq, inArray, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/mysql-core";
import { deliveries, type Delivery, type Order } from "../drizzle/schema";
import { OWNER_QA_MISSION_UIDS, readOwnerQaMissionMetadata } from "../shared/owner-qa-mission-fixtures";
import type { getDb } from "./db";
import { hasVisibleMarketplaceText } from "./marketplace-visible-text";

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
  const droneId = delivery?.droneId?.trim() ?? "";
  if (!delivery || delivery.orderId !== order.id || !hasVisibleMarketplaceText(droneId) ||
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
  if (orderIds.length === 0) return new Map<number, DeliveryAssignment>();

  // Read only the newest leg per order. Its assignment may be unavailable even
  // if an older leg still holds a vehicle for the current courier.
  const rankedLegs = new QueryBuilder()
    .select({
      ...marketplaceDeliveryAssignmentColumns,
      position: sql<number>`row_number() over (
        partition by ${deliveries.orderId}
        order by ${deliveries.updatedAt} desc, ${deliveries.id} desc
      )`.as("legPosition"),
    })
    .from(deliveries)
    .where(inArray(deliveries.orderId, orderIds))
    .as("ranked_legs");
  const rows = await database
    .select({
      orderId: rankedLegs.orderId,
      pilotId: rankedLegs.pilotId,
      droneId: rankedLegs.droneId,
      status: rankedLegs.status,
    })
    .from(rankedLegs)
    .where(eq(rankedLegs.position, 1));
  return new Map(rows.map((row) => [row.orderId, row]));
}
