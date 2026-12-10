import type { b2bDeliveries } from "../drizzle/schema";

type B2bDeliveryStatus = (typeof b2bDeliveries.$inferSelect)["status"];

export const B2B_DELIVERY_STATUS_LABELS = {
  pending: "Pending",
  assigned: "Assigned",
  pickup_enroute: "En Route to Pickup",
  picked_up: "Picked Up",
  in_transit: "In Transit",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Failed",
} as const satisfies Record<B2bDeliveryStatus, string>;

export const B2B_IN_PROGRESS_STATUSES = [
  "pickup_enroute", "picked_up", "in_transit",
] as const satisfies readonly B2bDeliveryStatus[];

export function b2bDeliveryStatusLabel(status: B2bDeliveryStatus | null | undefined): string {
  return status ? B2B_DELIVERY_STATUS_LABELS[status] ?? "Status unavailable" : "Status unavailable";
}

export function isB2bDeliveryInProgress(status: B2bDeliveryStatus | null | undefined): boolean {
  return B2B_IN_PROGRESS_STATUSES.some(activeStatus => activeStatus === status);
}
