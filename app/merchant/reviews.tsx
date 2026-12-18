import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { useDropiAuth } from "@/lib/auth-context";
import { safeGoBack } from "@/lib/safe-back";
import { trpc } from "@/lib/trpc";

const STARS = [5, 4, 3, 2, 1];
const PAGE_SIZE = 20;

function StarRating({ rating }: { rating: number }) {
  return (
    <View className="flex-row" accessibilityLabel={`${rating} out of 5 stars`}>
      {[...STARS].reverse().map((star) => (
        <Text key={star} style={{ fontSize: 14, color: star <= rating ? "#F59E0B" : "#E5E7EB" }}>★</Text>
      ))}
    </View>
  );
}

export default function MerchantReviewsScreen() {
  const router = useRouter();
  const { user, token, loading, isDemo } = useDropiAuth();

  return (
    <ScreenContainer className="px-4 pt-4">
      <View className="mb-4 flex-row items-center gap-3">
        <Pressable accessibilityRole="button" onPress={() => safeGoBack(router)} className="py-2">
          <Text className="text-primary">← Back</Text>
        </Pressable>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">Reviews</Text>
      </View>
      {loading ? <ActivityIndicator /> : user && token && !isDemo ? (
        <MerchantReviews key={user.id} viewerId={user.id} />
      ) : (
        <Text className="text-muted">Sign in to see store reviews.</Text>
      )}
    </ScreenContainer>
  );
}

function MerchantReviews({ viewerId }: { viewerId: number }) {
  const [offset, setOffset] = useState(0);
  const query = trpc.review.myStoreReviews.useQuery({ viewerId, limit: PAGE_SIZE, offset });
  const refresh = () => void query.refetch();
  const unavailable = query.isError || query.isPaused;
  const data = !unavailable ? query.data : undefined;
  const summary = data?.summary;

  return (
    <>
      {summary && data && (
        <View className="mb-4 flex-row items-center rounded-2xl border border-border bg-surface p-4">
          <View className="mr-6 items-center">
            <Text className="text-3xl font-bold text-foreground">{summary.averageRating?.toFixed(1) ?? "—"}</Text>
            {summary.averageRating !== null && <StarRating rating={Math.round(summary.averageRating)} />}
            <Text className="mt-1 text-xs text-muted">{data.total} total reviews</Text>
          </View>
          <View className="flex-1">
            {STARS.map((star) => {
              const count = summary.ratingCounts.find(({ rating }) => rating === star)?.count ?? 0;
              const percentage = summary.ratedTotal ? (count / summary.ratedTotal) * 100 : 0;
              return (
                <View key={star} className="mb-1 flex-row items-center">
                  <Text className="text-xs text-muted">{star} ★</Text>
                  <View className="mx-2 h-2 flex-1 overflow-hidden rounded-full bg-border">
                    <View style={{ width: `${percentage}%`, height: "100%", backgroundColor: "#F59E0B" }} />
                  </View>
                  <Text className="w-6 text-right text-xs text-muted">{count}</Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {unavailable && (
        <View className="items-start gap-2">
          <Text accessibilityLiveRegion="polite" className="text-foreground">Store reviews unavailable</Text>
          <Pressable accessibilityRole="button" className="py-2" onPress={refresh}>
            <Text className="font-medium text-primary">Retry</Text>
          </Pressable>
        </View>
      )}
      {!unavailable && query.isPending && <ActivityIndicator />}
      {data && (
        <FlatList
          key={offset}
          data={data.reviews}
          keyExtractor={(item) => String(item.id)}
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} />}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListHeaderComponent={data.reviews.length > 0 ? (
            <Text accessibilityLiveRegion="polite" className="mb-3 text-muted">
              {offset + 1}–{offset + data.reviews.length} of {data.total}
            </Text>
          ) : null}
          renderItem={({ item }) => (
            <View className="mb-3 rounded-xl border border-border bg-surface p-4">
              <View className="mb-2 flex-row items-start justify-between gap-3">
                <View>
                  {item.overallRating >= 1 && item.overallRating <= 5 ? <StarRating rating={item.overallRating} /> : (
                    <Text className="text-xs text-muted">Rating unavailable</Text>
                  )}
                  {item.qualityRating >= 1 && item.qualityRating <= 5 && item.qualityRating !== item.overallRating && (
                    <Text className="text-xs text-muted">Quality: {item.qualityRating}/5</Text>
                  )}
                </View>
                <View className="items-end">
                  <Text className="text-xs text-muted">{new Date(item.createdAt).toLocaleDateString()}</Text>
                  {item.isVerifiedPurchase && <Text className="text-xs text-success">✓ Verified</Text>}
                </View>
              </View>
              {item.comment ? <Text className="leading-relaxed text-foreground">{item.comment}</Text> : null}
            </View>
          )}
          ListEmptyComponent={(
            <Text className="py-6 text-center text-muted">
              {data.total ? "This page is empty. Go back to the previous page." : "No reviews yet"}
            </Text>
          )}
        />
      )}
      <View className="flex-row justify-between gap-4 py-2">
        {offset > 0 && (
          <Pressable accessibilityRole="button" className="py-2" onPress={() => setOffset(offset - PAGE_SIZE)}>
            <Text className="font-medium text-primary">Previous page</Text>
          </Pressable>
        )}
        {data && offset + PAGE_SIZE < data.total && (
          <Pressable accessibilityRole="button" className="ml-auto py-2" onPress={() => setOffset(offset + PAGE_SIZE)}>
            <Text className="font-medium text-primary">Next page</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}
