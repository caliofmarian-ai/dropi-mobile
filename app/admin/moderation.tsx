import { useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { MarketplaceProductPhoto } from "@/components/marketplace-product-photo";
import { managedProductPhotoSource } from "@/lib/marketplace-product-photo-source";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useDropiAuth } from "@/lib/auth-context";
import { safeGoBack } from "@/lib/safe-back";
import { getApiBaseUrl } from "@/constants/oauth";
import { trpc } from "@/lib/trpc";

const REVIEW_TABS = [
  { status: "pending_review", label: "Pending" },
  { status: "approved", label: "Approved" },
  { status: "rejected", label: "Rejected" },
] as const;
type ReviewStatus = (typeof REVIEW_TABS)[number]["status"];
const PAGE_SIZE = 30;

export default function AdminModerationPanel() {
  const router = useRouter();
  const { user, token, loading, isDemo } = useDropiAuth();
  if (loading) {
    return <ScreenContainer className="p-6"><ActivityIndicator size="large" /></ScreenContainer>;
  }

  if (user?.dropiRole !== "system_administrator" || user.channel !== "ADMIN" || !token || isDemo) {
    return (
      <ScreenContainer className="p-6">
        <View className="flex-1 items-center justify-center">
          <Text className="text-xl font-bold text-error">Access Denied</Text>
          <Text className="text-muted mt-2 text-center">
            Product moderation requires a system administrator account.
          </Text>
          <Pressable
            onPress={() => safeGoBack(router)}
            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1, marginTop: 24 }]}
          >
            <View className="bg-primary px-6 py-3 rounded-xl">
              <Text className="text-background font-semibold">Go Back</Text>
            </View>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  return <ProductModerationQueue key={user.id} viewerId={user.id} token={token} />;
}

function ProductModerationQueue({ viewerId, token }: { viewerId: number; token: string }) {
  const router = useRouter();
  const colors = useColors();
  const [filter, setFilter] = useState<ReviewStatus>("pending_review");
  const [page, setPage] = useState(0);
  const [rejection, setRejection] = useState<{ productId: number; revision: number; note: string } | null>(null);
  const decisionInFlight = useRef(false);
  const utils = trpc.useUtils();
  const queue = trpc.product.pendingReview.useQuery({
    viewerId, status: filter, limit: PAGE_SIZE, offset: page * PAGE_SIZE,
  });
  const decision = trpc.product.moderate.useMutation({ networkMode: "always", retry: false });
  const unavailable = queue.isError || queue.isPaused;
  const data = queue.isSuccess && !unavailable && !queue.isFetching ? queue.data : undefined;
  const actionsPaused = queue.isFetching || decision.isPending;
  const filterLabel = REVIEW_TABS.find((tab) => tab.status === filter)?.label;

  function openPage(index: number) {
    setPage(index);
    setRejection(null);
  }

  async function submitDecision(productId: number, revision: number, action: "approve" | "reject") {
    if (decisionInFlight.current || actionsPaused) return;
    if (!data?.products.some((product) =>
      product.id === productId && product.status === "pending_review" && product.moderationRevision === revision,
    )) return;
    const note = action === "reject" ? rejection?.note.trim() : "Approved by admin";
    if (!note) {
      Alert.alert("Rejection reason required", "Enter a reason before rejecting this product.");
      return;
    }

    decisionInFlight.current = true;
    try {
      await decision.mutateAsync({ viewerId, productId, action, note, expectedStatus: "pending_review", expectedRevision: revision });
      setRejection(null);
    } catch (error) {
      setRejection(null);
      Alert.alert("Could not save decision", error instanceof Error ? error.message : "Refresh the queue and try again.");
    } finally {
      await utils.product.pendingReview.invalidate();
      decisionInFlight.current = false;
    }
  }

  return (
    <ScreenContainer className="p-0">
      <ScrollView
        refreshControl={<RefreshControl refreshing={queue.isRefetching && !unavailable} onRefresh={() => void queue.refetch()} />}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/* Header */}
        <View className="px-6 pt-6 pb-4">
          <View className="flex-row items-center justify-between">
            <Pressable onPress={() => safeGoBack(router)} style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}>
              <Text className="text-primary text-base">← Back</Text>
            </Pressable>
            <Text className="text-xl font-bold text-foreground">Product Moderation</Text>
            <View style={{ width: 50 }} />
          </View>
        </View>

        <View className="px-6 flex-row gap-2 mb-4">
          {REVIEW_TABS.map(({ status, label }) => (
            <Pressable
              key={status}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === status }}
              onPress={() => {
                if (filter !== status) {
                  setFilter(status);
                  openPage(0);
                }
              }}
            >
              <View className={`px-4 py-2 rounded-full ${filter === status ? "bg-primary" : "bg-surface"}`}>
                <Text className={`text-sm font-medium ${filter === status ? "text-background" : "text-muted"}`}>{label}</Text>
              </View>
            </Pressable>
          ))}
        </View>

        {unavailable ? (
          <View className="px-6 py-12 items-center gap-3">
            <Text className="text-foreground font-semibold" accessibilityLiveRegion="polite">Product list unavailable</Text>
            <Pressable accessibilityRole="button" onPress={() => void queue.refetch()} className="px-4 py-2 rounded-xl bg-primary">
              <Text className="text-background font-semibold">Retry</Text>
            </Pressable>
          </View>
        ) : !data ? (
          <View className="py-12 items-center">
            <ActivityIndicator size="large" color={colors.primary} />
            <Text className="text-muted mt-2">Loading products…</Text>
          </View>
        ) : (
          <View className="px-6 gap-4">
            <Text className="text-muted" accessibilityLiveRegion="polite">{filterLabel} · {data.total}</Text>
            {data.products.length === 0 && (
              <Text className="text-foreground text-center py-8">
                {data.total === 0 ? "No products in this status." : "This page has no products. Return to the previous page."}
              </Text>
            )}
            {data.products.map((product) => {
              const dimensions = product.dimensions as { l: number; w: number; h: number } | null;
              const photoSource = managedProductPhotoSource(product.images, getApiBaseUrl(), token);
              return (
              <View key={product.id} className="bg-surface rounded-2xl border border-border overflow-hidden">
                {/* Product Header */}
                <View className="p-4 border-b border-border">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 mr-3">
                      <Text className="text-base font-semibold text-foreground" numberOfLines={2}>
                        {product.name}
                      </Text>
                      <Text className="text-sm text-muted mt-1">
                        {product.category} • {product.zone}
                      </Text>
                    </View>
                    <View className="bg-primary/10 px-3 py-1 rounded-full">
                      <Text className="text-primary font-bold text-sm">
                        {parseFloat(product.price).toFixed(2)} {product.currency}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Product Details */}
                <View className="p-4 gap-2">
                  {product.description && (
                    <Text className="text-sm text-muted" numberOfLines={3}>
                      {product.description}
                    </Text>
                  )}

                  <View className="flex-row flex-wrap gap-2 mt-1">
                    <View className="bg-background px-2 py-1 rounded">
                      <Text className="text-xs text-muted">
                        Weight: {parseFloat(product.weight).toFixed(0)}g
                      </Text>
                    </View>
                    {dimensions && (
                      <View className="bg-background px-2 py-1 rounded">
                        <Text className="text-xs text-muted">
                          {dimensions.l}×{dimensions.w}×{dimensions.h}cm
                        </Text>
                      </View>
                    )}
                    {Array.isArray(product.deliveryModes) && (
                      <View className="bg-background px-2 py-1 rounded">
                        <Text className="text-xs text-muted">
                          🚚 {product.deliveryModes.join(", ")}
                        </Text>
                      </View>
                    )}
                    {product.isFragile && (
                      <View className="bg-warning/10 px-2 py-1 rounded">
                        <Text className="text-xs text-warning">⚠️ Fragile</Text>
                      </View>
                    )}
                  </View>

                  {product.moderationNote && (
                    <View className="bg-warning/5 border border-warning/20 rounded-lg p-3 mt-2">
                      <Text className="text-xs font-medium text-warning mb-1">Moderation note</Text>
                      <Text className="text-xs text-muted">{product.moderationNote}</Text>
                    </View>
                  )}

                  {photoSource && <MarketplaceProductPhoto key={photoSource.uri} source={photoSource} label="Primary product photo for review" />}
                  {/* Images count */}
                  <Text className="text-xs text-muted mt-1">
                    📷 {Array.isArray(product.images) ? product.images.length : 0} image(s) • Stock: {product.stock ?? "∞"}
                  </Text>
                </View>

                {/* Action Buttons (only for pending) */}
                {product.status === "pending_review" && (
                  <View className="p-4 border-t border-border">
                    {rejection?.productId === product.id && rejection.revision === product.moderationRevision ? (
                      <View className="gap-3">
                        <TextInput
                          value={rejection.note}
                          onChangeText={(note) => setRejection({ productId: product.id, revision: product.moderationRevision, note })}
                          placeholder="Rejection reason (required)..."
                          placeholderTextColor={colors.muted}
                          multiline
                          numberOfLines={3}
                          className="bg-background border border-border rounded-xl p-3 text-foreground text-sm"
                          style={{ minHeight: 70, color: colors.foreground }}
                        />
                        <View className="flex-row gap-2">
                          <Pressable
                            onPress={() => { setRejection(null); }}
                            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1, flex: 1 }]}
                          >
                            <View className="bg-surface border border-border py-3 rounded-xl items-center">
                              <Text className="text-muted font-medium">Cancel</Text>
                            </View>
                          </Pressable>
                          <Pressable
                            onPress={() => void submitDecision(product.id, rejection.revision, "reject")}
                            disabled={actionsPaused}
                            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1, flex: 1 }]}
                          >
                            <View className="bg-error py-3 rounded-xl items-center">
                              {decision.isPending && decision.variables?.productId === product.id ? (
                                <ActivityIndicator size="small" color="#fff" />
                              ) : (
                                <Text className="text-background font-semibold">Confirm Reject</Text>
                              )}
                            </View>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <View className="flex-row gap-3">
                        <Pressable
                          onPress={() => setRejection({ productId: product.id, revision: product.moderationRevision, note: "" })}
                          disabled={actionsPaused}
                          style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1, flex: 1 }]}
                        >
                          <View className="bg-error/10 border border-error/30 py-3 rounded-xl items-center">
                            <Text className="text-error font-semibold">Reject</Text>
                          </View>
                        </Pressable>
                        <Pressable
                          onPress={() => void submitDecision(product.id, product.moderationRevision, "approve")}
                          disabled={actionsPaused}
                          style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1, flex: 1 }]}
                        >
                          <View className="bg-success py-3 rounded-xl items-center">
                            {decision.isPending && decision.variables?.productId === product.id ? (
                              <ActivityIndicator size="small" color="#fff" />
                            ) : (
                              <Text className="text-background font-semibold">Approve</Text>
                            )}
                          </View>
                        </Pressable>
                      </View>
                    )}
                  </View>
                )}
              </View>
              );
            })}
            {(page > 0 || data.total > PAGE_SIZE) && (
              <View className="flex-row justify-between items-center py-3">
                <Pressable accessibilityRole="button" disabled={page === 0 || actionsPaused}
                  onPress={() => openPage(page - 1)} className="px-3 py-2">
                  <Text className={page === 0 ? "text-muted" : "text-primary"}>Previous</Text>
                </Pressable>
                <Text className="text-muted">Page {page + 1}</Text>
                <Pressable accessibilityRole="button" disabled={(page + 1) * PAGE_SIZE >= data.total || actionsPaused}
                  onPress={() => openPage(page + 1)} className="px-3 py-2">
                  <Text className={(page + 1) * PAGE_SIZE >= data.total ? "text-muted" : "text-primary"}>Next</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}
