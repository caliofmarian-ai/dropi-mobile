import "@/global.css";
import { Component, type ReactNode } from "react";
import { LogBox, Platform, ScrollView, StyleSheet, Text, View } from "react-native";

// Suppress known Expo Go push notification warnings (not relevant in production builds)
LogBox.ignoreLogs([
  "expo-notifications: Android Push notifications",
  "`expo-notifications` functionality is not fully supported",
  "expo-notifications:",
]);

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import { AuthProvider, useDropiAuth } from "@/lib/auth-context";
import { PhantomSessionBanner } from "@/components/phantom-session-banner";
import { useColors } from "@/hooks/use-colors";
import { useMarketplacePushOrderNavigation, usePushNotifications } from "@/hooks/use-push-notifications";
import { useWSNotifications } from "@/hooks/use-ws-notifications";
import { useNotificationSound } from "@/lib/notification-sound";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Metrics, Rect } from "react-native-safe-area-context";

import { trpc, createTRPCClient } from "@/lib/trpc";
import { initManusRuntime, subscribeSafeAreaInsets } from "@/lib/_core/manus-runtime";

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };

/**
 * Catches configuration errors (e.g. missing EXPO_PUBLIC_API_BASE_URL) and
 * renders a human-readable screen instead of the red Expo crash overlay.
 */
class ConfigErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, backgroundColor: "#1a1a2e", justifyContent: "center", padding: 24 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
            <Text style={{ color: "#e94560", fontSize: 20, fontWeight: "bold", marginBottom: 12 }}>
              ⚙️ Eroare de configurare
            </Text>
            <Text style={{ color: "#ffffff", fontSize: 14, marginBottom: 16, lineHeight: 22 }}>
              {this.state.error.message}
            </Text>
            <Text style={{ color: "#aaaaaa", fontSize: 13, lineHeight: 20 }}>
              Aplicația nu poate porni fără URL-ul API-ului.{"\n\n"}
              Soluție: asigurați-vă că variabila de mediu{" "}
              <Text style={{ color: "#e94560", fontFamily: "monospace" }}>EXPO_PUBLIC_API_BASE_URL</Text>{" "}
              este setată în GitHub Variables (Settings → Secrets and variables → Actions → Variables) și reconstruiți aplicația.
            </Text>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

export const unstable_settings = {
  anchor: "(tabs)",
};

/**
 * Registers push notification token when user is authenticated (non-demo).
 * Phantom sessions are intentionally excluded so an administrator device is not
 * registered as the impersonated target identity.
 */
function PushNotificationRegistrar() {
  const { user, loading, token, isDemo, isPhantom } = useDropiAuth();
  usePushNotifications(!!user && !isPhantom, isDemo || isPhantom);
  const viewer = !loading && token && user?.isAuthenticated && user.channel === "C1" && !isDemo && !isPhantom
    ? user
    : undefined;
  useMarketplacePushOrderNavigation(viewer?.id, viewer?.dropiRole);
  return null;
}

/**
 * Manages WebSocket notification connection and invalidates tRPC cache on new notifications.
 * Phantom sessions do not subscribe to the target user's notification stream.
 */
function WSNotificationManager({ queryClient }: { queryClient: QueryClient }) {
  const { user, isDemo, isPhantom, token } = useDropiAuth();
  const { playNotificationSound } = useNotificationSound();

  const handleNewNotification = useCallback(() => {
    playNotificationSound();
    queryClient.invalidateQueries({ queryKey: [["notifications", "getUnreadCount"]] });
    queryClient.invalidateQueries({ queryKey: [["notifications", "getNotifications"]] });
  }, [queryClient, playNotificationSound]);

  const handleUnreadCountUpdate = useCallback((_count: number) => {
    queryClient.invalidateQueries({ queryKey: [["notifications", "getUnreadCount"]] });
  }, [queryClient]);

  useWSNotifications({
    userId: user?.id ?? null,
    token,
    isDemo: isDemo || isPhantom,
    onNewNotification: handleNewNotification,
    onUnreadCountUpdate: handleUnreadCountUpdate,
  });

  return null;
}

function SessionNavigator() {
  const { user, loading } = useDropiAuth();
  const colors = useColors();
  const signedIn = !loading && Boolean(user?.isAuthenticated);

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={loading}
        importantForAccessibility={loading ? "no-hide-descendants" : "auto"}
      >
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(tabs)" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" options={{ presentation: "fullScreenModal" }} />
          </Stack.Protected>
          <Stack.Screen name="register" />
          <Stack.Screen name="forgot-password" />
          <Stack.Screen name="order/[id]" />
          <Stack.Screen name="merchant-order/[id]" />
          <Stack.Screen name="mission/[id]" />
          <Stack.Screen name="oauth/callback" />
        </Stack>
      </View>
      {loading && (
        <View style={[StyleSheet.absoluteFillObject, { backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }]}>
          <Text style={{ color: colors.foreground }}>Loading...</Text>
        </View>
      )}
    </View>
  );
}

export default function RootLayout() {
  const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  const [insets, setInsets] = useState<EdgeInsets>(initialInsets);
  const [frame, setFrame] = useState<Rect>(initialFrame);

  useEffect(() => {
    initManusRuntime();
  }, []);

  const handleSafeAreaUpdate = useCallback((metrics: Metrics) => {
    setInsets(metrics.insets);
    setFrame(metrics.frame);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const unsubscribe = subscribeSafeAreaInsets(handleSafeAreaUpdate);
    return () => unsubscribe();
  }, [handleSafeAreaUpdate]);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );
  const [trpcClient] = useState(() => createTRPCClient());

  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? { insets: initialInsets, frame: initialFrame };
    return {
      ...metrics,
      insets: {
        ...metrics.insets,
        top: Math.max(metrics.insets.top, 16),
        bottom: Math.max(metrics.insets.bottom, 12),
      },
    };
  }, [initialInsets, initialFrame]);

  const content = (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <trpc.Provider client={trpcClient} queryClient={queryClient}>
          <QueryClientProvider client={queryClient}>
            <SessionNavigator />
            <PhantomSessionBanner />
            <PushNotificationRegistrar />
            <WSNotificationManager queryClient={queryClient} />
            <StatusBar style="auto" />
          </QueryClientProvider>
        </trpc.Provider>
      </AuthProvider>
    </GestureHandlerRootView>
  );

  const shouldOverrideSafeArea = Platform.OS === "web";

  if (shouldOverrideSafeArea) {
    return (
      <ConfigErrorBoundary>
        <ThemeProvider>
          <SafeAreaProvider initialMetrics={providerInitialMetrics}>
            <SafeAreaFrameContext.Provider value={frame}>
              <SafeAreaInsetsContext.Provider value={insets}>
                {content}
              </SafeAreaInsetsContext.Provider>
            </SafeAreaFrameContext.Provider>
          </SafeAreaProvider>
        </ThemeProvider>
      </ConfigErrorBoundary>
    );
  }

  return (
    <ConfigErrorBoundary>
      <ThemeProvider>
        <SafeAreaProvider initialMetrics={providerInitialMetrics}>{content}</SafeAreaProvider>
      </ThemeProvider>
    </ConfigErrorBoundary>
  );
}
