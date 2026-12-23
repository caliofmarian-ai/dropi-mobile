import { useCallback } from "react";
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { DELIVERY_MODE_INFO, formatRecordedPackageWeight, marketplaceVehicleAssignmentLabel } from "@/lib/marketplace-data";
import { trpc } from "@/lib/trpc";
import { b2bDeliveryModeLabel } from "@/shared/b2b-delivery-mode";
import { b2bDeliveryStatusLabel, isB2bDeliveryInProgress } from "@/shared/b2b-delivery-status";

function StatusPill({ label, color }: { label: string; color: string }) {
  return (
    <View style={{ backgroundColor: color + "18", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
      <Text style={{ color, fontSize: 10, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

function AssignedDeliveriesReadState({ label, unavailable, retrying, onRetry }: {
  label: string;
  unavailable: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <View className="mb-4 rounded-2xl border border-border bg-surface px-4 py-3">
      <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
        {unavailable && !retrying ? `${label} unavailable` : `Loading ${label}…`}
      </Text>
      {unavailable && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Retry ${label}`}
          disabled={retrying}
          className="min-h-11 self-start justify-center"
          onPress={onRetry}
        >
          <Text className="font-semibold text-primary">{retrying ? "Retrying…" : "Retry"}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export default function ActiveMissionScreen() {
  const isFocused = useIsFocused();
  const { user, loading, token } = useDropiAuth();
  const viewerId = user?.id;

  if (!isFocused) return null;

  if (loading || !token || viewerId == null) {
    return (
      <ScreenContainer className="px-4 pt-4">
        <Text className="text-2xl font-bold text-foreground mb-1">Active Deliveries</Text>
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
          {loading ? "Loading account…" : "Sign in to view assigned deliveries."}
        </Text>
      </ScreenContainer>
    );
  }

  return <AssignedDeliveries key={viewerId} viewerId={viewerId} />;
}

const ASSIGNED_DELIVERIES_READ_OPTIONS = {
  gcTime: 0,
  staleTime: 0,
  refetchOnMount: "always",
  networkMode: "always",
  retry: false,
  trpc: { abortOnUnmount: true },
} as const;

function AssignedDeliveries({ viewerId }: { viewerId: number }) {
  const router = useRouter();
  const colors = useColors();
  const marketplaceQuery = trpc.operations.myMarketplacePilotOrders.useQuery(
    { viewerId }, ASSIGNED_DELIVERIES_READ_OPTIONS,
  );
  const b2bQuery = trpc.operations.myPilotMissions.useQuery(
    { viewerId }, ASSIGNED_DELIVERIES_READ_OPTIONS,
  );
  const { refetch: refetchMarketplace } = marketplaceQuery;
  const { refetch: refetchB2b } = b2bQuery;
  const refresh = useCallback(() => {
    void refetchMarketplace({ cancelRefetch: false });
    void refetchB2b({ cancelRefetch: false });
  }, [refetchMarketplace, refetchB2b]);
  useRefreshOnForeground(true, refresh);

  const marketplaceUnavailable = marketplaceQuery.isError || marketplaceQuery.isPaused;
  const b2bUnavailable = b2bQuery.isError || b2bQuery.isPaused;
  const hasMarketplaceResult = marketplaceQuery.isSuccess && !marketplaceUnavailable && !marketplaceQuery.isFetching;
  const hasB2bResult = b2bQuery.isSuccess && !b2bUnavailable && !b2bQuery.isFetching;
  const marketplaceDeliveries = hasMarketplaceResult ? marketplaceQuery.data.orders : [];
  const b2bMissions = hasB2bResult
    ? b2bQuery.data.missions.filter((mission) => mission.status !== "available")
    : [];
  const hasCompleteResult = hasMarketplaceResult && hasB2bResult;
  const assignedCount = marketplaceDeliveries.length + b2bMissions.length;
  const isRefreshing = marketplaceQuery.isFetching || b2bQuery.isFetching;

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refresh} />}
      >
        <View className="flex-row flex-wrap items-center justify-between gap-x-3">
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">Active Deliveries</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ busy: isRefreshing, disabled: isRefreshing }}
            className="min-h-11 justify-center"
            disabled={isRefreshing}
            onPress={refresh}
          >
            <Text className="font-semibold text-primary">
              {isRefreshing ? "Checking deliveries…" : "Refresh deliveries"}
            </Text>
          </TouchableOpacity>
        </View>
        {hasCompleteResult && (
          <Text className="text-sm text-muted mb-5">
            {assignedCount} assigned delivery item{assignedCount === 1 ? "" : "s"}
          </Text>
        )}

        {!hasMarketplaceResult && (
          <AssignedDeliveriesReadState
            label="Marketplace deliveries"
            unavailable={marketplaceUnavailable}
            retrying={marketplaceQuery.isFetching}
            onRetry={() => void marketplaceQuery.refetch({ cancelRefetch: false })}
          />
        )}
        {!hasB2bResult && (
          <AssignedDeliveriesReadState
            label="B2B missions"
            unavailable={b2bUnavailable}
            retrying={b2bQuery.isFetching}
            onRetry={() => void b2bQuery.refetch({ cancelRefetch: false })}
          />
        )}

        {hasCompleteResult && assignedCount === 0 && (
          <View className="items-center justify-center py-14 px-6 bg-surface border border-border rounded-2xl">
            <View className="w-16 h-16 rounded-full bg-background border border-border items-center justify-center mb-4">
              <Text className="text-2xl">📦</Text>
            </View>
            <Text className="text-lg font-semibold text-foreground mb-1">No Active Delivery</Text>
            <Text className="text-sm text-muted text-center">
              Accept a Marketplace delivery or an assigned B2B mission to see it here.
            </Text>
          </View>
        )}

        {marketplaceDeliveries.length > 0 && (
          <View className="mb-6">
            <Text className="text-base font-semibold text-foreground mb-2">C1 Marketplace</Text>
            {marketplaceDeliveries.map((item) => {
              const statusLabel = item.status.replace(/_/g, " ").toUpperCase();
              const statusColor = item.status === "in_execution" ? colors.primary : item.status === "fallback" ? colors.warning : colors.success;
              const vehicleLabel = marketplaceVehicleAssignmentLabel(item);
              return (
                <View key={`market-${item.id}`} className="bg-surface border border-border rounded-2xl p-4 mb-3">
                  <View className="flex-row justify-between items-start gap-3">
                    <View className="flex-1">
                      <Text className="text-xs font-bold text-primary mb-1">C1 MARKETPLACE</Text>
                      <Text className="text-base font-semibold text-foreground">{item.merchantName}</Text>
                      <Text className="text-xs text-muted mt-1">{item.orderUid}</Text>
                      <Text className="text-xs text-muted mt-1">
                        {vehicleLabel ?? "Vehicle assignment unavailable"}
                      </Text>
                    </View>
                    <StatusPill label={statusLabel} color={statusColor} />
                  </View>

                  <View className="mt-3 bg-background rounded-xl p-3">
                    <Text className="text-xs text-muted">Pickup</Text>
                    <Text className="text-sm text-foreground mt-0.5">{item.pickupZone || "Unavailable"}</Text>
                    <Text className="text-xs text-muted mt-2">Destination</Text>
                    <Text className="text-sm text-foreground mt-0.5">{item.deliveryZone || "Unavailable"}</Text>
                  </View>

                  <View className="flex-row gap-2 mt-3">
                    <TouchableOpacity
                      className="flex-1 bg-primary/10 border border-primary/30 rounded-xl py-3 items-center"
                      activeOpacity={0.7}
                      onPress={() => router.push(`/order/${item.id}` as any)}
                    >
                      <Text className="text-primary text-sm font-semibold">Open order</Text>
                    </TouchableOpacity>
                    {item.status === "in_execution" && (
                      <TouchableOpacity
                        className="flex-1 bg-success/10 border border-success/30 rounded-xl py-3 items-center"
                        activeOpacity={0.7}
                        onPress={() => router.push({ pathname: "/pilot/live-tracking", params: { deliveryId: String(item.id), target: "order" } } as any)}
                      >
                        <Text className="text-success text-sm font-semibold">Live tracking</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {b2bMissions.length > 0 && (
          <View className="mb-6">
            <Text className="text-base font-semibold text-foreground mb-2">B2B Logistics</Text>
            {b2bMissions.map((mission) => {
              const statusLabel = b2bDeliveryStatusLabel(mission.recordedDeliveryStatus);
              const assignedVehicleLabel = mission.vehicleType ? DELIVERY_MODE_INFO[mission.vehicleType]?.label : null;
              const statusColor = isB2bDeliveryInProgress(mission.recordedDeliveryStatus) ? colors.primary : colors.muted;
              return (
                <TouchableOpacity
                  key={`b2b-${mission.id}`}
                  className="bg-surface border border-border rounded-2xl p-4 mb-3"
                  activeOpacity={0.7}
                  onPress={() => router.push(`/mission/${mission.id}` as any)}
                >
                  <View className="flex-row justify-between items-start gap-3">
                    <View className="flex-1">
                      <Text className="text-xs font-bold text-primary mb-1">B2B LOGISTICS</Text>
                      <Text className="text-base font-semibold text-foreground">{mission.merchantName}</Text>
                    </View>
                    <StatusPill label={statusLabel} color={statusColor} />
                  </View>

                  <View className="mt-3 bg-background rounded-xl p-3">
                    <Text className="text-xs text-muted">Pickup</Text>
                    <Text className="text-sm text-foreground mt-0.5">{mission.pickupZone || "Unavailable"}</Text>
                    <Text className="text-xs text-muted mt-2">Destination</Text>
                    <Text className="text-sm text-foreground mt-0.5">{mission.deliveryZone || "Unavailable"}</Text>
                  </View>

                  <View className="flex-row justify-between mt-3">
                    <Text className="text-xs text-muted">Package</Text>
                    <Text className="text-xs text-foreground font-medium">{formatRecordedPackageWeight(mission.packageWeight)}</Text>
                  </View>
                  <Text className="text-xs text-muted mt-2">{b2bDeliveryModeLabel(mission.recordedDeliveryMode)}</Text>
                  <Text className="text-xs text-muted mt-1">
                    {assignedVehicleLabel ? `Assigned vehicle type: ${assignedVehicleLabel}` : "Vehicle assignment unavailable"}
                  </Text>
                  <Text className="text-primary text-sm font-semibold mt-3">Open mission →</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}
