import { desc, inArray } from "drizzle-orm";
import { deliveries, type Delivery, type Order } from "../drizzle/schema";
import { OWNER_QA_MISSION_UIDS, readOwnerQaMissionMetadata } from "../shared/owner-qa-mission-fixtures";
import type { getDb } from "./db";

type CourierOrder = Pick<Order, "id" | "items" | "orderUid" | "pilotId" | "status">;
type DeliveryAssignment = Pick<Delivery, "orderId" | "pilotId" | "droneId">;

export function readCourierTransport(order: CourierOrder, delivery?: DeliveryAssignment) {
  const fixture = readOwnerQaMissionMetadata(order.items);
  if (fixture && order.orderUid === OWNER_QA_MISSION_UIDS[fixture.kind] &&
    (order.status === "ready" || fixture.targetPilotId === order.pilotId)) {
    return { vehicleType: fixture.vehicleType, vehicleId: fixture.vehicleId, fixture };
  }

  const droneId = delivery?.droneId?.trim();
  if (droneId && delivery?.orderId === order.id && delivery.pilotId === order.pilotId) {
    return { vehicleType: "drone", vehicleId: droneId, fixture: null } as const;
  }
  return null;
}

export async function loadLatestCourierDeliveries(
  database: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  orderIds: number[],
) {
  const byOrderId = new Map<number, DeliveryAssignment>();
  if (orderIds.length === 0) return byOrderId;

  const rows = await database
    .select({ orderId: deliveries.orderId, pilotId: deliveries.pilotId, droneId: deliveries.droneId })
    .from(deliveries)
    .where(inArray(deliveries.orderId, orderIds))
    .orderBy(desc(deliveries.updatedAt), desc(deliveries.id));
  for (const row of rows) {
    if (!byOrderId.has(row.orderId)) byOrderId.set(row.orderId, row);
  }
  return byOrderId;
}
