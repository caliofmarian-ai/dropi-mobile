/**
 * Helper to create in-app notifications from any server router.
 * Centralizes notification creation logic for consistency.
 * Integrates WebSocket broadcast for real-time delivery.
 */
import { asc, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { inAppNotifications, notificationPreferences } from "../drizzle/schema";
import { broadcastNotificationToUser } from "./ws-notifications";

export type NotificationCategory = "verification" | "missions" | "orders" | "system" | "promotions" | "security";

const inAppPreference = {
  verification: notificationPreferences.inAppVerification,
  missions: notificationPreferences.inAppMissions,
  orders: notificationPreferences.inAppOrders,
  system: notificationPreferences.inAppSystem,
  promotions: notificationPreferences.inAppPromotions,
};

async function getInAppRecipients(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  userIds: number[],
  category: NotificationCategory,
): Promise<number[]> {
  // The existing security exception keeps security notices in the inbox.
  if (category === "security") return userIds;

  const preferences = await db.select({
    userId: notificationPreferences.userId,
    enabled: inAppPreference[category],
  }).from(notificationPreferences)
    .where(inArray(notificationPreferences.userId, userIds))
    .orderBy(asc(notificationPreferences.id));

  const enabledByUser = new Map<number, boolean>();
  for (const { userId, enabled } of preferences) {
    // Match the settings screen's oldest-row rule for existing duplicate records.
    if (!enabledByUser.has(userId)) enabledByUser.set(userId, enabled);
  }
  return userIds.filter((userId) => enabledByUser.get(userId) !== false);
}


interface CreateNotificationParams {
  userId: number;
  title: string;
  body: string;
  category: NotificationCategory;
  metadata?: Record<string, unknown>;
}

/**
 * Creates an in-app notification for a specific user.
 * Also broadcasts via WebSocket for real-time delivery.
 * Call this from any router after a significant action.
 */
export async function createInAppNotification(params: CreateNotificationParams): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    if (!(await getInAppRecipients(db, [params.userId], params.category)).length) return;

    const [inserted] = await db.insert(inAppNotifications).values({
      userId: params.userId,
      title: params.title,
      body: params.body,
      category: params.category,
      data: params.metadata ? JSON.stringify(params.metadata) : null,
      isRead: false,
    }).$returningId();

    // Broadcast via WebSocket for real-time delivery
    if (inserted?.id) {
      broadcastNotificationToUser(params.userId, {
        id: inserted.id,
        type: params.category,
        title: params.title,
        body: params.body,
        data: params.metadata,
        createdAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.error("[NOTIFICATION] Failed to create in-app notification:", err);
  }
}

/**
 * Creates in-app notifications for multiple users at once.
 * Broadcasts to each user via WebSocket.
 */
export async function createBulkNotifications(
  userIds: number[],
  title: string,
  body: string,
  category: NotificationCategory,
  metadata?: Record<string, unknown>
): Promise<void> {
  try {
    const db = await getDb();
    if (!db || userIds.length === 0) return;

    const recipients = await getInAppRecipients(db, userIds, category);
    if (recipients.length === 0) return;

    const values = recipients.map((userId) => ({
      userId,
      title,
      body,
      category,
      data: metadata ? JSON.stringify(metadata) : null,
      isRead: false,
    }));

    await db.insert(inAppNotifications).values(values);

    // Broadcast to each user via WebSocket
    const now = new Date().toISOString();
    for (const userId of recipients) {
      broadcastNotificationToUser(userId, {
        id: 0, // Bulk insert doesn't return individual IDs easily
        type: category,
        title,
        body,
        data: metadata,
        createdAt: now,
      });
    }
  } catch (err) {
    console.error("[NOTIFICATION] Failed to create bulk notifications:", err);
  }
}
