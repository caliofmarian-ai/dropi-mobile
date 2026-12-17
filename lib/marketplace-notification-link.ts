import type { NotificationResponse } from "expo-notifications";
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

    return orderLink(payload.orderId, role);
  } catch {
    return null;
  }
}

function orderLink(id: number, role: "customer" | "merchant") {
  return {
    pathname: role === "merchant" ? "/merchant-order/[id]" : "/order/[id]",
    params: { id: String(id) },
  } as const;
}

type PushOrderViewer = { id: number; role: "customer" | "merchant" };
type OrderNotifications = Pick<typeof import("expo-notifications"),
  "DEFAULT_ACTION_IDENTIFIER" | "addNotificationResponseReceivedListener"
  | "getLastNotificationResponseAsync" | "clearLastNotificationResponse">;

export function getMarketplacePushOrderLink(data: Record<string, unknown>, viewer: PushOrderViewer) {
  if (data.type !== "order_status" || data.target !== "order" || data.recipientRole !== viewer.role) return null;
  if (data.recipientUserId !== viewer.id && data.recipientUserId !== String(viewer.id)) return null;

  // Direct FCM serializes all data values as strings. Expo can preserve numbers.
  const value = data.orderId;
  const id = typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
  return orderLink(id, viewer.role);
}

export function listenForMarketplacePushOrderTaps(
  notifications: OrderNotifications,
  viewer: PushOrderViewer,
  openOrder: (link: ReturnType<typeof orderLink>) => void,
) {
  let active = true;
  let receivedLiveResponse = false;
  let handledId: string | undefined;

  function handleResponse(response: NotificationResponse) {
    if (!active || response.actionIdentifier !== notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const { identifier, content } = response.notification.request;
    if (!identifier || handledId === identifier) return;
    const link = getMarketplacePushOrderLink(content.data ?? {}, viewer);
    if (!link) return;

    handledId = identifier;
    openOrder(link);
    notifications.clearLastNotificationResponse();
  }

  const subscription = notifications.addNotificationResponseReceivedListener((response) => {
    receivedLiveResponse = true;
    handleResponse(response);
  });
  // Subscribe before reading the cold-start response. A newer tap wins.
  void notifications.getLastNotificationResponseAsync().then((response) => {
    if (response && !receivedLiveResponse) handleResponse(response);
  }).catch(() => undefined);

  return () => {
    active = false;
    subscription.remove();
  };
}
