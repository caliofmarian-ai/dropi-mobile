/**
 * Notification Preferences — Sprint 6B
 * Allows users to toggle push and in-app notifications per category.
 */
import { type ComponentProps, useCallback, useRef } from "react";
import { useIsFocused } from "@react-navigation/native";
import type { inferRouterOutputs } from "@trpc/server";
import { Text, View, ScrollView, Switch, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { safeGoBack } from "@/lib/safe-back";
import { useDropiAuth } from "@/lib/auth-context";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import type { AppRouter } from "@/server/routers";

type PreferenceKey = keyof inferRouterOutputs<AppRouter>["notifications"]["getPreferences"];

interface PreferenceCategory {
  key: string;
  label: string;
  description: string;
  icon: ComponentProps<typeof IconSymbol>["name"];
  color: string;
  pushKey: PreferenceKey;
  inAppKey: PreferenceKey;
}

const CATEGORIES: PreferenceCategory[] = [
  {
    key: "verification",
    label: "Verification",
    description: "Document and account approvals/rejections",
    icon: "checkmark.shield.fill",
    color: "#22C55E",
    pushKey: "pushVerification",
    inAppKey: "inAppVerification",
  },
  {
    key: "missions",
    label: "Missions",
    description: "New missions, delivery status updates",
    icon: "airplane",
    color: "#3B82F6",
    pushKey: "pushMissions",
    inAppKey: "inAppMissions",
  },
  {
    key: "orders",
    label: "Orders",
    description: "New orders, confirmations, cancellations",
    icon: "cart.fill",
    color: "#8B5CF6",
    pushKey: "pushOrders",
    inAppKey: "inAppOrders",
  },
  {
    key: "system",
    label: "System",
    description: "Platform updates, maintenance",
    icon: "gear",
    color: "#6B7280",
    pushKey: "pushSystem",
    inAppKey: "inAppSystem",
  },
  {
    key: "promotions",
    label: "Promotions",
    description: "Special offers, bonuses, campaigns",
    icon: "tag.fill",
    color: "#F59E0B",
    pushKey: "pushPromotions",
    inAppKey: "inAppPromotions",
  },
  {
    key: "security",
    label: "Security",
    description: "New logins, security alerts",
    icon: "shield.fill",
    color: "#EF4444",
    pushKey: "pushSecurity",
    inAppKey: "inAppSecurity",
  },
];

export default function NotificationPreferencesScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const { user, loading, token } = useDropiAuth();
  const viewerId = user?.id;
  if (!focused) return null;

  return (
    <ScreenContainer>
      <View className="flex-row items-center px-4 py-3 border-b border-border">
        <Pressable
          accessibilityRole="button"
          className="min-h-11 justify-center pr-4"
          onPress={() => safeGoBack(router, "/notifications")}
        >
          <Text className="text-sm text-primary">Back</Text>
        </Pressable>
        <Text className="text-lg font-bold text-foreground">Notification Preferences</Text>
      </View>
      {loading || !token || viewerId == null ? (
        <Text className="px-4 py-3 text-sm text-muted">
          {loading ? "Loading account…" : "Sign in to manage notification preferences."}
        </Text>
      ) : (
        <AccountNotificationPreferences key={viewerId} viewerId={viewerId} />
      )}
    </ScreenContainer>
  );
}

function AccountNotificationPreferences({ viewerId }: { viewerId: number }) {
  const colors = useColors();
  const query = trpc.notifications.getPreferences.useQuery({ viewerId }, {
    refetchOnMount: "always",
    networkMode: "always",
    retry: false,
    trpc: { abortOnUnmount: true },
  });
  const { refetch } = query;
  const refresh = useCallback(() => { void refetch({ cancelRefetch: false }); }, [refetch]);
  useRefreshOnForeground(true, refresh);

  const saveInProgress = useRef(false);
  const updatePrefs = trpc.notifications.updatePreferences.useMutation({
    networkMode: "always",
    retry: false,
    onSettled: async () => {
      // A missed response can hide a committed write. Read the stored value either way.
      await refetch();
      saveInProgress.current = false;
    },
  });
  const handleToggle = (key: PreferenceKey, value: boolean) => {
    if (saveInProgress.current || query.isFetching || !query.isSuccess) return;
    saveInProgress.current = true;
    if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    updatePrefs.mutate({ viewerId, [key]: value });
  };

  const saving = updatePrefs.isPending;
  // Keep the confirmed values and scroll position during the save's read-back.
  // The disabled switches prevent further edits until the read settles.
  if (!query.isSuccess || query.isPaused || (query.isFetching && !saving)) {
    return (
      <MarketplaceOrderReadFeedback
        loading={!query.isPaused && query.isFetching}
        loadingMessage="Loading notification preferences…"
        unavailableMessage="Notification preferences unavailable"
        onRetry={refresh}
      />
    );
  }

  const prefs = query.data;
  const renderSaveFeedback = (key: PreferenceKey) => {
    const requestedValue = updatePrefs.variables?.[key];
    if (typeof requestedValue !== "boolean") return null;

    return (
      <Text accessibilityLiveRegion="polite" className="mt-1 text-xs text-muted">
        {saving ? "Checking saved setting…"
          : prefs[key] === requestedValue ? "Saved" : "Could not confirm the change. Review the saved setting and try again."}
      </Text>
    );
  };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Push Notifications Section */}
      <View className="px-4 pt-6 pb-2">
        <Text className="text-xs font-semibold text-muted uppercase tracking-wider">
          Push Notifications
        </Text>
        <Text className="text-xs text-muted mt-1">
          Appear on lock screen and notification bar
        </Text>
      </View>

      {CATEGORIES.map((cat) => (
        <View
          key={`push-${cat.key}`}
          className="flex-row items-center px-4 py-3 border-b border-border"
        >
          <View style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: cat.color + "15",
            alignItems: "center",
            justifyContent: "center",
            marginRight: 12,
          }}>
            <IconSymbol name={cat.icon} size={18} color={cat.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text className="text-sm font-medium text-foreground">{cat.label}</Text>
            <Text className="text-xs text-muted">{cat.description}</Text>
            {renderSaveFeedback(cat.pushKey)}
          </View>
          <Switch
            accessibilityLabel={`Push ${cat.label}`}
            disabled={saving}
            value={prefs[cat.pushKey]}
            onValueChange={(val) => handleToggle(cat.pushKey, val)}
            trackColor={{ false: colors.border, true: colors.primary + "80" }}
            thumbColor={prefs[cat.pushKey] ? colors.primary : "#f4f3f4"}
          />
        </View>
      ))}

      {/* In-App Notifications Section */}
      <View className="px-4 pt-8 pb-2">
        <Text className="text-xs font-semibold text-muted uppercase tracking-wider">
          In-App Notifications
        </Text>
        <Text className="text-xs text-muted mt-1">
          Appear in the app notification center
        </Text>
      </View>

      {CATEGORIES.map((cat) => (
        <View
          key={`inapp-${cat.key}`}
          className="flex-row items-center px-4 py-3 border-b border-border"
        >
          <View style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: cat.color + "15",
            alignItems: "center",
            justifyContent: "center",
            marginRight: 12,
          }}>
            <IconSymbol name={cat.icon} size={18} color={cat.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text className="text-sm font-medium text-foreground">{cat.label}</Text>
            <Text className="text-xs text-muted">{cat.description}</Text>
            {renderSaveFeedback(cat.inAppKey)}
          </View>
          <Switch
            accessibilityLabel={`In-app ${cat.label}`}
            disabled={saving}
            value={prefs[cat.inAppKey]}
            onValueChange={(val) => handleToggle(cat.inAppKey, val)}
            trackColor={{ false: colors.border, true: colors.primary + "80" }}
            thumbColor={prefs[cat.inAppKey] ? colors.primary : "#f4f3f4"}
          />
        </View>
      ))}

      {/* Info note */}
      <View className="px-4 pt-6">
        <View className="bg-surface rounded-xl p-4">
          <Text className="text-xs text-muted leading-relaxed">
            Security notifications cannot be fully disabled — you will always receive critical security alerts in the app, regardless of settings.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}
