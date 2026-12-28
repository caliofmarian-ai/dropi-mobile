/**
 * Admin Marketplace Overview Panel
 * Shows: pending moderation count, trust alerts, store stats, flagged products,
 * recent marketplace activity, and quick actions for admin roles.
 */

import { useState } from "react";
import { Text, View, ScrollView, Pressable, RefreshControl } from "react-native";
import { useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import { safeGoBack } from "@/lib/safe-back";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers";

type StoreSummary = inferRouterOutputs<AppRouter>["store"]["adminSummary"];

export default function MarketplaceOverviewScreen() {
  const router = useRouter();
  const colors = useColors();
  const { user, token, loading, isDemo } = useDropiAuth();
  const [refreshing, setRefreshing] = useState(false);

  // Fetch marketplace stats from multiple endpoints
  const canReadMarketplaceOverview = !loading && !isDemo && Boolean(token)
    && user?.dropiRole === "system_administrator" && user.channel === "ADMIN";
  const pendingProducts = trpc.product.pendingReview.useQuery(
    { viewerId: user?.id, limit: 1, offset: 0 },
    { enabled: canReadMarketplaceOverview, retry: false, staleTime: 0, refetchOnMount: "always" },
  );
  const pendingProductCount = !canReadMarketplaceOverview || pendingProducts.isPaused
    ? "Unavailable"
    : pendingProducts.isFetching
      ? "Checking…"
      : pendingProducts.isSuccess && pendingProducts.isFetchedAfterMount
        ? String(pendingProducts.data.total)
        : "Unavailable";
  const canRetryPendingProducts = canReadMarketplaceOverview && pendingProducts.isError
    && !pendingProducts.isPaused && !pendingProducts.isFetching;
  const pendingP2p = trpc.p2p.pendingCommunityOffers.useQuery(
    user ? { viewerId: user.id } : undefined,
    { enabled: canReadMarketplaceOverview, retry: false, staleTime: 0, refetchOnMount: "always" },
  );
  const pendingP2pCount = !canReadMarketplaceOverview || pendingP2p.isPaused
    ? "Unavailable"
    : pendingP2p.isFetching
      ? "Checking…"
      : pendingP2p.isSuccess && pendingP2p.isFetchedAfterMount
        ? String(pendingP2p.data.length)
        : "Unavailable";
  const canRetryPendingP2p = canReadMarketplaceOverview && pendingP2p.isError
    && !pendingP2p.isPaused && !pendingP2p.isFetching;
  const storeSummary = trpc.store.adminSummary.useQuery(
    { viewerId: user?.id },
    { enabled: canReadMarketplaceOverview, retry: false, staleTime: 0, refetchOnMount: "always" },
  );
  const checkingStores = canReadMarketplaceOverview && !storeSummary.isPaused && storeSummary.isFetching;
  const summary = canReadMarketplaceOverview && storeSummary.isSuccess && storeSummary.isFetchedAfterMount
    && !storeSummary.isPaused && !storeSummary.isFetching ? storeSummary.data : undefined;
  const storeStatus = checkingStores ? "Checking…" : "Unavailable";
  const averageTrust = summary?.averageTrust;
  const trustColor = averageTrust == null ? colors.muted
    : averageTrust >= 70 ? "#10B981" : averageTrust >= 50 ? "#F59E0B" : "#EF4444";
  const canRetryStoreSummary = canReadMarketplaceOverview && storeSummary.isError
    && !storeSummary.isPaused && !storeSummary.isFetching;

  const openStoreDirectory = (status: "pending" | "active" | "suspended") =>
    router.push({ pathname: "/admin/marketplace-stores", params: { status } });

  const onRefresh = () => {
    setRefreshing(true);
    Promise.all([
      canReadMarketplaceOverview && storeSummary.refetch(),
      canReadMarketplaceOverview && pendingProducts.refetch(),
      canReadMarketplaceOverview && pendingP2p.refetch(),
    ]).finally(() => setRefreshing(false));
  };

  return (
    <ScreenContainer className="px-4 pt-4">
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Header */}
        <View className="flex-row items-center justify-between mb-4">
          <View>
            <Text className="text-2xl font-bold text-foreground">Marketplace</Text>
            <Text className="text-sm text-muted">Admin Overview Panel</Text>
          </View>
          <Pressable
            onPress={() => safeGoBack(router)}
            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }]}
          >
            <Text className="text-primary text-sm font-medium">← Back</Text>
          </Pressable>
        </View>

        {/* Key Metrics Grid */}
        <View className="flex-row gap-3 mb-3">
          <MetricCard
            label="Pending Products"
            value={pendingProductCount}
            icon="📋"
            color="#F59E0B"
            onPress={() => router.push("/admin/moderation")}
          />
          <MetricCard
            label="Pending P2P"
            value={pendingP2pCount}
            icon="🤝"
            color="#2563EB"
            onPress={() => router.push("/admin/p2p-moderation" as any)}
          />
        </View>
        {canRetryPendingProducts && (
          <Pressable
            accessibilityRole="button"
            className="min-h-11 justify-center self-start mb-3"
            onPress={() => void pendingProducts.refetch()}
          >
            <Text className="text-sm font-semibold text-primary">Retry pending products</Text>
          </Pressable>
        )}
        {canRetryPendingP2p && (
          <Pressable
            accessibilityRole="button"
            className="min-h-11 justify-center self-start mb-3"
            onPress={() => void pendingP2p.refetch()}
          >
            <Text className="text-sm font-semibold text-primary">Retry pending offers</Text>
          </Pressable>
        )}
        <View className="flex-row gap-3 mb-3">
          <MetricCard
            label="Pending Stores"
            value={summary ? String(summary.pending) : storeStatus}
            icon="🏪"
            color="#8B5CF6"
            onPress={canReadMarketplaceOverview ? () => openStoreDirectory("pending") : undefined}
          />
          <MetricCard
            label="Trust Alerts"
            value={summary ? String(summary.lowTrust) : storeStatus}
            icon="⚠️"
            color="#EF4444"
          />
        </View>
        <View className="flex-row gap-3 mb-3">
          <MetricCard
            label="Active Stores"
            value={summary ? String(summary.active) : storeStatus}
            icon="✅"
            color="#10B981"
            onPress={canReadMarketplaceOverview ? () => openStoreDirectory("active") : undefined}
          />
          <MetricCard
            label="Avg Trust Score"
            value={summary ? String(averageTrust ?? "—") : storeStatus}
            icon="📊"
            color={trustColor}
          />
        </View>
        <View className="flex-row gap-3 mb-4">
          <MetricCard
            label="Suspended"
            value={summary ? String(summary.suspended) : storeStatus}
            icon="🚫"
            color="#EF4444"
            onPress={canReadMarketplaceOverview ? () => openStoreDirectory("suspended") : undefined}
          />
          <View style={{ flex: 1 }} />
        </View>

        {/* Quick Actions */}
        <Text className="text-lg font-semibold text-foreground mb-3">Quick Actions</Text>
        <View className="gap-2 mb-4">
          <ActionButton
            title="Review Pending Products"
            subtitle="Approve or reject merchant-submitted products"
            icon="📦"
            onPress={() => router.push("/admin/moderation")}
            colors={colors}
          />
          <ActionButton
            title="Review P2P Community Offers"
            subtitle="Inspect photos, declarations and food/consumption information"
            icon="🤝"
            onPress={() => router.push("/admin/p2p-moderation" as any)}
            colors={colors}
          />
          <ActionButton
            title="Review Stores"
            subtitle="See store zones and review status"
            icon="🏬"
            onPress={() => router.push("/admin/marketplace-stores" as any)}
            colors={colors}
          />
          <ActionButton
            title="View Audit Logs"
            subtitle="Full marketplace activity trail with filters"
            icon="📜"
            onPress={() => router.push("/admin/audit-logs" as any)}
            colors={colors}
          />
          <ActionButton
            title="Trust Score Management"
            subtitle="Recalculate scores, override badges"
            icon="🛡️"
            onPress={() => router.push("/admin/trust-management" as any)}
            colors={colors}
          />
          <ActionButton
            title="Verification Queue"
            subtitle="Review delivery partner documents"
            icon="📄"
            onPress={() => router.push("/admin/approvals")}
            colors={colors}
          />
        </View>

        {/* Store Health Summary */}
        <Text className="text-lg font-semibold text-foreground mb-3">Store Health Summary</Text>
        <View className="bg-surface border border-border rounded-2xl p-4 mb-4">
          {summary ? (
            <>
              <HealthBar label="Active" count={summary.active} total={summary.total} color="#10B981" />
              <HealthBar label="Pending" count={summary.pending} total={summary.total} color="#F59E0B" />
              <HealthBar label="Suspended" count={summary.suspended} total={summary.total} color="#EF4444" />
              <HealthBar label="Closed" count={summary.closed} total={summary.total} color={colors.muted} />
              <View className="mt-3 pt-3 border-t border-border flex-row justify-between">
                <Text className="text-sm text-muted">Total Stores</Text>
                <Text className="text-sm font-bold text-foreground">{summary.total}</Text>
              </View>
            </>
          ) : (
            <Text className="text-sm text-muted" accessibilityLiveRegion="polite">{storeStatus}</Text>
          )}
          {canRetryStoreSummary && (
            <Pressable
              accessibilityRole="button"
              className="min-h-11 justify-center self-start mt-1"
              onPress={() => void storeSummary.refetch()}
            >
              <Text className="text-sm font-semibold text-primary">Retry store summary</Text>
            </Pressable>
          )}
        </View>

        {/* Trust Distribution */}
        <Text className="text-lg font-semibold text-foreground mb-3">Trust Score Distribution</Text>
        <View className="bg-surface border border-border rounded-2xl p-4 mb-6">
          {summary ? (
            <TrustDistribution distribution={summary.trustDistribution} total={summary.total} />
          ) : (
            <Text className="text-sm text-muted">{storeStatus}</Text>
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </ScreenContainer>
  );
}

function MetricCard({ label, value, icon, color, onPress }: {
  label: string; value: string; icon: string; color: string; onPress?: () => void;
}) {
  const isStatus = value === "Unavailable" || value === "Checking…";
  const content = (
    <View className="bg-surface border border-border rounded-2xl p-4">
      <View className="flex-row items-center justify-between mb-2">
        <Text style={{ fontSize: 20 }}>{icon}</Text>
        <Text
          accessibilityLiveRegion="polite"
          style={{ color, fontSize: isStatus ? 14 : 24, fontWeight: "800", flexShrink: 1, textAlign: "right" }}
        >
          {value}
        </Text>
      </View>
      <Text className="text-xs text-muted">{label}</Text>
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}>
      {content}
    </Pressable>
  ) : <View style={{ flex: 1 }}>{content}</View>;
}

function ActionButton({ title, subtitle, icon, onPress, colors }: {
  title: string; subtitle: string; icon: string; onPress: () => void; colors: any;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center" }]}
    >
      <Text style={{ fontSize: 20, marginRight: 12 }}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text className="text-sm font-semibold text-foreground">{title}</Text>
        <Text className="text-xs text-muted mt-0.5">{subtitle}</Text>
      </View>
      <Text className="text-muted">→</Text>
    </Pressable>
  );
}

function HealthBar({ label, count, total, color }: { label: string; count: number; total: number; color: string }) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <View className="mb-2">
      <View className="flex-row justify-between mb-1"><Text className="text-xs text-muted">{label}</Text><Text className="text-xs font-medium text-foreground">{count} ({Math.round(pct)}%)</Text></View>
      <View style={{ height: 6, backgroundColor: color + "20", borderRadius: 3 }}><View style={{ height: 6, width: `${pct}%`, backgroundColor: color, borderRadius: 3 }} /></View>
    </View>
  );
}

function TrustDistribution({ distribution, total }: { distribution: StoreSummary["trustDistribution"]; total: number }) {
  const ranges = [
    { key: "excellent", label: "Excellent (80-100)", color: "#10B981" },
    { key: "good", label: "Good (60-79)", color: "#22D3EE" },
    { key: "fair", label: "Fair (40-59)", color: "#F59E0B" },
    { key: "poor", label: "Poor (20-39)", color: "#F97316" },
    { key: "critical", label: "Critical (0-19)", color: "#EF4444" },
  ] as const;

  return (
    <View>
      {ranges.map(({ key, label, color }) => (
        <HealthBar key={key} label={label} count={distribution[key]} total={total} color={color} />
      ))}
    </View>
  );
}
