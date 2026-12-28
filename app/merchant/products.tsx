/**
 * Merchant Products List Screen
 * 
 * Shows all products for the merchant's store with filtering by status.
 * Uses product.myProducts query which returns products with fields from the products table.
 */
import { useState, useCallback, useEffect } from "react";
import { Text, TextInput, View, TouchableOpacity, FlatList, RefreshControl, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { ScreenContainer } from "@/components/screen-container";
import { trpc } from "@/lib/trpc";
import { safeGoBack } from "@/lib/safe-back";
import { useDropiAuth } from "@/lib/auth-context";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { getMarketplaceDroneParcelFit } from "@/shared/marketplace-policy";

const STATUS_COLORS: Record<string, string> = {
  approved: "#10B981",
  pending_review: "#F59E0B",
  draft: "#6B7280",
  rejected: "#EF4444",
  suspended: "#DC2626",
};

const STATUS_LABELS: Record<string, string> = {
  approved: "Live",
  pending_review: "In Review",
  draft: "Draft",
  rejected: "Rejected",
  suspended: "Suspended",
};

const PAGE_SIZE = 50;

type FilterStatus = "all" | "draft" | "pending_review" | "approved" | "rejected" | "suspended";

const FILTERS: { key: FilterStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "approved", label: "Live" },
  { key: "pending_review", label: "In Review" },
  { key: "draft", label: "Drafts" },
  { key: "rejected", label: "Rejected" },
  { key: "suspended", label: "Suspended" },
];

export default function MerchantProductsScreen() {
  const router = useRouter();
  const { user, loading } = useDropiAuth();
  const viewerId = user?.id;
  const canRead = !loading && viewerId !== undefined;
  const isFocused = useIsFocused();
  const [filter, setFilter] = useState<FilterStatus>("all");
  const [page, setPage] = useState<{ viewerId: number; offset: number } | null>(null);
  const offset = page && page.viewerId === viewerId ? page.offset : 0;
  const [search, setSearch] = useState<{ viewerId: number; draft: string; applied: string } | null>(null);
  const ownSearch = search?.viewerId === viewerId ? search : null;
  const draftSearch = ownSearch?.draft ?? "";
  const appliedSearch = ownSearch?.applied ?? "";
  useEffect(() => {
    setPage(null);
    setSearch(null);
  }, [viewerId]);

  const productsQuery = trpc.product.myProducts.useQuery(
    { viewerId, status: filter === "all" ? undefined : filter, search: appliedSearch || undefined, limit: PAGE_SIZE, offset },
    { enabled: canRead && isFocused, trpc: { abortOnUnmount: true } },
  );
  const { data, isFetching, isPaused, isError, isSuccess, refetch } = productsQuery;
  const refresh = useCallback(() => { void refetch({ cancelRefetch: false }); }, [refetch]);
  useRefreshOnForeground(canRead && isFocused, refresh);
  const unavailable = isError || isPaused;
  const catalogue = canRead && isFocused && isSuccess && !unavailable ? data : undefined;
  const nextOffset = offset + PAGE_SIZE;
  const hasNext = Boolean(catalogue && !isFetching && nextOffset < catalogue.total);

  function selectFilter(value: FilterStatus) {
    setFilter(value);
    setPage(null);
  }

  function editSearch(draft: string) {
    if (viewerId === undefined) return;
    setSearch({ viewerId, draft, applied: appliedSearch });
  }

  function applySearch() {
    const term = draftSearch.trim();
    if (viewerId === undefined || term === appliedSearch) return;
    setSearch({ viewerId, draft: term, applied: term });
    setPage(null);
  }

  function clearSearch() {
    setSearch(null);
    setPage(null);
  }

  return (
    <ScreenContainer className="px-4 pt-4">
      {/* Header */}
      <View className="flex-row items-center justify-between mb-4">
        <View className="flex-row items-center">
          <TouchableOpacity onPress={() => safeGoBack(router)} style={{ marginRight: 12 }}>
            <Text style={{ fontSize: 24 }}>←</Text>
          </TouchableOpacity>
          <View>
            <Text className="text-2xl font-bold text-foreground">Products</Text>
            {catalogue && <Text className="text-xs text-muted">{catalogue.total} total</Text>}
          </View>
        </View>
        {canRead && (
          <TouchableOpacity
            className="bg-primary rounded-xl px-4 py-2.5"
            activeOpacity={0.8}
            onPress={() => router.push("/merchant/product-new")}
          >
            <Text className="text-background font-semibold text-sm">+ New</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Filters */}
      {canRead && (
        <View className="flex-row flex-wrap mb-4 gap-2">
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f.key}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === f.key }}
              className={`min-h-11 justify-center px-3 py-1.5 rounded-full ${filter === f.key ? "bg-primary" : "bg-surface border border-border"}`}
              activeOpacity={0.7}
              onPress={() => selectFilter(f.key)}
            >
              <Text className={`text-xs font-medium ${filter === f.key ? "text-background" : "text-muted"}`}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {canRead && (
        <View className="mb-3">
          <View className="flex-row items-center gap-2">
            <TextInput
              className="flex-1 min-h-11 rounded-xl border border-border bg-surface px-3 text-foreground"
              accessibilityLabel="Search products by name"
              placeholder="Search products by name"
              value={draftSearch}
              maxLength={300}
              onChangeText={editSearch}
              onSubmitEditing={applySearch}
              returnKeyType="search"
            />
            <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center px-2"
              accessibilityState={{ disabled: draftSearch.trim() === appliedSearch }}
              disabled={draftSearch.trim() === appliedSearch} onPress={applySearch}>
              <Text className={draftSearch.trim() === appliedSearch ? "text-muted" : "font-semibold text-primary"}>Search</Text>
            </TouchableOpacity>
            {(draftSearch.length > 0 || appliedSearch.length > 0) && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear product search"
                className="min-h-11 justify-center px-2" onPress={clearSearch}>
                <Text className="font-semibold text-primary">Clear</Text>
              </TouchableOpacity>
            )}
          </View>
          {appliedSearch !== "" && (
            <Text accessibilityLiveRegion="polite" className="mt-1 text-sm text-muted" numberOfLines={1}>
              Results for {appliedSearch}
            </Text>
          )}
        </View>
      )}

      {canRead && isFocused && viewerId !== undefined && (offset > 0 || hasNext) && (
        <View className="mb-2 flex-row flex-wrap items-center gap-x-3">
          {offset > 0 && (
            <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
              onPress={() => setPage({ viewerId, offset: offset - PAGE_SIZE })}>
              <Text className="font-semibold text-primary">Previous products</Text>
            </TouchableOpacity>
          )}
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
            Product page {offset / PAGE_SIZE + 1}
          </Text>
          {hasNext && (
            <TouchableOpacity accessibilityRole="button" className="min-h-11 justify-center"
              onPress={() => setPage({ viewerId, offset: nextOffset })}>
              <Text className="font-semibold text-primary">Next products</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Product List */}
      {isFocused && (loading || (canRead && isFetching && !catalogue)) && (
        <View className="items-center py-12">
          <ActivityIndicator size="large" accessibilityLabel="Loading products" />
        </View>
      )}
      {!loading && !canRead && <Text className="text-muted text-center py-12">Sign in to view your products.</Text>}
      {canRead && isFocused && unavailable && !isFetching && (
        <View className="items-center py-12">
          <Text className="text-foreground font-semibold">Products unavailable</Text>
          <TouchableOpacity className="mt-4 px-5 py-2.5" accessibilityRole="button" onPress={refresh}>
            <Text className="text-primary font-semibold">Retry</Text>
          </TouchableOpacity>
        </View>
      )}
      {catalogue && (
        <FlatList
          key={`${viewerId}:${filter}:${appliedSearch}:${offset}`}
          data={catalogue.products}
          keyExtractor={(item) => item.id.toString()}
          refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refresh} />}
          contentContainerStyle={{ paddingBottom: 100 }}
          renderItem={({ item }) => {
            const statusColor = STATUS_COLORS[item.status] || "#6B7280";
            const modes = Array.isArray(item.deliveryModes) ? item.deliveryModes : [];
            const fitsDroneParcelLimits = modes.includes("drone")
              && getMarketplaceDroneParcelFit(Number(item.weight), item.dimensions) === "within_limits";

            return (
              <TouchableOpacity
                className="bg-surface border border-border rounded-xl p-4 mb-3"
                activeOpacity={0.7}
                onPress={() => router.push(`/merchant/product/${item.id}` as any)}
              >
                <View className="flex-row items-start justify-between">
                  <View className="flex-1 mr-3">
                    <Text className="text-base font-semibold text-foreground" numberOfLines={2}>{item.name}</Text>
                    <Text className="text-xs text-muted mt-1">{item.category}</Text>
                  </View>
                  <View className="items-end">
                    <Text className="text-base font-bold text-foreground">{item.currency} {item.price}</Text>
                    <View className="flex-row items-center mt-1">
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: statusColor, marginRight: 4 }} />
                      <Text style={{ color: statusColor, fontSize: 11, fontWeight: "600" }}>
                        {STATUS_LABELS[item.status] || item.status}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Delivery modes & info */}
                <View className="flex-row items-center mt-2 gap-2">
                  {modes.includes("terrestrial") && (
                    <View className="flex-row items-center bg-blue-500/10 px-2 py-0.5 rounded">
                      <Text style={{ fontSize: 10 }}>🚗</Text>
                      <Text className="text-xs text-muted ml-1">Ground</Text>
                    </View>
                  )}
                  {fitsDroneParcelLimits && (
                    <View className="flex-row items-center bg-purple-500/10 px-2 py-0.5 rounded">
                      <Text style={{ fontSize: 10 }}>🚁</Text>
                      <Text className="text-xs text-muted ml-1">Drone parcel fit</Text>
                    </View>
                  )}
                  {item.stock !== null && (
                    <Text className="text-xs text-muted">Stock: {item.stock}</Text>
                  )}
                </View>

                {(item.status === "rejected" || item.status === "suspended") && item.moderationNote && (
                  <View className="mt-2 bg-error/10 rounded-lg px-3 py-1.5">
                    <Text className="text-xs" style={{ color: "#EF4444" }}>
                      Reason: {item.moderationNote}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View className="items-center py-12">
              <Text style={{ fontSize: 40, marginBottom: 12 }}>📦</Text>
              <Text className="text-base text-muted">
                {offset > 0 ? "No products on this page"
                  : appliedSearch ? "No products match this search"
                  : filter === "suspended" ? "No suspended products"
                  : filter === "all" ? "No products yet" : "No products match this filter"}
              </Text>
              {offset === 0 && filter === "all" && !appliedSearch && (
                <TouchableOpacity
                  className="mt-4 bg-primary px-5 py-2.5 rounded-xl"
                  onPress={() => router.push("/merchant/product-new")}
                >
                  <Text className="text-background font-semibold">Add Your First Product</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}
    </ScreenContainer>
  );
}
