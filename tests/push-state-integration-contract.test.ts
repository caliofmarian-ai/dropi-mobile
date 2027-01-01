import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { NotificationResponse } from "expo-notifications";
import {
  getMarketplaceNotificationLink,
  getMarketplacePushOrderLink,
  listenForMarketplacePushOrderTaps,
} from "../lib/marketplace-notification-link";

function source(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("B2B state-transition push integration", () => {
  it("wires the tRPC B2B router through the centralized transition notifier", () => {
    const text = source("server/b2b-router.ts");

    expect(text).toContain('import { notifyB2bDeliveryTransition } from "./b2b-transition-notifications";');
    expect(text.match(/notifyB2bDeliveryTransition\(/g)).toHaveLength(2);
    expect(text).toContain("actorUserId: user.id");
    expect(text).toContain("actorUserId: ctx.user?.id ?? null");
  });

  it("wires both partner cancellation routes through the same transition notifier after commit", () => {
    for (const route of ["server/b2b-router.ts", "server/rest-gateway.ts"]) {
      const text = source(route);
      expect(text).toContain('import { cancelB2bPartnerDelivery } from "./b2b-partner-cancellation";');
      expect(text).toContain("await cancelB2bPartnerDelivery(");
    }

    const cancellation = source("server/b2b-partner-cancellation.ts");
    expect(cancellation).toContain('import { notifyB2bDeliveryTransition } from "./b2b-transition-notifications";');
    expect(cancellation).toMatch(/if \(result.kind !== "cancelled"\) return result;[\s\S]*?await notifyB2bDeliveryTransition\(/);
    expect(cancellation).toContain("actorUserId: store.ownerId");
    expect(cancellation).toContain('newStatus: "cancelled"');
  });

  it("keeps provider-specific sending outside business routers", () => {
    for (const file of ["server/b2b-router.ts", "server/rest-gateway.ts", "server/b2b-partner-cancellation.ts"]) {
      const text = source(file);
      expect(text).not.toContain('from "./push-notifications"');
      expect(text).not.toContain("sendPushToUser(");
    }
  });
});

describe("Verification push routing", () => {
  it("uses the saved verification preference and forwards the access suspension exception", () => {
    const roleReview = source("server/verification-router.ts");
    const documentReview = source("server/delivery-verification-router.ts");
    expect(roleReview.match(/sendVerificationPush\(application.userId,/g)).toHaveLength(2);
    expect(documentReview.match(/sendVerificationPush\(verification.userId,/g)).toHaveLength(3);
    expect(documentReview).toMatch(/type: "verification_rejected"[\s\S]*?\}, lostOperationalVerification\);/);
  });
});

describe("Notification inbox integration", () => {
  it("uses the account-scoped workflow from the tab and the standalone screen", () => {
    expect(source("app/(tabs)/notifications.tsx")).toContain("<NotificationInbox />");
    expect(source("app/notifications/index.tsx")).toContain("<NotificationInbox showBack />");
    const inbox = source("components/notification-inbox.tsx");
    expect(inbox).toContain("<AccountNotificationInbox key={viewerId}");
    expect(inbox).toContain("getNotifications.useInfiniteQuery({ viewerId,");
    expect(inbox).toContain("getUnreadCount.useQuery({ viewerId }");
    expect(inbox).toContain("markAsRead.mutate({ viewerId, notificationId:");
    expect(inbox).toContain("markAllAsRead.mutate({ viewerId })");
    expect(source("components/notification-badge-tab.tsx")).toContain("getUnreadCount.useQuery({ viewerId }");
  });

  it("distinguishes unavailable, loading and successfully empty results", () => {
    const inbox = source("components/notification-inbox.tsx");
    expect(inbox).toContain("feed.isError || feed.isPaused");
    expect(inbox).toContain("ListEmptyComponent={unavailable || loadingInbox ?");
    expect(inbox).toContain('unavailableMessage="Notifications unavailable"');
    expect(inbox).toContain("onRetry={refresh}");
    expect(inbox).toContain("getNextPageParam: (lastPage) => lastPage.nextCursor");
    expect(inbox).toContain("!feed.isFetchNextPageError && (feed.isError || feed.isPaused)");
    expect(inbox).toContain("Older notifications could not be loaded.");
    expect(inbox).toContain("Load older notifications");
    expect(inbox).toContain("No notifications yet");
  });

  it("can disclose the complete message even after it was read", () => {
    const inbox = source("components/notification-inbox.tsx");
    expect(inbox).toContain("accessibilityState={{ expanded, disabled }}");
    expect(inbox).toContain("numberOfLines={expanded ? undefined : 1}");
    expect(inbox).toContain("numberOfLines={expanded ? undefined : 2}");
    expect(inbox).toContain("extraData={expandedNotificationId}");
    expect(inbox).toContain("const openingUnread = !expanded && !item.isRead;");
    expect(inbox).toContain("const disabled = openingUnread && (updating || feed.isFetchingNextPage);");
    expect(inbox).toMatch(/setExpandedNotificationId\(expanded \? null : item\.id\);\s+if \(!openingUnread\) return;\s+markAllAsRead\.reset\(\);\s+markAsRead\.mutate\(\{ viewerId, notificationId: item\.id \}\);/);
  });

  it("shows unread status as text from the saved row while preserving message and time", () => {
    const inbox = source("components/notification-inbox.tsx");
    const row = inbox.slice(inbox.indexOf("const renderNotification"), inbox.indexOf("{canRetryRead && ("));
    expect(row).toMatch(/\{!item\.isRead && <Text[^>]*>Unread<\/Text>\}/);
    expect(row).toContain("{formatNotificationTime(item.createdAt, expanded)}");
    expect(row).toContain("{item.body}");
    expect(row).not.toContain('position: "absolute"');
  });

  it("shows the recorded local date and time only when a message is open", () => {
    const inbox = source("components/notification-inbox.tsx");
    const format = inbox.slice(inbox.indexOf("function formatNotificationTime"), inbox.indexOf("export function NotificationInbox"));
    expect(format).toContain('if (!Number.isFinite(date.getTime())) return "Date unavailable";');
    expect(format).toContain('if (expanded) return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });');
    expect(format).toContain("const diffMs = Date.now() - date.getTime();");
  });

  it("offers Read all from either a positive total or an unread row in the visible inbox", () => {
    const inbox = source("components/notification-inbox.tsx");
    expect(inbox).toContain("const unreadCount = unread.isSuccess && !unread.isPaused ? unread.data.count : null;");
    expect(inbox).toContain("const hasUnread = (unreadCount ?? 0) > 0 || notifications.some(({ isRead }) => !isRead);");
    expect(inbox).toContain("{(hasUnread || markAllAsRead.isPending) && !unavailable && !loadingInbox && (");
    expect(inbox).toContain("{unreadCount !== null && unreadCount > 0 && (");
  });

  it("keeps the inbox visible during Read all and an open message's read-status refresh", () => {
    const inbox = source("components/notification-inbox.tsx");
    expect(inbox).toContain("const syncingReadStatus = markAllAsRead.isPending || (expandedNotificationId !== null && markAsRead.isPending);");
    expect(inbox).toContain("(feed.isRefetching && !syncingReadStatus && !checkingReadAll)");
    expect(inbox).toContain('markAllAsRead.isPending ? "Marking as read…" : "Read all"');
    expect(inbox).toContain("accessibilityState={{ busy: markAllAsRead.isPending, disabled: updating || feed.isFetchingNextPage }}");
    expect(inbox).toContain("const notifications = !unavailable && !loadingInbox");
    expect(inbox).toMatch(/const refresh = useCallback\(\(\) => \{\s+setExpandedNotificationId\(null\);\s+void refetchFeed/);
    expect(inbox).toContain("utils.notifications.getNotifications.invalidate({ viewerId, limit: 50 })");
    expect(inbox).toContain("utils.notifications.getUnreadCount.invalidate({ viewerId })");
  });
});

describe("Notification unread count recovery", () => {
  it("retries the account count while leaving the loaded inbox and open message in place", () => {
    const inbox = source("components/notification-inbox.tsx");
    expect(inbox).toContain("const unread = trpc.notifications.getUnreadCount.useQuery({ viewerId }, readOptions);");
    expect(inbox).toContain("const { refetch: refetchUnread } = unread;");
    expect(inbox).toContain("const unreadCountUnavailable = unread.isError || unread.isPaused;");
    const feedback = inbox.slice(
      inbox.indexOf("{unreadCountUnavailable &&"),
      inbox.indexOf("{readMessageUnavailable &&"),
    );
    expect(feedback).toContain("unreadCountUnavailable && !unavailable && !loadingInbox");
    expect(feedback).toContain('accessibilityLiveRegion="polite"');
    expect(feedback).toContain("Checking unread count…");
    expect(feedback).toContain("disabled={updating || unread.isFetching}");
    expect(feedback).toContain("onPress={() => void refetchUnread({ cancelRefetch: false })}");
    expect(feedback).not.toMatch(/refetchFeed|setExpandedNotificationId|\.mutate\(/);
  });
});

describe("Notification Read all verification", () => {
  it("rechecks the inbox and unread total after an uncertain Read all response without issuing a new write", () => {
    const inbox = source("components/notification-inbox.tsx");
    const verify = inbox.slice(inbox.indexOf("async function checkReadAllStatus()"), inbox.indexOf("const renderNotification"));
    expect(verify).toMatch(/setCheckingReadAll\(true\)[\s\S]*?refetchFeed\(\{ cancelRefetch: false \}\)[\s\S]*?refetchUnread\(\{ cancelRefetch: false \}\)/);
    expect(verify).toMatch(/if \(inboxResult\.isSuccess && !inboxResult\.isPaused && countResult\.isSuccess && !countResult\.isPaused\) \{\s*markAllAsRead\.reset\(\)/);
    expect(verify).not.toContain(".mutate");
    expect(verify).not.toContain("setExpandedNotificationId");
    expect(verify).toMatch(/finally \{\s*setCheckingReadAll\(false\)/);
    expect(inbox).toMatch(/\{markAllAsRead\.isError && \([\s\S]*?Read all could not be confirmed\.[\s\S]*?onPress=\{\(\) => void checkReadAllStatus\(\)\}[\s\S]*?Check unread status/);
    expect(inbox).toContain("feed.isRefetching && !syncingReadStatus && !checkingReadAll");
  });
});

describe("Notification read-status retry", () => {
  it("refreshes the same inbox when a message is no longer available", () => {
    const inbox = source("components/notification-inbox.tsx");
    expect(inbox).toMatch(/error\.data\?\.code !== "NOT_FOUND" \|\| input\.viewerId !== viewerId[\s\S]*?setExpandedNotificationId\(\(current\) => current === input\.notificationId \? null : current\);\s*await refreshReadStatus\(\);/);
    expect(inbox).toContain("markAsRead.variables.notificationId === item.id && !readMessageUnavailable");
    expect(inbox).toMatch(/\{readMessageUnavailable && \([\s\S]*?accessibilityLiveRegion="polite"[\s\S]*?This notification is no longer available\./);
  });

  it("retries the failed read-status write from the same expanded owner message", () => {
    const inbox = source("components/notification-inbox.tsx");
    const retry = inbox.slice(inbox.indexOf("{canRetryRead && ("), inbox.indexOf("{orderLink && ("));
    expect(inbox).toMatch(/const canRetryRead = expanded && !item\.isRead && markAsRead\.isError\s*&& markAsRead\.variables\?\.viewerId === viewerId\s*&& markAsRead\.variables\.notificationId === item\.id/);
    expect(retry).toContain('accessibilityLiveRegion="polite"');
    expect(retry).toContain("disabled={updating || feed.isFetching}");
    expect(retry).toContain("onPress={() => markAsRead.mutate({ viewerId, notificationId: item.id })}");
    expect(retry).toContain("Retry marking as read");
    expect(retry).not.toContain("setExpandedNotificationId");
    expect(inbox).toMatch(/\{markAllAsRead\.isError && \([\s\S]*?Read all could not be confirmed\./);
  });
});

describe("Notification preference integration", () => {
  it("opens preferences from either signed-in inbox header", () => {
    const inbox = source("components/notification-inbox.tsx");
    const accountInbox = inbox.slice(inbox.indexOf("function AccountNotificationInbox("));
    expect(inbox.slice(0, inbox.indexOf("function AccountNotificationInbox("))).not.toContain('accessibilityLabel="Notification preferences"');
    expect(accountInbox).toMatch(/accessibilityLabel="Notification preferences"\s*onPress=\{\(\) => router\.push\("\/notifications\/preferences"\)\}/);
    expect(accountInbox).not.toContain("!showBack");
  });

  it("opens the account preferences from Profile for signed-in personal sessions", () => {
    const profile = source("app/(tabs)/profile.tsx");
    const settings = profile.slice(profile.indexOf("{labels.privacy}"), profile.indexOf("{languageEditable && ("));
    expect(settings).toMatch(/\{token && !isDemo && !isPhantom && \(\s*<TouchableOpacity[\s\S]*?accessibilityRole="button"[\s\S]*?router\.push\("\/notifications\/preferences"\)[\s\S]*?\{labels\.notifications\}/);
    expect(settings).not.toContain(">Enabled</Text>");
  });

  it("uses confirmed settings for the mounted account and reconciles failed saves", () => {
    const screen = source("app/notifications/preferences.tsx");
    expect(screen).toContain("<AccountNotificationPreferences key={viewerId}");
    expect(screen).toContain("getPreferences.useQuery({ viewerId }");
    expect(screen).toContain("updatePrefs.mutate({ viewerId, [key]: value })");
    expect(screen).toContain("value={prefs[cat.pushKey]}");
    expect(screen).toContain("value={prefs[cat.inAppKey]}");
    expect(screen).toContain("onSettled: async () =>");
    expect(screen).toContain("await refetch()");
    expect(screen).toContain("Notification preferences unavailable");
    expect(screen).toContain("Could not confirm the change");
  });

  it("keeps the mounted preference list locked during a save and read-back", () => {
    const screen = source("app/notifications/preferences.tsx");
    expect(screen).toContain("const saving = updatePrefs.isPending;");
    expect(screen).toContain("!query.isSuccess || query.isPaused || (query.isFetching && !saving)");
    expect(screen.match(/disabled=\{saving\}/g)).toHaveLength(2);
    expect(screen).toContain("if (saveInProgress.current || query.isFetching || !query.isSuccess) return;");
  });

  it("reports the read-back beside only the edited push or in-app preference", () => {
    const screen = source("app/notifications/preferences.tsx");
    const feedback = screen.slice(screen.indexOf("const renderSaveFeedback"), screen.indexOf("<ScrollView"));
    expect(feedback).toContain("updatePrefs.variables?.[key]");
    expect(feedback).toContain('if (typeof requestedValue !== "boolean") return null;');
    expect(feedback).toContain('accessibilityLiveRegion="polite"');
    expect(feedback).toMatch(/saving \? "Checking saved setting…"\s*: prefs\[key\] === requestedValue \? "Saved" : "Could not confirm the change\./);
    expect(screen).toContain("onSettled: async () => {");
    expect(screen).toContain("await refetch();");
    expect(screen).toContain("{renderSaveFeedback(cat.pushKey)}");
    expect(screen).toContain("{renderSaveFeedback(cat.inAppKey)}");
  });
});

describe("Marketplace notification order links", () => {
  it("uses the saved order ID and the existing destination for each participant role", () => {
    const notice = { category: "orders", data: '{"orderId":42,"orderUid":"QA-42","status":"ready"}' };
    expect(getMarketplaceNotificationLink(notice, "customer")).toEqual({
      pathname: "/order/[id]", params: { id: "42" },
    });
    expect(getMarketplaceNotificationLink(notice, "merchant")).toEqual({
      pathname: "/merchant-order/[id]", params: { id: "42" },
    });
    expect(source("components/notification-inbox.tsx")).toContain("<Link href={orderLink} asChild>");
  });

  it("leaves unsupported roles, categories and malformed references without an order action", () => {
    const notice = { category: "orders", data: '{"orderId":42}' };
    expect(getMarketplaceNotificationLink(notice, "delivery_partner")).toBeNull();
    expect(getMarketplaceNotificationLink({ ...notice, category: "missions" }, "customer")).toBeNull();
    for (const data of [null, "{", "null", "[]", '{"orderId":"42"}', '{"orderId":0}', '{"orderId":42.5}',
      '{"orderId":9007199254740992}', '{"orderId":42,"target":"b2b"}', '{"orderUid":"QA-42"}']) {
      expect(getMarketplaceNotificationLink({ ...notice, data }, "customer")).toBeNull();
    }
  });
});

describe("Android Marketplace push taps", () => {
  const viewer = { id: 20, role: "merchant" } as const;
  const data = {
    type: "order_status", target: "order", orderId: 42, recipientUserId: 20, recipientRole: "merchant",
  };
  const expected = { pathname: "/merchant-order/[id]", params: { id: "42" } };
  const action = "expo.modules.notifications.actions.DEFAULT";

  function response(identifier: string, payload: Record<string, unknown> = data, actionIdentifier = action) {
    return { actionIdentifier, notification: { request: { identifier, content: { data: payload } } } } as NotificationResponse;
  }

  function notificationsHarness() {
    let dispatch: ((response: NotificationResponse) => void) | undefined;
    let resolveLastResponse!: (response: NotificationResponse | null) => void;
    const lastResponse = new Promise<NotificationResponse | null>((resolve) => { resolveLastResponse = resolve; });
    const remove = vi.fn();
    const notifications = {
      DEFAULT_ACTION_IDENTIFIER: action as typeof action,
      addNotificationResponseReceivedListener(listener: (response: NotificationResponse) => void) {
        dispatch = listener;
        return { remove };
      },
      getLastNotificationResponseAsync: () => lastResponse,
      clearLastNotificationResponse: vi.fn(),
    };
    return {
      notifications,
      resolveLastResponse,
      remove,
      deliver: (tap: NotificationResponse) => dispatch?.(tap),
    };
  }

  it("uses the current recipient and role for Expo and FCM payloads", () => {
    expect(getMarketplacePushOrderLink(data, viewer)).toEqual(expected);
    const fcm = { ...data, orderId: "42", recipientUserId: "20", recipientRole: "customer" };
    expect(getMarketplacePushOrderLink(fcm, { id: 20, role: "customer" })).toEqual({
      pathname: "/order/[id]", params: { id: "42" },
    });
    expect(getMarketplacePushOrderLink(fcm, viewer)).toBeNull();
    expect(getMarketplacePushOrderLink(data, { ...viewer, id: 10 })).toBeNull();
    for (const patch of [
      { recipientUserId: undefined }, { recipientUserId: "020" }, { target: "b2b" }, { type: "delivery_status" },
      { orderId: 0 }, { orderId: "0042" }, { orderId: "4e1" }, { orderId: "9007199254740992" },
    ]) {
      expect(getMarketplacePushOrderLink({ ...data, ...patch }, viewer)).toBeNull();
    }
  });

  it("opens a cold-start response once and clears it after matching the account", async () => {
    const native = notificationsHarness();
    const open = vi.fn();
    const stop = listenForMarketplacePushOrderTaps(native.notifications, viewer, open);
    const coldTap = response("cold");
    native.resolveLastResponse(coldTap);
    await Promise.resolve();
    native.deliver(coldTap);
    expect(open.mock.calls).toEqual([[expected]]);
    expect(native.notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
    stop();
    expect(native.remove).toHaveBeenCalledTimes(1);
  });

  it("prefers an arriving live tap and ignores responses after logout or account change", async () => {
    const native = notificationsHarness();
    const open = vi.fn();
    const stop = listenForMarketplacePushOrderTaps(native.notifications, viewer, open);
    native.deliver(response("foreign", { ...data, recipientUserId: 999 }));
    native.deliver(response("custom", data, "archive"));
    expect(open).not.toHaveBeenCalled();
    native.deliver(response("live", { ...data, orderId: "57" }));
    native.resolveLastResponse(response("previous"));
    await Promise.resolve();
    expect(open.mock.calls).toEqual([[{ ...expected, params: { id: "57" } }]]);
    stop();
    native.deliver(response("late"));
    expect(open).toHaveBeenCalledTimes(1);

    const exiting = notificationsHarness();
    const onExit = vi.fn();
    const close = listenForMarketplacePushOrderTaps(exiting.notifications, viewer, onExit);
    close();
    exiting.resolveLastResponse(response("pending"));
    await Promise.resolve();
    expect(onExit).not.toHaveBeenCalled();
  });

  it("waits for the real C1 session and the mounted Android navigator", () => {
    const root = source("app/_layout.tsx");
    const hook = source("hooks/use-push-notifications.ts");
    expect(root).toContain('!loading && token && user?.isAuthenticated && user.channel === "C1" && !isDemo && !isPhantom');
    expect(root).toContain("useMarketplacePushOrderNavigation(viewer?.id, viewer?.dropiRole)");
    expect(hook).toContain("useRootNavigationState()?.key");
    expect(hook).toContain('Platform.OS !== "android" || !navigationReady');
  });
});
