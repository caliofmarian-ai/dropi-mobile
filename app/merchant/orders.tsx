/**
 * Merchant Orders Screen — Sprint E++
 *
 * Real-time B2B delivery list with status filters, tracking codes,
 * expandable details with recorded delivery times.
 */
import { useState, useCallback } from "react";
import { Text, View, TouchableOpacity, ScrollView, RefreshControl, ActivityIndicator, FlatList } from "react-native";
import { useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { ScreenContainer } from "@/components/screen-container";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import { safeGoBack } from "@/lib/safe-back";
import { b2bDeliveryModeLabel } from "@/shared/b2b-delivery-mode";
import { B2B_DELIVERY_STATUS_LABELS, isB2bDeliveryInProgress } from "@/shared/b2b-delivery-status";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";

type DeliveryStatus = keyof typeof B2B_DELIVERY_STATUS_LABELS;

const STATUS_CONFIG: Record<DeliveryStatus, { label: string; color: string; icon: string }> = {
  pending: { label: B2B_DELIVERY_STATUS_LABELS.pending, color: "#F59E0B", icon: "⏳" },
  assigned: { label: B2B_DELIVERY_STATUS_LABELS.assigned, color: "#3B82F6", icon: "👤" },
  pickup_enroute: { label: B2B_DELIVERY_STATUS_LABELS.pickup_enroute, color: "#8B5CF6", icon: "↗" },
  picked_up: { label: B2B_DELIVERY_STATUS_LABELS.picked_up, color: "#6366F1", icon: "📦" },
  in_transit: { label: B2B_DELIVERY_STATUS_LABELS.in_transit, color: "#0a7ea4", icon: "→" },
  delivered: { label: B2B_DELIVERY_STATUS_LABELS.delivered, color: "#22C55E", icon: "✓" },
  cancelled: { label: B2B_DELIVERY_STATUS_LABELS.cancelled, color: "#6B7280", icon: "✗" },
  failed: { label: B2B_DELIVERY_STATUS_LABELS.failed, color: "#EF4444", icon: "⚠" },
};

const FILTER_OPTIONS: { value: DeliveryStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "in_transit", label: "In Transit" },
  { value: "delivered", label: "Delivered" },
  { value: "failed", label: "Failed" },
];

export default function MerchantOrdersScreen() {
  const router = useRouter();
  const { user, token, loading, isDemo, isPhantom } = useDropiAuth();
  const canReadOrders = user?.channel === "C1" && user.dropiRole === "merchant" && !!token && !isDemo && !isPhantom;
  if (!loading && canReadOrders) {
    return <MerchantOrders key={user.id} viewerId={user.id} />;
  }
  return (
    <ScreenContainer>
      <View className="flex-1 items-center justify-center px-6 gap-3">
        {loading ? <ActivityIndicator size="large" /> : (
          <Text className="text-muted text-center">Sign in with your merchant account to view B2B orders.</Text>
        )}
        <TouchableOpacity onPress={() => safeGoBack(router)}>
          <Text className="text-primary">← Back</Text>
        </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
}

function MerchantOrders({ viewerId }: { viewerId: number }) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const [statusFilter, setStatusFilter] = useState<DeliveryStatus | "all">("all");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const deliveriesQuery = trpc.b2bDelivery.list.useQuery(
    { viewerId, status: statusFilter === "all" ? undefined : statusFilter, includeStatusSummary: true },
    {
      enabled: isFocused,
      gcTime: 0,
      staleTime: 0,
      refetchOnMount: "always",
      refetchInterval: isFocused ? 15000 : false,
      networkMode: "always",
      retry: false,
      trpc: { abortOnUnmount: true },
    },
  );

  const { isSuccess, isPaused, isError, isFetching, refetch } = deliveriesQuery;
  const refresh = useCallback(() => { void refetch({ cancelRefetch: false }); }, [refetch]);
  const onPullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch({ cancelRefetch: false });
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);
  useRefreshOnForeground(isFocused, refresh);
  const orders = isSuccess && !isPaused ? deliveriesQuery.data : undefined;
  const deliveries = orders?.deliveries ?? [];

  const statusSummary = orders?.statusSummary;

  const renderDeliveryItem = ({ item }: { item: typeof deliveries[0] }) => {
    const config = STATUS_CONFIG[item.status as DeliveryStatus];
    const isExpanded = expandedId === item.id;

    return (
      <View style={{ marginBottom: 8 }}>
        <TouchableOpacity
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          onPress={() => setExpandedId(isExpanded ? null : item.id)}
          className="bg-surface border border-border rounded-xl p-4"
        >
          {/* Header Row */}
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1">
              <Text style={{ fontSize: 18, marginRight: 8 }}>{config.icon}</Text>
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
                  {item.trackingCode}
                </Text>
                <Text className="text-xs text-muted mt-0.5" numberOfLines={1}>
                  Order: {item.externalOrderId || "N/A"}
                </Text>
              </View>
            </View>
            <View style={{ backgroundColor: config.color + "20", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
              <Text style={{ color: config.color, fontSize: 10, fontWeight: "700" }}>{config.label}</Text>
            </View>
          </View>

          {/* Addresses */}
          <View className="mt-3 gap-1.5">
            <View className="flex-row items-center">
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: "#22C55E", marginRight: 8 }} />
              <Text className="text-xs text-muted flex-1" numberOfLines={1}>{item.pickupAddress}</Text>
            </View>
            <View className="flex-row items-center">
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: "#EF4444", marginRight: 8 }} />
              <Text className="text-xs text-muted flex-1" numberOfLines={1}>{item.deliveryAddress}</Text>
            </View>
          </View>

          {/* Bottom Row */}
          <View className="flex-row flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-border/50">
            <Text className="text-xs text-muted">
              {b2bDeliveryModeLabel(item.deliveryMode)}
            </Text>
            <Text className="text-xs text-muted">
              {item.quotedPrice ? `${item.quotedPrice} ${item.currency || "RON"}` : "—"}
            </Text>
            <Text className="text-xs text-muted">
              {new Date(item.createdAt).toLocaleDateString()}
            </Text>
          </View>

          {/* Expanded Detail */}
          {isExpanded && (
            <View className="mt-3 pt-3 border-t border-border">
              <Text className="text-xs font-semibold text-foreground mb-2">Recorded delivery times</Text>
              <View className="gap-1.5 mb-3">
                {([
                  ["Order received", item.createdAt],
                  ["Pickup", item.actualPickupAt],
                  ["Delivery", item.actualDeliveryAt],
                  ["Last updated", item.updatedAt],
                ] as const).map(([label, at]) => (
                  <View key={label} className="flex-row flex-wrap justify-between gap-x-3">
                    <Text className="text-xs text-muted">{label}</Text>
                    <Text className="text-xs text-foreground">{at ? new Date(at).toLocaleString() : "Not recorded"}</Text>
                  </View>
                ))}
              </View>

              {/* Price Info */}
              <View className="flex-row justify-between mb-2">
                <Text className="text-xs text-muted">Quoted Price</Text>
                <Text className="text-xs font-medium text-foreground">{item.quotedPrice || "—"} {item.currency || "RON"}</Text>
              </View>
              {item.finalPrice && (
                <View className="flex-row justify-between mb-2">
                  <Text className="text-xs text-muted">Final Price</Text>
                  <Text className="text-xs font-medium text-foreground">{item.finalPrice} {item.currency || "RON"}</Text>
                </View>
              )}

            </View>
          )}
        </TouchableOpacity>
        {isB2bDeliveryInProgress(item.status) && (
          <TouchableOpacity
            accessibilityRole="button"
            className="mt-2 self-start rounded-lg border border-border px-3 py-2"
            onPress={() => router.push({
              pathname: "/pilot/live-tracking",
              params: { deliveryId: String(item.id), target: "b2b" },
            })}
          >
            <Text className="text-sm font-semibold text-primary">Open live tracking</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <ScreenContainer>
      <View className="flex-1">
        {/* Header */}
        <View className="px-4 pt-4 pb-2 flex-row items-center">
          <TouchableOpacity onPress={() => safeGoBack(router)} style={{ marginRight: 12, padding: 4 }}>
            <Text className="text-primary text-base">← Back</Text>
          </TouchableOpacity>
          <Text className="text-lg font-bold text-foreground flex-1">B2B Orders</Text>
          {orders && <Text className="text-xs text-muted">{orders.total} {statusFilter === "all" ? "total" : "matching"}</Text>}
        </View>

        {/* Stats Row */}
        {statusSummary ? (
          <View className="px-4 mb-3">
            <Text className="mb-1 text-xs text-muted">Store totals</Text>
            <View className="flex-row gap-2">
              <View className="flex-1 bg-primary/10 rounded-xl p-3 items-center">
                <Text style={{ fontSize: 18, fontWeight: "700", color: "#0a7ea4" }}>{statusSummary.active}</Text>
                <Text className="text-xs text-muted text-center">Active</Text>
              </View>
              <View className="flex-1 bg-success/10 rounded-xl p-3 items-center">
                <Text style={{ fontSize: 18, fontWeight: "700", color: "#22C55E" }}>{statusSummary.completed}</Text>
                <Text className="text-xs text-muted text-center">Completed</Text>
              </View>
              <View className="flex-1 bg-error/10 rounded-xl p-3 items-center">
                <Text style={{ fontSize: 18, fontWeight: "700", color: "#EF4444" }}>{statusSummary.failedOrCancelled}</Text>
                <Text className="text-xs text-muted text-center">Failed or cancelled</Text>
              </View>
            </View>
          </View>
        ) : orders && (
          <Text className="px-4 mb-3 text-xs text-muted">Order totals unavailable.</Text>
        )}

        {/* Status Filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="px-4 mb-3" contentContainerStyle={{ gap: 6 }}>
          {FILTER_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => setStatusFilter(opt.value)}
              style={{
                backgroundColor: statusFilter === opt.value ? "#0a7ea4" : "transparent",
                borderWidth: 1,
                borderColor: statusFilter === opt.value ? "#0a7ea4" : "#E5E7EB",
                paddingHorizontal: 14,
                paddingVertical: 6,
                borderRadius: 20,
              }}
            >
              <Text style={{ color: statusFilter === opt.value ? "#fff" : "#687076", fontSize: 12, fontWeight: "600" }}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Delivery List */}
        {isError || isPaused ? (
          <View className="flex-1 items-center justify-center px-6 gap-3">
            <Text className="text-muted text-center">B2B orders unavailable.</Text>
            <TouchableOpacity accessibilityRole="button" onPress={refresh} disabled={isFetching}>
              <Text className="text-primary font-semibold">Retry orders</Text>
            </TouchableOpacity>
          </View>
        ) : !orders ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" />
            <Text className="text-muted text-sm mt-2">Loading orders...</Text>
          </View>
        ) : deliveries.length === 0 ? (
          <View className="flex-1 items-center justify-center px-6">
            <Text style={{ fontSize: 48, marginBottom: 12 }}>📋</Text>
            <Text className="text-lg font-semibold text-foreground mb-1">No Orders Yet</Text>
            <Text className="text-sm text-muted text-center">
              {statusFilter === "all"
                ? "B2B delivery orders will appear here once your external system sends requests via the Logistic API."
                : `No orders with status "${statusFilter}" found.`}
            </Text>
          </View>
        ) : (
          <FlatList
            data={deliveries}
            renderItem={renderDeliveryItem}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} />}
          />
        )}
      </View>
    </ScreenContainer>
  );
}
