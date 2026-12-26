import { and, desc, eq, inArray } from "drizzle-orm";
import type { Session, User } from "../drizzle/schema";
import { b2bDeliveries, deliveries, orders, sessions, stores, users, verifications } from "../drizzle/schema";
import { B2B_IN_PROGRESS_STATUSES, isB2bDeliveryInProgress } from "../shared/b2b-delivery-status";
import * as db from "./db";
import { isOperationalPilotVerified } from "./pilot-operational-verification";
import { sdk, type SessionPayload } from "./_core/sdk";
import { readCourierTransport } from "./marketplace-courier-transport";
import { DELIVERY_PARTNER_ROLE, hasCurrentOperationalPilotVerification } from "./user-verification-policy";

export type TrackingTarget = "order" | "b2b";
export type TrackingMode = "pilot" | "subscriber";

export type TrackingResource =
  | {
      target: "order";
      id: number;
      customerId: number;
      merchantId: number;
      assignedPilotId: number | null;
    }
  | {
      target: "b2b";
      id: number;
      storeOwnerId: number;
      assignedPilotId: number | null;
      status: (typeof b2bDeliveries.$inferSelect)["status"];
    };

type TrackingSessionRecord = Pick<Session, "id" | "userId" | "expiresAt" | "isPhantom" | "phantomAdminId">;
type TrackingSessionIdentity = Pick<TrackingSessionRecord, "id" | "userId" | "phantomAdminId">;

export type TrackingAuthorization = {
  session: TrackingSessionIdentity;
  user: User;
  target: TrackingTarget;
  resourceId: number;
  mode: TrackingMode;
  pilotId: number | null;
  notificationRecipientId: number | null;
  marketplaceVehicleType: "drone" | "van" | null;
};

export class TrackingAccessError extends Error {
  constructor(
    public readonly code:
      | "AUTH_REQUIRED"
      | "AUTH_INVALID"
      | "ACCOUNT_INACTIVE"
      | "TARGET_NOT_FOUND"
      | "FORBIDDEN"
      | "PILOT_NOT_VERIFIED"
      | "VEHICLE_ASSIGNMENT_UNAVAILABLE",
    message: string,
  ) {
    super(message);
    this.name = "TrackingAccessError";
  }
}

type AccessDependencies = {
  verifySession: (token: string) => Promise<SessionPayload | null>;
  getPersistedSession: (token: string) => Promise<TrackingSessionRecord | undefined>;
  getUserByOpenId: (openId: string) => Promise<User | undefined>;
  loadResource: (target: TrackingTarget, resourceId: number) => Promise<TrackingResource | null>;
  loadMarketplacePilotVehicle: (orderId: number, pilotId: number) => Promise<TrackingAuthorization["marketplaceVehicleType"]>;
  // Tests can omit this and exercise legacy fixtures through the persisted flag.
  // Production DEFAULT_DEPENDENCIES always supplies the evidence-derived resolver.
  isOperationalPilotVerified?: (userId: number) => Promise<boolean>;
};

async function loadTrackingResource(target: TrackingTarget, resourceId: number): Promise<TrackingResource | null> {
  const database = await db.getDb();
  if (!database) return null;

  if (target === "order") {
    const rows = await database.select().from(orders).where(eq(orders.id, resourceId)).limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      target: "order",
      id: row.id,
      customerId: row.customerId,
      merchantId: row.merchantId,
      assignedPilotId: row.pilotId ?? null,
    };
  }

  const rows = await database.select().from(b2bDeliveries).where(eq(b2bDeliveries.id, resourceId)).limit(1);
  const row = rows[0];
  if (!row) return null;

  const storeRows = await database.select().from(stores).where(eq(stores.id, row.storeId)).limit(1);
  const store = storeRows[0];
  if (!store) return null;

  return {
    target: "b2b",
    id: row.id,
    storeOwnerId: store.ownerId,
    assignedPilotId: row.assignedPilotId ?? null,
    status: row.status,
  };
}

export async function loadMarketplacePilotVehicle(orderId: number, pilotId: number) {
  const database = await db.getDb();
  if (!database) return null;

  const [assignment] = await database.select({
    id: orders.id,
    orderUid: orders.orderUid,
    items: orders.items,
    pilotId: orders.pilotId,
    status: orders.status,
    delivery: {
      orderId: deliveries.orderId,
      pilotId: deliveries.pilotId,
      droneId: deliveries.droneId,
      status: deliveries.status,
    },
  }).from(orders).leftJoin(deliveries, eq(deliveries.orderId, orders.id)).where(and(
    eq(orders.id, orderId),
    eq(orders.pilotId, pilotId),
    eq(orders.status, "in_execution"),
  )).orderBy(desc(deliveries.updatedAt), desc(deliveries.id)).limit(1);
  return assignment ? readCourierTransport(assignment, assignment.delivery ?? undefined)?.vehicleType ?? null : null;
}

const DEFAULT_DEPENDENCIES: AccessDependencies = {
  verifySession: sdk.verifySession.bind(sdk),
  getPersistedSession: sdk.getPersistedSessionForToken.bind(sdk),
  getUserByOpenId: db.getUserByOpenId,
  loadResource: loadTrackingResource,
  loadMarketplacePilotVehicle,
  isOperationalPilotVerified,
};

function isAdmin(user: User): boolean {
  const candidate = user as User & { dropiRole?: string | null };
  return candidate.role === "admin" || candidate.dropiRole === "system_administrator";
}

function canSubscribe(user: User, resource: TrackingResource): boolean {
  if (isAdmin(user)) return true;
  if (user.channel !== "C1") return false;

  if (resource.target === "order") {
    return (
      (user.dropiRole === "customer" && resource.customerId === user.id) ||
      (user.dropiRole === "merchant" && resource.merchantId === user.id) ||
      (user.dropiRole === "delivery_partner" && resource.assignedPilotId === user.id)
    );
  }

  return (
    (user.dropiRole === "merchant" && resource.storeOwnerId === user.id) ||
    (user.dropiRole === "delivery_partner" && resource.assignedPilotId === user.id)
  );
}

export async function isTrackingSubscriberCurrent(
  authorization: Pick<TrackingAuthorization, "session" | "target" | "resourceId">,
): Promise<boolean> {
  const [user, resource] = await Promise.all([
    db.getUserById(authorization.session.userId),
    loadTrackingResource(authorization.target, authorization.resourceId),
  ]);
  return !!user?.isActive && !!resource && canSubscribe(user, resource);
}

export async function isB2bBroadcastCurrent(deliveryId: number, pilotId: number): Promise<boolean> {
  const database = await db.getDb();
  if (!database) return false;

  const evidence = await database.select({
    documentType: verifications.documentType,
    status: verifications.status,
    expiryDate: verifications.expiryDate,
  }).from(b2bDeliveries)
    .innerJoin(stores, eq(stores.id, b2bDeliveries.storeId))
    .innerJoin(users, eq(users.id, b2bDeliveries.assignedPilotId))
    .innerJoin(verifications, eq(verifications.userId, users.id))
    .where(and(
      eq(b2bDeliveries.id, deliveryId),
      inArray(b2bDeliveries.status, [...B2B_IN_PROGRESS_STATUSES]),
      eq(users.id, pilotId),
      eq(users.isActive, true),
      eq(users.dropiRole, DELIVERY_PARTNER_ROLE),
    ));
  return hasCurrentOperationalPilotVerification(evidence);
}

function assertPilotAccess(
  user: User,
  resource: TrackingResource,
  operationallyVerified: boolean,
): void {
  const candidate = user as User & { dropiRole?: string | null };

  if (candidate.dropiRole !== "delivery_partner") {
    throw new TrackingAccessError("FORBIDDEN", "Only delivery partners can broadcast live tracking.");
  }
  if (!operationallyVerified) {
    throw new TrackingAccessError(
      "PILOT_NOT_VERIFIED",
      "An approved, unexpired driving or drone license is required for live tracking.",
    );
  }
  if (resource.assignedPilotId !== user.id) {
    throw new TrackingAccessError("FORBIDDEN", "This tracking target is not assigned to the authenticated pilot.");
  }
}

function matchesTrackingSession(
  persisted: TrackingSessionRecord | undefined,
  userId: number,
  phantomAdminId: number | null,
): persisted is TrackingSessionRecord {
  return !!persisted && persisted.userId === userId && persisted.expiresAt.getTime() > Date.now() &&
    persisted.isPhantom === (phantomAdminId !== null) && persisted.phantomAdminId === phantomAdminId;
}

export async function isTrackingSessionCurrent(session: TrackingSessionIdentity): Promise<boolean> {
  const database = await db.getDb();
  if (!database) throw new Error("Tracking session store unavailable");
  const [persisted] = await database.select({
    id: sessions.id,
    userId: sessions.userId,
    expiresAt: sessions.expiresAt,
    isPhantom: sessions.isPhantom,
    phantomAdminId: sessions.phantomAdminId,
  }).from(sessions).innerJoin(users, eq(users.id, sessions.userId)).where(and(
    eq(sessions.id, session.id),
    eq(users.isActive, true),
  )).limit(1);
  return matchesTrackingSession(persisted, session.userId, session.phantomAdminId);
}

export async function authorizeTrackingSession(
  input: {
    token: string | null | undefined;
    target: TrackingTarget;
    resourceId: number;
    mode: TrackingMode;
  },
  dependencies: AccessDependencies = DEFAULT_DEPENDENCIES,
): Promise<TrackingAuthorization> {
  const token = input.token?.trim();
  if (!token) {
    throw new TrackingAccessError("AUTH_REQUIRED", "Authentication token is required for live tracking.");
  }

  const session = await dependencies.verifySession(token);
  if (!session) {
    throw new TrackingAccessError("AUTH_INVALID", "Live-tracking authentication failed.");
  }

  const user = await dependencies.getUserByOpenId(session.openId);
  if (!user) {
    throw new TrackingAccessError("AUTH_INVALID", "Authenticated user was not found.");
  }
  if (!user.isActive) {
    throw new TrackingAccessError("ACCOUNT_INACTIVE", "Inactive accounts cannot use live tracking.");
  }

  const persistedSession = await dependencies.getPersistedSession(token);
  const phantomAdminId = session.phantomAdminId ?? null;
  if (!matchesTrackingSession(persistedSession, user.id, phantomAdminId)) {
    throw new TrackingAccessError("AUTH_INVALID", "Your live-tracking session has ended. Sign in again.");
  }

  const resource = await dependencies.loadResource(input.target, input.resourceId);
  if (!resource) {
    throw new TrackingAccessError("TARGET_NOT_FOUND", "Tracking target was not found.");
  }

  let marketplaceVehicleType: TrackingAuthorization["marketplaceVehicleType"] = null;
  if (input.mode === "pilot") {
    const operationallyVerified = dependencies.isOperationalPilotVerified
      ? await dependencies.isOperationalPilotVerified(user.id)
      : Boolean(user.isVerified);
    assertPilotAccess(user, resource, operationallyVerified);
    if (resource.target === "order") {
      marketplaceVehicleType = await dependencies.loadMarketplacePilotVehicle(resource.id, user.id);
      if (!marketplaceVehicleType) {
        throw new TrackingAccessError(
          "VEHICLE_ASSIGNMENT_UNAVAILABLE",
          "An active delivery with a recorded vehicle assignment is required for live broadcasting.",
        );
      }
    } else if (!isB2bDeliveryInProgress(resource.status)) {
      throw new TrackingAccessError("FORBIDDEN", "Live broadcasting requires an in-progress delivery.");
    }
  } else if (!canSubscribe(user, resource)) {
    throw new TrackingAccessError("FORBIDDEN", "This account is not allowed to subscribe to this tracking target.");
  }

  const notificationRecipientId =
    input.mode !== "pilot"
      ? null
      : resource.target === "order"
        ? resource.customerId
        : resource.storeOwnerId;

  return {
    session: { id: persistedSession.id, userId: user.id, phantomAdminId },
    user,
    target: input.target,
    resourceId: input.resourceId,
    mode: input.mode,
    pilotId: input.mode === "pilot" ? user.id : null,
    notificationRecipientId,
    marketplaceVehicleType,
  };
}
