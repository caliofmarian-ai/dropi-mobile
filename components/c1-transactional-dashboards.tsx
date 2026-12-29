import { FlatList, RefreshControl, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScreenContainer } from "@/components/screen-container";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import { OnboardingNudgeBanner } from "@/components/onboarding-nudge-banner";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { DELIVERY_MODE_INFO, formatMarketplaceMissionMeasurements, formatMarketplaceOrderTotal, marketplaceVehicleAssignmentLabel } from "@/lib/marketplace-data";
import type { DeliveryMode } from "@/lib/marketplace-data";
import { trpc } from "@/lib/trpc";
import { ORDER_STATUS_COLORS, ORDER_STATUS_LABELS } from "@/shared/types";
import type { OrderStatus } from "@/shared/types";

export type C1TransactionalRole = "customer" | "merchant" | "delivery_partner";

function DeliveryModeBadge({ mode }: { mode: DeliveryMode | null }) {
  if (!mode) return <Text className="text-xs text-muted">Transport assignment unavailable</Text>;

  const info = DELIVERY_MODE_INFO[mode];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: info.color + "15", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, marginRight: 6 }}>
      <Text style={{ fontSize: 12 }}>{info.icon}</Text>
      <Text style={{ fontSize: 10, color: info.color, fontWeight: "600", marginLeft: 3 }}>{info.label}</Text>
    </View>
  );
}

function StatusBadge({ status }: { status: OrderStatus }) {
  const color = ORDER_STATUS_COLORS[status];
  return (
    <View style={{ backgroundColor: color + "20", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
      <Text style={{ color, fontSize: 12, fontWeight: "600" }}>{ORDER_STATUS_LABELS[status]}</Text>
    </View>
  );
}

function CustomerDashboard({ viewerId }: { viewerId: number }) {
  const router = useRouter();
  const { user, loading, token, isDemo, isPhantom } = useDropiAuth();
  const isSignedInCustomer = !loading && !!token && user?.channel === "C1"
    && user.dropiRole === "customer" && user.id === viewerId && !isDemo && !isPhantom;
  const ordersQuery = trpc.operations.myOrders.useQuery(
    { includeCompleted: false, viewerId },
    { refetchOnMount: "always" },
  );
  const unavailable = ordersQuery.isError || ordersQuery.isPaused;
  const showOrders = !unavailable && !ordersQuery.isPending;
  const activeOrders = ordersQuery.data?.orders ?? [];
  const checkingAssignment = !ordersQuery.isFetchedAfterMount || ordersQuery.isFetching;
  const canOpenTracking = isSignedInCustomer && ordersQuery.isSuccess && !checkingAssignment && !unavailable;
  const { refetch } = ordersQuery;
  const onRefresh = useCallback(async () => {
    await refetch({ cancelRefetch: false });
  }, [refetch]);
  useRefreshOnForeground(isSignedInCustomer, onRefresh);

  return (
    <ScreenContainer className="px-4 pt-4">
      <OnboardingNudgeBanner />
      <Text className="text-2xl font-bold text-foreground mb-1">My Deliveries</Text>
      {showOrders && <Text className="text-sm text-muted mb-4">{activeOrders.length} active</Text>}
      <FlatList
        data={showOrders ? activeOrders : []}
        keyExtractor={(item) => item.id.toString()}
        refreshControl={<RefreshControl refreshing={ordersQuery.isFetching} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: 100 }}
        renderItem={({ item }) => (
          <TouchableOpacity className="bg-surface border border-border rounded-2xl p-4 mb-3" activeOpacity={0.7} onPress={() => router.push(`/order/${item.id}`)}>
            <View className="flex-row justify-between items-start mb-2">
              <View className="flex-1">
                <Text className="text-base font-semibold text-foreground">{item.merchantName}</Text>
                <Text className="text-xs text-muted mt-0.5">{item.orderUid}</Text>
              </View>
              <StatusBadge status={item.status} />
            </View>
            <View className="flex-row justify-between items-center mt-2">
              <Text className="text-sm text-muted" numberOfLines={1} style={{ flex: 1 }}>{item.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}</Text>
              <Text className="text-sm font-medium text-foreground ml-2">{formatMarketplaceOrderTotal(item)}</Text>
            </View>
            <View className="flex-row items-center mt-2">
              {checkingAssignment ? (
                <Text accessibilityLiveRegion="polite" className="text-xs text-muted">Checking vehicle assignment…</Text>
              ) : (
                <>
                  <DeliveryModeBadge mode={item.transportAssignment?.deliveryMode ?? null} />
                  {item.transportAssignment && (
                    <Text style={{ fontSize: 10, color: "#6B7280" }}>{item.transportAssignment.vehicleId}</Text>
                  )}
                </>
              )}
            </View>
            {canOpenTracking && item.status === "in_execution" && (
              <TouchableOpacity
                accessibilityRole="button"
                className="mt-3 min-h-11 justify-center bg-primary/10 rounded-lg px-3 py-2"
                activeOpacity={0.7}
                onPress={() => router.push({ pathname: "/pilot/live-tracking", params: { deliveryId: String(item.id), target: "order" } } as any)}
              >
                <Text className="text-primary text-sm font-medium">
                  Open live tracking →
                </Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        )}
        ListEmptyComponent={showOrders ? (
          <View className="items-center py-12"><Text className="text-muted text-base">No active deliveries</Text></View>
        ) : (
          <MarketplaceOrderReadFeedback
            loading={!unavailable || ordersQuery.isFetching}
            unavailableMessage="Deliveries unavailable"
            onRetry={onRefresh}
          />
        )}
      />
    </ScreenContainer>
  );
}

function MerchantDashboard({ viewerId }: { viewerId: number }) {
  const router = useRouter();
  const [view, setView] = useState<"merchant_queue" | "merchant_delivery">("merchant_queue");
  const isDelivery = view === "merchant_delivery";
  const ordersQuery = trpc.operations.myOrders.useInfiniteQuery(
    { view, viewerId },
    {
      networkMode: "always",
      retry: false,
      refetchOnMount: "always",
      trpc: { abortOnUnmount: true },
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    },
  );
  const nextPageFailed = ordersQuery.isFetchNextPageError;
  const unavailable = ordersQuery.isPaused || (!nextPageFailed && ordersQuery.isError);
  const showOrders = !unavailable && !ordersQuery.isPending;
  const allOrders = ordersQuery.data?.pages.flatMap((page) => page.orders) ?? [];
  const { refetch } = ordersQuery;
  const onRefresh = useCallback(async () => {
    await refetch({ cancelRefetch: false });
  }, [refetch]);
  useRefreshOnForeground(isDelivery, onRefresh);
  const checkingAssignment = !ordersQuery.isFetchedAfterMount || ordersQuery.isRefetching;
  const sections = isDelivery
    ? (["accepted", "in_execution", "fallback"] as const).map((status) => ({
        title: ORDER_STATUS_LABELS[status],
        data: allOrders.filter((order) => order.status === status),
        color: ORDER_STATUS_COLORS[status],
      }))
    : [
        { title: "New Orders", data: allOrders.filter((order) => order.status === "initiated" || order.status === "validated"), color: "#0066FF" },
        { title: "Preparing", data: allOrders.filter((order) => order.status === "preparing"), color: "#F59E0B" },
        { title: "Ready for Pickup", data: allOrders.filter((order) => order.status === "ready"), color: "#10B981" },
      ];

  return (
    <ScreenContainer className="px-4 pt-4">
      <OnboardingNudgeBanner />
      <View className="mb-1 flex-row flex-wrap items-center justify-between gap-x-4">
        <Text className="text-2xl font-bold text-foreground">Order Queue</Text>
        <TouchableOpacity
          accessibilityRole="button"
          className="min-h-11 justify-center"
          onPress={() => router.push("/merchant/dashboard")}
        >
          <Text className="font-semibold text-primary">Manage store</Text>
        </TouchableOpacity>
      </View>
      <View className="mb-3 flex-row flex-wrap gap-2">
        {([
          { value: "merchant_queue", label: "Preparation" },
          { value: "merchant_delivery", label: "In delivery" },
        ] as const).map(({ value, label }) => (
          <TouchableOpacity
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: view === value }}
            className={view === value
              ? "min-h-11 justify-center rounded-lg border border-primary bg-primary/10 px-3"
              : "min-h-11 justify-center rounded-lg border border-border px-3"}
            onPress={() => setView(value)}
          >
            <Text className="text-sm font-semibold text-foreground">{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {showOrders && <Text className="text-sm text-muted mb-4">{allOrders.length} loaded orders</Text>}
      <FlatList
        data={showOrders ? sections : []}
        keyExtractor={(item) => item.title}
        refreshControl={<RefreshControl refreshing={ordersQuery.isFetching} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: 100 }}
        ListEmptyComponent={(
          <MarketplaceOrderReadFeedback
            loading={!unavailable || ordersQuery.isFetching}
            unavailableMessage={isDelivery ? "Delivery orders unavailable" : "Order queue unavailable"}
            onRetry={onRefresh}
          />
        )}
        ListFooterComponent={showOrders && ordersQuery.hasNextPage ? (
          <TouchableOpacity
            accessibilityRole="button"
            className="min-h-11 self-start justify-center rounded-lg border border-border px-3"
            disabled={ordersQuery.isFetching}
            onPress={() => void ordersQuery.fetchNextPage({ cancelRefetch: false })}
          >
            <Text className="text-sm font-semibold text-primary">
              {ordersQuery.isFetchingNextPage ? "Loading orders…" : nextPageFailed ? "Retry older orders" : "Load older orders"}
            </Text>
          </TouchableOpacity>
        ) : null}
        renderItem={({ item: section }) => (
          <View className="mb-5">
            <View className="flex-row items-center mb-2">
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: section.color, marginRight: 8 }} />
              <Text className="text-base font-semibold text-foreground">{section.title}</Text>
              <Text className="text-sm text-muted ml-2">({section.data.length})</Text>
            </View>
            {section.data.map((order) => (
              <TouchableOpacity
                key={order.id}
                accessibilityRole="button"
                accessibilityLabel={`View order ${order.orderUid}`}
                className="bg-surface border border-border rounded-xl p-4 mb-2"
                activeOpacity={0.7}
                onPress={() => router.push(`/merchant-order/${order.id}`)}
              >
                <View className="flex-row justify-between items-center">
                  <View className="flex-1">
                    <Text className="text-sm font-medium text-foreground">{order.orderUid}</Text>
                    <Text className="text-xs text-muted mt-1">{order.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}</Text>
                  </View>
                  <Text className="text-sm font-medium text-foreground">{formatMarketplaceOrderTotal(order)}</Text>
                </View>
                {isDelivery && (
                  <Text className="text-xs text-muted mt-2">
                    {checkingAssignment
                      ? "Checking vehicle assignment…"
                      : marketplaceVehicleAssignmentLabel(order.transportAssignment ?? {}) ?? "Vehicle assignment unavailable"}
                  </Text>
                )}
              </TouchableOpacity>
            ))}
            {section.data.length === 0 && <Text className="text-xs text-muted italic ml-4">No orders</Text>}
          </View>
        )}
      />
    </ScreenContainer>
  );
}

function DeliveryPartnerDashboard() {
  const router = useRouter();
  const { user, loading, token } = useDropiAuth();
  const viewerId = user?.id;
  const canReadMissions = !loading && Boolean(token) && viewerId != null;
  const missionReadOptions = { enabled: canReadMissions, refetchOnMount: "always" } as const;
  const marketplaceAvailableQuery = trpc.operations.availableMarketplaceOrders.useQuery({ viewerId }, missionReadOptions);
  const marketplaceAssignedQuery = trpc.operations.myMarketplacePilotOrders.useQuery({ viewerId }, missionReadOptions);
  const transitionMarketplaceOrder = trpc.operations.transitionOrder.useMutation({
    onSuccess: async () => {
      await Promise.all([marketplaceAvailableQuery.refetch(), marketplaceAssignedQuery.refetch()]);
    },
  });
  const readyOrders = canReadMissions && marketplaceAvailableQuery.isSuccess &&
    !marketplaceAvailableQuery.isPaused && !marketplaceAvailableQuery.isFetching && marketplaceAvailableQuery.isFetchedAfterMount
    ? marketplaceAvailableQuery.data.orders : null;
  const assignedOrders = canReadMissions && marketplaceAssignedQuery.isSuccess &&
    !marketplaceAssignedQuery.isPaused && !marketplaceAssignedQuery.isFetching && marketplaceAssignedQuery.isFetchedAfterMount
    ? marketplaceAssignedQuery.data.orders : null;
  const { refetch: refetchAvailable } = marketplaceAvailableQuery;
  const { refetch: refetchAssigned } = marketplaceAssignedQuery;
  const onRefresh = useCallback(async () => {
    if (!canReadMissions) return;
    await Promise.all([refetchAvailable({ cancelRefetch: false }), refetchAssigned({ cancelRefetch: false })]);
  }, [canReadMissions, refetchAvailable, refetchAssigned]);
  useRefreshOnForeground(canReadMissions, onRefresh);
  const checkingAvailable = !marketplaceAvailableQuery.isPaused
    && (marketplaceAvailableQuery.isFetching || (!marketplaceAvailableQuery.isError && !marketplaceAvailableQuery.isFetchedAfterMount));
  const checkingAssigned = !marketplaceAssignedQuery.isPaused
    && (marketplaceAssignedQuery.isFetching || (!marketplaceAssignedQuery.isError && !marketplaceAssignedQuery.isFetchedAfterMount));
  const isUnverified = user && !(user as any).isVerified;

  return (
    <ScreenContainer className="px-4 pt-4">
      {isUnverified && (
        <View style={{ backgroundColor: "#FEF3C7", borderWidth: 1, borderColor: "#F59E0B", borderRadius: 12, padding: 14, marginBottom: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
            <Text style={{ fontSize: 16, marginRight: 8 }}>⚠️</Text>
            <Text style={{ fontSize: 14, fontWeight: "700", color: "#92400E" }}>Verification Required</Text>
          </View>
          <Text style={{ fontSize: 12, color: "#78350F", lineHeight: 18 }}>
            Your account is not yet verified. Please submit your documents from Profile → Documents to start accepting Marketplace missions.
          </Text>
        </View>
      )}
      <OnboardingNudgeBanner />
      <View className="flex-row justify-between items-center mb-1">
        <Text className="text-2xl font-bold text-foreground">Mission Radar</Text>
        <TouchableOpacity
          style={{ backgroundColor: "#0066FF15", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 }}
          onPress={() => router.push("/pilot/leaderboard")}
        >
          <Text style={{ color: "#0066FF", fontSize: 12, fontWeight: "600" }}>🏆 Leaderboard</Text>
        </TouchableOpacity>
      </View>
      {readyOrders && (
        <Text className="text-sm text-muted mb-4">{readyOrders.length} Marketplace missions available</Text>
      )}

      <FlatList
        data={readyOrders ?? []}
        keyExtractor={(item) => `market-ready-${item.id}`}
        refreshControl={<RefreshControl refreshing={marketplaceAvailableQuery.isFetching || marketplaceAssignedQuery.isFetching} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: 100 }}
        ListHeaderComponent={
          <>
            {canReadMissions && (
              <View className="mb-4">
                <Text className="text-base font-semibold text-foreground mb-2">My Marketplace Deliveries</Text>
                {assignedOrders === null && (
                  <MarketplaceOrderReadFeedback
                    loading={checkingAssigned}
                    loadingMessage="Checking assigned Marketplace deliveries…"
                    unavailableMessage="Assigned Marketplace deliveries unavailable"
                    onRetry={() => void marketplaceAssignedQuery.refetch()}
                  />
                )}
                {assignedOrders?.length === 0 && (
                  <Text className="text-sm text-muted">No assigned Marketplace deliveries</Text>
                )}
                {assignedOrders?.slice(0, 5).map((item) => (
                  <View key={`market-assigned-${item.id}`} className="bg-surface border border-border rounded-xl p-3 mb-2">
                    <View className="flex-row justify-between items-start">
                      <View className="flex-1">
                        <Text className="text-sm font-semibold text-foreground">{item.merchantName}</Text>
                        <Text className="text-xs text-muted mt-1">{item.orderUid}</Text>
                        {item.isOwnerQaFixture ? (
                          <Text className="text-xs text-primary font-bold mt-1">{item.ownerQaLabel}</Text>
                        ) : null}
                        <Text className="text-xs text-muted mt-1">
                          {marketplaceVehicleAssignmentLabel(item) ?? "Vehicle assignment unavailable"}
                          {" · "}{item.status.replace(/_/g, " ").toUpperCase()}
                        </Text>
                      </View>
                      {(item.status === "accepted" || item.status === "in_execution") && (
                        <TouchableOpacity
                          className="bg-primary/10 rounded-lg px-3 py-2"
                          onPress={() => router.push({ pathname: "/pilot/live-tracking", params: { deliveryId: String(item.id), target: "order" } } as any)}
                        >
                          <Text className="text-primary text-xs font-semibold">Live Track</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    {item.status === "accepted" && (
                      <TouchableOpacity
                        className="bg-primary rounded-lg py-2 items-center mt-3"
                        disabled={transitionMarketplaceOrder.isPending}
                        onPress={() => transitionMarketplaceOrder.mutate({ orderId: item.id, newStatus: "in_execution" })}
                      >
                        <Text className="text-white text-sm font-bold">Confirm pickup & start delivery</Text>
                      </TouchableOpacity>
                    )}
                    {item.status === "in_execution" && marketplaceVehicleAssignmentLabel(item) && (
                      <TouchableOpacity
                        className="bg-primary/10 border border-primary rounded-lg py-2 items-center mt-3"
                        onPress={() => router.push({
                          pathname: "/pilot/broadcast",
                          params: {
                            deliveryId: String(item.id),
                            target: "order",
                          },
                        } as any)}
                      >
                        <Text className="text-primary text-sm font-bold">📡 Broadcast Position</Text>
                      </TouchableOpacity>
                    )}
                    {(item.status === "in_execution" || item.status === "fallback") && (
                      <TouchableOpacity
                        className="bg-success rounded-lg py-2 items-center mt-3"
                        onPress={() => router.push({ pathname: "/pilot/complete-order", params: { orderId: String(item.id) } } as any)}
                      >
                        <Text className="text-white text-sm font-bold">Record proof & complete</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>
            )}
            <Text className="text-base font-semibold text-foreground mb-2">Marketplace — READY</Text>
          </>
        }
        renderItem={({ item }) => (
          <View className="bg-surface border border-border rounded-xl p-3 mb-2">
            <View className="flex-row items-start justify-between gap-2">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">{item.merchantName}</Text>
                <Text className="text-xs text-muted mt-1">{item.orderUid}</Text>
              </View>
              {item.isOwnerQaFixture ? (
                <View className="bg-primary/10 border border-primary rounded-lg px-2 py-1">
                  <Text className="text-primary text-xs font-bold">OWNER QA</Text>
                </View>
              ) : null}
            </View>
            {item.isOwnerQaFixture ? (
              <Text className="text-xs text-primary font-bold mt-2">{item.ownerQaLabel}</Text>
            ) : null}
            <Text className="text-xs text-muted mt-1">
              {marketplaceVehicleAssignmentLabel(item) ?? "Vehicle assignment pending"}
              {marketplaceVehicleAssignmentLabel(item) ? ` · ${item.vehicleId}` : ""}
              {" · "}{formatMarketplaceMissionMeasurements(item)}
            </Text>
            <Text className="text-xs text-muted mt-1">
              {item.pickupZone.trim() || "Pickup unavailable"} → {item.deliveryZone.trim() || "Destination unavailable"}
            </Text>
            <TouchableOpacity
              className="bg-success rounded-lg py-2 items-center mt-3"
              activeOpacity={0.8}
              disabled={transitionMarketplaceOrder.isPending}
              onPress={() => transitionMarketplaceOrder.mutate({ orderId: item.id, newStatus: "accepted" })}
            >
              <Text className="text-white text-sm font-bold">Accept Voluntarily</Text>
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={canReadMissions ? (
          readyOrders === null ? (
            <MarketplaceOrderReadFeedback
              loading={checkingAvailable}
              loadingMessage="Checking available Marketplace missions…"
              unavailableMessage="Available Marketplace missions unavailable"
              onRetry={() => void marketplaceAvailableQuery.refetch()}
            />
          ) : (
            <View className="items-center py-12">
              <Text className="text-muted text-base">No Marketplace missions available</Text>
            </View>
          )
        ) : null}
      />
    </ScreenContainer>
  );
}

export function C1TransactionalDashboard({ role, viewerId }: { role: C1TransactionalRole; viewerId: number }) {
  switch (role) {
    case "customer":
      return <CustomerDashboard viewerId={viewerId} />;
    case "merchant":
      return <MerchantDashboard viewerId={viewerId} />;
    case "delivery_partner":
      return <DeliveryPartnerDashboard />;
  }
}
