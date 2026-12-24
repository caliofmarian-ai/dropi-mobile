/**
 * Merchant Marketplace Dashboard
 * 
 * The main hub for merchants to manage their store, products, orders, and analytics.
 * Supports two store types: internal (products in DROPi) and external (redirect + Logistic API).
 */
import { useCallback } from "react";
import { Text, View, TouchableOpacity, ScrollView, RefreshControl, ActivityIndicator, Pressable } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { MarketplaceReadError } from "@/components/marketplace-read-error";
import { safeGoBack } from "@/lib/safe-back";
import { ScreenContainer } from "@/components/screen-container";
import { MarketplaceCompletedOrderTotals } from "@/components/marketplace-completed-order-totals";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";

function StatCard({ title, value, subtitle, color }: { title: string; value: string; subtitle?: string; color: string }) {
  return (
    <View className="bg-surface border border-border rounded-xl p-4 flex-1 min-w-[140px]">
      <Text className="text-xs text-muted mb-1">{title}</Text>
      <Text style={{ color, fontSize: 24, fontWeight: "700" }}>{value}</Text>
      {subtitle && <Text className="text-xs text-muted mt-1">{subtitle}</Text>}
    </View>
  );
}

function BadgeChip({ label, color }: { label: string; color: string }) {
  return (
    <View style={{ backgroundColor: color + "15", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, marginRight: 6 }}>
      <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

export default function MerchantDashboardScreen() {
  const router = useRouter();
  const { user, loading } = useDropiAuth();
  const viewerId = user?.id;
  const isMerchant = user?.isAuthenticated && user.channel === "C1" && user.dropiRole === "merchant";
  const canReadStore = !loading && isMerchant === true && viewerId != null;
  const storeQuery = trpc.store.getMyStore.useQuery(
    viewerId == null ? undefined : { viewerId },
    { enabled: canReadStore, staleTime: 0, refetchOnMount: "always", retry: false },
  );
  const { refetch: refetchStore } = storeQuery;
  const refreshStore = useCallback(() => {
    void refetchStore({ cancelRefetch: false });
  }, [refetchStore]);
  useFocusEffect(useCallback(() => {
    if (canReadStore) refreshStore();
  }, [canReadStore, refreshStore, viewerId]));
  useRefreshOnForeground(canReadStore, refreshStore);
  const checkingStore = canReadStore && !storeQuery.isPaused && (storeQuery.isFetching || !storeQuery.isFetchedAfterMount);
  const store = storeQuery.data;
  const canReadCatalogue = canReadStore && !checkingStore && storeQuery.isSuccess && !storeQuery.isPaused && store != null;
  const productsQuery = trpc.product.myProducts.useQuery(
    { viewerId, limit: 5 },
    { enabled: canReadCatalogue, staleTime: 0, retry: false },
  );
  const portfolioQuery = trpc.store.portfolioSummary.useQuery(
    { viewerId: viewerId ?? 0 },
    { enabled: canReadCatalogue, staleTime: 0, retry: false },
  );

  const checkingProducts = canReadCatalogue && !productsQuery.isPaused && (productsQuery.isPending || productsQuery.isFetching);
  const checkingPortfolio = canReadCatalogue && !portfolioQuery.isPaused && (portfolioQuery.isPending || portfolioQuery.isFetching);
  const products = canReadCatalogue && !checkingProducts && productsQuery.isSuccess && !productsQuery.isPaused ? productsQuery.data : undefined;
  const portfolio = canReadCatalogue && !checkingPortfolio && portfolioQuery.isSuccess && !portfolioQuery.isPaused ? portfolioQuery.data : undefined;

  const backToOrders = (
    <TouchableOpacity
      accessibilityRole="button"
      className="min-h-11 self-start justify-center"
      onPress={() => safeGoBack(router)}
    >
      <Text className="font-semibold text-primary">Back to order queue</Text>
    </TouchableOpacity>
  );

  if (loading || checkingStore) {
    return (
      <ScreenContainer className="gap-3 px-6 pt-6">
        {backToOrders}
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" />
          <Text className="text-muted mt-4" accessibilityLiveRegion="polite">Checking store…</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (!canReadStore || storeQuery.isError || storeQuery.isPaused) {
    return (
      <ScreenContainer className="gap-3 px-6 pt-6">
        {backToOrders}
        {canReadStore ? (
          <MarketplaceReadError
            message="Your store could not be loaded."
            retryLabel="Retry store"
            retrying={storeQuery.isFetching}
            onRetry={refreshStore}
          />
        ) : <Text className="text-muted">Sign in as a C1 merchant to manage your store.</Text>}
      </ScreenContainer>
    );
  }

  if (storeQuery.isSuccess && store === null) {
    return (
      <ScreenContainer className="px-6 pt-6">
        {backToOrders}
        <View className="flex-1 items-center justify-center">
          <Text className="text-2xl font-bold text-foreground text-center mb-2">Set Up Your Store</Text>
          <Text className="text-base text-muted text-center mb-8">
            Create your store to start selling on DROPi marketplace or connect your external shop.
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            className="bg-primary px-8 py-4 rounded-2xl"
            activeOpacity={0.8}
            onPress={() => router.push("/merchant/store-setup")}
          >
            <Text className="text-background font-semibold text-base">Create Store</Text>
          </TouchableOpacity>
        </View>
      </ScreenContainer>
    );
  }

  const statusBadges = {
    active: { label: "Active", color: "#10B981" },
    pending: { label: "Pending Approval", color: "#F59E0B" },
    suspended: { label: "Suspended", color: "#EF4444" },
    closed: { label: "Closed", color: "#6B7280" },
  };
  const statusBadge = store?.status ? statusBadges[store.status] : { label: "Unavailable", color: "#6B7280" };
  const trustScore = store?.trustScore;
  const trustColor = trustScore != null && trustScore >= 80 ? "#10B981" : trustScore != null && trustScore >= 50 ? "#F59E0B" : "#6B7280";

  return (
    <ScreenContainer className="px-4 pt-4">
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={storeQuery.isFetching} onRefresh={refreshStore} />}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {backToOrders}
        {/* Store Header */}
        <View className="flex-row items-center mb-4">
          <View className="flex-1">
            <Text className="text-2xl font-bold text-foreground">{store?.name}</Text>
            <View className="flex-row items-center mt-1">
              <BadgeChip {...statusBadge} />
              <BadgeChip label={store?.type === "internal" ? "Internal Store" : "External Store"} color="#6366F1" />
            </View>
            <Text className="text-xs text-muted mt-2">📍 {portfolio?.store.zone || store?.zone} • {portfolio?.store.category || store?.category}</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Store Setup"
            className="min-h-11 justify-center rounded-xl border border-border px-3"
            onPress={() => router.push("/merchant/store-setup")}
          >
            <Text className="font-semibold text-primary">Store Setup</Text>
          </TouchableOpacity>
        </View>

        {/* Trust Score — tappable */}
        <Pressable
          onPress={() => router.push("/merchant/trust")}
          style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
        >
          <View className="bg-surface border border-border rounded-2xl p-4 mb-4">
            <View className="flex-row items-center justify-between">
              <View>
                <Text className="text-sm text-muted">Trust Score</Text>
                <Text style={{ color: trustColor, fontSize: 32, fontWeight: "800" }}>{trustScore ?? "—"}</Text>
              </View>
              <View className="items-end">
                <Text className="text-sm text-muted">Total Reviews</Text>
                <Text className="text-lg font-bold text-foreground">{store?.totalReviews ?? "—"}</Text>
              </View>
              <View className="items-end">
                <Text className="text-sm text-muted">Total Orders</Text>
                <Text className="text-lg font-bold text-foreground">{portfolio?.orders.total ?? "—"}</Text>
              </View>
            </View>
            <Text className="text-primary text-xs text-center mt-2">Tap to view details →</Text>
          </View>
        </Pressable>

        {checkingPortfolio ? (
          <Text className="text-muted mb-3" accessibilityLiveRegion="polite">Checking store statistics…</Text>
        ) : portfolioQuery.isError || portfolioQuery.isPaused ? (
          <View className="mb-3">
            <MarketplaceReadError
              message="Store statistics could not be loaded."
              retryLabel="Retry statistics"
              retrying={portfolioQuery.isFetching}
              onRetry={() => void portfolioQuery.refetch({ cancelRefetch: false })}
            />
          </View>
        ) : null}
        {/* Quick Stats */}
        <View className="flex-row gap-3 mb-3">
          <StatCard title="Active Products" value={String(portfolio?.products.live ?? "—")} color="#10B981" />
          <StatCard title="Pending Review" value={String(portfolio?.products.pendingReview ?? "—")} color="#F59E0B" />
          <StatCard title="Drafts" value={String(portfolio?.products.drafts ?? "—")} color="#6B7280" />
        </View>
        <View className="flex-row gap-3 mb-4">
          <StatCard title="New Orders" value={String(portfolio?.orders.new ?? "—")} color="#0066FF" />
          <StatCard title="Ready" value={String(portfolio?.orders.ready ?? "—")} color="#10B981" />
          <StatCard title="Needs Attention" value={String(portfolio?.listingQuality.needsAttention ?? "—")} color="#EF4444" />
        </View>
        <MarketplaceCompletedOrderTotals
          totals={portfolio?.completedOrderTotals}
          loading={checkingPortfolio}
        />
        <View className="bg-surface border border-border rounded-xl p-4 mb-4">
          <Text className="text-xs text-muted mt-1">Listing approval: {checkingPortfolio ? "Checking…" : !portfolio ? "Unavailable" : portfolio.listingQuality.approvalRate == null ? "Not enough reviewed listings" : `${portfolio.listingQuality.approvalRate}%`}</Text>
        </View>

        {/* Quick Actions */}
        <Text className="text-lg font-semibold text-foreground mb-3">Quick Actions</Text>
        <View className="gap-2 mb-6">
          <TouchableOpacity
            className="bg-primary rounded-xl p-4 flex-row items-center"
            activeOpacity={0.8}
            onPress={() => router.push("/merchant/product-new")}
          >
            <Text style={{ fontSize: 20, marginRight: 12 }}>➕</Text>
            <View className="flex-1">
              <Text className="text-background font-semibold">Add New Product</Text>
              <Text className="text-background/70 text-xs">List a new item in the marketplace</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            className="bg-surface border border-border rounded-xl p-4 flex-row items-center"
            activeOpacity={0.7}
            onPress={() => router.push("/merchant/products")}
          >
            <Text style={{ fontSize: 20, marginRight: 12 }}>📦</Text>
            <View className="flex-1">
              <Text className="text-foreground font-semibold">Manage Products</Text>
              <Text className="text-muted text-xs">{products ? `${products.total} products in catalog` : "Open product catalogue"}</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            className="bg-surface border border-border rounded-xl p-4 flex-row items-center"
            activeOpacity={0.7}
            onPress={() => router.push("/merchant/reviews")}
          >
            <Text style={{ fontSize: 20, marginRight: 12 }}>⭐</Text>
            <View className="flex-1">
              <Text className="text-foreground font-semibold">Customer Reviews</Text>
              <Text className="text-muted text-xs">See what customers say</Text>
            </View>
          </TouchableOpacity>

          {store?.type === "external" && (
            <>
              <TouchableOpacity
                className="bg-surface border border-border rounded-xl p-4 flex-row items-center"
                activeOpacity={0.7}
                onPress={() => router.push("/merchant/orders" as any)}
              >
                <Text style={{ fontSize: 20, marginRight: 12 }}>📊</Text>
                <View className="flex-1">
                  <Text className="text-foreground font-semibold">B2B Orders</Text>
                  <Text className="text-muted text-xs">Track deliveries in real-time</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                className="bg-surface border border-border rounded-xl p-4 flex-row items-center"
                activeOpacity={0.7}
                onPress={() => router.push("/merchant/partner-card" as any)}
              >
                <Text style={{ fontSize: 20, marginRight: 12 }}>🏢</Text>
                <View className="flex-1">
                  <Text className="text-foreground font-semibold">Partner Card</Text>
                  <Text className="text-muted text-xs">Your B2B profile, health score & redirect URL</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                className="bg-surface border border-border rounded-xl p-4 flex-row items-center"
                activeOpacity={0.7}
                onPress={() => router.push("/merchant/api-integration")}
              >
                <Text style={{ fontSize: 20, marginRight: 12 }}>🔗</Text>
                <View className="flex-1">
                  <Text className="text-foreground font-semibold">API Integration</Text>
                  <Text className="text-muted text-xs">Manage your Logistic API key & webhooks</Text>
                </View>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Recent Products */}
        {checkingProducts ? (
          <Text className="text-muted mb-3" accessibilityLiveRegion="polite">Checking recent products…</Text>
        ) : productsQuery.isError || productsQuery.isPaused ? (
          <MarketplaceReadError
            message="Recent products could not be loaded."
            retryLabel="Retry recent products"
            retrying={productsQuery.isFetching}
            onRetry={() => void productsQuery.refetch({ cancelRefetch: false })}
          />
        ) : null}
        {products && products.products.length > 0 && (
          <View>
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-lg font-semibold text-foreground">Recent Products</Text>
              <TouchableOpacity onPress={() => router.push("/merchant/products")}>
                <Text className="text-primary text-sm font-medium">See All</Text>
              </TouchableOpacity>
            </View>
            {products.products.slice(0, 3).map((product) => (
              <TouchableOpacity
                key={product.id}
                className="bg-surface border border-border rounded-xl p-3 mb-2 flex-row items-center"
                activeOpacity={0.7}
                onPress={() => router.push(`/merchant/product/${product.id}`)}
              >
                <View className="flex-1">
                  <Text className="text-sm font-medium text-foreground" numberOfLines={1}>{product.name}</Text>
                  <Text className="text-xs text-muted mt-0.5">{product.category} • {product.currency} {product.price}</Text>
                </View>
                <BadgeChip
                  label={product.status === "approved" ? "Live" : product.status === "pending_review" ? "In Review" : product.status}
                  color={product.status === "approved" ? "#10B981" : product.status === "pending_review" ? "#F59E0B" : "#6B7280"}
                />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Store Pending Notice */}
        {store?.status === "pending" && (
          <View className="bg-warning/10 border border-warning/30 rounded-xl p-4 mt-4">
            <Text className="text-sm font-semibold" style={{ color: "#F59E0B" }}>Store Pending Approval</Text>
            <Text className="text-xs text-muted mt-1">
              Your store is being reviewed by the DROPi team. You can start adding products as drafts while you wait.
            </Text>
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}
