import { ORDER_STATUS_LABELS, type OrderStatus } from "../shared/types";

function readStatusLabel(status: unknown): string | undefined {
  if (typeof status !== "string" || !Object.hasOwn(ORDER_STATUS_LABELS, status)) return undefined;
  return ORDER_STATUS_LABELS[status as OrderStatus];
}

export function getMarketplaceOrderHistoryLabel(action: string, details: unknown): string {
  if (action === "order.created") return "Order placed";
  if (action !== "order.status_transition") return action.replace(/\./g, " ");
  if (!details || typeof details !== "object") return "Order status changed";

  const { previousStatus, newStatus } = details as { previousStatus?: unknown; newStatus?: unknown };
  const previous = readStatusLabel(previousStatus);
  const next = readStatusLabel(newStatus);
  return previous && next ? `${previous} → ${next}` : "Order status changed";
}
