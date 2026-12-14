import { useCallback } from "react";
import { Text, View, ScrollView, TouchableOpacity, Alert, RefreshControl } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import { useColors } from "@/hooks/use-colors";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { DELIVERY_MODE_INFO, formatMarketplaceOrderStops, formatMarketplaceOrderTotal, formatRecordedPackageWeight } from "@/lib/marketplace-data";
import { getMarketplaceOrderHistoryLabel } from "@/lib/marketplace-order-history";
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from "@/shared/types";
import type { OrderStatus } from "@/shared/types";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";
import { useDropiAuth } from "@/lib/auth-context";

const TIMELINE_STEPS: OrderStatus[] = ["initiated", "validated", "preparing", "ready", "accepted", "in_execution", "completed"];

const VEHICLE_ICONS: Record<string, string> = {
  drone: "🚁",
  auto: "🚗",
  van: "🚐",
  ebike: "🚲",
};

const RECEPTION_LABELS: Record<string, string> = {
  personal: "🤝 Personal handoff",
  door: "🚪 At the door",
  gate: "🏠 At the gate",
  yard: "🌳 In the yard",
  droneport: "🏗️ DronePort Pickup",
};

function getActiveDeliveryMessage(vehicleType: string | null | undefined): string {
  switch (vehicleType) {
    case "drone":
      return "Drone leg in progress";
    case "auto":
      return "Car leg in progress";
    case "van":
      return "Van leg in progress";
    case "ebike":
      return "E-bike leg in progress";
    default:
      return "Delivery in progress";
  }
}

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useColors();
  const { user } = useDropiAuth();
  const orderId = Number(id);
  const viewerId = user?.id;
  const canReadOrder = viewerId != null && Number.isSafeInteger(orderId) && orderId > 0;
  const orderQuery = trpc.operations.myOrderById.useQuery(
    { id: orderId, viewerId },
    { enabled: canReadOrder },
  );
  const timelineQuery = trpc.operations.myOrderTimeline.useQuery(
    { orderId, viewerId },
    { enabled: canReadOrder },
  );
  const traceQuery = trpc.operations.myOrderTrace.useQuery(
    { orderId, viewerId },
    { enabled: canReadOrder },
  );
  const confirmReceipt = trpc.operations.confirmOrderReceipt.useMutation({
    onSuccess: async () => { await traceQuery.refetch(); },
  });
  const transitionOrder = trpc.operations.transitionOrder.useMutation({
    onSuccess: async () => {
      await Promise.all([orderQuery.refetch(), timelineQuery.refetch()]);
    },
  });
  const order = orderQuery.data;

  const unavailable = orderQuery.isError || orderQuery.isPaused;
  const showOrderFeedback = canReadOrder && (unavailable || orderQuery.isPending);

  const { refetch: refetchOrder } = orderQuery;
  const { refetch: refetchTimeline } = timelineQuery;
  const { refetch: refetchTrace } = traceQuery;
  const refreshOrder = useCallback(() => {
    void Promise.all([
      refetchOrder({ cancelRefetch: false }),
      refetchTimeline({ cancelRefetch: false }),
      refetchTrace({ cancelRefetch: false }),
    ]);
  }, [refetchOrder, refetchTimeline, refetchTrace]);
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

  // Completion can follow a fallback, so the final status alone does not establish a linear history.
  const currentStep = order.status === "completed" ? -1 : TIMELINE_STEPS.indexOf(order.status);
  const stops = formatMarketplaceOrderStops(order);
  const assignment = order.transportAssignment;
  const modeInfo = assignment ? DELIVERY_MODE_INFO[assignment.deliveryMode] : null;
  const routeColor = modeInfo?.color ?? colors.border;
  const canCancel = ["initiated", "validated", "preparing", "ready"].includes(order.status);
  const auditEvents = timelineQuery.isSuccess && !timelineQuery.isPaused ? timelineQuery.data.events : undefined;
  const operationalTrace = traceQuery.isSuccess && !traceQuery.isPaused ? traceQuery.data : undefined;
  const latestProof = operationalTrace?.proofs?.[operationalTrace.proofs.length - 1] ?? null;
  const recipientConfirmed = latestProof?.attestations?.some((attestation) => attestation.attestationKind === "recipient_confirmed") ?? false;

  const handleCancel = () => {
    Alert.alert(
      "Cancel Order",
      "Cancel this order before a delivery partner accepts it?",
      [
        { text: "Keep Order", style: "cancel" },
        {
          text: "Cancel Order", style: "destructive",
          onPress: async () => {
            try {
              await transitionOrder.mutateAsync({
                orderId,
                newStatus: "cancelled",
                reason: "Cancelled by customer before pilot acceptance",
              });
            } catch (error: any) {
              Alert.alert("Cancellation blocked", error?.message || "Order could not be cancelled.");
            }
          },
        },
      ],
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={(
          <RefreshControl
            refreshing={orderQuery.isFetching || timelineQuery.isFetching || traceQuery.isFetching}
            onRefresh={refreshOrder}
          />
        )}
      >
        {/* Header */}
        <View className="px-4 pt-4 pb-3 flex-row items-center">
          <TouchableOpacity onPress={() => safeGoBack(router)} className="mr-3 p-2">
            <Text className="text-primary text-base">← Back</Text>
          </TouchableOpacity>
          <Text className="text-lg font-bold text-foreground flex-1">{order.orderUid}</Text>
        </View>

        {/* Status Card */}
        <View className="mx-4 bg-surface border border-border rounded-2xl p-4 mb-4">
          <View className="flex-row justify-between items-center mb-3">
            <Text className="text-base font-semibold text-foreground">{order.merchantName}</Text>
            <View style={{ backgroundColor: ORDER_STATUS_COLORS[order.status] + "20", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
              <Text style={{ color: ORDER_STATUS_COLORS[order.status], fontSize: 12, fontWeight: "600" }}>
                {ORDER_STATUS_LABELS[order.status]}
              </Text>
            </View>
          </View>

          {order.status === "in_execution" && (
            <View className="bg-primary/10 rounded-xl p-3 mb-3">
              <Text className="text-primary font-semibold text-sm">
                {getActiveDeliveryMessage(assignment?.vehicleType)}
              </Text>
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
            </View>
          )}

          <Text className="text-sm text-muted">Pickup from: {stops.pickup}</Text>
          <Text className="text-sm text-muted mt-1">Delivery to: {stops.destination}</Text>
        </View>

        {/* Delivery Route Card */}
        <View className="mx-4 mb-4">
          <View
            style={{
              backgroundColor: modeInfo ? routeColor + "10" : colors.surface,
              borderRadius: 16,
              padding: 16,
              borderWidth: 1.5,
              borderColor: modeInfo ? routeColor + "40" : colors.border,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.foreground, marginBottom: 10 }}>
              Delivery Route
            </Text>

            {assignment && modeInfo ? (
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text style={{ fontSize: 28 }}>{VEHICLE_ICONS[assignment.vehicleType]}</Text>
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: routeColor }}>{modeInfo.label}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>Recorded vehicle: {assignment.vehicleId}</Text>
                  {order.pilotName && <Text style={{ fontSize: 12, color: colors.muted }}>Pilot: {order.pilotName}</Text>}
                </View>
              </View>
            ) : (
              <Text style={{ fontSize: 13, color: colors.muted }}>Transport assignment unavailable</Text>
            )}

            {order.status === "fallback" && (
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>Fallback transport unavailable</Text>
            )}

            {latestProof && (
              <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 0.5, borderTopColor: colors.border }}>
                <Text style={{ fontSize: 11, color: colors.muted, fontWeight: "600" }}>RECORDED RECEPTION:</Text>
                <Text style={{ fontSize: 13, color: colors.foreground, marginTop: 4 }}>
                  {latestProof.receptionMethod.replace(/_/g, " ")}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Progress Timeline */}
        <View className="mx-4 mb-4">
          <Text className="text-base font-semibold text-foreground mb-3">Order Progress</Text>
          {currentStep < 0 ? (
            <Text className="text-sm font-semibold text-foreground">{ORDER_STATUS_LABELS[order.status]}</Text>
          ) : TIMELINE_STEPS.map((step, index) => {
            const isCompleted = index <= currentStep;
            const isCurrent = index === currentStep;
            return (
              <View key={step} className="flex-row items-start mb-0">
                <View className="items-center mr-3">
                  <View
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      backgroundColor: isCompleted ? colors.primary : colors.border,
                      borderWidth: isCurrent ? 3 : 0,
                      borderColor: colors.primary,
                    }}
                  />
                  {index < TIMELINE_STEPS.length - 1 && (
                    <View
                      style={{
                        width: 2,
                        height: 24,
                        backgroundColor: index < currentStep ? colors.primary : colors.border,
                      }}
                    />
                  )}
                </View>
                <Text
                  className={`text-sm pb-4 ${isCurrent ? "font-semibold text-foreground" : isCompleted ? "text-foreground" : "text-muted"}`}
                >
                  {ORDER_STATUS_LABELS[step]}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Verified audit history */}
        <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
          <Text className="text-base font-semibold text-foreground mb-2">Verified History</Text>
          {!auditEvents ? (
            <MarketplaceOrderReadFeedback
              loading={!timelineQuery.isPaused && (timelineQuery.isPending || timelineQuery.isFetching)}
              loadingMessage="Loading order history…"
              unavailableMessage="Order history unavailable"
              onRetry={() => { void timelineQuery.refetch(); }}
            />
          ) : auditEvents.length === 0 ? (
            <Text className="text-xs text-muted">No audit events recorded yet.</Text>
          ) : (
            auditEvents.slice(0, 12).map((event) => (
              <View key={event.id} className="py-2 border-b border-border">
                <Text className="text-sm text-foreground">
                  {getMarketplaceOrderHistoryLabel(event.action, event.details)}
                </Text>
                <Text className="text-xs text-muted">
                  {event.actorRole} • {new Date(event.createdAt).toLocaleString()}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Items */}
        <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
          <Text className="text-base font-semibold text-foreground mb-2">Products</Text>
          {order.items.map((item, idx) => (
            <View key={idx} className="flex-row justify-between py-1.5">
              <Text className="text-sm text-foreground">{item.quantity}x {item.name}</Text>
              {item.weight && <Text className="text-xs text-muted">{item.weight} kg</Text>}
            </View>
          ))}
          <View className="border-t border-border mt-2 pt-2">
            <View className="flex-row justify-between">
              <Text className="text-sm text-muted">Total weight</Text>
              <Text className="text-sm text-foreground">{formatRecordedPackageWeight(order.packageWeight)}</Text>
            </View>
            <View className="flex-row justify-between mt-1">
              <Text className="text-sm font-medium text-foreground">Total</Text>
              <Text className="text-sm font-bold text-primary">{formatMarketplaceOrderTotal(order)}</Text>
            </View>
          </View>
        </View>

        {/* Persisted operational trace — never a simulated route */}
        <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
          <Text className="text-base font-semibold text-foreground mb-2">Operational Evidence</Text>
          {!operationalTrace ? (
            <MarketplaceOrderReadFeedback
              loading={!traceQuery.isPaused && (traceQuery.isPending || traceQuery.isFetching)}
              loadingMessage="Loading delivery evidence…"
              unavailableMessage="Operational evidence unavailable"
              onRetry={() => { void traceQuery.refetch(); }}
            />
          ) : (
            <>
              <Text className="text-xs text-muted">
                {operationalTrace.telemetry.length} persisted telemetry samples • {operationalTrace.events.length} custody/lifecycle events
              </Text>
              {operationalTrace.telemetry.length ? (() => {
                const latest = operationalTrace.telemetry[operationalTrace.telemetry.length - 1];
                return (
                  <View className="mt-3">
                    <Text className="text-sm text-foreground">Latest verified position</Text>
                    <Text className="text-xs text-muted mt-1">{latest.latitude.toFixed(6)}, {latest.longitude.toFixed(6)}</Text>
                    <Text className="text-xs text-muted">Speed {latest.speed.toFixed(1)} m/s • Heading {latest.heading.toFixed(0)}°{latest.altitude == null ? "" : ` • Alt ${latest.altitude.toFixed(0)}m`}</Text>
                    <Text className="text-[10px] text-muted mt-1">Evidence {latest.evidenceHash.slice(0, 16)}…</Text>
                  </View>
                );
              })() : (
                <Text className="text-xs text-muted mt-2">No persisted trajectory samples yet.</Text>
              )}
              {latestProof && (
                <View className="mt-3 pt-3 border-t border-border">
                  <Text className="text-sm font-semibold text-foreground">Proof of delivery</Text>
                  <Text className="text-xs text-muted mt-1">{latestProof.receptionMethod.replace(/_/g, " ")} • {new Date(latestProof.completedAt).toLocaleString()}</Text>
                  <Text className="text-[10px] text-muted mt-1">Proof {latestProof.evidenceHash.slice(0, 16)}…</Text>
                  {user?.id === order.customerId && !recipientConfirmed && (
                    <TouchableOpacity
                      className="bg-primary rounded-lg py-2 items-center mt-3"
                      disabled={confirmReceipt.isPending}
                      onPress={() => confirmReceipt.mutate({ orderId, proofId: latestProof.id })}
                    >
                      <Text className="text-white text-sm font-semibold">Confirm receipt</Text>
                    </TouchableOpacity>
                  )}
                  {recipientConfirmed && <Text className="text-xs text-success mt-2">Recipient confirmation recorded.</Text>}
                </View>
              )}
            </>
          )}
        </View>

        {canCancel && (
          <View className="mx-4 mb-4">
            <TouchableOpacity
              className="border border-error rounded-xl py-3 items-center"
              activeOpacity={0.8}
              disabled={transitionOrder.isPending}
              onPress={handleCancel}
            >
              <Text className="text-error font-semibold">Cancel Order</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Canonical Info */}
        <View className="mx-4 mb-4">
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 12,
              padding: 12,
              borderWidth: 0.5,
              borderColor: colors.border,
            }}
          >
            <Text style={{ fontSize: 10, color: colors.muted, lineHeight: 16 }}>
              Marketplace badges describe possible transport modes. This screen shows the transport assignment recorded for the order.
            </Text>
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
