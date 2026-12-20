/**
 * Live Delivery Tracking Screen — Sprint 7
 *
 * Current runtime presents authenticated delivery telemetry in a web-safe
 * diagnostic view. Issue #396 tracks the map-first operational experience that
 * will add persisted mission points and governed fallback-network context.
 *
 * This screen never substitutes a transport type, position, route, or live
 * state when the tracking source does not provide it.
 */
import { useCallback, useRef, useState } from "react";
import { Text, View, Pressable, ScrollView, type LayoutChangeEvent } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import { ScreenContainer } from "@/components/screen-container";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useColors } from "@/hooks/use-colors";
import { useLiveTracking } from "@/hooks/use-live-tracking";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { DELIVERY_MODE_INFO, type DeliveryMode } from "@/lib/marketplace-data";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";
import { b2bDeliveryModeLabel } from "@/shared/b2b-delivery-mode";

/** Format speed from m/s to km/h */
function formatSpeed(speedMs: number): string {
  return `${(speedMs * 3.6).toFixed(1)} km/h`;
}

/** Format heading to compass direction */
function headingToCompass(heading: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const idx = Math.round(heading / 45) % 8;
  return dirs[idx];
}

const TRACKING_STOPS_READ_OPTIONS = {
  gcTime: 0,
  staleTime: 0,
  refetchOnMount: "always",
  networkMode: "always",
  retry: false,
  trpc: { abortOnUnmount: true },
} as const;

type TrackingStopsRead = {
  data: {
    pickup: string | null;
    destination: string | null;
    recordedVehicleType?: Exclude<DeliveryMode, "multimodal"> | null;
  } | null | undefined;
  transportLabel: string;
  dataUpdatedAt: number;
  isPending: boolean;
  isFetchedAfterMount: boolean;
  isFetching: boolean;
  isError: boolean;
  isPaused: boolean;
  refetch: (options: { cancelRefetch: false }) => Promise<unknown>;
  onGoToPosition: () => void;
};

function DeliveryTrackingStops({ data, transportLabel, dataUpdatedAt, isPending, isFetchedAfterMount, isFetching, isError, isPaused, refetch, onGoToPosition }: TrackingStopsRead) {
  const refresh = useCallback(() => { void refetch({ cancelRefetch: false }); }, [refetch]);
  useRefreshOnForeground(true, refresh);
  const checking = isFetching || isPending || !isFetchedAfterMount;
  const vehicleType = data?.recordedVehicleType;
  const assignedVehicleLabel = vehicleType ? DELIVERY_MODE_INFO[vehicleType]?.label : null;

  return (
    <View className="w-full max-w-[360px] mb-5 rounded-2xl border border-border bg-background p-4">
      <View className="flex-row flex-wrap items-center justify-between gap-x-3">
        <Text accessibilityRole="header" className="text-base font-semibold text-foreground">Delivery stops</Text>
        <Pressable accessibilityRole="button" className="min-h-11 justify-center" onPress={onGoToPosition}>
          <Text className="text-sm font-semibold text-primary">Go to position</Text>
        </Pressable>
        {!isError && !isPaused && !checking && (
          <Pressable accessibilityRole="button" className="min-h-11 justify-center" onPress={refresh}>
            <Text className="text-sm font-semibold text-primary">Refresh delivery stops</Text>
          </Pressable>
        )}
      </View>
      {isError || isPaused ? (
        <MarketplaceOrderReadFeedback loading={isFetching} loadingMessage="Checking delivery stops…"
          unavailableMessage="Delivery stops couldn’t be loaded" onRetry={refresh} />
      ) : checking ? (
        <Text accessibilityLiveRegion="polite" className="mt-2 text-sm text-muted">Checking delivery stops…</Text>
      ) : data ? (
        <View className="gap-3 mt-3">
          {dataUpdatedAt > 0 && (
            <Text className="text-xs text-muted">Stops checked {new Date(dataUpdatedAt).toLocaleString()}</Text>
          )}
          <View>
            <Text className="text-xs text-muted">Recorded pickup</Text>
            <Text className="text-sm text-foreground">{data.pickup ?? "Pickup not recorded"}</Text>
          </View>
          <View>
            <Text className="text-xs text-muted">Recorded destination</Text>
            <Text className="text-sm text-foreground">{data.destination ?? "Destination not recorded"}</Text>
          </View>
          <View>
            <Text className="text-xs text-muted">Recorded transport</Text>
            <Text className="text-sm text-foreground">{transportLabel}</Text>
          </View>
          <View>
            <Text className="text-xs text-muted">Assigned vehicle</Text>
            <Text className="text-sm text-foreground">{assignedVehicleLabel ?? "Vehicle assignment unavailable"}</Text>
          </View>
          <View>
            <Text className="text-xs text-muted">Map points</Text>
            <Text className="text-sm text-muted">Pickup, destination and fallback points unavailable</Text>
          </View>
        </View>
      ) : (
        <Text className="mt-2 text-sm text-muted">Delivery stops unavailable</Text>
      )}
    </View>
  );
}

function MarketplaceTrackingStops({ orderId, viewerId, onGoToPosition }: { orderId: number; viewerId: number; onGoToPosition: () => void }) {
  const query = trpc.operations.myMarketplaceTrackingStops.useQuery({ orderId, viewerId }, TRACKING_STOPS_READ_OPTIONS);
  const transportLabel = query.data?.recordedDeliveryMode === "drone" ? "Mode: Drone" : "Delivery mode unavailable";
  return <DeliveryTrackingStops {...query} transportLabel={transportLabel} onGoToPosition={onGoToPosition} />;
}

function B2bTrackingStops({ deliveryId, viewerId, onGoToPosition }: { deliveryId: number; viewerId: number; onGoToPosition: () => void }) {
  const query = trpc.operations.myB2bTrackingStops.useQuery({ deliveryId, viewerId }, TRACKING_STOPS_READ_OPTIONS);
  return <DeliveryTrackingStops {...query} transportLabel={b2bDeliveryModeLabel(query.data?.recordedDeliveryMode)} onGoToPosition={onGoToPosition} />;
}

export default function LiveTrackingScreen() {
  const router = useRouter();
  const colors = useColors();
  const isFocused = useIsFocused();
  const { user, token, loading, isDemo, isPhantom } = useDropiAuth();
  const params = useLocalSearchParams<{ deliveryId: string; target?: string }>();
  const deliveryId = typeof params.deliveryId === "string" && /^[1-9]\d*$/.test(params.deliveryId)
    ? Number(params.deliveryId)
    : 0;
  const target = params.target === "b2b" || params.target === "order" ? params.target : undefined;
  const hasTrackingTarget = target !== undefined && Number.isSafeInteger(deliveryId) && deliveryId > 0;
  const trackingKey = `${target}:${deliveryId}`;
  const [diagnosticTarget, setDiagnosticTarget] = useState<string | null>(null);
  const showDiagnostics = diagnosticTarget === trackingKey;
  const trackingScroll = useRef<ScrollView>(null);
  const positionTop = useRef(0);

  function recordPositionTop(event: LayoutChangeEvent) {
    positionTop.current = event.nativeEvent.layout.y;
  }

  function goToPosition() {
    trackingScroll.current?.scrollTo({ y: positionTop.current, animated: true });
  }

  const { position, eta, geofenceAlert, connected, connecting, hasLivePosition, pilotInterrupted, error, accessUnavailable, accessUnverified, retry } = useLiveTracking({
    deliveryId,
    target,
    enabled: hasTrackingTarget,
  });
  // Hide cached stops until the session is verified again after an access-check failure.
  const canReadStops = isFocused && !loading && user?.channel === "C1" && !!token && !isDemo && !isPhantom && !accessUnavailable && !accessUnverified;
  const showMarketplaceStops = target === "order" && canReadStops;
  const showB2bStops = target === "b2b" && canReadStops && (user.dropiRole === "merchant" || user.dropiRole === "delivery_partner");

  if (!hasTrackingTarget) {
    return (
      <ScreenContainer edges={["top", "left", "right", "bottom"]} className="items-center justify-center px-6">
        <Text className="text-base font-semibold text-foreground">Tracking target not selected</Text>
        <Text className="text-sm text-muted text-center mt-2">Open live tracking from an order or an assigned mission.</Text>
        <Pressable accessibilityRole="button" onPress={() => safeGoBack(router)} style={{ padding: 14, marginTop: 10 }}>
          <Text className="text-primary font-semibold">Go back</Text>
        </Pressable>
      </ScreenContainer>
    );
  }

  const status = hasLivePosition ? "LIVE" : position ? "LAST KNOWN" : connected ? "WAITING" : connecting ? "CONNECTING" : accessUnverified || accessUnavailable ? "UNAVAILABLE" : "OFFLINE";
  const statusColor = hasLivePosition ? colors.success : colors.muted;
  const deliveryLabel = target === "order" ? "Marketplace order" : "B2B mission";
  const positionDetails = hasLivePosition ? "live position details" : "last known position details";
  const waitingMessage = pilotInterrupted ? "Pilot connection interrupted. Waiting for new telemetry." : null;

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      {/* Header */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <View className="flex-1 flex-row items-center pr-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => safeGoBack(router)}
            style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1, marginRight: 12 }]}
          >
            <Text className="text-2xl text-primary">←</Text>
          </Pressable>
          <View className="flex-1">
            <Text accessibilityRole="header" className="text-lg font-bold text-foreground">Live Tracking</Text>
            <Text className="text-xs text-muted">{deliveryLabel} #{deliveryId}</Text>
          </View>
        </View>
        {/* Connection indicator */}
        <View className="flex-row items-center gap-2">
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor }} />
          <Text accessibilityLiveRegion="polite" style={{ fontSize: 11, color: statusColor }}>
            {status}
          </Text>
        </View>
      </View>

      <ScrollView
        ref={trackingScroll}
        style={{ flex: 1, backgroundColor: colors.surface }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 20 }}
      >
        {showMarketplaceStops && (
          <MarketplaceTrackingStops key={`${user.id}:${deliveryId}`} orderId={deliveryId} viewerId={user.id} onGoToPosition={goToPosition} />
        )}
        {showB2bStops && (
          <B2bTrackingStops key={`${user.id}:${deliveryId}`} deliveryId={deliveryId} viewerId={user.id} onGoToPosition={goToPosition} />
        )}
        {position ? (
          <View onLayout={recordPositionTop} style={{ alignItems: "center", gap: 16 }}>
            <Text style={{ fontSize: 56 }}>📍</Text>
            <Text accessibilityRole="header" className="text-lg font-bold text-foreground">
              {hasLivePosition ? "Active Delivery Position" : "Last Known Delivery Position"}
            </Text>
            {!hasLivePosition && (
              <Text accessibilityLiveRegion="polite" style={{ fontSize: 11, color: colors.muted, textAlign: "center" }}>
                {connected ? waitingMessage ?? "Waiting for a new position update." : connecting ? "Reconnecting…" : error ?? "Tracking connection offline."}
              </Text>
            )}

            <View style={{ backgroundColor: colors.background, borderRadius: 16, padding: 16, width: "100%", maxWidth: 360, borderWidth: 1, borderColor: colors.border }}>
              <View>
                <Text style={{ fontSize: 10, color: colors.muted }}>Position recorded at</Text>
                <Text style={{ fontSize: 12, color: colors.foreground }}>{new Date(position.timestamp).toLocaleString()}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showDiagnostics }}
                onPress={() => setDiagnosticTarget(showDiagnostics ? null : trackingKey)}
                style={{ paddingVertical: 14 }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>
                  {showDiagnostics ? `Hide ${positionDetails}` : `Show ${positionDetails}`}
                </Text>
              </Pressable>
              {showDiagnostics && (
                <View>
                  <View style={{ marginBottom: 12 }}>
                    <Text style={{ fontSize: 10, color: colors.muted }}>Vehicle in position update</Text>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: colors.foreground }}>{position.vehicleType || "Unavailable"}</Text>
                  </View>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
                    <View>
                      <Text style={{ fontSize: 10, color: colors.muted }}>LAT</Text>
                      <Text style={{ fontSize: 16, fontWeight: "700", color: colors.foreground }}>{position.lat.toFixed(6)}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={{ fontSize: 10, color: colors.muted }}>LNG</Text>
                      <Text style={{ fontSize: 16, fontWeight: "700", color: colors.foreground }}>{position.lng.toFixed(6)}</Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
                    <View>
                      <Text style={{ fontSize: 10, color: colors.muted }}>SPEED</Text>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.primary }}>{position.speedMeasured === true ? formatSpeed(position.speed) : "Unavailable"}</Text>
                    </View>
                    <View style={{ alignItems: "center" }}>
                      <Text style={{ fontSize: 10, color: colors.muted }}>HEADING</Text>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.foreground }}>
                        {position.headingMeasured === true ? `${position.heading}° ${headingToCompass(position.heading)}` : "Unavailable"}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={{ fontSize: 10, color: colors.muted }}>ALT</Text>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.foreground }}>{position.altitude != null ? `${position.altitude.toFixed(0)}m` : "—"}</Text>
                    </View>
                  </View>
                </View>
              )}
            </View>
          </View>
        ) : (
          <View onLayout={recordPositionTop} style={{ alignItems: "center", gap: 12 }}>
            <Text style={{ fontSize: 56 }}>📡</Text>
            <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
              {connecting ? "Connecting to live tracking…" : connected ? "Waiting for pilot position…" : accessUnverified ? "Tracking access couldn’t be verified" : accessUnavailable ? "Tracking unavailable" : "Tracking connection offline"}
            </Text>
            <Text accessibilityLiveRegion="polite" className="text-sm text-muted text-center" style={{ maxWidth: 280 }}>
              {connected ? waitingMessage ?? "Position will appear when the pilot starts transmitting." : !connecting && error}
            </Text>
          </View>
        )}
        {(showMarketplaceStops || showB2bStops) && (
          <Pressable
            accessibilityRole="button"
            className="min-h-11 justify-center mt-3"
            onPress={() => trackingScroll.current?.scrollTo({ y: 0, animated: true })}
          >
            <Text className="text-sm font-semibold text-primary">Back to delivery stops</Text>
          </Pressable>
        )}
        {!connected && !connecting && !accessUnavailable && (
          <Pressable accessibilityRole="button" onPress={retry} style={{ padding: 14, marginTop: 10 }}>
            <Text style={{ color: colors.primary, fontWeight: "700" }}>Retry tracking</Text>
          </Pressable>
        )}
      </ScrollView>

      {/* Geofence Alert Banner */}
      {geofenceAlert && (
        <View style={{ backgroundColor: colors.warning + '20', borderTopWidth: 1, borderTopColor: colors.warning, paddingHorizontal: 16, paddingVertical: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 20 }}>⚠️</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.warning }}>GEOFENCE ALERT</Text>
              <Text style={{ fontSize: 11, color: colors.foreground }}>{geofenceAlert.message}</Text>
            </View>
          </View>
        </View>
      )}

      {hasLivePosition && !eta && (
        <View className="px-4 py-3 bg-surface border-t border-border">
          <Text className="text-sm text-muted">Estimated arrival unavailable</Text>
        </View>
      )}

      {eta && (
        <View className="px-4 py-3 bg-surface border-t border-border">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <View>
              <Text style={{ fontSize: 10, color: colors.muted }}>ETA</Text>
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.primary }}>
                {eta.seconds < 60 ? `${eta.seconds}s` : `${Math.ceil(eta.seconds / 60)} min`}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 10, color: colors.muted }}>Distance</Text>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.foreground }}>
                {eta.distanceM >= 1000 ? `${(eta.distanceM / 1000).toFixed(1)} km` : `${eta.distanceM} m`}
              </Text>
            </View>
          </View>
        </View>
      )}
    </ScreenContainer>
  );
}
