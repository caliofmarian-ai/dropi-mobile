import { useCallback } from "react";
import { useIsFocused } from "@react-navigation/native";
import { Text, View, FlatList, RefreshControl, TouchableOpacity } from "react-native";
import { Link } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { DELIVERY_MODE_INFO, formatMarketplaceOrderTotal } from "@/lib/marketplace-data";
import { b2bDeliveryModeLabel } from "@/shared/b2b-delivery-mode";
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from "@/shared/types";
import type { OrderStatus } from "@/shared/types";
import { trpc } from "@/lib/trpc";

function StatusBadge({ status }: { status: OrderStatus }) {
  const color = ORDER_STATUS_COLORS[status];
  return (
    <View style={{ backgroundColor: color + "20", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
      <Text style={{ color, fontSize: 12, fontWeight: "600" }}>{ORDER_STATUS_LABELS[status]}</Text>
    </View>
  );
}

export default function HistoryScreen() {
  const isFocused = useIsFocused();
  const { user, loading, token } = useDropiAuth();
  const role = user?.dropiRole;
  const viewerId = user?.id;
  const canReadOrders = viewerId != null && Boolean(token) && !loading && (role === "customer" || role === "merchant");
  const ordersQuery = trpc.operations.myOrders.useInfiniteQuery(
    { view: "history", viewerId },
    {
      enabled: canReadOrders,
      networkMode: "always",
      retry: false,
      trpc: { abortOnUnmount: true },
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    },
  );
  const { refetch: refetchOrders } = ordersQuery;
  const refreshOrders = useCallback(() => {
    void refetchOrders({ cancelRefetch: false });
  }, [refetchOrders]);
  useRefreshOnForeground(canReadOrders, refreshOrders);

  if (role === "delivery_partner") {
    if (!isFocused || loading || !token || viewerId == null) return null;
    return <CourierMissionHistory key={viewerId} viewerId={viewerId} />;
  }

  const nextPageFailed = ordersQuery.isFetchNextPageError;
  const errorCode = ordersQuery.error?.data?.code;
  const accessRejected = errorCode === "UNAUTHORIZED" || errorCode === "FORBIDDEN";
  const unavailable = accessRejected || ordersQuery.isPaused || (!nextPageFailed && ordersQuery.isError);
  const showOrderFeedback = canReadOrders && (unavailable || ordersQuery.isPending || ordersQuery.isRefetching);
  const orders = canReadOrders && !accessRejected
    ? ordersQuery.data?.pages.flatMap((page) => page.orders) ?? [] : [];
  const showOlderOrders = canReadOrders && !unavailable && ordersQuery.hasNextPage;
  const orderDetailsRoute = role === "merchant" ? "/merchant-order/[id]" : "/order/[id]";

  return (
    <ScreenContainer className="px-4 pt-4">
      <Text className="text-2xl font-bold text-foreground mb-1">History</Text>
      <Text className="text-sm text-muted mb-4">Past orders and deliveries</Text>
      <FlatList
        data={orders}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={canReadOrders ? (
          <RefreshControl refreshing={ordersQuery.isRefetching} onRefresh={refreshOrders} />
        ) : undefined}
        ListHeaderComponent={canReadOrders && unavailable && orders.length > 0 ? (
          <MarketplaceOrderReadFeedback
            loading={ordersQuery.isFetching}
            loadingMessage="Refreshing orders…"
            unavailableMessage="Could not refresh. Showing previously loaded orders."
            onRetry={refreshOrders}
          />
        ) : null}
        renderItem={({ item }) => (
          <View className="bg-surface border border-border rounded-xl p-4 mb-3">
            <View className="flex-row justify-between items-start mb-2">
              <View className="flex-1">
                <Text className="text-base font-medium text-foreground">{item.merchantName}</Text>
                <Text className="text-xs text-muted mt-0.5">{item.orderUid}</Text>
              </View>
              <StatusBadge status={item.status} />
            </View>
            <View className="flex-row justify-between items-center mt-1">
              <Text className="text-xs text-muted">{new Date(item.createdAt).toLocaleDateString()}</Text>
              <Text className="text-sm font-medium text-foreground">{formatMarketplaceOrderTotal(item)}</Text>
            </View>
            {canReadOrders && !unavailable && (
              <Link href={{ pathname: orderDetailsRoute, params: { id: String(item.id) } }} asChild>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`View order ${item.orderUid}`}
                  className="mt-2 min-h-11 justify-center self-start rounded-lg bg-primary/10 px-3"
                >
                  <Text className="text-sm font-medium text-primary">View order</Text>
                </TouchableOpacity>
              </Link>
            )}
          </View>
        )}
        ListFooterComponent={showOlderOrders ? (
          <View className="items-center gap-2 py-4">
            {nextPageFailed && <Text className="text-sm text-muted">Older orders could not be loaded.</Text>}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={ordersQuery.isFetching}
              onPress={() => { void ordersQuery.fetchNextPage({ cancelRefetch: false }); }}
              className="min-h-11 justify-center rounded-lg bg-primary/10 px-4"
            >
              <Text className="text-sm font-medium text-primary">
                {ordersQuery.isFetchingNextPage ? "Loading older orders…" : nextPageFailed ? "Retry older orders" : "Load older orders"}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
        ListEmptyComponent={showOrderFeedback ? (
          <MarketplaceOrderReadFeedback
            loading={!unavailable || ordersQuery.isFetching}
            unavailableMessage="Order history unavailable"
            onRetry={refreshOrders}
          />
        ) : (
          <View className="items-center py-12"><Text className="text-muted text-base">No history yet</Text></View>
        )}
      />
    </ScreenContainer>
  );
}

function missionCompletionLabel(completedAt: string | null) {
  const completion = completedAt ? new Date(completedAt) : null;
  return completion && Number.isFinite(completion.getTime())
    ? `Completed at ${completion.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
    : "Completion time unavailable";
}

function CourierMissionHistory({ viewerId }: { viewerId: number }) {
  const historyQuery = trpc.operations.myPilotMissionHistory.useInfiniteQuery({ viewerId }, {
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: "always",
    networkMode: "always",
    retry: false,
    trpc: { abortOnUnmount: true },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
  const { refetch } = historyQuery;
  const refresh = useCallback(() => {
    void refetch({ cancelRefetch: false });
  }, [refetch]);
  useRefreshOnForeground(true, refresh);

  const nextPageFailed = historyQuery.isFetchNextPageError;
  const errorCode = historyQuery.error?.data?.code;
  const accessRejected = errorCode === "UNAUTHORIZED" || errorCode === "FORBIDDEN";
  const unavailable = accessRejected || historyQuery.isPaused || (!nextPageFailed && historyQuery.isError);
  const loadingHistory = !unavailable && (historyQuery.isRefetching || historyQuery.isPending);
  const completedMissions = !accessRejected
    ? historyQuery.data?.pages.flatMap((page) => page.missions) ?? [] : [];

  return (
    <ScreenContainer className="px-4 pt-4">
      <Text className="text-2xl font-bold text-foreground mb-1">Mission History</Text>
      <Text className="text-sm text-muted mb-4">Completed B2B deliveries</Text>
      <FlatList
        data={completedMissions}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={historyQuery.isRefetching} onRefresh={refresh} />}
        ListHeaderComponent={completedMissions.length > 0 && (unavailable || historyQuery.isRefetching) ? (
          <MarketplaceOrderReadFeedback
            loading={historyQuery.isFetching}
            loadingMessage="Refreshing mission history. Showing previously loaded missions."
            unavailableMessage="Could not refresh. Showing previously loaded missions."
            onRetry={refresh}
          />
        ) : null}
        renderItem={({ item }) => (
          <View className="bg-surface border border-border rounded-xl p-4 mb-3">
            <View className="flex-row justify-between items-start mb-2">
              <Text className="text-base font-medium text-foreground">{item.merchantName}</Text>
              <View style={{ backgroundColor: "#10B98120", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                <Text style={{ color: "#10B981", fontSize: 12, fontWeight: "600" }}>Completed</Text>
              </View>
            </View>
            <Text className="text-xs text-muted">
              {item.pickupZone.trim() || "Pickup unavailable"} → {item.deliveryZone.trim() || "Destination unavailable"}
            </Text>
            <Text className="text-xs text-muted mt-2">{b2bDeliveryModeLabel(item.recordedDeliveryMode)}</Text>
            <Text className="text-xs text-muted mt-1">
              Assigned vehicle type: {(item.vehicleType && DELIVERY_MODE_INFO[item.vehicleType]?.label) || "Unavailable"}
            </Text>
            <View className="flex-row flex-wrap justify-between items-center mt-2">
              <Text className="text-xs text-muted">{item.time === "—" ? "Duration unavailable" : item.time}</Text>
              <Text className="text-xs text-muted">{missionCompletionLabel(item.completedAt)}</Text>
            </View>
          </View>
        )}
        ListFooterComponent={!unavailable && historyQuery.hasNextPage ? (
          <View className="items-center gap-2 py-4">
            {nextPageFailed && <Text className="text-sm text-muted">Older missions could not be loaded.</Text>}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={historyQuery.isFetching}
              onPress={() => { void historyQuery.fetchNextPage({ cancelRefetch: false }); }}
              className="min-h-11 justify-center rounded-lg bg-primary/10 px-4"
            >
              <Text className="text-sm font-medium text-primary">
                {historyQuery.isFetchingNextPage ? "Loading older missions…" : nextPageFailed ? "Retry older missions" : "Load older missions"}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
        ListEmptyComponent={unavailable || loadingHistory ? (
          <MarketplaceOrderReadFeedback
            loading={loadingHistory}
            loadingMessage="Loading mission history…"
            unavailableMessage="Mission history unavailable"
            onRetry={refresh}
          />
        ) : (
          <View className="items-center py-12"><Text className="text-muted text-base">No completed missions</Text></View>
        )}
      />
    </ScreenContainer>
  );
}
