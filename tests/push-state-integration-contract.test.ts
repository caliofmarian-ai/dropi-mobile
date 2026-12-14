import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("B2B state-transition push integration", () => {
  it("wires the tRPC B2B router through the centralized transition notifier", () => {
    const text = source("server/b2b-router.ts");

    expect(text).toContain('import { notifyB2bDeliveryTransition } from "./b2b-transition-notifications";');
    expect(text.match(/notifyB2bDeliveryTransition\(/g)?.length).toBeGreaterThanOrEqual(3);
    expect(text).toContain("actorUserId: user.id");
    expect(text).toContain("actorUserId: storeResult[0].ownerId");
    expect(text).toContain("actorUserId: ctx.user?.id ?? null");
  });

  it("wires REST partner cancellation through the same notifier", () => {
    const text = source("server/rest-gateway.ts");

    expect(text).toContain('import { notifyB2bDeliveryTransition } from "./b2b-transition-notifications";');
    expect(text).toContain("await notifyB2bDeliveryTransition({");
    expect(text).toContain("actorUserId: store.ownerId");
    expect(text).toContain('newStatus: "cancelled"');
  });

  it("keeps provider-specific sending outside business routers", () => {
    for (const file of ["server/b2b-router.ts", "server/rest-gateway.ts"]) {
      const text = source(file);
      expect(text).not.toContain('from "./push-notifications"');
      expect(text).not.toContain("sendPushToUser(");
    }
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
});

describe("Notification preference integration", () => {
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
});
