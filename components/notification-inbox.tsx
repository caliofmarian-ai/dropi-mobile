import { type ComponentProps, useCallback, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import type { inferRouterOutputs } from "@trpc/server";
import { Text, View, FlatList, Pressable, RefreshControl } from "react-native";
import { Link, useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { safeGoBack } from "@/lib/safe-back";
import type { AppRouter } from "@/server/routers";
import type { DropiRole } from "@/shared/types";
import { getMarketplaceNotificationLink } from "@/lib/marketplace-notification-link";

type InboxNotification = inferRouterOutputs<AppRouter>["notifications"]["getNotifications"]["notifications"][number];

const CATEGORY_ICONS: Record<string, { icon: ComponentProps<typeof IconSymbol>["name"]; color: string }> = {
  verification: { icon: "checkmark.shield.fill", color: "#22C55E" },
  mission: { icon: "airplane", color: "#3B82F6" },
  order: { icon: "cart.fill", color: "#8B5CF6" },
  system: { icon: "gear", color: "#6B7280" },
  promotion: { icon: "tag.fill", color: "#F59E0B" },
  security: { icon: "shield.fill", color: "#EF4444" },
  general: { icon: "bell.fill", color: "#0a7ea4" },
};

function formatNotificationTime(value: InboxNotification["createdAt"], expanded: boolean): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  if (expanded) return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Now";
  if (diffMin < 60) return `${diffMin}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

export function NotificationInbox({ showBack = false }: { showBack?: boolean }) {
  const router = useRouter();
  const focused = useIsFocused();
  const { user, loading, token } = useDropiAuth();
  const viewerId = user?.id;
  if (!focused) return null;
  if (loading || !token || !user || viewerId == null) {
    return (
      <ScreenContainer className="px-4 pt-4">
        <View className="flex-row items-center">
          {showBack && (
            <Pressable accessibilityRole="button" className="min-h-11 justify-center px-2" onPress={() => safeGoBack(router)}>
              <Text className="text-sm text-primary">Back</Text>
            </Pressable>
          )}
          <Text className="text-lg font-bold text-foreground">Notifications</Text>
        </View>
        <Text className="text-sm text-muted mt-2">
          {loading ? "Loading account…" : "Sign in to see notifications."}
        </Text>
      </ScreenContainer>
    );
  }
  return <AccountNotificationInbox key={viewerId} viewerId={viewerId} role={user.dropiRole} showBack={showBack} />;
}

const readOptions = {
  refetchOnMount: "always",
  gcTime: 0,
  networkMode: "always",
  retry: false,
  trpc: { abortOnUnmount: true },
} as const;

function AccountNotificationInbox({ viewerId, role, showBack }: { viewerId: number; role: DropiRole; showBack: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const utils = trpc.useUtils();
  const [expandedNotificationId, setExpandedNotificationId] = useState<number | null>(null);
  const [checkingReadAll, setCheckingReadAll] = useState(false);
  const feed = trpc.notifications.getNotifications.useInfiniteQuery({ viewerId, limit: 50 }, {
    ...readOptions,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
  const unread = trpc.notifications.getUnreadCount.useQuery({ viewerId }, readOptions);
  const { refetch: refetchFeed } = feed;
  const { refetch: refetchUnread } = unread;

  const refresh = useCallback(() => {
    setExpandedNotificationId(null);
    void refetchFeed({ cancelRefetch: false });
    void refetchUnread({ cancelRefetch: false });
  }, [refetchFeed, refetchUnread]);
  useRefreshOnForeground(true, refresh);

  const refreshReadStatus = async () => {
    await Promise.all([
      utils.notifications.getNotifications.invalidate({ viewerId, limit: 50 }),
      utils.notifications.getUnreadCount.invalidate({ viewerId }),
    ]);
  };
  const markAsRead = trpc.notifications.markAsRead.useMutation({
    onSuccess: refreshReadStatus,
    onError: async (error, input) => {
      if (error.data?.code !== "NOT_FOUND" || input.viewerId !== viewerId) return;
      setExpandedNotificationId((current) => current === input.notificationId ? null : current);
      await refreshReadStatus();
    },
  });
  const readMessageUnavailable = markAsRead.error?.data?.code === "NOT_FOUND"
    && markAsRead.variables?.viewerId === viewerId;
  const markAllAsRead = trpc.notifications.markAllAsRead.useMutation({ onSuccess: refreshReadStatus });
  const updating = markAsRead.isPending || markAllAsRead.isPending || checkingReadAll;
  const unavailable = !feed.isFetchNextPageError && (feed.isError || feed.isPaused);
  // Keep the current messages visible while a read-status write refreshes them.
  const syncingReadStatus = markAllAsRead.isPending || (expandedNotificationId !== null && markAsRead.isPending);
  const loadingInbox = !feed.isPaused && (feed.isPending || (feed.isRefetching && !syncingReadStatus && !checkingReadAll));
  const notifications = !unavailable && !loadingInbox
    ? feed.data?.pages.flatMap((page) => page.notifications) ?? []
    : [];
  const unreadCount = unread.isSuccess && !unread.isPaused ? unread.data.count : null;
  const hasUnread = (unreadCount ?? 0) > 0 || notifications.some(({ isRead }) => !isRead);
  const unreadCountUnavailable = unread.isError || unread.isPaused;

  async function checkReadAllStatus() {
    if (updating || feed.isFetching || unread.isFetching) return;
    setCheckingReadAll(true);
    try {
      const [inboxResult, countResult] = await Promise.all([
        refetchFeed({ cancelRefetch: false }),
        refetchUnread({ cancelRefetch: false }),
      ]);
      if (inboxResult.isSuccess && !inboxResult.isPaused && countResult.isSuccess && !countResult.isPaused) {
        markAllAsRead.reset();
      }
    } finally {
      setCheckingReadAll(false);
    }
  }

  const renderNotification = ({ item }: { item: InboxNotification }) => {
    const categoryInfo = CATEGORY_ICONS[item.category] || CATEGORY_ICONS.general;
    const orderLink = getMarketplaceNotificationLink(item, role);
    const expanded = item.id === expandedNotificationId;
    const openingUnread = !expanded && !item.isRead;
    const disabled = openingUnread && (updating || feed.isFetchingNextPage);
    const canRetryRead = expanded && !item.isRead && markAsRead.isError
      && markAsRead.variables?.viewerId === viewerId
      && markAsRead.variables.notificationId === item.id && !readMessageUnavailable;
    return (
      <View style={{
        borderBottomWidth: 0.5,
        borderBottomColor: colors.border,
        backgroundColor: item.isRead ? "transparent" : colors.primary + "08",
      }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded, disabled }}
          accessibilityHint={expanded ? "Collapses the message"
            : item.isRead ? "Shows the full message" : "Shows the full message and marks it as read"}
          disabled={disabled}
          onPress={() => {
            setExpandedNotificationId(expanded ? null : item.id);
            if (!openingUnread) return;
            markAllAsRead.reset();
            markAsRead.mutate({ viewerId, notificationId: item.id });
          }}
          style={({ pressed }) => [
            {
              flexDirection: "row",
              padding: 16,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <View style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: categoryInfo.color + "15",
            alignItems: "center",
            justifyContent: "center",
            marginRight: 12,
          }}>
            <IconSymbol name={categoryInfo.icon} size={20} color={categoryInfo.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text className="text-foreground font-semibold text-sm" numberOfLines={expanded ? undefined : 1}>
              {item.title}
            </Text>
            <View className="mt-1 flex-row flex-wrap items-baseline gap-x-2">
              {!item.isRead && <Text className="text-foreground text-xs font-semibold">Unread</Text>}
              <Text className="text-muted text-xs">
                {formatNotificationTime(item.createdAt, expanded)}
              </Text>
            </View>
            <Text className="text-muted text-xs mt-1" numberOfLines={expanded ? undefined : 2}>
              {item.body}
            </Text>
          </View>
          <View
            accessible={false}
            style={{ marginLeft: 8, justifyContent: "center", transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}
          >
            <IconSymbol name="chevron.right" size={16} color={colors.muted} />
          </View>
        </Pressable>
        {canRetryRead && (
          <View className="ml-16 mr-4 pb-2">
            <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
              Read status could not be updated.
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={updating || feed.isFetching}
              className="min-h-11 justify-center self-start"
              onPress={() => markAsRead.mutate({ viewerId, notificationId: item.id })}
            >
              <Text className="text-sm font-semibold text-primary">Retry marking as read</Text>
            </Pressable>
          </View>
        )}
        {orderLink && (
          <Link href={orderLink} asChild>
            <Pressable accessibilityRole="link" className="ml-16 mr-4 min-h-11 justify-center self-start px-2">
              <Text className="text-sm font-semibold text-primary">View order</Text>
            </Pressable>
          </Link>
        )}
      </View>
    );
  };

  return (
    <ScreenContainer>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-border">
        {showBack && (
          <Pressable accessibilityRole="button" className="min-h-11 justify-center px-2" onPress={() => safeGoBack(router)}>
            <Text className="text-sm text-primary">Back</Text>
          </Pressable>
        )}
        <Text className="text-lg font-bold text-foreground flex-1">Notifications</Text>
        <View className="flex-row items-center gap-3">
          {(hasUnread || markAllAsRead.isPending) && !unavailable && !loadingInbox && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: markAllAsRead.isPending, disabled: updating || feed.isFetchingNextPage }}
              disabled={updating || feed.isFetchingNextPage}
              onPress={() => {
                markAsRead.reset();
                markAllAsRead.mutate({ viewerId });
              }}
              style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
            >
              <Text className="text-sm text-primary font-medium">
                {markAllAsRead.isPending ? "Marking as read…" : "Read all"}
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notification preferences"
            onPress={() => router.push("/notifications/preferences")}
            className="min-h-11 min-w-11 items-center justify-center"
            style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
          >
            <IconSymbol name="gear" size={22} color={colors.muted} />
          </Pressable>
        </View>
      </View>

      {/* Unread badge */}
      {unreadCount !== null && unreadCount > 0 && (
        <View className="px-4 py-2 bg-surface">
          <Text className="text-xs text-muted">
            {unreadCount} {unreadCount === 1 ? "unread notification" : "unread notifications"}
          </Text>
        </View>
      )}

      {unreadCountUnavailable && !unavailable && !loadingInbox && (
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 bg-surface px-4">
          <Text accessibilityLiveRegion="polite" className="py-2 text-xs text-muted">
            {unread.isFetching ? "Checking unread count…" : "Unread count unavailable"}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: unread.isFetching, disabled: updating || unread.isFetching }}
            disabled={updating || unread.isFetching}
            className="min-h-11 justify-center"
            onPress={() => void refetchUnread({ cancelRefetch: false })}
          >
            <Text className="text-sm font-semibold text-primary">Retry unread count</Text>
          </Pressable>
        </View>
      )}

      {readMessageUnavailable && (
        <Text accessibilityLiveRegion="polite" className="px-4 py-2 text-sm text-muted">
          This notification is no longer available.
        </Text>
      )}
      {markAllAsRead.isError && (
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 px-4">
          <Text accessibilityLiveRegion="polite" className="py-2 text-sm text-muted">
            {checkingReadAll ? "Checking unread status…" : "Read all could not be confirmed."}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: checkingReadAll, disabled: updating || feed.isFetching || unread.isFetching }}
            disabled={updating || feed.isFetching || unread.isFetching}
            onPress={() => void checkReadAllStatus()}
            className="min-h-11 justify-center"
          >
            <Text className="text-sm font-semibold text-primary">Check unread status</Text>
          </Pressable>
        </View>
      )}
      <FlatList
        data={notifications}
        extraData={expandedNotificationId}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderNotification}
        refreshControl={<RefreshControl refreshing={feed.isRefetching} onRefresh={refresh} tintColor={colors.primary} />}
        ListFooterComponent={notifications.length > 0 && feed.hasNextPage ? (
          <View className="items-center px-4 py-4">
            {feed.isFetchNextPageError && (
              <Text accessibilityLiveRegion="polite" className="text-center text-sm text-muted">
                Older notifications could not be loaded.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={updating || feed.isFetching}
              className="min-h-11 justify-center px-4"
              onPress={() => void feed.fetchNextPage({ cancelRefetch: false })}
            >
              <Text className="font-semibold text-primary">
                {feed.isFetchingNextPage ? "Loading older notifications…"
                  : feed.isFetchNextPageError ? "Try again" : "Load older notifications"}
              </Text>
            </Pressable>
          </View>
        ) : null}
        ListEmptyComponent={unavailable || loadingInbox ? (
          <MarketplaceOrderReadFeedback
            loading={loadingInbox}
            loadingMessage="Loading notifications…"
            unavailableMessage="Notifications unavailable"
            onRetry={refresh}
          />
        ) : (
          <View className="items-center p-8">
            <IconSymbol name="bell.fill" size={48} color={colors.muted} />
            <Text className="text-muted text-base mt-4 text-center">No notifications yet</Text>
          </View>
        )}
      />
    </ScreenContainer>
  );
}
