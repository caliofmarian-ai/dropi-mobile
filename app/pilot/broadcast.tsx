/**
 * Pilot Broadcasting Screen — Sprint 7+
 *
 * Allows pilots to start/stop GPS position broadcasting during an active delivery.
 * Shows the last position queued by the device, connection status, and update counter.
 * Opens the existing proof form for B2B delivery completion.
 */
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import { Text, View, Pressable, Platform } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useColors } from "@/hooks/use-colors";
import { usePilotBroadcasting } from "@/hooks/use-pilot-broadcasting";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";
import { isB2bDeliveryInProgress } from "@/shared/b2b-delivery-status";

export default function PilotBroadcastScreen() {
  const router = useRouter();
  const colors = useColors();
  const params = useLocalSearchParams<{ deliveryId: string; target?: string }>();
  const deliveryId = Number(params.deliveryId);
  const target = params.target === "order" ? "order" : "b2b";
  const validDeliveryId = Number.isSafeInteger(deliveryId) && deliveryId > 0;
  const isFocused = useIsFocused();
  const { user, loading, token, isCurrentSession } = useDropiAuth();
  const viewerId = user?.id;
  const signedIn = !loading && Boolean(token) && viewerId != null;
  const canReadMarketplace = target === "order" && validDeliveryId && signedIn;
  const marketplaceOrders = trpc.operations.myMarketplacePilotOrders.useQuery({ viewerId }, {
    enabled: canReadMarketplace,
    refetchOnMount: "always",
  });
  const canReadB2b = target === "b2b" && validDeliveryId && signedIn && user?.dropiRole === "delivery_partner";
  const b2bMission = trpc.operations.myPilotMissionById.useQuery({ id: deliveryId, viewerId }, {
    enabled: canReadB2b,
    refetchOnMount: "always",
    trpc: { abortOnUnmount: true },
  });
  const assignmentQuery = target === "order" ? marketplaceOrders : b2bMission;
  const canReadAssignment = canReadMarketplace || canReadB2b;
  const { refetch: refetchAssignment } = assignmentQuery;
  const [foregroundReads, setForegroundReads] = useState(0);
  const assignmentScope = useMemo(() => ({
    deliveryId, target, token, viewerId, foregroundReads,
  }), [deliveryId, target, token, viewerId, foregroundReads]);
  const [checkedAssignment, setCheckedAssignment] = useState<typeof assignmentScope | null>(null);
  const refreshOnForeground = useCallback(() => setForegroundReads((count) => count + 1), []);
  useRefreshOnForeground(canReadAssignment, refreshOnForeground);

  useLayoutEffect(() => {
    setCheckedAssignment(null);
    if (!isFocused || !canReadAssignment || !isCurrentSession(assignmentScope.token)) return;

    let active = true;
    void refetchAssignment({ cancelRefetch: true }).then(() => {
      if (active && isCurrentSession(assignmentScope.token)) setCheckedAssignment(assignmentScope);
    });
    return () => { active = false; };
  }, [assignmentScope, canReadAssignment, isCurrentSession, isFocused, refetchAssignment]);
  const checkingAssignment = canReadAssignment && !assignmentQuery.isPaused && (
    checkedAssignment !== assignmentScope || assignmentQuery.isFetching
  );
  const activeOrder = canReadMarketplace && marketplaceOrders.isSuccess && !marketplaceOrders.isPaused
    ? marketplaceOrders.data.orders.find((order) => order.id === deliveryId && order.status === "in_execution")
    : undefined;
  const marketplaceVehicle = activeOrder?.vehicleType;
  const activeB2bMission = canReadB2b && b2bMission.isSuccess && b2bMission.isFetchedAfterMount &&
    !b2bMission.isPaused && b2bMission.data?.id === deliveryId &&
    isB2bDeliveryInProgress(b2bMission.data.recordedDeliveryStatus)
    ? b2bMission.data
    : undefined;
  const vehicleType = target === "order" ? marketplaceVehicle : activeB2bMission?.vehicleType;

  const {
    isStarting,
    isBroadcasting,
    lastPosition,
    error,
    connected,
    updateCount,
    startBroadcasting,
    stopBroadcasting,
  } = usePilotBroadcasting({ deliveryId, target, vehicleType });
  const canStopBroadcasting = isStarting || isBroadcasting;

  if (!validDeliveryId) {
    return (
      <ScreenContainer className="p-4" edges={["top", "left", "right", "bottom"]}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12 }}>
          <Text style={{ fontSize: 48 }}>📡</Text>
          <Text style={{ fontSize: 18, fontWeight: "700", color: colors.foreground }}>Assigned delivery required</Text>
          <Text style={{ fontSize: 13, color: colors.muted, textAlign: "center" }}>Open broadcasting from an active mission. Pilot identity is taken from your authenticated DROPi session.</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (!signedIn || !vehicleType || (checkingAssignment && !canStopBroadcasting)) {
    return (
      <ScreenContainer className="items-center justify-center px-6" edges={["top", "left", "right", "bottom"]}>
        <Text accessibilityLiveRegion="polite" className="text-lg font-semibold text-foreground text-center">
          {loading ? "Loading account…" : !signedIn ? "Sign in to broadcast." : checkingAssignment ? "Checking vehicle assignment…" : "Vehicle assignment unavailable"}
        </Text>
        {canReadAssignment && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: checkingAssignment }}
            disabled={checkingAssignment}
            className="mt-4 min-h-11 justify-center px-3"
            onPress={() => void assignmentQuery.refetch({ cancelRefetch: false })}
          >
            <Text className="text-primary font-semibold">Retry vehicle assignment</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" className="mt-4 p-3" onPress={() => safeGoBack(router)}>
          <Text className="text-primary font-semibold">Go back</Text>
        </Pressable>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="p-4" edges={["top", "left", "right", "bottom"]}>
      {/* Header */}
      <View className="flex-row items-center mb-6">
        <Pressable
          onPress={() => safeGoBack(router)}
          style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1, marginRight: 12 }]}
        >
          <Text className="text-2xl text-primary">←</Text>
        </Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-foreground">Position Broadcasting</Text>
          <Text className="text-xs text-muted">Delivery #{deliveryId} • {vehicleType.toUpperCase()}</Text>
        </View>
        {/* Status dot */}
        <View className="flex-row items-center gap-2">
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: isBroadcasting && lastPosition ? colors.success : colors.muted }} />
          <Text accessibilityLiveRegion="polite" style={{ fontSize: 11, color: isBroadcasting && lastPosition ? colors.success : colors.muted, fontWeight: "600" }}>
            {isStarting ? "STARTING" : isBroadcasting ? lastPosition ? "GPS ON" : "WAITING FOR GPS" : "OFF"}
          </Text>
        </View>
      </View>

      {/* Main Control Button */}
      <View className="items-center mb-6">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isStarting ? "Cancel GPS startup" : isBroadcasting ? "Stop GPS broadcasting" : "Start GPS broadcasting"}
          onPress={() => {
            if (canStopBroadcasting) {
              stopBroadcasting();
            } else if (isFocused && !checkingAssignment && isCurrentSession(token)) {
              void startBroadcasting();
            }
          }}
          style={({ pressed }) => [{
            width: 140,
            height: 140,
            borderRadius: 70,
            backgroundColor: canStopBroadcasting ? colors.error : colors.success,
            justifyContent: "center",
            alignItems: "center",
            opacity: pressed ? 0.85 : 1,
            shadowColor: canStopBroadcasting ? colors.error : colors.success,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.4,
            shadowRadius: 12,
            elevation: 8,
          }]}
        >
          <Text style={{ fontSize: 36 }}>{canStopBroadcasting ? "⏹" : "📡"}</Text>
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13, marginTop: 6 }}>
            {isStarting ? "CANCEL" : isBroadcasting ? "STOP" : "START"}
          </Text>
          <Text style={{ color: "#ffffffCC", fontSize: 10, marginTop: 2 }}>
            Broadcasting
          </Text>
        </Pressable>
      </View>

      {error && (
        <View className="mb-4" style={{ backgroundColor: colors.error + "15", borderWidth: 1, borderColor: colors.error, borderRadius: 12, padding: 12 }}>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.error, fontSize: 12, fontWeight: "600" }}>{error}</Text>
        </View>
      )}

      {/* Marketplace completion uses the existing proof action in Mission Radar. */}
      {isBroadcasting && target === "b2b" && (
        <View className="items-center mb-6">
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/pilot/complete-mission", params: { deliveryId: String(deliveryId) } })}
            style={({ pressed }) => [{
              backgroundColor: colors.success,
              paddingHorizontal: 28,
              paddingVertical: 14,
              borderRadius: 14,
              opacity: pressed ? 0.85 : 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              shadowColor: colors.success,
              shadowOffset: { width: 0, height: 3 },
              shadowOpacity: 0.3,
              shadowRadius: 8,
              elevation: 4,
            }]}
          >
            <Text style={{ fontSize: 18 }}>🏁</Text>
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Record delivery proof</Text>
          </Pressable>
          <Text style={{ fontSize: 10, color: colors.muted, marginTop: 6, textAlign: "center" }}>
            Opens the B2B delivery proof form
          </Text>
        </View>
      )}

      {/* Connection Status */}
      <View className="bg-surface rounded-2xl p-4 mb-4 border border-border">
        <View className="flex-row justify-between items-center mb-3">
          <Text className="text-sm text-muted">WebSocket</Text>
          <Text style={{ fontSize: 12, fontWeight: "600", color: connected ? colors.success : colors.error }}>
            {connected ? "Connected" : "Disconnected"}
          </Text>
        </View>
        <View className="flex-row justify-between items-center mb-3">
          <Text className="text-sm text-muted">Updates queued</Text>
          <Text className="text-sm font-semibold text-foreground">{updateCount}</Text>
        </View>
        <View className="flex-row justify-between items-center">
          <Text className="text-sm text-muted">Platform</Text>
          <Text className="text-sm font-semibold text-foreground">{Platform.OS}</Text>
        </View>
      </View>

      {/* Position Data */}
      {isBroadcasting && lastPosition && (
        <View className="bg-surface rounded-2xl p-4 mb-4 border border-border">
          <Text className="text-sm font-semibold text-foreground mb-3">Last position queued</Text>
          <View className="flex-row justify-between mb-2">
            <View>
              <Text style={{ fontSize: 10, color: colors.muted }}>LAT</Text>
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.foreground }}>{lastPosition.lat.toFixed(6)}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ fontSize: 10, color: colors.muted }}>LNG</Text>
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.foreground }}>{lastPosition.lng.toFixed(6)}</Text>
            </View>
          </View>
          <View className="flex-row justify-between mt-2">
            <View>
              <Text style={{ fontSize: 10, color: colors.muted }}>SPEED</Text>
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.primary }}>{lastPosition.speed === null ? "Unavailable" : `${(lastPosition.speed * 3.6).toFixed(1)} km/h`}</Text>
            </View>
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 10, color: colors.muted }}>HEADING</Text>
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.foreground }}>{lastPosition.heading === null ? "Unavailable" : `${lastPosition.heading.toFixed(0)}°`}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ fontSize: 10, color: colors.muted }}>ALT</Text>
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.foreground }}>
                {lastPosition.altitude != null ? `${lastPosition.altitude.toFixed(0)}m` : "Unavailable"}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Info */}
      {!isBroadcasting && !error && (
        <View className="items-center mt-4">
          <Text className="text-xs text-muted text-center" style={{ maxWidth: 280 }}>
            {Platform.OS === "web"
              ? "GPS broadcasting requires a native device. Test on iOS/Android via Expo Go."
              : "Tap START to begin broadcasting your GPS position to delivery subscribers."}
          </Text>
        </View>
      )}
    </ScreenContainer>
  );
}
