import { useCallback } from "react";
import { Text, View, ScrollView, TouchableOpacity, Alert, RefreshControl } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { MarketplaceOrderHistory } from "@/components/marketplace-order-history";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import { useColors } from "@/hooks/use-colors";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { DELIVERY_MODE_INFO, formatMarketplaceOrderStops, formatRecordedPackageWeight } from "@/lib/marketplace-data";
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from "@/shared/types";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";

const VEHICLE_ICONS: Record<string, string> = {
  drone: "🚁",
  auto: "🚗",
  van: "🚐",
  ebike: "🚲",
};

export default function MerchantOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useColors();
  const { user, loading, token, isDemo, isPhantom } = useDropiAuth();
  const orderId = Number(id);
  const viewerId = user?.id;
  const canReadOrder = viewerId != null && Number.isSafeInteger(orderId) && orderId > 0;
  const orderQuery = trpc.operations.myOrderById.useQuery(
    { id: orderId, viewerId },
    { enabled: canReadOrder, refetchOnMount: "always" },
  );
  const order = orderQuery.data;
  const unavailable = orderQuery.isError || orderQuery.isPaused;
  const showOrderFeedback = canReadOrder && (unavailable || orderQuery.isPending);
  const canReadTimeline = canReadOrder && orderQuery.isSuccess && !unavailable &&
    user?.dropiRole === "merchant" && order?.merchantId === viewerId;
  const timelineQuery = trpc.operations.myOrderTimeline.useQuery(
    { orderId, viewerId },
    { enabled: canReadTimeline },
  );

  const { refetch: refetchOrder } = orderQuery;
  const { refetch: refetchTimeline } = timelineQuery;
  const refreshOrder = useCallback(async () => {
    await Promise.all([
      refetchOrder({ cancelRefetch: false }),
      canReadTimeline ? refetchTimeline({ cancelRefetch: false }) : undefined,
    ]);
  }, [refetchOrder, refetchTimeline, canReadTimeline]);
  const transitionOrder = trpc.operations.transitionOrder.useMutation({ onSuccess: refreshOrder });

  useRefreshOnForeground(canReadOrder, refreshOrder);

  if (!canReadOrder || showOrderFeedback || !order) {
    return (
      <ScreenContainer edges={["top", "bottom", "left", "right"]} className="items-center justify-center">
        {showOrderFeedback ? (
          <MarketplaceOrderReadFeedback
            loading={!unavailable || orderQuery.isFetching}
            unavailableMessage="Order details unavailable"
            onRetry={refreshOrder}
          />
        ) : (
          <Text className="text-muted">Order not found</Text>
        )}
        <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center px-4" onPress={() => safeGoBack(router)}>
          <Text className="text-primary">Back</Text>
        </TouchableOpacity>
      </ScreenContainer>
    );
  }

  const currentStatus = order.status;
  const isClosed = currentStatus === "completed" || currentStatus === "cancelled";
  const stops = formatMarketplaceOrderStops(order);
  const checkingTransport = !orderQuery.isFetchedAfterMount || orderQuery.isFetching;
  const assignment = checkingTransport ? null : order.transportAssignment;
  const modeInfo = assignment ? DELIVERY_MODE_INFO[assignment.deliveryMode] : null;
  const canOpenTracking = canReadTimeline && !loading && !!token && user?.channel === "C1"
    && !isDemo && !isPhantom && !checkingTransport && currentStatus === "in_execution";

  const handleValidateOrder = async () => {
    try {
      await transitionOrder.mutateAsync({ orderId, newStatus: "validated" });
      Alert.alert("Order Validated", "The order is validated and can enter preparation.");
    } catch (error: any) {
      Alert.alert("Transition blocked", error?.message || "Order validation failed.");
    }
  };

  const handleStartPreparing = async () => {
    try {
      await transitionOrder.mutateAsync({ orderId, newStatus: "preparing" });
      Alert.alert("Status Updated", "Order is now in preparation.");
    } catch (error: any) {
      Alert.alert("Transition blocked", error?.message || "Preparation could not start.");
    }
  };

  const handleMarkReady = async () => {
    try {
      await transitionOrder.mutateAsync({ orderId, newStatus: "ready" });
      Alert.alert("Package Ready", "Order is READY. Eligible verified delivery partners may now accept it voluntarily.");
    } catch (error: any) {
      Alert.alert("Transition blocked", error?.message || "Order could not be marked READY.");
    }
  };

  return (
    <ScreenContainer edges={["top", "bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={orderQuery.isFetching || timelineQuery.isFetching} onRefresh={refreshOrder} />}
      >
        {/* Header */}
        <View className="px-4 pt-4 pb-3 flex-row items-center">
          <TouchableOpacity onPress={() => safeGoBack(router)} className="mr-3 p-2">
            <Text className="text-primary text-base">← Back</Text>
          </TouchableOpacity>
          <Text className="text-lg font-bold text-foreground flex-1">{order.orderUid}</Text>
        </View>

        {/* Status */}
        <View className="mx-4 bg-surface border border-border rounded-2xl p-4 mb-4">
          <View className="flex-row justify-between items-center mb-3">
            <Text className="text-base font-semibold text-foreground">Order Status</Text>
            <View style={{ backgroundColor: ORDER_STATUS_COLORS[currentStatus] + "20", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
              <Text style={{ color: ORDER_STATUS_COLORS[currentStatus], fontSize: 12, fontWeight: "600" }}>
                {ORDER_STATUS_LABELS[currentStatus]}
              </Text>
            </View>
          </View>
          <Text className="text-sm text-muted">Pickup from: {stops.pickup}</Text>
          <Text className="text-sm text-muted mt-1">Delivery to: {stops.destination}</Text>
        </View>

        <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
          <Text className="text-sm font-semibold text-foreground mb-2">Delivery mode</Text>
          {checkingTransport ? (
            <Text accessibilityLiveRegion="polite" className="text-sm text-muted">Checking transport assignment…</Text>
          ) : assignment && modeInfo ? (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={{ fontSize: 22 }}>{VEHICLE_ICONS[assignment.vehicleType]}</Text>
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: modeInfo.color }}>{modeInfo.label}</Text>
                <Text style={{ fontSize: 11, color: colors.muted }}>Recorded vehicle: {assignment.vehicleId}</Text>
              </View>
            </View>
          ) : (
            <Text className="text-sm text-muted">Transport assignment unavailable</Text>
          )}
          {canOpenTracking && (
            <TouchableOpacity
              accessibilityRole="button"
              className="min-h-11 justify-center self-start"
              onPress={() => router.push({
                pathname: "/pilot/live-tracking",
                params: { deliveryId: String(order.id), target: "order" },
              })}
            >
              <Text className="text-primary text-sm font-semibold">Open live tracking →</Text>
            </TouchableOpacity>
          )}
        </View>

        {canReadTimeline && (
          <MarketplaceOrderHistory
            events={timelineQuery.isSuccess && !timelineQuery.isPaused ? timelineQuery.data.events : undefined}
            loading={!timelineQuery.isPaused && (timelineQuery.isPending || timelineQuery.isFetching)}
            checkedAt={timelineQuery.dataUpdatedAt}
            onRetry={() => { void refetchTimeline({ cancelRefetch: false }); }}
          />
        )}

        {/* Items */}
        <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
          <Text className="text-base font-semibold text-foreground mb-2">{isClosed ? "Items" : "Items to Prepare"}</Text>
          {order.items.map((item, idx) => (
            <View key={idx} className="flex-row justify-between py-2 border-b border-border">
              <Text className="text-sm text-foreground">{item.quantity}x {item.name}</Text>
              {item.weight && <Text className="text-xs text-muted">{item.weight} kg</Text>}
            </View>
          ))}
          <View className="flex-row justify-between mt-3">
            <Text className="text-sm text-muted">Package Weight</Text>
            <Text className="text-sm font-medium text-foreground">{formatRecordedPackageWeight(order.packageWeight)}</Text>
          </View>
        </View>

        {!isClosed && (
          <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
            <Text className="text-sm font-semibold text-foreground mb-2">Instructions Packaging</Text>
            {assignment?.deliveryMode === "drone" ? (
              <View className="gap-1.5">
                <Text className="text-xs text-muted">• Package must be secured for flight (vibrations)</Text>
                <Text className="text-xs text-muted">• Package must fit the drone compartment</Text>
                <Text className="text-xs text-muted">• QR label mandatory on package</Text>
              </View>
            ) : (
              <Text className="text-xs text-muted">Protect the item with suitable packaging. Transport-specific instructions require a recorded delivery mode.</Text>
            )}
          </View>
        )}

        {/* Actions */}
        <View className="mx-4 gap-3">
          {currentStatus === "initiated" && (
            <TouchableOpacity
              className="bg-primary rounded-xl py-4 items-center"
              activeOpacity={0.8}
              disabled={transitionOrder.isPending}
              onPress={handleValidateOrder}
            >
              <Text className="text-white font-bold text-base">Validate Order</Text>
            </TouchableOpacity>
          )}

          {currentStatus === "validated" && (
            <TouchableOpacity
              className="bg-warning rounded-xl py-4 items-center"
              activeOpacity={0.8}
              disabled={transitionOrder.isPending}
              onPress={handleStartPreparing}
            >
              <Text className="text-white font-bold text-base">Start Preparation</Text>
            </TouchableOpacity>
          )}

          {currentStatus === "preparing" && (
            <TouchableOpacity
              className="bg-success rounded-xl py-4 items-center"
              activeOpacity={0.8}
              disabled={transitionOrder.isPending}
              onPress={handleMarkReady}
            >
              <Text className="text-white font-bold text-base">Mark as Ready (Colet)</Text>
            </TouchableOpacity>
          )}

          {currentStatus === "ready" && (
            <View className="bg-success/10 border border-success/30 rounded-xl p-4 items-center">
              <Text className="text-success font-semibold">
                Waiting for delivery partner
              </Text>
            </View>
          )}

          <Text className="text-sm text-muted px-1">Order issue reporting is unavailable in the app.</Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
