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
import { useState } from "react";
import { Text, View, Pressable, ScrollView } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useColors } from "@/hooks/use-colors";
import { useLiveTracking } from "@/hooks/use-live-tracking";
import { safeGoBack } from "@/lib/safe-back";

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

export default function LiveTrackingScreen() {
  const router = useRouter();
  const colors = useColors();
  const params = useLocalSearchParams<{ deliveryId: string; target?: string }>();
  const deliveryId = typeof params.deliveryId === "string" && /^[1-9]\d*$/.test(params.deliveryId)
    ? Number(params.deliveryId)
    : 0;
  const target = params.target === "b2b" || params.target === "order" ? params.target : undefined;
  const hasTrackingTarget = target !== undefined && Number.isSafeInteger(deliveryId) && deliveryId > 0;
  const trackingKey = `${target}:${deliveryId}`;
  const [diagnosticTarget, setDiagnosticTarget] = useState<string | null>(null);
  const showDiagnostics = diagnosticTarget === trackingKey;

  const { position, eta, geofenceAlert, connected, connecting, hasLivePosition, pilotInterrupted, error, accessUnavailable, retry } = useLiveTracking({
    deliveryId,
    target,
    enabled: hasTrackingTarget,
  });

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

  const status = hasLivePosition ? "LIVE" : position ? "LAST KNOWN" : connected ? "WAITING" : connecting ? "CONNECTING" : accessUnavailable ? "UNAVAILABLE" : "OFFLINE";
  const statusColor = hasLivePosition ? colors.success : colors.muted;
  const waitingMessage = pilotInterrupted ? "Pilot connection interrupted. Waiting for new telemetry." : null;

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      {/* Header */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <View className="flex-row items-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => safeGoBack(router)}
            style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1, marginRight: 12 }]}
          >
            <Text className="text-2xl text-primary">←</Text>
          </Pressable>
          <View>
            <Text className="text-lg font-bold text-foreground">Live Tracking</Text>
            <Text className="text-xs text-muted">Delivery #{deliveryId}</Text>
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
        style={{ flex: 1, backgroundColor: colors.surface }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 20 }}
      >
        {position ? (
          <View style={{ alignItems: "center", gap: 16 }}>
            <Text style={{ fontSize: 56 }}>📍</Text>
            <Text className="text-lg font-bold text-foreground">
              {hasLivePosition ? "Active Delivery Position" : "Last Known Delivery Position"}
            </Text>
            {!hasLivePosition && (
              <Text accessibilityLiveRegion="polite" style={{ fontSize: 11, color: colors.muted, textAlign: "center" }}>
                {connected ? waitingMessage ?? "Waiting for a new position update." : connecting ? "Reconnecting…" : error ?? "Tracking connection offline."}
              </Text>
            )}

            <View style={{ backgroundColor: colors.background, borderRadius: 16, padding: 16, width: "100%", maxWidth: 360, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                <View>
                  <Text style={{ fontSize: 10, color: colors.muted }}>VEHICLE</Text>
                  <Text style={{ fontSize: 12, fontWeight: "600", color: colors.foreground }}>{position.vehicleType || "Unavailable"}</Text>
                </View>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 10, color: colors.muted }}>LAST UPDATE</Text>
                  <Text style={{ fontSize: 12, color: colors.foreground }}>{new Date(position.timestamp).toLocaleString()}</Text>
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showDiagnostics }}
                onPress={() => setDiagnosticTarget(showDiagnostics ? null : trackingKey)}
                style={{ paddingVertical: 14 }}
              >
                <Text style={{ color: colors.primary, fontWeight: "600" }}>
                  {showDiagnostics ? "Hide tracking details" : "Show tracking details"}
                </Text>
              </Pressable>
              {showDiagnostics && (
                <View>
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
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.primary }}>{formatSpeed(position.speed)}</Text>
                    </View>
                    <View style={{ alignItems: "center" }}>
                      <Text style={{ fontSize: 10, color: colors.muted }}>HEADING</Text>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.foreground }}>{position.heading}° {headingToCompass(position.heading)}</Text>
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
          <View style={{ alignItems: "center", gap: 12 }}>
            <Text style={{ fontSize: 56 }}>📡</Text>
            <Text className="text-base font-semibold text-foreground">
              {connecting ? "Connecting to live tracking…" : connected ? "Waiting for pilot position…" : accessUnavailable ? "Tracking unavailable" : "Tracking connection offline"}
            </Text>
            <Text accessibilityLiveRegion="polite" className="text-sm text-muted text-center" style={{ maxWidth: 280 }}>
              {connected ? waitingMessage ?? "Position will appear when the pilot starts transmitting." : !connecting && error}
            </Text>
          </View>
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
