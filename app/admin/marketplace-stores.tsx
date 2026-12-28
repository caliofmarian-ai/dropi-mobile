import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { useDropiAuth } from "@/lib/auth-context";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";

const STATUS_FILTERS = [
  { status: "pending", label: "Pending" },
  { status: "active", label: "Active" },
  { status: "suspended", label: "Suspended" },
  { status: "closed", label: "Closed" },
] as const;
type StoreStatus = (typeof STATUS_FILTERS)[number]["status"];
const PAGE_SIZE = 20;

export default function MarketplaceStoresScreen() {
  const router = useRouter();
  const { status } = useLocalSearchParams<{ status?: string | string[] }>();
  const initialStatus = STATUS_FILTERS.find((filter) => filter.status === status)?.status ?? "pending";
  const { user, token, loading, isDemo } = useDropiAuth();
  const canReview = user?.dropiRole === "system_administrator" && user.channel === "ADMIN" && token && !isDemo;

  return (
    <ScreenContainer className="px-4 pt-4">
      <View className="mb-4 flex-row items-center gap-4">
        <Pressable accessibilityRole="button" onPress={() => safeGoBack(router)} className="py-2">
          <Text className="font-medium text-primary">← Back</Text>
        </Pressable>
        <Text accessibilityRole="header" className="text-xl font-bold text-foreground">Review Stores</Text>
      </View>
      {loading ? <ActivityIndicator /> : canReview ? (
        <StoreDirectory key={`${user.id}:${initialStatus}`} viewerId={user.id} initialStatus={initialStatus} />
      ) : (
        <Text className="text-muted">Sign in as a system administrator to review stores.</Text>
      )}
    </ScreenContainer>
  );
}

function StoreDirectory({ viewerId, initialStatus }: { viewerId: number; initialStatus: StoreStatus }) {
  const [status, setStatus] = useState<StoreStatus>(initialStatus);
  const [offset, setOffset] = useState(0);
  const review = trpc.store.adminList.useQuery(
    { viewerId, status, limit: PAGE_SIZE, offset },
    { retry: false, staleTime: 0, refetchOnMount: "always" },
  );
  const unavailable = review.isPaused || (!review.isFetching && review.isError);
  const data = review.isSuccess && review.isFetchedAfterMount && !review.isFetching && !review.isPaused
    ? review.data
    : undefined;
  const statusLabel = STATUS_FILTERS.find((filter) => filter.status === status)?.label ?? status;
  const nextOffset = offset + PAGE_SIZE;
  const hasNext = Boolean(data && nextOffset < data.total);
  const refresh = () => void review.refetch();

  return (
    <>
      <View className="mb-4 flex-row flex-wrap gap-2">
        {STATUS_FILTERS.map((filter) => (
          <Pressable
            key={filter.status}
            accessibilityRole="tab"
            accessibilityState={{ selected: status === filter.status }}
            className={status === filter.status ? "rounded-full bg-primary px-4 py-2" : "rounded-full bg-surface px-4 py-2"}
            onPress={() => {
              setStatus(filter.status);
              setOffset(0);
            }}
          >
            <Text className={status === filter.status ? "font-medium text-background" : "font-medium text-foreground"}>
              {filter.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 12, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={review.isRefetching && !unavailable} onRefresh={refresh} />}
      >
        {unavailable && (
          <View className="items-start gap-2">
            <Text accessibilityLiveRegion="polite" className="text-foreground">Store list unavailable</Text>
            <Pressable accessibilityRole="button" onPress={refresh} className="py-2">
              <Text className="font-medium text-primary">Retry</Text>
            </Pressable>
          </View>
        )}
        {!unavailable && !data && (
          <Text accessibilityLiveRegion="polite" className="text-muted">Checking stores…</Text>
        )}
        {data && (
          <>
            <Text accessibilityLiveRegion="polite" className="text-muted">
              {data.stores.length ? `${offset + 1}–${offset + data.stores.length} of ${data.total}` :
                data.total > 0 ? "This page is empty. Go back to the previous page." : `No ${statusLabel.toLowerCase()} stores.`}
            </Text>
            {data.stores.map((store) => (
              <View key={store.id} className="gap-1 rounded-xl border border-border bg-surface p-4">
                <View className="flex-row items-start justify-between gap-3">
                  <Text className="flex-1 font-semibold text-foreground">{store.name}</Text>
                  <Text className="text-sm text-muted">{statusLabel}</Text>
                </View>
                <Text className="text-sm text-muted">{store.zone} · {store.category}</Text>
                <Text className="text-sm text-muted">{store.type === "external" ? "External store" : "DROPi store"}</Text>
                <Text className="text-sm text-muted">Recorded trust score: {store.trustScore}/100</Text>
              </View>
            ))}
          </>
        )}
        <View className="flex-row justify-between gap-4">
          {offset > 0 && (
            <Pressable accessibilityRole="button" className="py-2" onPress={() => setOffset(offset - PAGE_SIZE)}>
              <Text className="font-medium text-primary">Previous page</Text>
            </Pressable>
          )}
          {hasNext && (
            <Pressable accessibilityRole="button" className="ml-auto py-2" onPress={() => setOffset(nextOffset)}>
              <Text className="font-medium text-primary">Next page</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </>
  );
}
