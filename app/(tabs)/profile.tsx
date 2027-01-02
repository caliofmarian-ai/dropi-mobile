import { useRef, useState } from "react";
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
import { trpc } from "@/lib/trpc";
import { PROFILE_LANGUAGES, PROFILE_LANGUAGE_NAMES, PROFILE_LABELS, type ProfileLanguage } from "@/shared/profile-language";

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
  const { user, token } = useDropiAuth();
  return user ? <ProfileContent key={`${user.id}:${token}`} /> : null;
}

function ProfileContent() {
  const { user, token, logout, isDemo, isPhantom, isCurrentSession } = useDropiAuth();
  const router = useRouter();
  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [languageStatus, setLanguageStatus] = useState<"saved" | "saveFailed">();
  const languageSaving = useRef(false);
  const languageEditable = Boolean(user && token && !isDemo && !isPhantom);
  const languageScope = { expectedUserId: user?.id ?? 0 };
  const language = trpc.dropiAuth.profileLanguage.useQuery(languageScope, {
    enabled: languageEditable,
    refetchOnMount: "always",
    retry: false,
  });
  const updateLanguage = trpc.dropiAuth.setProfileLanguage.useMutation();
  const utils = trpc.useUtils();
  const selectedLanguage = languageEditable && language.isSuccess ? language.data.profileLanguage : "en";
  const labels = PROFILE_LABELS[selectedLanguage];
  const languageBusy = language.isFetching || updateLanguage.isPending;

  async function saveLanguage(profileLanguage: ProfileLanguage) {
    if (!languageEditable || !language.isSuccess || languageBusy || languageSaving.current
      || profileLanguage === selectedLanguage || !isCurrentSession(token)) return;
    languageSaving.current = true;
    setLanguageStatus(undefined);
    try {
      await utils.dropiAuth.profileLanguage.cancel(languageScope);
      if (!isCurrentSession(token)) return;
      const saved = await updateLanguage.mutateAsync({ ...languageScope, profileLanguage });
      if (!isCurrentSession(token)) return;
      utils.dropiAuth.profileLanguage.setData(languageScope, saved);
      setLanguageStatus(saved.profileLanguage === profileLanguage ? "saved" : "saveFailed");
    } catch {
      if (!isCurrentSession(token)) return;
      const refreshed = await language.refetch();
      if (isCurrentSession(token)) {
        setLanguageStatus(refreshed.isSuccess && refreshed.data.profileLanguage === profileLanguage ? "saved" : "saveFailed");
      }
    } finally {
      languageSaving.current = false;
    }
  }

  const handleLogout = () => {
    const signOut = async () => {
      await logout();
      router.replace("/login");
    };
    const message = labels.logoutMessage;
    if (Platform.OS === "web") {
      if (window.confirm(message)) void signOut();
      return;
    }
    Alert.alert(labels.logout, message, [
      { text: labels.cancel, style: "cancel" },
      { text: labels.signOut, style: "destructive", onPress: signOut },
    ]);
  };

  if (!user) return null;

  const roleConfig = getRoleConfig(user.dropiRole);
  const channelInfo = CHANNEL_INFO[user.channel];
  const roleColor = channelInfo?.color || "#0066FF";
  const currentPhoto = user.profilePhotoUrl;
  const currentPhotoUri = resolveDropiMediaUrl(currentPhoto);

  return (
    <ScreenContainer className="px-4 pt-4">
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <Text className="text-2xl font-bold text-foreground mb-6">{labels.profile}</Text>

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
            <Text className="text-sm font-semibold text-foreground mb-2">{labels.permissions}</Text>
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
            <Text className="text-sm text-foreground">{labels.photo}</Text>
            <Text className="text-primary text-xs font-medium">→</Text>
          </TouchableOpacity>
          {user.dropiRole === "delivery_partner" && (
            <TouchableOpacity
              className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
              onPress={() => router.push("/verify-documents" as any)}
            >
              <Text className="text-sm text-foreground">{labels.documents}</Text>
              <Text className="text-primary text-xs font-medium">→</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
            onPress={() => router.push("/apply-role" as any)}
          >
            <Text className="text-sm text-foreground">{labels.apply}</Text>
            <Text className="text-primary text-xs font-medium">→</Text>
          </TouchableOpacity>
          {(user.dropiRole === "system_administrator" || user.dropiRole === "operations_manager" || user.dropiRole === "security_officer") && (
            <TouchableOpacity
              className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
              onPress={() => router.push("/admin/approvals" as any)}
            >
              <Text className="text-sm text-foreground">{labels.approvals}</Text>
              <Text className="text-primary text-xs font-medium">→</Text>
            </TouchableOpacity>
          )}
        </View>

        <View className="bg-surface border border-border rounded-xl overflow-hidden mb-4">
          {!isDemo && !isPhantom && user.email && !user.emailVerified && (
            <TouchableOpacity accessibilityRole="button" className="px-4 py-3.5 border-b border-border" onPress={() => router.push("/verify-email")}>
              <Text className="text-primary text-sm font-medium">{labels.verifyEmail}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            className="px-4 py-3.5 border-b border-border flex-row justify-between items-center"
            onPress={() => router.push("/privacy" as any)}
          >
            <Text className="text-sm text-foreground">{labels.privacy}</Text>
            <Text className="text-primary text-xs font-medium">→</Text>
          </TouchableOpacity>
          {token && !isDemo && !isPhantom && (
            <TouchableOpacity
              accessibilityRole="button"
              className="min-h-11 px-4 py-3.5 border-b border-border flex-row justify-between items-center"
              onPress={() => router.push("/notifications/preferences")}
            >
              <Text className="text-sm text-foreground">{labels.notifications}</Text>
              <Text accessible={false} className="text-primary text-xs font-medium">→</Text>
            </TouchableOpacity>
          )}
          {languageEditable && (
            <View className="px-4 py-3.5 border-b border-border gap-2">
              <Text accessibilityRole="header" className="text-sm font-medium text-foreground">{labels.language}</Text>
              {language.isError ? (
                <View>
                  <Text accessibilityLiveRegion="polite" className="text-muted text-sm">{labels.unavailable}</Text>
                  <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center" onPress={() => void language.refetch()}>
                    <Text className="text-primary font-medium">{labels.retry}</Text>
                  </TouchableOpacity>
                </View>
              ) : language.isPending ? (
                <ActivityIndicator accessibilityLabel={labels.loading} />
              ) : (
                <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
                  {PROFILE_LANGUAGES.map((code) => {
                    const checked = selectedLanguage === code;
                    return (
                      <TouchableOpacity key={code} accessibilityRole="radio"
                        accessibilityState={{ checked, disabled: languageBusy }}
                        disabled={languageBusy}
                        onPress={() => void saveLanguage(code)}
                        className={`min-h-11 justify-center px-3 rounded-lg border ${checked ? "bg-primary/10 border-primary" : "border-border"}`}>
                        <Text className={checked ? "text-primary font-semibold" : "text-foreground"}>
                          {PROFILE_LANGUAGE_NAMES[code]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
              {(updateLanguage.isPending || languageStatus) && (
                <Text accessibilityLiveRegion="polite" className="text-muted text-xs">
                  {updateLanguage.isPending ? labels.saving : languageStatus && labels[languageStatus]}
                </Text>
              )}
            </View>
          )}
          <TouchableOpacity className="px-4 py-3.5 flex-row justify-between items-center">
            <Text className="text-sm text-foreground">{labels.support}</Text>
            <Text className="text-muted text-xs">→</Text>
          </TouchableOpacity>
        </View>

        {token && !isDemo && !isPhantom && (
          <View key={`${user.id}:${token}`}>
            <AccountDisplayCurrency userId={user.id} language={selectedLanguage} />
            <AccountSavedAddresses userId={user.id} language={selectedLanguage} />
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
          <Text className="text-error font-semibold">{labels.signOut}</Text>
        </TouchableOpacity>
      </ScrollView>

      <ProfilePhotoModal
        visible={photoModalVisible}
        onClose={() => setPhotoModalVisible(false)}
        onPhotoConfirmed={(url) => {
          if (url !== currentPhoto) setPhotoLoading(Boolean(url));
        }}
        currentPhotoUrl={currentPhotoUri}
      />
    </ScreenContainer>
  );
}
