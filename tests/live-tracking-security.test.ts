import { describe, expect, it, vi } from "vitest";
import type { Session, User } from "../drizzle/schema";
import { readCourierTransport } from "../server/marketplace-courier-transport";
import {
  authorizeTrackingSession,
  TrackingAccessError,
  type TrackingResource,
  type TrackingTarget,
} from "../server/live-tracking-access";

function user(overrides: Record<string, unknown> = {}): User {
  return {
    id: 10,
    openId: "dropi-user-10",
    name: "Test User",
    email: "user@example.com",
    loginMethod: "password",
    role: "user",
    dropiRole: "customer",
    channel: "C1",
    zone: "zone-0",
    isActive: true,
    isVerified: true,
    isAIAgent: false,
    agentMode: null,
    humanPairId: null,
    passwordHash: null,
    emailVerified: true,
    emailVerifyToken: null,
    emailVerifyExpires: null,
    resetToken: null,
    resetTokenExpiry: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    profilePhotoUrl: null,
    lastIp: null,
    lastDevice: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    ...overrides,
  } as User;
}

type TrackingSession = Pick<Session, "id" | "userId" | "expiresAt" | "isPhantom" | "phantomAdminId">;

function dependencies(currentUser: User | undefined, resource: TrackingResource | null) {
  return {
    verifySession: vi.fn(async (token: string) =>
      token === "valid-token" ? { openId: currentUser?.openId || "missing", appId: "", name: "" } : null,
    ),
    getPersistedSession: vi.fn(async (): Promise<TrackingSession | undefined> => currentUser ? {
      id: 5,
      userId: currentUser.id,
      expiresAt: new Date(Date.now() + 60_000),
      isPhantom: false,
      phantomAdminId: null,
    } : undefined),
    getUserByOpenId: vi.fn(async () => currentUser),
    loadResource: vi.fn(async (_target: TrackingTarget, _resourceId: number) => resource),
    loadMarketplacePilotVehicle: vi.fn(async (): Promise<"drone" | "van" | null> => null),
  };
}

describe("live-tracking session authentication", () => {
  it("rejects a missing session token before resource lookup", async () => {
    const deps = dependencies(user(), {
      target: "order",
      id: 5,
      customerId: 10,
      merchantId: 20,
      assignedPilotId: 30,
    });

    await expect(
      authorizeTrackingSession({ token: null, target: "order", resourceId: 5, mode: "subscriber" }, deps),
    ).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(deps.loadResource).not.toHaveBeenCalled();
  });

  it("rejects an invalid signed session before resource lookup", async () => {
    const deps = dependencies(user(), {
      target: "order",
      id: 5,
      customerId: 10,
      merchantId: 20,
      assignedPilotId: 30,
    });

    await expect(
      authorizeTrackingSession({ token: "invalid-token", target: "order", resourceId: 5, mode: "subscriber" }, deps),
    ).rejects.toMatchObject({ code: "AUTH_INVALID" });
    expect(deps.loadResource).not.toHaveBeenCalled();
  });

  it("rejects an inactive authenticated account", async () => {
    const currentUser = user({ isActive: false });
    const deps = dependencies(currentUser, {
      target: "order",
      id: 5,
      customerId: currentUser.id,
      merchantId: 20,
      assignedPilotId: 30,
    });

    await expect(
      authorizeTrackingSession({ token: "valid-token", target: "order", resourceId: 5, mode: "subscriber" }, deps),
    ).rejects.toMatchObject({ code: "ACCOUNT_INACTIVE" });
    expect(deps.loadResource).not.toHaveBeenCalled();
  });

  it.each([
    { label: "revoked", persisted: undefined },
    { label: "expired", persisted: { expiresAt: new Date(0) } },
    { label: "a different account", persisted: { userId: 99 } },
    { label: "a phantom mismatch", persisted: { isPhantom: true, phantomAdminId: 20 } },
  ])("rejects a session with $label before loading tracking data", async ({ persisted }) => {
    const deps = dependencies(user(), null);
    deps.getPersistedSession.mockResolvedValueOnce(persisted === undefined ? undefined : {
      id: 5,
      userId: 10,
      expiresAt: new Date(Date.now() + 60_000),
      isPhantom: false,
      phantomAdminId: null,
      ...persisted,
    });

    await expect(authorizeTrackingSession({
      token: "valid-token", target: "order", resourceId: 5, mode: "subscriber",
    }, deps)).rejects.toMatchObject({ code: "AUTH_INVALID" });

    expect(deps.loadResource).not.toHaveBeenCalled();
  });
});

describe("live-tracking subscriber ownership", () => {
  it("allows the customer to subscribe to their marketplace order", async () => {
    const currentUser = user({ id: 10, dropiRole: "customer" });
    const resource: TrackingResource = {
      target: "order",
      id: 51,
      customerId: 10,
      merchantId: 20,
      assignedPilotId: 30,
    };
    const deps = dependencies(currentUser, resource);

    const result = await authorizeTrackingSession(
      { token: "valid-token", target: "order", resourceId: 51, mode: "subscriber" },
      deps,
    );

    expect(result.user.id).toBe(10);
    expect(result.pilotId).toBeNull();
    expect(deps.loadResource).toHaveBeenCalledWith("order", 51);
  });

  it.each([
    { id: 20, dropiRole: "merchant", channel: "C1", allowed: true },
    { id: 30, dropiRole: "delivery_partner", channel: "C1", allowed: true },
    { id: 20, dropiRole: "delivery_partner", channel: "C1", allowed: false },
    { id: 30, dropiRole: "merchant", channel: "C1", allowed: false },
    { id: 10, dropiRole: "merchant", channel: "C1", allowed: false },
    { id: 30, dropiRole: "delivery_partner", channel: "C2", allowed: false },
  ] as const)("checks the Marketplace participant slot for account $id with $channel/$dropiRole", async ({ allowed, ...account }) => {
    const deps = dependencies(user(account), {
      target: "order", id: 51, customerId: 10, merchantId: 20, assignedPilotId: 30,
    });
    const subscription = authorizeTrackingSession({ token: "valid-token", target: "order", resourceId: 51, mode: "subscriber" }, deps);
    if (allowed) {
      await expect(subscription).resolves.toMatchObject({ resourceId: 51, mode: "subscriber" });
    } else {
      await expect(subscription).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it.each([
    { id: 22, dropiRole: "merchant", channel: "C1", allowed: true },
    { id: 30, dropiRole: "delivery_partner", channel: "C1", allowed: true },
    { id: 22, dropiRole: "delivery_partner", channel: "C1", allowed: false },
    { id: 30, dropiRole: "merchant", channel: "C1", allowed: false },
    { id: 22, dropiRole: "merchant", channel: "C2", allowed: false },
    { id: 30, dropiRole: "delivery_partner", channel: "C2", allowed: false },
    { id: 99, dropiRole: "system_administrator", channel: "ADMIN", allowed: true },
  ] as const)("checks the B2B participant slot for account $id with $channel/$dropiRole", async ({ allowed, ...account }) => {
    const deps = dependencies(user(account), {
      target: "b2b", id: 51, storeOwnerId: 22, assignedPilotId: 30, status: "in_transit",
    });
    const subscription = authorizeTrackingSession({ token: "valid-token", target: "b2b", resourceId: 51, mode: "subscriber" }, deps);
    if (allowed) {
      await expect(subscription).resolves.toMatchObject({ target: "b2b", resourceId: 51, mode: "subscriber" });
    } else {
      await expect(subscription).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(deps.loadResource).toHaveBeenCalledWith("b2b", 51);
  });

  it("rejects an authenticated stranger from an order subscription", async () => {
    const currentUser = user({ id: 99 });
    const deps = dependencies(currentUser, {
      target: "order",
      id: 51,
      customerId: 10,
      merchantId: 20,
      assignedPilotId: 30,
    });

    await expect(
      authorizeTrackingSession({ token: "valid-token", target: "order", resourceId: 51, mode: "subscriber" }, deps),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an authenticated stranger from a B2B subscription", async () => {
    const currentUser = user({ id: 99 });
    const deps = dependencies(currentUser, {
      target: "b2b",
      id: 51,
      storeOwnerId: 22,
      assignedPilotId: 30,
      status: "in_transit",
    });

    await expect(
      authorizeTrackingSession({ token: "valid-token", target: "b2b", resourceId: 51, mode: "subscriber" }, deps),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("keeps equal numeric order and B2B IDs in distinct authorization namespaces", async () => {
    const currentUser = user({ id: 10 });
    const orderResource: TrackingResource = {
      target: "order",
      id: 7,
      customerId: 10,
      merchantId: 20,
      assignedPilotId: 30,
    };
    const deps = dependencies(currentUser, orderResource);

    await authorizeTrackingSession(
      { token: "valid-token", target: "order", resourceId: 7, mode: "subscriber" },
      deps,
    );

    expect(deps.loadResource).toHaveBeenCalledWith("order", 7);
    expect(deps.loadResource).not.toHaveBeenCalledWith("b2b", 7);
  });
});

describe("live-tracking pilot authorization", () => {
  const resource: TrackingResource = {
    target: "b2b",
    id: 71,
    storeOwnerId: 44,
    assignedPilotId: 30,
    status: "in_transit",
  };

  it("rejects a verified non-delivery role from broadcasting", async () => {
    const currentUser = user({ id: 30, dropiRole: "customer", isVerified: true });
    const deps = dependencies(currentUser, resource);

    await expect(
      authorizeTrackingSession({ token: "valid-token", target: "b2b", resourceId: 71, mode: "pilot" }, deps),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an unverified delivery partner from broadcasting", async () => {
    const currentUser = user({ id: 30, dropiRole: "delivery_partner", isVerified: false });
    const deps = dependencies(currentUser, resource);

    await expect(
      authorizeTrackingSession({ token: "valid-token", target: "b2b", resourceId: 71, mode: "pilot" }, deps),
    ).rejects.toMatchObject({ code: "PILOT_NOT_VERIFIED" });
  });

  it("rejects a verified delivery partner assigned to a different mission", async () => {
    const currentUser = user({ id: 31, dropiRole: "delivery_partner", isVerified: true });
    const deps = dependencies(currentUser, resource);

    await expect(
      authorizeTrackingSession({ token: "valid-token", target: "b2b", resourceId: 71, mode: "pilot" }, deps),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it.each(["pending", "assigned", "delivered", "cancelled", "failed"] as const)(
    "rejects a B2B broadcast in status %s even when the courier remains assigned", async (status) => {
      const currentUser = user({ id: 30, dropiRole: "delivery_partner", isVerified: true });
      const deps = dependencies(currentUser, { ...resource, status });
      await expect(authorizeTrackingSession(
        { token: "valid-token", target: "b2b", resourceId: 71, mode: "pilot" }, deps,
      )).rejects.toMatchObject({ code: "FORBIDDEN", message: "Live broadcasting requires an in-progress delivery." });
    },
  );

  it.each(["pickup_enroute", "picked_up", "in_transit"] as const)(
    "derives pilot identity and completion recipient in B2B status %s", async (status) => {
      const currentUser = user({ id: 30, dropiRole: "delivery_partner", isVerified: true });
      const deps = dependencies(currentUser, { ...resource, status });

      const result = await authorizeTrackingSession(
        { token: "valid-token", target: "b2b", resourceId: 71, mode: "pilot" },
        deps,
      );

      expect(result.pilotId).toBe(30);
      expect(result.notificationRecipientId).toBe(44);
      expect(result.resourceId).toBe(71);
    },
  );
});

describe("live-tracking error contract", () => {
  it("uses typed access errors for policy failures", () => {
    const error = new TrackingAccessError("FORBIDDEN", "denied");
    expect(error.name).toBe("TrackingAccessError");
    expect(error.code).toBe("FORBIDDEN");
  });
});

describe("Marketplace courier vehicle authority", () => {
  const order = {
    id: 51, orderUid: "test-order", pilotId: 30, status: "in_execution", items: [],
  } as const;
  const delivery = { orderId: 51, pilotId: 30, droneId: "recorded-drone", status: "in_flight" } as const;
  const target: TrackingResource = {
    target: "order", id: order.id, customerId: 10, merchantId: 20, assignedPilotId: order.pilotId,
  };
  const pilotSession = { token: "valid-token", target: "order", resourceId: order.id, mode: "pilot" } as const;

  it("uses the legacy drone record only for the same order and assigned pilot", () => {
    expect(readCourierTransport(order)).toBeNull();
    expect(readCourierTransport(order, { ...delivery, droneId: " " })).toBeNull();
    expect(readCourierTransport(order, { ...delivery, droneId: " \u200B\u2060\uFE0F " })).toBeNull();
    expect(readCourierTransport(order, { ...delivery, orderId: 72 })).toBeNull();
    expect(readCourierTransport(order, { ...delivery, pilotId: 42 })).toBeNull();
    for (const status of ["stopped", "fallback", "pre_flight", "completed"] as const) {
      expect(readCourierTransport(order, { ...delivery, status })).toBeNull();
    }
    expect(readCourierTransport({ ...order, status: "accepted" }, { ...delivery, status: "pre_flight" })?.vehicleType).toBe("drone");
    expect(readCourierTransport(order, delivery)).toEqual({
      vehicleType: "drone", vehicleId: "recorded-drone", fixture: null,
    });
  });

  it("keeps the owner QA ground vehicle scoped to its fixture and designated pilot", () => {
    const items = [{ ownerQaFixture: {
      issue: 380, kind: "terrestrial", targetPilotId: 30, deliveryMode: "terrestrial",
      vehicleType: "van", label: "QA van", vehicleId: "qa-van",
    } }];
    const fixture = { ...order, items, orderUid: "QA380-C1-TERRESTRIAL" };
    expect(readCourierTransport({ ...order, items })).toBeNull();
    expect(readCourierTransport({ ...fixture, pilotId: 42 })).toBeNull();
    expect(readCourierTransport({ ...fixture, pilotId: null, status: "ready" })?.vehicleType).toBe("van");
    expect(readCourierTransport(fixture)?.vehicleType).toBe("van");
    expect(readCourierTransport({ ...fixture, status: "fallback" })).toBeNull();
  });

  it("rejects GPS broadcasting for the assigned pilot when there is no recorded vehicle", async () => {
    const deps = dependencies(user({ id: order.pilotId, dropiRole: "delivery_partner" }), target);
    await expect(authorizeTrackingSession(pilotSession, deps)).rejects.toMatchObject({
      code: "VEHICLE_ASSIGNMENT_UNAVAILABLE",
    });
    expect(deps.loadMarketplacePilotVehicle).toHaveBeenCalledWith(order.id, order.pilotId);
  });

  it("uses the server's recorded vehicle for the authorized pilot and leaves subscriber access independent", async () => {
    const pilotDeps = dependencies(user({ id: order.pilotId, dropiRole: "delivery_partner" }), target);
    pilotDeps.loadMarketplacePilotVehicle.mockResolvedValue("van");
    await expect(authorizeTrackingSession(pilotSession, pilotDeps)).resolves.toMatchObject({
      marketplaceVehicleType: "van",
    });
    const subscriberDeps = dependencies(user({ id: 10 }), target);
    await expect(authorizeTrackingSession({ ...pilotSession, mode: "subscriber" }, subscriberDeps)).resolves.toMatchObject({
      marketplaceVehicleType: null,
    });
    expect(subscriberDeps.loadMarketplacePilotVehicle).not.toHaveBeenCalled();
  });
});
