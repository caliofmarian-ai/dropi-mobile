import type { DropiRole } from "../shared/types";

export function getMarketplaceNotificationLink(
  { category, data }: { category: string; data: string | null },
  role: DropiRole,
) {
  if (category !== "orders" || !data || (role !== "customer" && role !== "merchant")) return null;
  try {
    const payload: unknown = JSON.parse(data);
    if (!payload || typeof payload !== "object" || !("orderId" in payload)) return null;
    if ("target" in payload && payload.target !== "order") return null;
    if (typeof payload.orderId !== "number" || !Number.isSafeInteger(payload.orderId) || payload.orderId <= 0) return null;

    return {
      pathname: role === "merchant" ? "/merchant-order/[id]" : "/order/[id]",
      params: { id: String(payload.orderId) },
    } as const;
  } catch {
    return null;
  }
}
