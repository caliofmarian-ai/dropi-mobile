import { useState } from "react";
import { ActivityIndicator, Text, View, TouchableOpacity, ScrollView, Alert, Image, Platform } from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { AccountSavedAddresses } from "@/components/account-saved-addresses";
import { AccountDisplayCurrency } from "@/components/account-display-currency";
import { ScreenContainer } from "@/components/screen-container";
import { useDropiAuth } from "@/lib/auth-context";
import { getRoleConfig, CHANNEL_INFO } from "@/shared/types";
import { ProfileCompletionBar } from "@/components/profile-completion-bar";
import { ProfilePhotoModal } from "@/components/profile-photo-modal";
import { resolveDropiMediaUrl } from "@/lib/media-url";

function AndroidAppInformation() {
  const updateId = Updates.isEnabled ? Updates.updateId : null;
  let bundleSource = "Unavailable";
  if (Updates.isEnabled && Updates.isEmbeddedLaunch) {
    bundleSource = Updates.isEmergencyLaunch ? "Built-in bundle (fallback)" : "Built-in bundle";
  } else if (updateId) {
    bundleSource = "Downloaded update";
  }

  const revision = Constants.expoConfig?.extra?.bundleRevision;
  const details = [
    ["App version", Constants.expoConfig?.version],
    ["Runtime version", Updates.runtimeVersion],
    ["Update channel", Updates.channel],
    ["Bundle source", bundleSource],
    ["Bundle revision", typeof revision === "string" && /^[a-f0-9]{40}$/.test(revision) ? revision : null],
    ["Update ID", updateId],
  ];

  return (
    <View className="bg-surface border border-border rounded-xl p-4 mb-6">
      <Text accessibilityRole="header" className="text-sm font-semibold text-foreground mb-2">
        App information
      </Text>
      {details.map(([label, value]) => (
        <View key={label} className="py-1">
          <Text className="text-xs text-muted">{label}</Text>
          <Text selectable className="text-sm text-foreground">{value || "Unavailable"}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ProfileScreen() {
  const { user, token, logout, isDemo, isPhantom } = useDropiAuth();
  const router = useRouter();
  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);

  const handleLogout = () => {
    const signOut = async () => {
      await logout();
      router.replace("/login");
    };
    const message = "Are you sure you want to sign out?";
    if (Platform.OS === "web") {
      if (window.confirm(message)) void signOut();
      return;
    }
    Alert.alert("Logout", message, [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: signOut },
    ]);
  };

  if (!user) return null;

  const roleConfig = getRoleConfig(user.dropiRole);
  const channelInfo = CHANNEL_INFO[user.channel];
  const roleColor = channelInfo?.color || "#0066FF";
  const currentPhoto = photoUrl || user.profilePhotoUrl;
  const currentPhotoUri = resolveDropiMediaUrl(currentPhoto);

  return (
    <ScreenContainer className="px-4 pt-4">
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <Text className="text-2xl font-bold text-foreground mb-6">Profile</Text>

        <View className="bg-surface border border-border rounded-2xl p-5 mb-4">
          <View className="flex-row items-center mb-4">
            <TouchableOpacity
              onPress={() => setPhotoModalVisible(true)}
              activeOpacity={0.7}
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: roleColor + "20",
              }}
            >
              {currentPhotoUri ? (
                <Image
                  source={{ uri: currentPhotoUri }}
                  style={{ width: 56, height: 56 }}
                  resizeMode="cover"
                  onLoadStart={() => setPhotoLoading(true)}
                  onLoadEnd={() => setPhotoLoading(false)}
                  onError={() => setPhotoLoading(false)}
                />
              ) : (
                <Text style={{ color: roleColor, fontSize: 20, fontWeight: "700" }}>
                  {user.name?.charAt(0)?.toUpperCase() || "U"}
                </Text>
              )}
              {photoLoading && currentPhotoUri ? (
                <View
                  style={{
                    position: "absolute",
                    inset: 0,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "rgba(255,255,255,0.65)",
                  }}
                >
                  <ActivityIndicator size="small" color={roleColor} />
                </View>
              ) : null}
              <View
                style={{
                  position: "absolute",
                  bottom: 0,
                  right: 0,
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  backgroundColor: "#0066FF",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#fff", fontSize: 9 }}>📷</Text>
              </View>
            </TouchableOpacity>
            <View className="ml-4 flex-1">
              <Text className="text-lg font-semibold text-foreground">{user.name}</Text>
              <Text className="text-sm text-muted">{user.email}</Text>
            </View>
          </View>

          <View className="flex-row flex-wrap gap-2">
            <View style={{ backgroundColor: roleColor + "15", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}>
              <Text style={{ color: roleColor, fontSize: 12, fontWeight: "600" }}>
                {roleConfig?.label || user.dropiRole.replace(/_/g, " ")}
              </Text>
            </View>
            <View style={{ backgroundColor: channelInfo?.color + "15", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}>
              <Text style={{ color: channelInfo?.color, fontSize: 12, fontWeight: "600" }}>
                {user.channel} — {channelInfo?.label}
              </Text>
            </View>
            {user.zone && (
              <View className="bg-surface border border-border px-3 py-1.5 rounded-lg">
                <Text className="text-muted text-xs">{user.zone}</Text>
              </View>
            )}
          </View>

          {roleConfig && (
            <Text className="text-xs text-muted mt-3 italic">{roleConfig.description}</Text>
          )}
        </View>

        <ProfileCompletionBar user={{ ...user, profilePhotoUrl: currentPhoto }} />

        {roleConfig && (
          <View className="bg-surface border border-border rounded-xl p-4 mb-4">
            <Text className="text-sm font-semibold text-foreground mb-2">Permissions</Text>
            <View className="flex-row flex-wrap gap-1.5">
              {roleConfig.permissions.map((perm) => (
                <View key={perm} className="bg-primary/10 px-2.5 py-1 rounded-md">
                  <Text className="text-primary text-xs">{perm.replace(/_/g, " ")}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View className="bg-surface border border-border rounded-xl overflow-hidden mb-4">
          <TouchableOpacity
            className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
            onPress={() => setPhotoModalVisible(true)}
          >
            <Text className="text-sm text-foreground">Change Profile Photo</Text>
            <Text className="text-primary text-xs font-medium">→</Text>
          </TouchableOpacity>
          {user.dropiRole === "delivery_partner" && (
            <TouchableOpacity
              className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
              onPress={() => router.push("/verify-documents" as any)}
            >
              <Text className="text-sm text-foreground">Verify Documents</Text>
              <Text className="text-primary text-xs font-medium">→</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
            onPress={() => router.push("/apply-role" as any)}
          >
            <Text className="text-sm text-foreground">Apply for Role</Text>
            <Text className="text-primary text-xs font-medium">→</Text>
          </TouchableOpacity>
          {(user.dropiRole === "system_administrator" || user.dropiRole === "operations_manager" || user.dropiRole === "security_officer") && (
            <TouchableOpacity
              className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
              onPress={() => router.push("/admin/approvals" as any)}
            >
              <Text className="text-sm text-foreground">Admin Approvals</Text>
              <Text className="text-primary text-xs font-medium">→</Text>
            </TouchableOpacity>
          )}
        </View>

        <View className="bg-surface border border-border rounded-xl overflow-hidden mb-4">
          {!isDemo && !isPhantom && user.email && !user.emailVerified && (
            <TouchableOpacity accessibilityRole="button" className="px-4 py-3.5 border-b border-border" onPress={() => router.push("/verify-email")}>
              <Text className="text-primary text-sm font-medium">Verify email address</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
            onPress={() => router.push("/privacy" as any)}
          >
            <Text className="text-sm text-foreground">Privacy & Data Use</Text>
            <Text className="text-primary text-xs font-medium">→</Text>
          </TouchableOpacity>
          {token && !isDemo && !isPhantom && (
            <TouchableOpacity
              accessibilityRole="button"
              className="min-h-11 px-4 py-3.5 border-b border-border flex-row justify-between items-center"
              onPress={() => router.push("/notifications/preferences")}
            >
              <Text className="text-sm text-foreground">Notification preferences</Text>
              <Text accessible={false} className="text-primary text-xs font-medium">→</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity className="px-4 py-3.5 border-b border-border flex-row justify-between items-center">
            <Text className="text-sm text-foreground">Language</Text>
            <Text className="text-muted text-xs">English</Text>
          </TouchableOpacity>
          <TouchableOpacity className="px-4 py-3.5 flex-row justify-between items-center">
            <Text className="text-sm text-foreground">Support</Text>
            <Text className="text-muted text-xs">→</Text>
          </TouchableOpacity>
        </View>

        {token && !isDemo && !isPhantom && (
          <View key={`${user.id}:${token}`}>
            <AccountDisplayCurrency userId={user.id} />
            <AccountSavedAddresses userId={user.id} />
          </View>
        )}

        <View className="bg-surface border border-border rounded-xl p-4 mb-6">
          <Text className="text-xs font-medium text-muted mb-1">Audit Info</Text>
          <Text className="text-xs text-muted">All actions are logged and auditable per DROPi Canonical Policy.</Text>
          <Text className="text-xs text-muted mt-0.5">User ID: {user.id} • Channel: {user.channel}</Text>
          <Text className="text-xs text-muted mt-0.5">Role: {user.dropiRole}</Text>
        </View>

        {Platform.OS === "android" && <AndroidAppInformation />}

        <TouchableOpacity
          className="bg-error/10 border border-error/30 rounded-xl py-3.5 items-center"
          activeOpacity={0.8}
          onPress={handleLogout}
        >
          <Text className="text-error font-semibold">Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      <ProfilePhotoModal
        visible={photoModalVisible}
        onClose={() => setPhotoModalVisible(false)}
        onPhotoUploaded={(url) => {
          setPhotoLoading(Boolean(url));
          setPhotoUrl(url || null);
        }}
        currentPhotoUrl={currentPhotoUri}
      />
    </ScreenContainer>
  );
}
