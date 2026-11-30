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
import { useState, useEffect } from "react";
import { Text, View, Pressable } from "react-native";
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
  const deliveryId = parseInt(params.deliveryId || "0", 10);
  const target = params.target === "b2b" ? "b2b" : "order";
  const hasTrackingTarget = Number.isSafeInteger(deliveryId) && deliveryId > 0;
  const [trail, setTrail] = useState<{ latitude: number; longitude: number }[]>([]);

  const { position, eta, geofenceAlert, connected, hasLivePosition, error } = useLiveTracking({
    deliveryId,
    target,
    enabled: hasTrackingTarget,
  });

  // Update trail when position changes
  useEffect(() => {
    if (position) {
      setTrail((prev) => {
        const newPoint = { latitude: position.lat, longitude: position.lng };
        const updated = [...prev, newPoint];
        return updated.length > 100 ? updated.slice(-100) : updated;
      });
    }
  }, [position]);

  if (!hasTrackingTarget) {
    return (
      <ScreenContainer edges={["top", "left", "right", "bottom"]} className="items-center justify-center px-6">
        <Text className="text-base font-semibold text-foreground">Tracking target not selected</Text>
        <Text className="text-sm text-muted text-center mt-2">Open live tracking from an order or an assigned mission.</Text>
      </ScreenContainer>
    );
  }

  const status = hasLivePosition ? "LIVE" : position ? "LAST KNOWN" : connected ? "WAITING" : "Offline";
  const statusColor = hasLivePosition ? colors.success : colors.muted;

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      {/* Header */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <View className="flex-row items-center">
          <Pressable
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

      {/* Current telemetry display. #396 replaces this with the map-first operational view. */}
      <View style={{ flex: 1, backgroundColor: colors.surface, justifyContent: "center", alignItems: "center", padding: 20 }}>
        {position ? (
          <View style={{ alignItems: "center", gap: 16 }}>
            <Text style={{ fontSize: 56 }}>📍</Text>
            <Text className="text-lg font-bold text-foreground">
              {hasLivePosition ? "Active Delivery Position" : "Last Known Delivery Position"}
            </Text>
            {!hasLivePosition && (
              <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center" }}>
                {connected ? "Waiting for a new position update." : "Tracking connection offline."}
              </Text>
            )}

            {/* Position card */}
            <View style={{ backgroundColor: colors.background, borderRadius: 16, padding: 16, width: "100%", maxWidth: 320, borderWidth: 1, borderColor: colors.border }}>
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

              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <View>
                  <Text style={{ fontSize: 10, color: colors.muted }}>VEHICLE</Text>
                  <Text style={{ fontSize: 12, fontWeight: "600", color: colors.foreground }}>{position.vehicleType || "Unavailable"}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 10, color: colors.muted }}>LAST UPDATE</Text>
                  <Text style={{ fontSize: 12, color: colors.foreground }}>{new Date(position.timestamp).toLocaleString()}</Text>
                </View>
              </View>
            </View>

            {/* Tracking sample count is diagnostic only. */}
            <Text style={{ fontSize: 11, color: colors.muted }}>
              {trail.length} position updates received
            </Text>
          </View>
        ) : (
          <View style={{ alignItems: "center", gap: 12 }}>
            <Text style={{ fontSize: 56 }}>📡</Text>
            <Text className="text-base font-semibold text-foreground">
              {error ? "Connection Error" : "Waiting for pilot position..."}
            </Text>
            <Text className="text-sm text-muted text-center" style={{ maxWidth: 280 }}>
              {error || "The pilot has not started transmitting yet. Position will appear automatically when the delivery is in execution."}
            </Text>
          </View>
        )}
      </View>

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

      {/* Bottom Info Panel with ETA */}
      {position && hasLivePosition && (
        <View className="px-4 py-3 bg-surface border-t border-border">
          {/* ETA Row */}
          {eta && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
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
          )}
          {/* Speed / Heading / Altitude Row */}
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View>
              <Text style={{ fontSize: 10, color: colors.muted }}>Speed</Text>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.foreground }}>{formatSpeed(position.speed)}</Text>
            </View>
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 10, color: colors.muted }}>Heading</Text>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.foreground }}>{headingToCompass(position.heading)}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ fontSize: 10, color: colors.muted }}>Altitude</Text>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.foreground }}>{position.altitude != null ? `${position.altitude.toFixed(0)}m` : "\u2014"}</Text>
            </View>
          </View>
        </View>
      )}
    </ScreenContainer>
  );
}
