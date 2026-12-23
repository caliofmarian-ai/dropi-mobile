import { useCallback, useEffect, useState } from "react";
import { Text, View, ScrollView, TouchableOpacity, Alert } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useLiveTracking } from "@/hooks/use-live-tracking";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { DELIVERY_MODE_INFO, formatRecordedPackageWeight } from "@/lib/marketplace-data";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApiBaseUrl } from "@/constants/oauth";
import { trpc } from "@/lib/trpc";
import { safeGoBack } from "@/lib/safe-back";
import { b2bDeliveryModeLabel } from "@/shared/b2b-delivery-mode";
import { b2bDeliveryStatusLabel, isB2bDeliveryInProgress } from "@/shared/b2b-delivery-status";

type MissionPhase = "detail" | "preflight" | "inflight" | "incidentRecorded";

interface CheckItem {
  id: string;
  label: string;
  checked: boolean;
}

// Different pre-checks depending on vehicle type
const DRONE_PREFLIGHT: CheckItem[] = [
  { id: "battery", label: "Battery > 80%", checked: false },
  { id: "weather", label: "Weather OK (wind < 35 km/h)", checked: false },
  { id: "connection", label: "Semnal telemetrie stabil", checked: false },
  { id: "cargo", label: "Package secured & weighed", checked: false },
  { id: "route", label: "Flight route clear (no-fly zone clear)", checked: false },
  { id: "airspace", label: "Airspace authorization confirmed", checked: false },
];

const TERRESTRIAL_PREFLIGHT: CheckItem[] = [
  { id: "vehicle", label: "Vehicle checked & functional", checked: false },
  { id: "cargo", label: "Package secured & weighed", checked: false },
  { id: "route", label: "Navigation route calculated", checked: false },
  { id: "fuel", label: "Fuel/Battery sufficient", checked: false },
];

const VEHICLE_INFO = {
  drone: { icon: "🚁", label: "Drone", launchText: "Launch Drone", inTransitLabel: "Flight Supervision" },
  auto: { icon: "🚗", label: "Car", launchText: "Start Delivery", inTransitLabel: "In Transit — Car" },
  van: { icon: "🚐", label: "Van", launchText: "Start Delivery", inTransitLabel: "In Transit — Van" },
  ebike: { icon: "🚲", label: "E-Bike", launchText: "Start Delivery", inTransitLabel: "In Transit — E-Bike" },
} as const;

type SupportedVehicleType = keyof typeof VEHICLE_INFO;

function isSupportedVehicleType(value: string | null | undefined): value is SupportedVehicleType {
  return Boolean(value && Object.prototype.hasOwnProperty.call(VEHICLE_INFO, value));
}

function MissionRouteDetails({ mission }: {
  mission: { pickupZone: string; deliveryZone: string; packageWeight: number };
}) {
  const { pickupZone, deliveryZone, packageWeight } = mission;
  return (
    <View className="gap-2">
      <View>
        <Text className="text-sm text-muted">Pickup</Text>
        <Text className="text-sm text-foreground">{pickupZone.trim() || "Unavailable"}</Text>
      </View>
      <View>
        <Text className="text-sm text-muted">Destination</Text>
        <Text className="text-sm text-foreground">{deliveryZone.trim() || "Unavailable"}</Text>
      </View>
      <View>
        <Text className="text-sm text-muted">Package Weight</Text>
        <Text className="text-sm text-foreground">{formatRecordedPackageWeight(packageWeight)}</Text>
      </View>
    </View>
  );
}

export default function MissionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useColors();
  const { user, loading, token } = useDropiAuth();
  const viewerId = user?.id;
  const missionId = Number(id);
  const validMissionId = Number.isSafeInteger(missionId) && missionId > 0;
  const signedIn = Boolean(token) && viewerId != null;
  const canReadMission = !loading && signedIn && validMissionId;
  const missionQuery = trpc.operations.myPilotMissionById.useQuery(
    { id: missionId, viewerId },
    { enabled: canReadMission, refetchOnMount: "always", staleTime: 0 },
  );
  const { refetch: refetchMission } = missionQuery;
  const refreshMission = useCallback(() => { void refetchMission({ cancelRefetch: false }); }, [refetchMission]);
  useRefreshOnForeground(canReadMission, refreshMission);
  const missionReadUnavailable = missionQuery.isError || missionQuery.isPaused;
  const checkingMission = canReadMission && !missionQuery.isPaused
    && (missionQuery.isFetching || (!missionReadUnavailable && !missionQuery.isFetchedAfterMount));
  const mission = canReadMission && !checkingMission && !missionReadUnavailable && missionQuery.isSuccess
    ? missionQuery.data : null;
  const [phase, setPhase] = useState<MissionPhase>("detail");
  const [verificationStatus, setVerificationStatus] = useState<string | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [statusUpdating, setStatusUpdating] = useState(false);

  // Hooks must stay above all loading/not-found returns so the hook order cannot
  // change when the mission query resolves.
  const pilotUpdateStatus = trpc.b2bDelivery.pilotUpdateStatus.useMutation({
    onError: (err) => {
      console.warn("[Pilot Status] Update failed:", err.message);
    },
  });

  const vehicleType: SupportedVehicleType | null = isSupportedVehicleType(mission?.vehicleType)
    ? mission.vehicleType
    : null;
  const isDrone = vehicleType === "drone";
  const liveDeliveryId = Number(mission?.orderId || 0);
  const hasLiveTrackingTarget = Number.isSafeInteger(liveDeliveryId) && liveDeliveryId > 0;
  const {
    position: livePosition,
    eta: liveEta,
    connected: liveConnected,
    connecting: liveConnecting,
    pilotInterrupted,
    hasLivePosition,
    error: liveTrackingError,
    accessUnavailable: liveTrackingAccessUnavailable,
    retry: retryLiveTracking,
  } = useLiveTracking({
    deliveryId: liveDeliveryId,
    target: "b2b",
    enabled: phase === "inflight" && hasLiveTrackingTarget,
  });

  useEffect(() => {
    if (!vehicleType) {
      setChecks([]);
      return;
    }
    const template = vehicleType === "drone" ? DRONE_PREFLIGHT : TERRESTRIAL_PREFLIGHT;
    setChecks(template.map((check) => ({ ...check, checked: false })));
  }, [missionId, vehicleType]);

  if (!mission) {
    const awaitingMission = loading || checkingMission;
    const showRetry = canReadMission && missionReadUnavailable && !missionQuery.isFetching;
    return (
      <ScreenContainer edges={["top", "bottom", "left", "right"]} className="items-center justify-center px-6">
        <Text accessibilityLiveRegion="polite" className="text-muted">
          {awaitingMission ? "Loading mission…" : !signedIn ? "Sign in to view the mission." : showRetry ? "Mission data unavailable" : "Mission not found"}
        </Text>
        {showRetry && (
          <TouchableOpacity
            accessibilityRole="button"
            className="min-h-11 justify-center px-4"
            onPress={refreshMission}
          >
            <Text className="text-primary font-semibold">Retry Mission Data</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center px-4" onPress={() => safeGoBack(router)}>
          <Text className="text-primary">Back</Text>
        </TouchableOpacity>
      </ScreenContainer>
    );
  }

  // Helper to sync status to server. Operational transitions fail closed when
  // the mission is missing its persisted B2B delivery identifier.
  const syncStatusToServer = async (newStatus: string, extras?: { failureReason?: string; incidentType?: "stop" | "fallback" | "failure" }) => {
    const deliveryId = Number(mission.orderId);
    if (!Number.isSafeInteger(deliveryId) || deliveryId <= 0) {
      throw new Error("Mission is missing a persisted B2B delivery identifier.");
    }
    setStatusUpdating(true);
    try {
      await pilotUpdateStatus.mutateAsync({
        deliveryId,
        newStatus: newStatus as any,
        ...(extras?.failureReason && { failureReason: extras.failureReason }),
        ...(extras?.incidentType && { incidentType: extras.incidentType }),
      });
    } finally {
      setStatusUpdating(false);
    }
  };

  const vehicleInfo = vehicleType ? VEHICLE_INFO[vehicleType] : null;
  const modeInfo = vehicleType ? DELIVERY_MODE_INFO[vehicleType] : null;
  const recordedMode = b2bDeliveryModeLabel(mission.recordedDeliveryMode);
  const recordedStatus = b2bDeliveryStatusLabel(mission.recordedDeliveryStatus);

  if (!vehicleType || !vehicleInfo || !modeInfo) {
    const canOpenTracking = hasLiveTrackingTarget && isB2bDeliveryInProgress(mission.recordedDeliveryStatus);
    return (
      <ScreenContainer edges={["top", "bottom", "left", "right"]}>
        <ScrollView contentContainerStyle={{ padding: 24 }}>
          <TouchableOpacity
            accessibilityRole="button"
            className="min-h-11 justify-center self-start"
            onPress={() => safeGoBack(router)}
          >
            <Text className="text-primary text-base">← Back</Text>
          </TouchableOpacity>
          <Text className="text-lg font-bold text-foreground mb-4">Mission Details</Text>
          <View className="bg-surface border border-border rounded-2xl p-4">
            <Text className="text-base font-semibold text-foreground">{mission.merchantName}</Text>
            <Text className="text-sm text-muted mt-1">{recordedMode}</Text>
            <Text className="text-sm text-foreground mt-1">Mission status: {recordedStatus}</Text>
            <View className="mt-4">
              <MissionRouteDetails mission={mission} />
            </View>
            <Text className="text-base font-semibold text-foreground mt-4">Vehicle assignment unavailable</Text>
            <Text className="text-sm text-muted mt-1">
              Accepting or starting this mission requires an assigned, supported vehicle type from the server.
            </Text>
            {canOpenTracking && (
              <TouchableOpacity
                accessibilityRole="button"
                className="min-h-11 justify-center self-start mt-3"
                onPress={() => router.push({
                  pathname: "/pilot/live-tracking",
                  params: { deliveryId: String(liveDeliveryId), target: "b2b" },
                })}
              >
                <Text className="text-primary font-semibold">Open live tracking</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={missionQuery.isFetching}
              className="min-h-11 justify-center self-start mt-3"
              onPress={refreshMission}
            >
              <Text className="text-primary font-semibold">{missionQuery.isFetching ? "Refreshing…" : "Retry Mission Data"}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </ScreenContainer>
    );
  }

  const allChecked = checks.length > 0 && checks.every((c) => c.checked);

  const toggleCheck = (checkId: string) => {
    setChecks((prev) => prev.map((c) => (c.id === checkId ? { ...c, checked: !c.checked } : c)));
  };

  const handleAcceptMission = async () => {
    // Mission guard: block unverified delivery partners
    if (user?.dropiRole === "delivery_partner") {
      setCheckingVerification(true);
      try {
        const token = await AsyncStorage.getItem("@dropi_token");
        const baseUrl = getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/trpc/verification.myStatus`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json();
        const result = data?.result?.data;
        if (!result?.isFullyVerified) {
          Alert.alert(
            "Verification Required",
            "You must complete document verification before accepting missions. At minimum, a driving license or drone license must be approved.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Verify Now", onPress: () => router.push("/verify-documents" as any) },
            ]
          );
          setCheckingVerification(false);
          return;
        }
      } catch (e) {
        console.warn("Could not verify status:", e);
        Alert.alert("Verification unavailable", "Mission acceptance is blocked until verification can be confirmed by the server.");
        setCheckingVerification(false);
        return;
      }
      setCheckingVerification(false);
    }
    try {
      await syncStatusToServer("assigned");
      setPhase("preflight");
    } catch (error: any) {
      Alert.alert("Mission acceptance blocked", error?.message || "The assigned state could not be persisted.");
    }
  };

  const handleLaunch = async () => {
    if (!allChecked) {
      Alert.alert("Incomplete Check", "All items must be confirmed before launch.");
      return;
    }
    try {
      await syncStatusToServer("pickup_enroute");
      await syncStatusToServer("picked_up");
      await syncStatusToServer("in_transit");
      setPhase("inflight");
    } catch (error: any) {
      Alert.alert("Launch blocked", error?.message || "The operational state chain could not be persisted.");
    }
  };

  const handleStop = () => {
    Alert.alert(
      "Record emergency stop",
      "Record the reported stop and mark this mission as failed?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Record stop",
          style: "destructive",
          onPress: async () => {
            try {
              await syncStatusToServer("failed", { failureReason: "Emergency stop reported by pilot", incidentType: "stop" });
              setPhase("incidentRecorded");
            } catch (error: any) {
              Alert.alert("STOP evidence failed", error?.message || "The STOP event could not be persisted.");
            }
          },
        },
      ]
    );
  };

  const handleFallback = () => {
    Alert.alert(
      "Record fallback incident",
      "Record the reported fallback and mark this mission as failed?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Record fallback",
          onPress: async () => {
            try {
              await syncStatusToServer("failed", {
                failureReason: "Fallback reported by pilot",
                incidentType: "fallback",
              });
              setPhase("incidentRecorded");
            } catch (error: any) {
              Alert.alert("Fallback blocked", error?.message || "Fallback evidence could not be persisted.");
            }
          },
        },
      ]
    );
  };

  // DETAIL PHASE
  if (phase === "detail") {
    return (
      <ScreenContainer edges={["top", "bottom", "left", "right"]}>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          <View className="px-4 pt-4 pb-3 flex-row items-center">
            <TouchableOpacity onPress={() => safeGoBack(router)} className="mr-3 p-2">
              <Text className="text-primary text-base">← Back</Text>
            </TouchableOpacity>
            <Text className="text-lg font-bold text-foreground">Mission Details</Text>
          </View>

          {/* Vehicle & Delivery Mode */}
          <View className="mx-4 mb-4" style={{ backgroundColor: modeInfo.color + "10", borderRadius: 16, padding: 16, borderWidth: 1.5, borderColor: modeInfo.color + "40" }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={{ fontSize: 32 }}>{vehicleInfo.icon}</Text>
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: "700", color: modeInfo.color }}>{modeInfo.label}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>{modeInfo.description}</Text>
              </View>
            </View>
            <View style={{ flexDirection: "row", marginTop: 10, paddingTop: 10, borderTopWidth: 0.5, borderTopColor: colors.border }}>
              <View style={{ backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginRight: 8 }}>
                <Text style={{ fontSize: 11, color: colors.foreground, fontWeight: "600" }}>Vehicle: {vehicleInfo.label}</Text>
              </View>
              <View style={{ backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}>
                <Text style={{ fontSize: 11, color: colors.foreground, fontWeight: "600" }}>{recordedMode}</Text>
              </View>
            </View>
          </View>

          <View className="mx-4 bg-surface border border-border rounded-2xl p-4 mb-4">
            <Text className="text-base font-semibold text-foreground mb-3">{mission.merchantName}</Text>
            <MissionRouteDetails mission={mission} />
          </View>

          <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
            <Text className="text-sm font-medium text-foreground mb-2">Mission Info</Text>
            <View className="flex-row justify-between py-1.5">
              <Text className="text-sm text-muted">Mission status</Text>
              <Text className="text-sm text-foreground">{recordedStatus}</Text>
            </View>
            <View className="flex-row justify-between py-1.5">
              <Text className="text-sm text-muted">Distance</Text>
              <Text className="text-sm text-foreground">{Number.isFinite(mission.distance) && mission.distance > 0 ? `${mission.distance} km` : "Unavailable"}</Text>
            </View>
            <View className="flex-row justify-between py-1.5">
              <Text className="text-sm text-muted">{isDrone ? "Estimated Flight Time" : "Estimated Transit Time"}</Text>
              <Text className="text-sm text-foreground">{Number.isFinite(mission.estimatedTime) && mission.estimatedTime > 0 ? `${mission.estimatedTime} min` : "Unavailable"}</Text>
            </View>
            <View className="flex-row justify-between py-1.5">
              <Text className="text-sm text-muted">Vehicle Type</Text>
              <Text className="text-sm text-foreground">{vehicleInfo.icon} {vehicleInfo.label}</Text>
            </View>
          </View>

          <View className="mx-4">
            <TouchableOpacity
              className="bg-primary rounded-xl py-4 items-center"
              activeOpacity={0.8}
              onPress={handleAcceptMission}
            >
              <Text className="text-white font-bold text-base">Accept Mission</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </ScreenContainer>
    );
  }

  // PRE-FLIGHT / PRE-DEPARTURE PHASE
  if (phase === "preflight") {
    return (
      <ScreenContainer edges={["top", "bottom", "left", "right"]}>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          <View className="px-4 pt-4 pb-3">
            <Text className="text-lg font-bold text-foreground">
              {isDrone ? "Pre-Flight Checklist" : "Checklist Pre-Plecare"}
            </Text>
            <Text className="text-sm text-muted mt-1">
              {isDrone ? "All items must be confirmed before launch" : "Verify all items before departure"}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
              <Text style={{ fontSize: 18 }}>{vehicleInfo.icon}</Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginLeft: 6 }}>{vehicleInfo.label} — {mission.merchantName}</Text>
            </View>
          </View>

          <View className="mx-4 gap-2 mb-6">
            {checks.map((check) => (
              <TouchableOpacity
                key={check.id}
                className={`flex-row items-center p-4 rounded-xl border ${check.checked ? "bg-success/10 border-success/30" : "bg-surface border-border"}`}
                activeOpacity={0.7}
                onPress={() => toggleCheck(check.id)}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    backgroundColor: check.checked ? "#10B981" : "transparent",
                    borderWidth: 2,
                    borderColor: check.checked ? "#10B981" : "#9CA3AF",
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: 12,
                  }}
                >
                  {check.checked && <Text className="text-white text-xs font-bold">✓</Text>}
                </View>
                <Text className={`text-sm flex-1 ${check.checked ? "text-foreground" : "text-muted"}`}>
                  {check.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View className="mx-4">
            <TouchableOpacity
              className={`rounded-xl py-4 items-center ${allChecked ? "bg-primary" : "bg-muted/30"}`}
              activeOpacity={allChecked ? 0.8 : 1}
              onPress={handleLaunch}
            >
              <Text className={`font-bold text-base ${allChecked ? "text-white" : "text-muted"}`}>
                {allChecked ? vehicleInfo.launchText : "Complete All Checks"}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </ScreenContainer>
    );
  }

  // IN-FLIGHT / IN-TRANSIT PHASE
  if (phase === "inflight") {
    const connectionState = liveConnected ? "WAITING" : liveConnecting ? "CONNECTING" : liveTrackingAccessUnavailable ? "UNAVAILABLE" : "OFFLINE";
    const telemetryState = hasLivePosition ? "LIVE" : livePosition ? "LAST KNOWN" : connectionState;
    const telemetryColor = hasLivePosition ? colors.success : colors.muted;
    let telemetryNotice = liveTrackingError;
    if (!hasLiveTrackingTarget) telemetryNotice = "This mission has no tracking reference.";
    else if (liveConnecting) telemetryNotice = "Connecting to live telemetry…";
    else if (pilotInterrupted) telemetryNotice = "Pilot connection interrupted. Waiting for new telemetry.";
    else if (!liveConnected) telemetryNotice = liveTrackingError ?? "Tracking connection offline.";

    return (
      <ScreenContainer edges={["top", "bottom", "left", "right"]}>
        <View className="flex-1">
          {/* Operational telemetry — never substitute simulated values for a live stream. */}
          <View className="mx-4 mt-4 flex-1">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-foreground font-semibold text-base">📍 Supervizare misiune</Text>
              <View className="flex-row items-center">
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: telemetryColor, marginRight: 6 }} />
                <Text accessibilityLiveRegion="polite" className="text-muted text-xs">
                  {hasLiveTrackingTarget ? telemetryState : "UNAVAILABLE"}
                </Text>
              </View>
            </View>

            <View className="bg-surface border border-border rounded-xl p-4">
              {livePosition ? (
                <>
                  <View className="flex-row justify-between mb-3">
                    <View>
                      <Text className="text-muted text-xs">LAT</Text>
                      <Text className="text-foreground text-base font-semibold">{livePosition.lat.toFixed(6)}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text className="text-muted text-xs">LNG</Text>
                      <Text className="text-foreground text-base font-semibold">{livePosition.lng.toFixed(6)}</Text>
                    </View>
                  </View>

                  <View className="flex-row justify-between mb-3">
                    <View>
                      <Text className="text-muted text-xs">Speed</Text>
                      <Text className="text-primary text-sm font-bold">{livePosition.speedMeasured === true ? `${(livePosition.speed * 3.6).toFixed(1)} km/h` : "Unavailable"}</Text>
                    </View>
                    <View style={{ alignItems: "center" }}>
                      <Text className="text-muted text-xs">Heading</Text>
                      <Text className="text-foreground text-sm font-semibold">{livePosition.headingMeasured === true ? `${livePosition.heading.toFixed(0)}°` : "Unavailable"}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text className="text-muted text-xs">Altitude</Text>
                      <Text className="text-foreground text-sm font-semibold">
                        {livePosition.altitude != null ? `${livePosition.altitude.toFixed(0)}m` : "—"}
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row justify-between">
                    <View>
                      <Text className="text-muted text-xs">{hasLivePosition ? vehicleInfo.inTransitLabel : "Mission route"}</Text>
                      <Text className="text-foreground text-xs mt-1">{mission.merchantName} → {mission.deliveryZone}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text className="text-muted text-xs">ETA</Text>
                      <Text className="text-primary text-sm font-bold">
                        {liveEta ? (liveEta.seconds < 60 ? `${liveEta.seconds}s` : `${Math.ceil(liveEta.seconds / 60)} min`) : "—"}
                      </Text>
                    </View>
                  </View>

                  <Text className="text-muted text-xs mt-3">
                    {hasLivePosition ? "Last live update" : "Last received telemetry"}: {new Date(livePosition.timestamp).toLocaleString()}
                  </Text>
                </>
              ) : (
                <View style={{ alignItems: "center", paddingVertical: 18 }}>
                  <Text style={{ fontSize: 30 }}>📡</Text>
                  <Text className="text-foreground text-sm font-semibold mt-2">
                    {hasLiveTrackingTarget && (liveConnected || liveConnecting) ? "Waiting for live telemetry" : "Live telemetry unavailable"}
                  </Text>
                </View>
              )}
              {!hasLivePosition && (
                <Text accessibilityLiveRegion="polite" className="text-muted text-xs mt-2">
                  {telemetryNotice ?? (livePosition ? "Waiting for a new position update." : "No operational position has been received. DROPi will not substitute simulated telemetry.")}
                </Text>
              )}
              {hasLiveTrackingTarget && !liveConnected && !liveConnecting && !liveTrackingAccessUnavailable && (
                <TouchableOpacity
                  accessibilityRole="button"
                  className="min-h-11 self-start justify-center"
                  onPress={retryLiveTracking}
                >
                  <Text className="text-primary font-semibold">Retry tracking</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Critical Controls */}
          <View className="px-4 py-6 gap-3">
            <View className="flex-row gap-3">
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: colors.primary + '15', borderRadius: 12, paddingVertical: 12, alignItems: 'center' }}
                activeOpacity={0.8}
                onPress={() => router.push({ pathname: '/pilot/broadcast', params: { deliveryId: String(mission.orderId), target: 'b2b' } } as any)}
              >
                <Text style={{ color: colors.primary, fontWeight: '700' }}>📶 Broadcast Position</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: colors.success + '15', borderRadius: 12, paddingVertical: 12, alignItems: 'center' }}
                activeOpacity={0.8}
                onPress={() => router.push({ pathname: '/pilot/live-tracking', params: { deliveryId: String(mission.orderId), target: 'b2b' } } as any)}
              >
                <Text style={{ color: colors.success, fontWeight: '700' }}>📡 View Live Track</Text>
              </TouchableOpacity>
            </View>

            {/* STOP Button - Large and prominent (56px height as per canonical) */}
            <TouchableOpacity
              style={{ backgroundColor: colors.error, borderRadius: 16, paddingVertical: 20, alignItems: "center" }}
              activeOpacity={0.8}
              onPress={handleStop}
            >
              <Text className="text-white font-bold text-xl">Record emergency stop</Text>
            </TouchableOpacity>

            {/* FALLBACK Button */}
            <TouchableOpacity
              style={{ backgroundColor: colors.warning, borderRadius: 16, paddingVertical: 16, alignItems: "center" }}
              activeOpacity={0.8}
              onPress={handleFallback}
            >
              <Text className="text-white font-bold text-base">Record fallback incident</Text>
            </TouchableOpacity>

            {/* Complete Delivery */}
            <TouchableOpacity
              style={{ backgroundColor: colors.success, borderRadius: 12, paddingVertical: 14, alignItems: "center", opacity: statusUpdating ? 0.6 : 1 }}
              activeOpacity={0.8}
              onPress={() => router.push({ pathname: "/pilot/complete-mission", params: { deliveryId: String(mission.orderId) } } as any)}
            >
              <Text className="text-white font-semibold text-base">✓ Delivery Complete</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScreenContainer>
    );
  }

  // INCIDENT RECORDED
  return (
    <ScreenContainer edges={["top", "bottom", "left", "right"]} className="items-center justify-center px-6">
      <Text accessibilityRole="header" className="text-xl font-bold text-foreground mb-2">Mission marked failed</Text>
      <Text className="text-sm text-muted text-center mb-2">
        {vehicleInfo.icon} {vehicleInfo.label} — {mission.merchantName}
      </Text>
      <Text className="text-xs text-muted text-center mb-6">The incident was recorded for this mission.</Text>
      <TouchableOpacity
        className="bg-primary rounded-xl px-8 py-3.5"
        activeOpacity={0.8}
        onPress={() => safeGoBack(router)}
      >
        <Text className="text-white font-semibold">Back to Missions</Text>
      </TouchableOpacity>
    </ScreenContainer>
  );
}
