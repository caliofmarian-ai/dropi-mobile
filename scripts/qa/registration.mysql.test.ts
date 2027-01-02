import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import sharp from "sharp";
import { and, eq, inArray, max, sql } from "drizzle-orm";
import { MySqlSelectBase, MySqlUpdateBase } from "drizzle-orm/mysql-core";
import { p2pParcelRequests } from "../../drizzle/p2p-schema";
import { deliveryProofs, operationalEvidenceEvents } from "../../drizzle/operational-trace-schema";
import {
  auditLogs, b2bDeliveries, deliveries, deliveryBadges, inAppNotifications, notificationPreferences, orders, pilotProfiles, productReviews, products,
  savedAccountAddresses, stores, users, verifications,
} from "../../drizzle/schema";
import bcrypt from "bcryptjs";
import { createTRPCClient, httpLink } from "@trpc/client";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import superjson from "superjson";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createContext, type TrpcContext } from "../../server/_core/context";
import { sdk } from "../../server/_core/sdk";
import { sendPlatformEmail } from "../../server/_core/mail";
import { notifyOwner } from "../../server/_core/notification";
import { hashOneTimeCode } from "../../server/account-lifecycle";
import { createUser, getDb, getUserById } from "../../server/db";
import { createBulkNotifications, createInAppNotification } from "../../server/create-notification";
import { recordTelemetrySample } from "../../server/operational-trace-service";
import { sendVerificationPush } from "../../server/preference-aware-push";
import { getPushProviderStatus, sendPushToUser } from "../../server/push-notifications";
import {
  authorizeTrackingSession,
  isB2bBroadcastCurrent,
  isTrackingSessionCurrent,
  isTrackingSubscriberCurrent,
  loadMarketplacePilotVehicle,
} from "../../server/live-tracking-access";
import { canPilotKeepBroadcasting } from "../../server/pilot-operational-verification";
import { appRouter, type AppRouter } from "../../server/routers";
import { registerDropiMediaRoutes } from "../../server/dropi-media";
import { createRestGateway } from "../../server/rest-gateway";

// Capture outbound test mail. HTTP, sessions, the router and the migrated SQL database are real.
vi.mock("../../server/_core/mail", async (original) => ({
  ...(await original<typeof import("../../server/_core/mail")>()), sendPlatformEmail: vi.fn(),
}));
vi.mock("../../server/_core/notification", () => ({ notifyOwner: vi.fn().mockResolvedValue(true) }));
vi.mock("../../server/push-notifications", async (original) => {
  const push = await original<typeof import("../../server/push-notifications")>();
  return {
    ...push,
    getPushProviderStatus: vi.fn(push.getPushProviderStatus),
    sendPushToUser: vi.fn().mockResolvedValue(0),
  };
});
const mail = vi.mocked(sendPlatformEmail);
const app = express();
app.use(express.json());
registerDropiMediaRoutes(app);
app.use("/api/v1", createRestGateway());
app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
const server = createServer(app);

beforeAll(async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toBe("/dropi_registration_qa");
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});
afterAll(async () => {
  if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
});

function client(token?: string, transport?: typeof fetch) {
  const { port } = server.address() as AddressInfo;
  return createTRPCClient<AppRouter>({ links: [httpLink({
    url: `http://127.0.0.1:${port}/api/trpc`, transformer: superjson,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    fetch: transport,
  })] });
}

const profileKeys = [
  "id", "openId", "name", "email", "username", "loginMethod", "role", "dropiRole", "channel",
  "zone", "isActive", "isVerified", "emailVerified", "profilePhotoUrl", "isAIAgent", "agentMode",
  "humanPairId", "createdAt", "updatedAt", "lastSignedIn",
].sort();

function expectAccountProfile(value: unknown, email: string) {
  expect(value).toMatchObject({ email });
  expect(Object.keys(value as object).sort()).toEqual(profileKeys);
}

it.each([true, false])("registers and verifies a customer when first delivery succeeds=%s", async (firstDeliverySucceeds) => {
  mail.mockReset().mockResolvedValue(true).mockResolvedValueOnce(firstDeliverySucceeds);
  const email = `registration-${randomUUID()}@example.invalid`;
  const password = `Qa1${randomBytes(18).toString("hex")}`;
  const displayCurrency = firstDeliverySucceeds ? "PHP" : undefined;
  const register = client().dropiAuth.register;
  const details = { name: "QA customer", email, password, dropiRole: "customer", channel: "C1", displayCurrency } as const;
  const parcelZone = "Isolated parcel location QA";
  const expectedZone = firstDeliverySucceeds ? parcelZone : null;
  if (firstDeliverySucceeds) {
    await expect(register.mutate({ ...details, zone: "Z".repeat(101) })).rejects.toMatchObject({
      data: { code: "BAD_REQUEST" },
      message: "Marketplace zone exceeds 100 characters.",
    });
    await expect(register.mutate({ ...details, zone: " \u00a0\u200b\u2060 " })).rejects.toMatchObject({
      data: { code: "BAD_REQUEST" },
      message: "Enter a readable operating zone.",
    });
    expect(mail).not.toHaveBeenCalled();
    const database = (await getDb())!;
    expect(await database.select({ id: users.id }).from(users).where(eq(users.email, email))).toEqual([]);
  }
  const registration = await register.mutate({
    ...details, zone: firstDeliverySucceeds ? "  Isolated   parcel location QA  " : undefined,
  });
  expect(registration.token).toBeTruthy();
  expect(registration.emailVerificationSent).toBe(firstDeliverySucceeds);
  expect(registration.accountPendingApproval).toBe(false);
  expectAccountProfile(registration.user, email);
  expect(registration.user?.zone).toBe(expectedZone);
  let account = client(registration.token!);
  expectAccountProfile(await account.dropiAuth.me.query(), email);
  const scope = { expectedUserId: registration.user!.id };
  if (firstDeliverySucceeds) {
    await expect(account.dropiAuth.profileLanguage.query(scope)).resolves.toEqual({ profileLanguage: "en" });
    await expect(account.dropiAuth.setProfileLanguage.mutate({ ...scope, profileLanguage: "de" as "en" }))
      .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
    await expect(account.dropiAuth.setProfileLanguage.mutate({ ...scope, expectedUserId: scope.expectedUserId + 1, profileLanguage: "ro" }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(account.dropiAuth.setProfileLanguage.mutate({ ...scope, profileLanguage: "ro" }))
      .resolves.toEqual({ profileLanguage: "ro" });
  }
  expect(await account.dropiAuth.currencyPreference.query(scope)).toEqual({ displayCurrency: displayCurrency ?? null });
  await expect(account.dropiAuth.setCurrencyPreference.mutate({ ...scope, displayCurrency: "BTC" as "PHP" }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  expect(await account.dropiAuth.setCurrencyPreference.mutate({ ...scope, displayCurrency: "EUR" }))
    .toEqual({ displayCurrency: "EUR" });
  expectAccountProfile(await account.auth.me.query(), email);
  expect(await client().auth.me.query()).toBeNull();
  const profilePhotoUrl = "/api/media/profile-photos/isolated-registration-fixture.png";
  await expect(account.dropiAuth.updateProfile.mutate({ profilePhotoUrl })).resolves.toMatchObject({ profilePhotoUrl });
  const updated = await account.dropiAuth.updateProfile.mutate({ name: "Updated QA customer" });
  expectAccountProfile(updated, email);
  expect(updated).toMatchObject({ name: "Updated QA customer", profilePhotoUrl });
  if (firstDeliverySucceeds) {
    const database = (await getDb())!;
    const customer = await getUserById(scope.expectedUserId);
    expect(customer?.isActive).toBe(true);
    const admitted = appRouter.createCaller({
      user: customer, session: null, req: { headers: {} }, res: {},
    } as TrpcContext);
    const owner = eq(users.id, scope.expectedUserId);
    await database.update(users).set({ isActive: false }).where(owner);
    try {
      await expect(admitted.dropiAuth.updateProfile({ profilePhotoUrl: "" }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(admitted.dropiAuth.updateProfile({}))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      await database.update(users).set({ isActive: true }).where(owner);
    }
    await expect(account.dropiAuth.me.query()).resolves.toMatchObject({
      name: "Updated QA customer", profilePhotoUrl,
    });
    const otherPhoto = "/api/media/profile-photos/isolated-second-fixture.png";
    const [removed, replaced] = await Promise.all([
      account.dropiAuth.updateProfile.mutate({ profilePhotoUrl: "" }),
      account.dropiAuth.updateProfile.mutate({ profilePhotoUrl: otherPhoto }),
    ]);
    expect(removed.profilePhotoUrl).toBeNull();
    expect(replaced.profilePhotoUrl).toBe(otherPhoto);
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    await expect(account.dropiAuth.updateProfile.mutate({ profilePhotoUrl: "" })).resolves.toMatchObject({
      name: "Updated QA customer", profilePhotoUrl: null,
    });
  }
  await expect(account.dropiAuth.me.query()).resolves.toMatchObject({ profilePhotoUrl: null });
  if (!firstDeliverySucceeds) {
    expect((await getUserById(registration.user!.id))?.emailVerifyToken).toBeNull();
    await account.dropiAuth.logout.mutate();
    await expect(account.dropiAuth.resendVerificationCode.mutate()).rejects.toThrow();
    expect(mail).toHaveBeenCalledTimes(1);
    const pending = await client().dropiAuth.login.mutate({ identifier: email, password });
    expect(pending.user).toMatchObject({ id: registration.user!.id, emailVerified: false });
    account = client(pending.token);
    mail.mockResolvedValueOnce(false);
    await expect(account.dropiAuth.resendVerificationCode.mutate()).rejects.toThrow("Unable to send verification code");
    expect((await getUserById(registration.user!.id))?.emailVerifyToken).toBeNull();
    expect((await account.dropiAuth.resendVerificationCode.mutate()).alreadyVerified).toBe(false);
  }
  const message = mail.mock.lastCall?.[0];
  expect(message?.to).toBe(email);
  const code = message?.html.match(/>\s*(\d{6})\s*<\//)?.[1];
  expect(code).toBeTruthy();
  const user = await getUserById(registration.user!.id);
  expect(user?.emailVerifyToken).toEqual(hashOneTimeCode("email-verification", code!));
  expect(user?.emailVerifyExpires!.getTime()).toBeGreaterThan(Date.now());
  expect((await account.dropiAuth.verifyEmail.mutate({ code: code! })).success).toBe(true);
  expect((await account.dropiAuth.resendVerificationCode.mutate()).alreadyVerified).toBe(true);
  await account.dropiAuth.logout.mutate();
  const login = await client().dropiAuth.login.mutate({ identifier: email, password });
  expect(login.user?.profilePhotoUrl).toBeNull();
  expectAccountProfile(login.user, email);
  expect(login.user?.id).toBe(registration.user!.id);
  expect(login.user?.zone).toBe(expectedZone);
  expect((await client(login.token).dropiAuth.me.query())?.emailVerified).toBeTruthy();
  const reopened = client(login.token);
  if (firstDeliverySucceeds) {
    await expect(reopened.dropiAuth.profileLanguage.query(scope)).resolves.toEqual({ profileLanguage: "ro" });
    await expect(reopened.dropiAuth.setProfileLanguage.mutate({ ...scope, profileLanguage: "tl" }))
      .resolves.toEqual({ profileLanguage: "tl" });
    expect(JSON.parse((await reopened.privacy.subjectExport.query()).content).identity.profileLanguage).toBe("tl");
  }
  expect(await reopened.dropiAuth.currencyPreference.query(scope)).toEqual({ displayCurrency: "EUR" });
  expect(await reopened.dropiAuth.setCurrencyPreference.mutate({ ...scope, displayCurrency: null }))
    .toEqual({ displayCurrency: null });
  expect(await reopened.dropiAuth.currencyPreference.query(scope)).toEqual({ displayCurrency: null });
  expect((await getUserById(scope.expectedUserId))?.displayCurrency).toBeNull();

  if (firstDeliverySucceeds) {
    const secondLogin = await client().dropiAuth.login.mutate({ identifier: email, password });
    const secondSession = client(secondLogin.token);
    let signalFirstWrite!: () => void;
    let allowFirstConfirmation!: () => void;
    const firstWrite = new Promise<void>((resolve) => { signalFirstWrite = resolve; });
    const firstConfirmation = new Promise<void>((resolve) => { allowFirstConfirmation = resolve; });
    const prepareUpdate = MySqlUpdateBase.prototype.prepare;
    const holdFirstWrite = vi.spyOn(MySqlUpdateBase.prototype, "prepare").mockImplementation(function (this: typeof MySqlUpdateBase.prototype) {
      const prepared = prepareUpdate.call(this);
      const { sql: statement, params } = this.toSQL();
      if (statement.startsWith("update `users` set `displayCurrency`") && params[0] === "USD") {
        const execute = prepared.execute.bind(prepared);
        vi.spyOn(prepared, "execute").mockImplementation(async (values) => {
          const result = await execute(values);
          signalFirstWrite();
          await firstConfirmation;
          return result;
        });
      }
      return prepared;
    });
    try {
      const first = reopened.dropiAuth.setCurrencyPreference.mutate({ ...scope, displayCurrency: "USD" });
      await Promise.race([
        firstWrite,
        first.then(() => { throw new Error("The first currency write was not intercepted."); }),
      ]);
      const second = secondSession.dropiAuth.setCurrencyPreference.mutate({ ...scope, displayCurrency: "PHP" });
      // Give a concurrent request a chance to finish while the first write awaits confirmation.
      await Promise.race([second, delay(300)]);
      allowFirstConfirmation();
      await expect(Promise.all([first, second])).resolves.toEqual([
        { displayCurrency: "USD" }, { displayCurrency: "PHP" },
      ]);
      await expect(reopened.dropiAuth.currencyPreference.query(scope)).resolves.toEqual({ displayCurrency: "PHP" });
      await expect(reopened.dropiAuth.setCurrencyPreference.mutate({ ...scope, displayCurrency: "PHP" }))
        .resolves.toEqual({ displayCurrency: "PHP" });
    } finally {
      allowFirstConfirmation();
      holdFirstWrite.mockRestore();
    }

    const parcel = {
      viewerId: scope.expectedUserId,
      pickupAddress: "Synthetic pickup address",
      deliveryAddress: "Synthetic delivery address",
      packageDescription: "Synthetic parcel",
      zone: parcelZone,
      weightGrams: 250,
    };
    const pickupLocation = { latitude: 0, longitude: 123.123456 };
    const deliveryLocation = { latitude: -30.123456, longitude: 0 };
    await expect(reopened.p2p.createPrivateParcel.mutate({ ...parcel, pickupLocation: { latitude: 91, longitude: 20 } }))
      .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
    await expect(reopened.p2p.createPrivateParcel.mutate({ ...parcel, viewerId: undefined, pickupLocation }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    const saved = await reopened.p2p.createPrivateParcel.mutate({ ...parcel, pickupLocation, deliveryLocation });
    const historyKey = { viewerId: parcel.viewerId, includeLocations: true };
    const history = await reopened.p2p.myPrivateParcels.query(historyKey);
    expect(history).toContainEqual(expect.objectContaining({
      requestUid: saved.requestUid,
      pickupAddress: parcel.pickupAddress,
      deliveryAddress: parcel.deliveryAddress,
      pickupLocation: { latitude: 0, longitude: 123.12346 },
      deliveryLocation: { latitude: -30.12346, longitude: 0 },
    }));
    expect(await reopened.p2p.myPrivateParcels.query()).toContainEqual(expect.objectContaining({
      requestUid: saved.requestUid, pickupLocation: null, deliveryLocation: null,
    }));
    expect(await reopened.p2p.myPrivateParcels.query({ ...historyKey, includeLocations: false }))
      .toContainEqual(expect.objectContaining({
        requestUid: saved.requestUid,
        pickupAddress: parcel.pickupAddress,
        deliveryAddress: parcel.deliveryAddress,
        pickupLocation: null,
        deliveryLocation: null,
      }));
    await expect(client().p2p.myPrivateParcels.query(historyKey)).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
    expect((await client().p2p.publicCommunityOffers.query({ zone: parcel.zone })).offers).toEqual([]);

    const legacy = await reopened.p2p.createPrivateParcel.mutate({ ...parcel, viewerId: undefined });
    expect(await reopened.p2p.myPrivateParcels.query(historyKey)).toContainEqual(expect.objectContaining({
      requestUid: legacy.requestUid, pickupLocation: null, deliveryLocation: null,
    }));

    // Simulate two distinct requests in one database second and a later
    // inserted historical row. The ID only breaks a timestamp tie.
    const historical = await reopened.p2p.createPrivateParcel.mutate(parcel);
    const sameSecond = new Date("2026-01-03T08:30:01Z");
    const earlier = new Date(sameSecond.getTime() - 1000);
    const store = (await getDb())!;
    const setLegacyParcelLocations = (locations: {
      pickupLocation?: ReturnType<typeof sql>;
      deliveryLocation?: ReturnType<typeof sql>;
    }) => store.update(p2pParcelRequests).set(locations).where(eq(p2pParcelRequests.id, saved.requestId));

    await setLegacyParcelLocations({ pickupLocation: sql`JSON_OBJECT('latitude', '0', 'longitude', 123)` });
    await expect(reopened.p2p.myPrivateParcels.query(historyKey)).resolves.toContainEqual(expect.objectContaining({
      requestUid: saved.requestUid, pickupAddress: parcel.pickupAddress, pickupLocation: null,
      deliveryLocation: { latitude: -30.12346, longitude: 0 },
    }));
    await setLegacyParcelLocations({
      pickupLocation: sql`JSON_OBJECT('latitude', 0, 'longitude', 123.12346)`,
      deliveryLocation: sql`JSON_OBJECT('latitude', -91, 'longitude', 0)`,
    });
    await expect(reopened.p2p.myPrivateParcels.query(historyKey)).resolves.toContainEqual(expect.objectContaining({
      requestUid: saved.requestUid, deliveryAddress: parcel.deliveryAddress, deliveryLocation: null,
      pickupLocation: { latitude: 0, longitude: 123.12346 },
    }));
    await setLegacyParcelLocations({ deliveryLocation: sql`JSON_OBJECT('latitude', -30.12346, 'longitude', 0)` });

    const savedParcel = eq(p2pParcelRequests.id, saved.requestId);
    const invisibleAddress = " \u00a0\u200b\u2060 ";
    const readableDeliveryAddress = "Șoseaua Brăilei  12";
    await store.update(p2pParcelRequests).set({ pickupAddress: invisibleAddress, deliveryAddress: readableDeliveryAddress })
      .where(savedParcel);
    await expect(reopened.p2p.myPrivateParcels.query(historyKey)).resolves.toContainEqual(expect.objectContaining({
      requestUid: saved.requestUid, pickupLocation: null,
      deliveryAddress: readableDeliveryAddress, deliveryLocation: { latitude: -30.12346, longitude: 0 },
    }));
    await store.update(p2pParcelRequests).set({ pickupAddress: parcel.pickupAddress, deliveryAddress: invisibleAddress })
      .where(savedParcel);
    await expect(reopened.p2p.myPrivateParcels.query(historyKey)).resolves.toContainEqual(expect.objectContaining({
      requestUid: saved.requestUid, pickupAddress: parcel.pickupAddress,
      pickupLocation: { latitude: 0, longitude: 123.12346 }, deliveryLocation: null,
    }));
    await expect(store.select({ pickup: p2pParcelRequests.pickupLocation, delivery: p2pParcelRequests.deliveryLocation })
      .from(p2pParcelRequests).where(savedParcel)).resolves.toEqual([{
      pickup: { latitude: 0, longitude: 123.12346 }, delivery: { latitude: -30.12346, longitude: 0 },
    }]);
    await store.update(p2pParcelRequests).set({ deliveryAddress: parcel.deliveryAddress }).where(savedParcel);

    await store.update(p2pParcelRequests).set({ createdAt: sameSecond })
      .where(inArray(p2pParcelRequests.id, [saved.requestId, legacy.requestId]));
    await store.update(p2pParcelRequests).set({ createdAt: earlier })
      .where(eq(p2pParcelRequests.id, historical.requestId));
    const orderedIds = [legacy.requestId, saved.requestId, historical.requestId];
    expect((await reopened.p2p.myPrivateParcels.query(historyKey)).map(({ id }) => id)).toEqual(orderedIds);
    expect((await reopened.p2p.myPrivateParcels.query()).map(({ id }) => id)).toEqual(orderedIds);
  }
  expect(await getUserById(registration.user!.id)).toMatchObject({ emailVerifyToken: null, emailVerifyExpires: null });
});

it("keeps the accepted retry usable when an earlier provider call fails late", async () => {
  mail.mockReset().mockResolvedValue(false);
  const email = `retry-${randomUUID()}@example.invalid`;
  const password = `Qa1${randomBytes(18).toString("hex")}`;
  const registration = await client().dropiAuth.register.mutate({ name: "Retry QA", email, password, dropiRole: "customer", channel: "C1" });
  const account = client(registration.token!);
  const id = registration.user!.id;

  let started!: () => void;
  let finish!: (accepted: boolean) => void;
  const providerStarted = new Promise<void>((resolve) => { started = resolve; });
  const delayedResult = new Promise<boolean>((resolve) => { finish = resolve; });
  mail.mockReset().mockResolvedValue(true).mockImplementationOnce(() => {
    started();
    return delayedResult;
  });
  const first = account.dropiAuth.resendVerificationCode.mutate().catch((error: Error) => error);

  try {
    await providerStarted;
    await expect(account.dropiAuth.resendVerificationCode.mutate()).rejects.toThrow();
    expect(mail).toHaveBeenCalledTimes(1);

    // Advance the persisted issuance window so two clients can try to reserve a new code.
    const db = (await getDb())!;
    await db.update(users).set({ emailVerifyExpires: new Date(Date.now() + 27 * 60000) }).where(eq(users.id, id));
    const retries = await Promise.allSettled([
      account.dropiAuth.resendVerificationCode.mutate(),
      account.dropiAuth.resendVerificationCode.mutate(),
    ]);
    expect(retries.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(mail).toHaveBeenCalledTimes(2);
    const code = mail.mock.lastCall?.[0].html.match(/>\s*(\d{6})\s*<\//)?.[1];
    expect(code).toBeTruthy();
    const acceptedDigest = hashOneTimeCode("email-verification", code!);

    finish(false);
    expect(await first).toBeInstanceOf(Error);
    expect((await getUserById(id))?.emailVerifyToken).toBe(acceptedDigest);
    expect((await account.dropiAuth.verifyEmail.mutate({ code: code! })).success).toBe(true);
    expect((await getUserById(id))?.emailVerified).toBe(true);
  } finally {
    finish(false);
    await first;
  }
});

it("keeps operational applicants signed out when verification email fails", async () => {
  mail.mockReset().mockResolvedValue(false);
  const email = `qa-applicant-${randomUUID()}@example.invalid`;
  const password = `Qa1${randomBytes(18).toString("hex")}`;
  const result = await client().dropiAuth.register.mutate({ name: "QA applicant", email, password, dropiRole: "operations_manager", channel: "C2" });
  expect(result).toMatchObject({ accountPendingApproval: true, emailVerificationRequired: false, emailVerificationSent: false, token: null });
  expect(result.user).toMatchObject({ isActive: false, email });
  await expect(client().dropiAuth.login.mutate({ identifier: email, password })).rejects.toThrow();
});

it("scopes tracking stops to participants and sorts assigned B2B missions by latest update", async () => {
  const password = `Qa1${randomBytes(18).toString("hex")}`;
  const passwordHash = await bcrypt.hash(password, 4);
  const zone = "Isolated B2B tracking QA";
  async function session(dropiRole: string, channel: string = "C1") {
    const email = `qa-b2b-${randomUUID()}@example.invalid`;
    const user = await createUser({ email, name: "Synthetic B2B tracking identity", passwordHash, dropiRole, channel, zone });
    const login = await client().dropiAuth.login.mutate({ identifier: email, password });
    return { id: user.id, api: client(login.token), token: login.token };
  }
  const [owner, courier, outsider, crossChannel, admin] = await Promise.all([
    session("merchant"), session("delivery_partner"), session("merchant"),
    session("delivery_partner", "C2"), session("system_administrator", "ADMIN"),
  ]);
  const db = (await getDb())!;
  const [store] = await db.insert(stores).values({ ownerId: owner.id, name: "Synthetic B2B store", type: "external", zone, category: "Other" }).$returningId();
  const [mission] = await db.insert(b2bDeliveries).values({
    storeId: store.id, externalOrderId: randomUUID(), trackingCode: randomUUID(),
    pickupAddress: " Synthetic B2B pickup ", deliveryAddress: "Synthetic B2B destination",
    pickupContactName: "Synthetic contact", deliveryNotes: "Synthetic notes",
    deliveryMode: "terrestrial", status: "in_transit", assignedPilotId: courier.id,
  }).$returningId();
  const missionList = () => courier.api.operations.myPilotMissions.query({ viewerId: courier.id });
  const missionDetails = () => courier.api.operations.myPilotMissionById.query({ id: mission.id, viewerId: courier.id });
  const savedStops = {
    id: mission.id, pickupZone: "Synthetic B2B pickup", deliveryZone: "Synthetic B2B destination",
    merchantName: "Synthetic B2B store",
  };
  await expect(missionList()).resolves.toMatchObject({ missions: [savedStops] });
  await expect(missionDetails()).resolves.toMatchObject(savedStops);
  try {
    await db.update(stores).set({ name: "  Renamed synthetic B2B store  " }).where(eq(stores.id, store.id));
    const renamed = { ...savedStops, merchantName: "Renamed synthetic B2B store" };
    await expect(missionList()).resolves.toMatchObject({ missions: [renamed] });
    await expect(missionDetails()).resolves.toMatchObject(renamed);
    await db.update(stores).set({ name: " \u00a0\u200b\u2060 " }).where(eq(stores.id, store.id));
    const unnamed = { ...savedStops, merchantName: `Store #${store.id}` };
    await expect(missionList()).resolves.toMatchObject({ missions: [unnamed] });
    await expect(missionDetails()).resolves.toMatchObject(unnamed);
  } finally {
    await db.update(stores).set({ name: savedStops.merchantName }).where(eq(stores.id, store.id));
  }

  await db.update(b2bDeliveries).set({ deliveryAddress: " \u00a0\u200b\u2060 " }).where(eq(b2bDeliveries.id, mission.id));
  const missingDestination = { ...savedStops, deliveryZone: "" };
  await expect(missionList()).resolves.toMatchObject({ missions: [missingDestination] });
  await expect(missionDetails()).resolves.toMatchObject(missingDestination);
  await db.update(b2bDeliveries).set({ deliveryAddress: "Synthetic B2B destination" }).where(eq(b2bDeliveries.id, mission.id));

  await db.update(b2bDeliveries).set({ status: "pending", assignedPilotId: null }).where(eq(b2bDeliveries.id, mission.id));
  await expect(missionList()).resolves.toEqual({ missions: [] });
  await expect(missionDetails()).resolves.toBeNull();

  await db.update(b2bDeliveries).set({ status: "in_transit", assignedPilotId: courier.id }).where(eq(b2bDeliveries.id, mission.id));
  await expect(missionList()).resolves.toMatchObject({ missions: [savedStops] });
  await expect(missionDetails()).resolves.toMatchObject(savedStops);

  const courierBeforeActiveRead = (await getUserById(courier.id))!;
  const adminBeforeActiveRead = (await getUserById(admin.id))!;
  const admittedMissionReader = (user: typeof courierBeforeActiveRead) => appRouter.createCaller({
    user, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const courierReads = admittedMissionReader(courierBeforeActiveRead);
  const adminReads = admittedMissionReader(adminBeforeActiveRead);
  const courierMissionScope = { id: mission.id, viewerId: courier.id };
  const adminMissionScope = { id: mission.id, viewerId: admin.id };
  const activeMissionList = await missionList();
  const activeMissionDetail = await missionDetails();
  const courierAccountForActiveRead = eq(users.id, courier.id);
  const adminAccountForActiveRead = eq(users.id, admin.id);
  await expect(adminReads.myPilotMissionById(adminMissionScope)).resolves.toEqual(activeMissionDetail);
  try {
    await db.update(users).set({ isActive: false }).where(courierAccountForActiveRead);
    await expect(courierReads.myPilotMissions()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(courierReads.myPilotMissionById(courierMissionScope)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ isActive: true, dropiRole: "customer" }).where(courierAccountForActiveRead);
    await expect(courierReads.myPilotMissions({ viewerId: courier.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(courierReads.myPilotMissionById(courierMissionScope)).rejects.toMatchObject({ code: "FORBIDDEN" });

    await db.update(users).set({ role: "user", dropiRole: "delivery_partner" }).where(adminAccountForActiveRead);
    await expect(adminReads.myPilotMissionById(adminMissionScope)).resolves.toBeNull();
  } finally {
    await db.update(users).set({
      isActive: courierBeforeActiveRead.isActive, dropiRole: courierBeforeActiveRead.dropiRole,
    }).where(courierAccountForActiveRead);
    await db.update(users).set({
      role: adminBeforeActiveRead.role, dropiRole: adminBeforeActiveRead.dropiRole,
    }).where(adminAccountForActiveRead);
  }
  await expect(missionList()).resolves.toEqual(activeMissionList);
  await expect(missionDetails()).resolves.toEqual(activeMissionDetail);
  await expect(adminReads.myPilotMissionById(adminMissionScope)).resolves.toEqual(activeMissionDetail);

  const scope = (viewerId: number) => ({ deliveryId: mission.id, viewerId });
  const read = ({ api, id }: typeof owner) => api.operations.myB2bTrackingStops.query(scope(id));
  const expected = {
    pickup: "Synthetic B2B pickup",
    destination: "Synthetic B2B destination",
    recordedDeliveryMode: "terrestrial",
    recordedVehicleType: null,
  };

  await Promise.all([
    expect(client().operations.myB2bTrackingStops.query(scope(owner.id)))
      .rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } }),
    expect(owner.api.operations.myB2bTrackingStops.query(scope(courier.id)))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
    expect(read(admin)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
  ]);
  const phantom = await admin.api.adminAuth.phantomLogin.mutate({ targetUserId: owner.id });
  await Promise.all([
    expect(client(phantom.token).operations.myB2bTrackingStops.query(scope(owner.id)))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
    expect(read(outsider)).resolves.toBeNull(),
  ]);
  const ownerDeliveries = await owner.api.b2bDelivery.list.query({ viewerId: owner.id, status: "in_transit" });
  expect(ownerDeliveries.deliveries).toEqual([expect.objectContaining({
    id: mission.id, status: "in_transit", actualPickupAt: null, actualDeliveryAt: null,
  })]);
  await Promise.all([
    expect(owner.api.b2bDelivery.list.query()).resolves.toEqual(ownerDeliveries),
    expect(outsider.api.b2bDelivery.list.query({ viewerId: outsider.id })).resolves.toEqual({ deliveries: [], total: 0 }),
    expect(outsider.api.b2bDelivery.list.query({ viewerId: owner.id })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
    expect(client(phantom.token).b2bDelivery.list.query({ viewerId: owner.id })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
  ]);

  const [original] = await db.select({ createdAt: b2bDeliveries.createdAt })
    .from(b2bDeliveries).where(eq(b2bDeliveries.id, mission.id));
  const [tiedOrder] = await db.insert(b2bDeliveries).values({
    storeId: store.id, externalOrderId: randomUUID(), trackingCode: randomUUID(),
    pickupAddress: "Another synthetic pickup", deliveryAddress: "Another synthetic destination",
    status: "in_transit", createdAt: original.createdAt,
  }).$returningId();
  const orderPage = (page: number) => owner.api.b2bDelivery.list.query({
    viewerId: owner.id, status: "in_transit", limit: 1, page,
  });
  await expect(orderPage(1)).resolves.toMatchObject({ deliveries: [{ id: tiedOrder.id }], total: 2 });
  await expect(orderPage(2)).resolves.toMatchObject({ deliveries: [{ id: mission.id }], total: 2 });

  const b2bListOwner = (await getUserById(owner.id))!;
  const b2bListSession = await sdk.getPersistedSessionForToken(owner.token);
  const admittedB2bList = appRouter.createCaller({
    user: b2bListOwner, session: b2bListSession, req: { headers: {} }, res: {},
  } as TrpcContext).b2bDelivery.list;
  const secondB2bPage = { viewerId: owner.id, status: "in_transit" as const, limit: 1, page: 2 };
  const b2bListAccount = eq(users.id, owner.id);
  try {
    await db.update(users).set({ isActive: false }).where(b2bListAccount);
    await expect(admittedB2bList(secondB2bPage)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedB2bList()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ isActive: true, dropiRole: "customer" }).where(b2bListAccount);
    await expect(admittedB2bList(secondB2bPage)).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await db.update(users).set({
      isActive: b2bListOwner.isActive, dropiRole: b2bListOwner.dropiRole,
    }).where(b2bListAccount);
  }
  await expect(admittedB2bList(secondB2bPage)).resolves.toEqual(await orderPage(2));

  try {
    await db.update(stores).set({ ownerId: outsider.id }).where(eq(stores.id, store.id));
    await expect(admittedB2bList(secondB2bPage)).resolves.toEqual({ deliveries: [], total: 0 });
  } finally {
    await db.update(stores).set({ ownerId: owner.id }).where(eq(stores.id, store.id));
  }
  await expect(admittedB2bList(secondB2bPage)).resolves.toEqual(await orderPage(2));

  const prepareSelect = MySqlSelectBase.prototype.prepare;
  const completeBeforeCount = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
    if (/^select count\(\*\) from `b2bDeliveries`/.test(this.toSQL().sql)) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await db.update(b2bDeliveries).set({ status: "pending" }).where(eq(b2bDeliveries.id, tiedOrder.id));
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    await expect(orderPage(1)).resolves.toMatchObject({ deliveries: [{ id: tiedOrder.id }], total: 2 });
  } finally {
    completeBeforeCount.mockRestore();
  }
  await expect(orderPage(1)).resolves.toMatchObject({ deliveries: [{ id: mission.id }], total: 1 });
  await expect(orderPage(2)).resolves.toEqual({ deliveries: [], total: 1 });
  await db.delete(b2bDeliveries).where(eq(b2bDeliveries.id, tiedOrder.id));

  const [outsideStore] = await db.insert(stores).values({
    ownerId: outsider.id, name: "Synthetic other B2B store", type: "external", zone, category: "Other",
  }).$returningId();
  const summaryFixture = {
    pickupAddress: "Synthetic summary pickup", deliveryAddress: "Synthetic summary destination",
  };
  const summaryRows = await db.insert(b2bDeliveries).values([
    { storeId: store.id, status: "assigned" as const },
    { storeId: store.id, status: "delivered" as const },
    { storeId: store.id, status: "cancelled" as const },
    { storeId: store.id, status: "failed" as const },
    { storeId: outsideStore.id, status: "delivered" as const },
  ].map((row) => ({
    ...summaryFixture, ...row, externalOrderId: randomUUID(), trackingCode: randomUUID(),
  }))).$returningId();
  try {
    const statusSummary = { active: 2, completed: 1, failedOrCancelled: 2 };
    const summaryScope = { viewerId: owner.id, includeStatusSummary: true, limit: 1 };
    const first = await owner.api.b2bDelivery.list.query(summaryScope);
    expect(first.deliveries).toHaveLength(1);
    expect(first).toMatchObject({ total: 5, statusSummary });
    const filtered = await owner.api.b2bDelivery.list.query({ ...summaryScope, status: "delivered" });
    expect(filtered).toMatchObject({ deliveries: [{ id: summaryRows[1].id }], total: 1, statusSummary });
    await expect(owner.api.b2bDelivery.list.query({ ...summaryScope, status: "delivered", page: 2 }))
      .resolves.toEqual({ deliveries: [], total: 1, statusSummary });
    await expect(owner.api.b2bDelivery.list.query({ status: "delivered" })).resolves.not.toHaveProperty("statusSummary");
    await expect(owner.api.b2bDelivery.list.query({ includeStatusSummary: true }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(client(phantom.token).b2bDelivery.list.query(summaryScope))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  } finally {
    await db.delete(b2bDeliveries).where(inArray(b2bDeliveries.id, summaryRows.map(({ id }) => id)));
    await db.delete(stores).where(eq(stores.id, outsideStore.id));
  }


  await expect(read(owner)).resolves.toEqual(expected);
  await expect(read(courier)).resolves.toEqual(expected);
  const subscribe = (token: string, target: "order" | "b2b", resourceId: number) =>
    authorizeTrackingSession({ token, target, resourceId, mode: "subscriber" });
  const b2bCourierViewer = await subscribe(courier.token, "b2b", mission.id);
  const b2bOwnerViewer = await subscribe(owner.token, "b2b", mission.id);
  await expect(isTrackingSubscriberCurrent(b2bCourierViewer)).resolves.toBe(true);
  const canKeepBroadcasting = () => isB2bBroadcastCurrent(mission.id, courier.id);
  await expect(canKeepBroadcasting()).resolves.toBe(false);
  // Seed reviewed synthetic evidence only in the disposable database. HTTP
  // requests still resolve the courier's eligibility through the normal gate.
  const courierLicenceExpiry = new Date(Date.now() + 86_400_000);
  const [{ id: courierLicenceId }] = await db.insert(verifications).values({
    userId: courier.id, documentType: "driving_license", status: "approved",
    reviewedBy: admin.id, reviewedAt: new Date(), expiryDate: courierLicenceExpiry,
  }).$returningId();
  await expect(canKeepBroadcasting()).resolves.toBe(true);
  try {
    await db.update(verifications).set({ expiryDate: new Date(Date.now() - 86_400_000) })
      .where(eq(verifications.id, courierLicenceId));
    await expect(canKeepBroadcasting()).resolves.toBe(false);
  } finally {
    await db.update(verifications).set({ expiryDate: courierLicenceExpiry }).where(eq(verifications.id, courierLicenceId));
  }
  await expect(canKeepBroadcasting()).resolves.toBe(true);
  try {
    await db.update(users).set({ dropiRole: "merchant" }).where(eq(users.id, courier.id));
    await expect(read(courier)).resolves.toBeNull();
    await expect(subscribe(courier.token, "b2b", mission.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(isTrackingSubscriberCurrent(b2bCourierViewer)).resolves.toBe(false);
    await expect(canKeepBroadcasting()).resolves.toBe(false);
  } finally {
    await db.update(users).set({ dropiRole: "delivery_partner" }).where(eq(users.id, courier.id));
  }
  await expect(isTrackingSubscriberCurrent(b2bCourierViewer)).resolves.toBe(true);

  const [marketplaceOrder] = await db.insert(orders).values({
    orderUid: randomUUID(), customerId: admin.id, merchantId: owner.id, pilotId: courier.id,
    status: "in_execution", pickupAddress: "Synthetic Marketplace pickup", deliveryAddress: "Synthetic Marketplace destination",
  }).$returningId();
  const readMarketplace = ({ api, id }: typeof owner) =>
    api.operations.myMarketplaceTrackingStops.query({ orderId: marketplaceOrder.id, viewerId: id });
  const expectedMarketplace = {
    pickup: "Synthetic Marketplace pickup",
    destination: "Synthetic Marketplace destination",
    recordedDeliveryMode: null,
    recordedVehicleType: null,
  };
  await Promise.all([
    expect(readMarketplace(owner)).resolves.toEqual(expectedMarketplace),
    expect(readMarketplace(courier)).resolves.toEqual(expectedMarketplace),
    expect(readMarketplace(outsider)).resolves.toBeNull(),
  ]);

  const invisibleAddress = " \u200b\u2060 ";
  const recordedAddress = " Șoseaua  Brăilei 12 ";
  const readableAddress = recordedAddress.trim();
  const trackingOrder = eq(orders.id, marketplaceOrder.id);
  const trackingMission = eq(b2bDeliveries.id, mission.id);
  try {
    await Promise.all([
      db.update(orders).set({ pickupAddress: invisibleAddress, deliveryAddress: recordedAddress }).where(trackingOrder),
      db.update(b2bDeliveries).set({ pickupAddress: recordedAddress, deliveryAddress: invisibleAddress }).where(trackingMission),
    ]);
    await Promise.all([
      expect(readMarketplace(owner)).resolves.toEqual({ ...expectedMarketplace, pickup: null, destination: readableAddress }),
      expect(readMarketplace(outsider)).resolves.toBeNull(),
      expect(read(courier)).resolves.toEqual({ ...expected, pickup: readableAddress, destination: null }),
      expect(read(outsider)).resolves.toBeNull(),
    ]);
  } finally {
    await Promise.all([
      db.update(orders).set({ pickupAddress: expectedMarketplace.pickup, deliveryAddress: expectedMarketplace.destination }).where(trackingOrder),
      db.update(b2bDeliveries).set({ pickupAddress: " Synthetic B2B pickup ", deliveryAddress: expected.destination }).where(trackingMission),
    ]);
  }
  const stopsOwner = (await getUserById(owner.id))!;
  const stopsSession = await sdk.getPersistedSessionForToken(owner.token);
  const admittedStops = appRouter.createCaller({
    user: stopsOwner, session: stopsSession, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const readAdmittedB2bStops = () => admittedStops.myB2bTrackingStops(scope(owner.id));
  const readAdmittedMarketplaceStops = () => admittedStops.myMarketplaceTrackingStops({
    orderId: marketplaceOrder.id, viewerId: owner.id,
  });
  const stopsAccount = eq(users.id, owner.id);
  try {
    for (const change of [
      { isActive: false },
      { isActive: true, dropiRole: "customer" },
      { dropiRole: "merchant", channel: "C2" },
    ] as const) {
      await db.update(users).set(change).where(stopsAccount);
      await expect(readAdmittedB2bStops()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(readAdmittedMarketplaceStops()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  } finally {
    await db.update(users).set({
      isActive: stopsOwner.isActive, dropiRole: stopsOwner.dropiRole, channel: stopsOwner.channel,
    }).where(stopsAccount);
  }
  await expect(readAdmittedB2bStops()).resolves.toEqual(expected);
  await expect(readAdmittedMarketplaceStops()).resolves.toEqual(expectedMarketplace);

  const marketplaceViewer = await subscribe(courier.token, "order", marketplaceOrder.id);
  await expect(isTrackingSubscriberCurrent(marketplaceViewer)).resolves.toBe(true);

  await db.update(orders).set({ merchantId: courier.id, pilotId: owner.id }).where(eq(orders.id, marketplaceOrder.id));
  await expect(readMarketplace(owner)).resolves.toBeNull();
  await expect(readMarketplace(courier)).resolves.toBeNull();
  await expect(isTrackingSubscriberCurrent(marketplaceViewer)).resolves.toBe(false);
  await expect(subscribe(owner.token, "order", marketplaceOrder.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(subscribe(courier.token, "order", marketplaceOrder.id)).rejects.toMatchObject({ code: "FORBIDDEN" });

  await db.update(orders).set({ merchantId: owner.id, pilotId: crossChannel.id }).where(eq(orders.id, marketplaceOrder.id));
  await expect(subscribe(crossChannel.token, "order", marketplaceOrder.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(subscribe(owner.token, "order", marketplaceOrder.id)).resolves.toMatchObject({ mode: "subscriber" });
  await expect(isTrackingSubscriberCurrent(marketplaceViewer)).resolves.toBe(false);

  const newOrder = { customerId: admin.id, merchantId: owner.id };
  const [olderReady] = await db.insert(orders).values({
    ...newOrder, orderUid: randomUUID(), status: "ready", createdAt: new Date("2026-01-03T09:00:00Z"),
  }).$returningId();
  const existingOrders = await db.insert(orders).values([
    ...Array.from({ length: 100 }, (_, index) => ({
      ...newOrder, orderUid: randomUUID(), status: index % 2 === 0 ? "completed" as const : "in_execution" as const,
      createdAt: new Date("2026-01-03T10:00:00Z"),
    })),
    { ...newOrder, merchantId: outsider.id, orderUid: randomUUID(), status: "ready", createdAt: new Date("2026-01-03T10:00:00Z") },
  ]).$returningId();
  const merchantQueue = await owner.api.operations.myOrders.query({ viewerId: owner.id, view: "merchant_queue" });
  expect(merchantQueue.orders.map(({ id }) => id)).toEqual([olderReady.id]);
  const legacyMerchant = await owner.api.operations.myOrders.query({ viewerId: owner.id, includeCompleted: true });
  expect(legacyMerchant.orders).toHaveLength(100);
  expect(legacyMerchant.orders.some(({ id }) => id === olderReady.id)).toBe(false);
  const merchantHistory = await owner.api.operations.myOrders.query({ viewerId: owner.id, view: "history" });
  expect(merchantHistory.orders).toHaveLength(50);
  expect(merchantHistory.orders.every(({ status }) => status === "completed")).toBe(true);

  const deliveryStatuses = ["accepted", "in_execution", "fallback"] as const;
  const [foreignDelivery] = await db.insert(orders).values({
    ...newOrder, merchantId: outsider.id, orderUid: randomUUID(), status: "accepted",
  }).$returningId();
  const tiedTime = new Date("2026-01-03T10:00:00Z");
  const extraDeliveries = await db.insert(orders).values(Array.from({ length: 51 }, (_, index) => ({
    ...newOrder, orderUid: randomUUID(), status: deliveryStatuses[index % deliveryStatuses.length], createdAt: tiedTime,
  }))).$returningId();
  const readDeliveries = (cursor?: { createdAt: Date; id: number }) => owner.api.operations.myOrders.query({
    viewerId: owner.id, view: "merchant_delivery", cursor,
  });
  const firstDeliveryPage = await readDeliveries();
  expect(firstDeliveryPage.orders).toHaveLength(100);
  expect(firstDeliveryPage.nextCursor).toBeDefined();
  const secondDeliveryPage = await readDeliveries(firstDeliveryPage.nextCursor);
  expect(secondDeliveryPage.nextCursor).toBeUndefined();
  const visibleDeliveries = [...firstDeliveryPage.orders, ...secondDeliveryPage.orders];
  expect(visibleDeliveries.map(({ id }) => id)).toEqual([
    marketplaceOrder.id,
    ...extraDeliveries.map(({ id }) => id).reverse(),
    ...existingOrders.slice(0, 100).filter((_, index) => index % 2 === 1).map(({ id }) => id).reverse(),
  ]);
  expect(new Set(visibleDeliveries.map(({ status }) => status))).toEqual(new Set(deliveryStatuses));
  await Promise.all([
    expect(owner.api.operations.myOrderById.query({ viewerId: owner.id, id: extraDeliveries[0].id }))
      .resolves.toMatchObject({ status: "accepted", merchantId: owner.id }),
    expect(owner.api.operations.myOrderById.query({ viewerId: owner.id, id: foreignDelivery.id }))
      .resolves.toBeNull(),
    expect(courier.api.operations.myOrders.query({ viewerId: courier.id, view: "merchant_delivery" }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
    expect(owner.api.operations.myOrders.query({ viewerId: outsider.id, view: "merchant_delivery" }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
  ]);

  const storeDraft = { name: "Synthetic currency store", type: "internal" as const, zone, category: "Other" };
  await expect(courier.api.store.create.mutate(storeDraft)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  const storeCreator = (await getUserById(outsider.id))!;
  const admittedStoreCreator = appRouter.createCaller({
    user: storeCreator, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).store;
  const storeCreatorFilter = eq(users.id, storeCreator.id);
  const admittedMerchantState = {
    role: storeCreator.role, dropiRole: storeCreator.dropiRole, channel: storeCreator.channel, isActive: storeCreator.isActive,
  };
  const ineligibleStoreStates = [
    { ...admittedMerchantState, isActive: false },
    { ...admittedMerchantState, dropiRole: "customer" },
    { ...admittedMerchantState, channel: "C2" },
  ] as const;
  const creatorStoreRows = () => db.select({ id: stores.id }).from(stores).where(eq(stores.ownerId, storeCreator.id));
  await expect(admittedStoreCreator.getMyStore({ viewerId: storeCreator.id })).resolves.toBeNull();
  try {
    for (const change of ineligibleStoreStates) {
      await db.update(users).set(change).where(storeCreatorFilter);
      await expect(admittedStoreCreator.create(storeDraft)).rejects.toMatchObject({
        code: "FORBIDDEN", message: "Creating a store requires an active C1 merchant account.",
      });
      await expect(creatorStoreRows()).resolves.toEqual([]);
    }
  } finally {
    await db.update(users).set(admittedMerchantState).where(storeCreatorFilter);
  }
  const competingDrafts = [storeDraft, { ...storeDraft, name: "Synthetic competing store" }];
  const submissions = await Promise.allSettled(competingDrafts.map((draft) => outsider.api.store.create.mutate(draft)));
  const createdIndex = submissions.findIndex(({ status }) => status === "fulfilled");
  expect(createdIndex).toBeGreaterThanOrEqual(0);
  expect(submissions.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(submissions.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { data: { code: "CONFLICT" }, message: "You already have a store. Reopen Store Setup to edit it." },
  });
  const savedStores = await db.select({ id: stores.id, name: stores.name, status: stores.status })
    .from(stores).where(eq(stores.ownerId, outsider.id));
  expect(savedStores).toEqual([expect.objectContaining({ name: competingDrafts[createdIndex].name, status: "pending" })]);
  const [currencyStore] = savedStores;
  await Promise.all([
    expect(outsider.api.store.getMyStore.query()).resolves.toMatchObject(currencyStore),
    expect(outsider.api.store.getMyStore.query({ viewerId: outsider.id })).resolves.toMatchObject(currencyStore),
    expect(outsider.api.store.getMyStore.query({ viewerId: owner.id }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
    expect(courier.api.store.getMyStore.query({ viewerId: courier.id })).rejects.toMatchObject({
      data: { code: "FORBIDDEN" }, message: "Opening Store Setup requires an active C1 merchant account.",
    }),
  ]);
  const reviewTime = new Date("2026-01-03T11:00:00Z");
  await db.update(stores).set({ createdAt: reviewTime }).where(inArray(stores.id, [store.id, currencyStore.id]));
  const storeQueueInput = { viewerId: admin.id, status: "pending" as const, limit: 1 };
  await Promise.all([
    expect(client().store.adminList.query(storeQueueInput)).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } }),
    expect(outsider.api.store.adminList.query(storeQueueInput)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
    expect(admin.api.store.adminList.query({ ...storeQueueInput, viewerId: outsider.id }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } }),
    expect(admin.api.store.adminList.query(storeQueueInput)).resolves.toEqual({
      stores: [{ ...currencyStore, type: "internal", zone, category: "Other", trustScore: 0, createdAt: reviewTime }],
      total: 2,
    }),
    expect(admin.api.store.adminList.query({ ...storeQueueInput, offset: 1 })).resolves.toMatchObject({
      stores: [{ id: store.id, type: "external", status: "pending", zone }], total: 2,
    }),
    expect(admin.api.store.adminList.query({ ...storeQueueInput, status: "closed" }))
      .resolves.toEqual({ stores: [], total: 0 }),
  ]);

  const summaryScope = { viewerId: admin.id };
  await expect(client().store.adminSummary.query(summaryScope))
    .rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  await expect(outsider.api.store.adminSummary.query({ viewerId: outsider.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(admin.api.store.adminSummary.query({ viewerId: outsider.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

  const baselineStores = await db.select({ status: stores.status, trustScore: stores.trustScore }).from(stores);
  const healthStatuses = ["active", "pending", "suspended", "closed"] as const;
  const healthScores = [0, 19, 20, 39, 40, 59, 60, 79, 80, 100];
  const extraStoreHealth = Array.from({ length: 54 }, (_, index) => ({
    ...storeDraft,
    name: `Synthetic store health ${index}`,
    ownerId: owner.id,
    status: healthStatuses[index % healthStatuses.length],
    trustScore: healthScores[index % healthScores.length],
  }));
  const insertedHealthStores = await db.insert(stores).values(extraStoreHealth).$returningId();
  const expectedStores = [...baselineStores, ...extraStoreHealth];
  const countTrustRange = (min: number, max: number) =>
    expectedStores.filter(({ trustScore }) => trustScore >= min && trustScore <= max).length;
  const summaryAdmin = (await getUserById(admin.id))!;
  const admittedStoreReviewer = appRouter.createCaller({
    user: summaryAdmin, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).store;
  try {
    const firstStorePage = await admin.api.store.adminList.query(summaryScope);
    expect(firstStorePage.stores).toHaveLength(50);
    expect(firstStorePage.total).toBe(expectedStores.length);
    const summary = await admin.api.store.adminSummary.query(summaryScope);
    expect(summary).toEqual({
      total: expectedStores.length,
      ...Object.fromEntries(healthStatuses.map(status => [
        status, expectedStores.filter(store => store.status === status).length,
      ])),
      averageTrust: Math.round(expectedStores.reduce((total, { trustScore }) => total + trustScore, 0) / expectedStores.length),
      lowTrust: countTrustRange(0, 39),
      trustDistribution: {
        excellent: countTrustRange(80, 100),
        good: countTrustRange(60, 79),
        fair: countTrustRange(40, 59),
        poor: countTrustRange(20, 39),
        critical: countTrustRange(0, 19),
      },
    });
    const reviewerAccount = eq(users.id, admin.id);
    try {
      for (const change of [
        { isActive: false },
        { isActive: true, dropiRole: "customer", channel: "C1" },
      ] as const) {
        await db.update(users).set(change).where(reviewerAccount);
        await expect(admittedStoreReviewer.adminSummary(summaryScope))
          .rejects.toMatchObject({ code: "FORBIDDEN", message: "Store summary requires current administrator access." });
        await expect(admittedStoreReviewer.adminList(summaryScope))
          .rejects.toMatchObject({ code: "FORBIDDEN", message: "Store directory requires current administrator access." });
      }
    } finally {
      await db.update(users).set({
        isActive: summaryAdmin.isActive, dropiRole: summaryAdmin.dropiRole, channel: summaryAdmin.channel,
      }).where(reviewerAccount);
    }
    await expect(admittedStoreReviewer.adminSummary(summaryScope)).resolves.toEqual(summary);
    await expect(admittedStoreReviewer.adminList(summaryScope)).resolves.toEqual(firstStorePage);
  } finally {
    await db.delete(stores).where(inArray(stores.id, insertedHealthStores.map(({ id }) => id)));
  }

  // Activate the synthetic store for the existing catalogue scenarios.
  await db.update(stores).set({ status: "active" }).where(eq(stores.id, currencyStore.id));
  const catalogueItem = { name: "Synthetic currency item", price: 250.75, category: "Other", weight: 300 };
  for (const currency of ["PHP", "EUR", "USD", "RON"]) {
    const saved = await outsider.api.product.create.mutate({ ...catalogueItem, currency });
    await expect(outsider.api.product.getOwnedById.query({ id: saved.productId }))
      .resolves.toMatchObject({ currency, price: "250.75", status: "draft", isActive: false });
    await expect(owner.api.product.getOwnedById.query({ id: saved.productId })).resolves.toBeNull();
  }
  const invisibleProductName = "\u00a0\u200b\u2060";
  const productNameError = { data: { code: "BAD_REQUEST" }, message: "Enter a readable product name." };
  await expect(outsider.api.product.create.mutate({ ...catalogueItem, name: invisibleProductName }))
    .rejects.toMatchObject(productNameError);
  await expect(db.select({ id: products.id }).from(products).where(and(
    eq(products.storeId, currencyStore.id), eq(products.name, invisibleProductName),
  ))).resolves.toEqual([]);

  const legacy = await outsider.api.product.create.mutate(catalogueItem);
  const readNameAndRevision = () => db.select({
    name: products.name, revision: products.moderationRevision,
  }).from(products).where(eq(products.id, legacy.productId));
  const beforeInvalidRename = await readNameAndRevision();
  await expect(outsider.api.product.update.mutate({ productId: legacy.productId, name: invisibleProductName }))
    .rejects.toMatchObject(productNameError);
  await expect(readNameAndRevision()).resolves.toEqual(beforeInvalidRename);
  await expect(outsider.api.product.getOwnedById.query({ id: legacy.productId }))
    .resolves.toMatchObject({ currency: "RON", price: "250.75" });
  await expect(outsider.api.product.update.mutate({ productId: legacy.productId, price: 0.001 }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  await expect(outsider.api.product.getOwnedById.query({ id: legacy.productId }))
    .resolves.toMatchObject({ price: "250.75", status: "draft" });
  const reviewFixture = {
    productId: legacy.productId, storeId: currencyStore.id, orderId: olderReady.id, userId: admin.id,
    qualityRating: 4, createdAt: reviewTime,
  };
  const [firstFeedback, secondFeedback, otherStoreFeedback] = await db.insert(productReviews).values([
    { ...reviewFixture, overallRating: 5 },
    { ...reviewFixture, overallRating: 1 },
    { ...reviewFixture, storeId: store.id, overallRating: 4 },
  ]).$returningId();
  const reviewPage = (offset: number) => outsider.api.review.myStoreReviews.query({
    viewerId: outsider.id, limit: 1, offset,
  });
  const reviewSummary = { averageRating: 3, ratedTotal: 2, ratingCounts: expect.arrayContaining([
    { rating: 1, count: 1 }, { rating: 5, count: 1 },
  ]) };
  await expect(reviewPage(0)).resolves.toMatchObject({
    reviews: [{ id: secondFeedback.id }], total: 2, summary: reviewSummary,
  });
  await expect(reviewPage(1)).resolves.toMatchObject({
    reviews: [{ id: firstFeedback.id }], total: 2, summary: reviewSummary,
  });
  await expect(owner.api.review.myStoreReviews.query({ viewerId: owner.id })).resolves.toMatchObject({
    reviews: [{ id: otherStoreFeedback.id }], total: 1, summary: { averageRating: 4, ratedTotal: 1 },
  });
  await expect(owner.api.review.myStoreReviews.query({ viewerId: outsider.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  const savedReviewPage = await reviewPage(0);
  const reviewOwnerScope = eq(users.id, outsider.id);
  const admittedReviewOwner = appRouter.createCaller({
    user: await getUserById(outsider.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext);
  const privateStoreAccessError = {
    code: "FORBIDDEN",
    message: "Opening private store data requires an active C1 merchant account.",
  };
  try {
    for (const changedAccess of ineligibleStoreStates) {
      await db.update(users).set(changedAccess).where(reviewOwnerScope);
      await expect(admittedReviewOwner.review.myStoreReviews({ viewerId: outsider.id, limit: 1 }))
        .rejects.toMatchObject(privateStoreAccessError);
      await expect(admittedReviewOwner.review.myStoreReviews({ limit: 1 }))
        .rejects.toMatchObject(privateStoreAccessError);
    }
  } finally {
    await db.update(users).set(admittedMerchantState).where(reviewOwnerScope);
  }
  await expect(reviewPage(0)).resolves.toEqual(savedReviewPage);
  await expect(courier.api.review.myStoreReviews.query({ viewerId: courier.id }))
    .resolves.toEqual({ reviews: [], total: 0, summary: { averageRating: null, ratedTotal: 0, ratingCounts: [] } });
  await db.delete(productReviews).where(inArray(productReviews.id, [firstFeedback.id, secondFeedback.id, otherStoreFeedback.id]));

  for (const invalid of [{ currency: "BTC" }, { currency: "PHP", price: 250.755 }, { currency: "PHP", price: 100_000_000 }]) {
    await expect(outsider.api.product.create.mutate({ ...catalogueItem, ...invalid }))
      .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  }
  const currencyProducts = await db.select({ id: products.id }).from(products).where(eq(products.storeId, currencyStore.id));
  expect(currencyProducts).toHaveLength(5);

  const draftIds = currencyProducts.map(({ id }) => id).sort((a, b) => b - a);
  const [newestDraftId, nextDraftId] = draftIds;
  await db.update(products).set({ updatedAt: new Date("2026-01-03T10:00:00Z") })
    .where(inArray(products.id, draftIds));
  const readDraftPage = (offset: number) => outsider.api.product.myProducts.query({
    viewerId: outsider.id, status: "draft", search: catalogueItem.name, limit: 1, offset,
  });
  await expect(readDraftPage(0)).resolves.toMatchObject({ products: [{ id: newestDraftId }], total: 5 });
  await expect(readDraftPage(1)).resolves.toMatchObject({ products: [{ id: nextDraftId }], total: 5 });

  const literalTerm = "100% !A_B";
  await db.update(products).set({ name: `${catalogueItem.name} ${literalTerm}` }).where(eq(products.id, newestDraftId));
  await db.update(products).set({ name: `${catalogueItem.name} 1000 !AXB` }).where(eq(products.id, nextDraftId));
  try {
    await expect(outsider.api.product.myProducts.query({ viewerId: outsider.id, status: "draft", search: literalTerm, limit: 1 }))
      .resolves.toMatchObject({ products: [{ id: newestDraftId }], total: 1 });
  } finally {
    await db.update(products).set({ name: catalogueItem.name, updatedAt: new Date("2026-01-03T10:00:00Z") })
      .where(inArray(products.id, [newestDraftId, nextDraftId]));
  }

  const prepareProductSelect = MySqlSelectBase.prototype.prepare;
  let changedDraftStatus = false;
  const changeDraftBeforeCount = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareProductSelect> = Reflect.apply(prepareProductSelect, this, []);
    if (this.toSQL().sql.startsWith("select count(*) from `products` where")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await db.update(products).set({ status: "rejected" }).where(eq(products.id, newestDraftId));
        changedDraftStatus = true;
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    await expect(readDraftPage(0)).resolves.toMatchObject({ products: [{ id: newestDraftId, status: "draft" }], total: 5 });
    expect(changedDraftStatus).toBe(true);
  } finally {
    changeDraftBeforeCount.mockRestore();
  }
  await expect(readDraftPage(0)).resolves.toMatchObject({ products: [{ id: nextDraftId }], total: 4 });
  await expect(readDraftPage(4)).resolves.toEqual({ products: [], total: 4 });
  await db.update(products).set({ status: "draft" }).where(eq(products.id, newestDraftId));

  const exactFit = { l: 30, w: 30, h: 30 };
  const stockCorrection = {
    data: { code: "BAD_REQUEST" },
    message: "Enter a whole stock quantity from 0 to 2,147,483,647 units.",
  };
  await expect(outsider.api.product.create.mutate({
    ...catalogueItem, stock: 2_147_483_648,
  })).rejects.toMatchObject(stockCorrection);
  const sizedDraft = await outsider.api.product.create.mutate({
    ...catalogueItem, currency: "PHP", weight: 2000, dimensions: exactFit, stock: 2_147_483_647,
  });
  const readSizedDraft = () => outsider.api.product.getOwnedById.query({ id: sizedDraft.productId });
  await expect(readSizedDraft()).resolves.toMatchObject({
    stock: 2_147_483_647, weight: "2000.00", dimensions: exactFit, deliveryModes: ["terrestrial", "drone", "multimodal"],
    deliveryBadges: expect.arrayContaining([expect.objectContaining({ mode: "drone", isEligible: true })]),
  });
  await expect(outsider.api.product.update.mutate({
    productId: sizedDraft.productId, stock: 2_147_483_648,
  })).rejects.toMatchObject(stockCorrection);
  await expect(readSizedDraft()).resolves.toMatchObject({ stock: 2_147_483_647 });
  await expect(outsider.api.product.update.mutate({ productId: sizedDraft.productId, stock: 0 }))
    .resolves.toEqual({ success: true });
  await expect(readSizedDraft()).resolves.toMatchObject({ stock: 0 });
  await expect(outsider.api.product.update.mutate({
    productId: sizedDraft.productId, dimensions: { ...exactFit, h: 0 },
  })).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  await expect(readSizedDraft()).resolves.toMatchObject({ dimensions: exactFit });
  let editedBeforeBadgeRead = false;
  const editDraftBeforeBadgeRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareProductSelect> = Reflect.apply(prepareProductSelect, this, []);
    if (this.toSQL().sql.includes(" from `deliveryBadges` where")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await outsider.api.product.update.mutate({ productId: sizedDraft.productId, weight: 2000.01 });
        editedBeforeBadgeRead = true;
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    await expect(readSizedDraft()).resolves.toMatchObject({
      weight: "2000.00", deliveryModes: ["terrestrial", "drone", "multimodal"],
      deliveryBadges: expect.arrayContaining([expect.objectContaining({ mode: "drone", isEligible: true })]),
    });
    expect(editedBeforeBadgeRead).toBe(true);
  } finally {
    editDraftBeforeBadgeRead.mockRestore();
  }
  await expect(readSizedDraft()).resolves.toMatchObject({
    weight: "2000.01", dimensions: exactFit, deliveryModes: ["terrestrial"],
    deliveryBadges: expect.arrayContaining([expect.objectContaining({ mode: "drone", isEligible: false })]),
  });
  for (const invalid of [{ dimensions: { ...exactFit, w: -1 } }, { weight: 0.001 }, { weight: 1_000_000 }]) {
    await expect(outsider.api.product.create.mutate({ ...catalogueItem, ...invalid }))
      .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  }

  const atomicDraft = {
    ...catalogueItem, name: "Synthetic catalogue rollback", weight: 2500, dimensions: { ...exactFit, h: 31 },
  };
  const draftFilter = { status: "draft" as const, search: atomicDraft.name, viewerId: outsider.id };
  const [{ lastProductId }] = await db.select({ lastProductId: max(products.id) }).from(products);
  expect(lastProductId).toBeGreaterThan(0);
  await db.execute(sql`
    ALTER TABLE deliveryBadges ADD CONSTRAINT qa_block_catalogue_badge_insert
    CHECK (mode <> 'multimodal' OR productId <= ${lastProductId})
  `);
  try {
    await expect(outsider.api.product.create.mutate(atomicDraft))
      .rejects.toMatchObject({ data: { code: "INTERNAL_SERVER_ERROR" } });
    await expect(outsider.api.product.myProducts.query(draftFilter)).resolves.toEqual({ products: [], total: 0 });
  } finally {
    await db.execute(sql`ALTER TABLE deliveryBadges DROP CHECK qa_block_catalogue_badge_insert`);
  }

  const { productId } = await outsider.api.product.create.mutate(atomicDraft);
  const readAtomicDraft = () => outsider.api.product.getOwnedById.query({ id: productId, viewerId: outsider.id });
  await expect(outsider.api.product.myProducts.query(draftFilter)).resolves.toMatchObject({
    total: 1, products: [expect.objectContaining({ id: productId })],
  });
  const originalDraft = await readAtomicDraft();
  expect(originalDraft?.deliveryBadges).toHaveLength(3);
  await expect(owner.api.product.update.mutate({ productId, weight: 1800 }))
    .rejects.toThrow("Product not found or does not belong to your store");
  await expect(readAtomicDraft()).resolves.toEqual(originalDraft);

  await db.execute(sql`
    ALTER TABLE deliveryBadges ADD CONSTRAINT qa_block_catalogue_badge_update
    CHECK (mode <> 'multimodal' OR productId <> ${productId} OR isEligible = FALSE)
  `);
  try {
    await expect(outsider.api.product.update.mutate({ productId, weight: 2000, dimensions: exactFit }))
      .rejects.toMatchObject({ data: { code: "INTERNAL_SERVER_ERROR" } });
    await expect(readAtomicDraft()).resolves.toEqual(originalDraft);
  } finally {
    await db.execute(sql`ALTER TABLE deliveryBadges DROP CHECK qa_block_catalogue_badge_update`);
  }

  await expect(Promise.all([
    outsider.api.product.update.mutate({ productId, weight: 2000 }),
    outsider.api.product.update.mutate({ productId, dimensions: exactFit }),
  ])).resolves.toEqual([{ success: true }, { success: true }]);
  await expect(readAtomicDraft()).resolves.toMatchObject({
    weight: "2000.00", dimensions: exactFit, deliveryModes: ["terrestrial", "drone", "multimodal"],
    deliveryBadges: expect.arrayContaining([
      expect.objectContaining({ mode: "drone", isEligible: true }),
      expect.objectContaining({ mode: "terrestrial", isEligible: true }),
      expect.objectContaining({ mode: "multimodal", isEligible: true }),
    ]),
  });

  const reviewDraft = await outsider.api.product.create.mutate({ ...catalogueItem, currency: "PHP" });
  await expect(client().product.getById.query({ id: reviewDraft.productId, zone })).resolves.toBeNull();
  const reviewInput = { productId: reviewDraft.productId, viewerId: outsider.id, expectedStatus: "draft" as const };
  const draftDetails = { id: reviewDraft.productId, viewerId: outsider.id };
  await expect(owner.api.product.getOwnedById.query(draftDetails))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(owner.api.product.submitForReview.mutate(reviewInput))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(owner.api.product.submitForReview.mutate({ productId: reviewDraft.productId }))
    .rejects.toThrow("Product not found");
  await db.update(stores).set({ status: "suspended" }).where(eq(stores.id, currencyStore.id));
  await expect(outsider.api.product.submitForReview.mutate(reviewInput))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(outsider.api.product.getOwnedById.query(draftDetails))
    .resolves.toMatchObject({ currency: "PHP", price: "250.75", status: "draft", isActive: false });

  await db.update(stores).set({ status: "active" }).where(eq(stores.id, currencyStore.id));
  vi.mocked(notifyOwner).mockClear();
  const reviewSubmissionAudits = () => db.select().from(auditLogs).where(and(
    eq(auditLogs.action, "marketplace.product.submitted_for_review"),
    eq(auditLogs.resourceId, String(reviewDraft.productId)),
  ));
  const reviewStoreFilter = eq(stores.id, currencyStore.id);
  const reviewProductFilter = eq(products.id, reviewDraft.productId);
  for (const invalid of [
    { storeZone: "", productZone: zone },
    { storeZone: zone, productZone: " \t\u00a0 " },
    { storeZone: zone, productZone: "Synthetic different submission zone" },
  ]) {
    await db.update(stores).set({ zone: invalid.storeZone }).where(reviewStoreFilter);
    await db.update(products).set({ zone: invalid.productZone }).where(reviewProductFilter);
    const beforeSubmission = await outsider.api.product.getOwnedById.query(draftDetails);
    await expect(outsider.api.product.submitForReview.mutate(reviewInput)).rejects.toMatchObject({
      data: { code: "BAD_REQUEST" },
      message: "The store and product need the same recorded operating zone before submission.",
    });
    await expect(outsider.api.product.getOwnedById.query(draftDetails)).resolves.toEqual(beforeSubmission);
    await expect(reviewSubmissionAudits()).resolves.toEqual([]);
    expect(notifyOwner).not.toHaveBeenCalled();
    await expect(client().product.getById.query({ id: reviewDraft.productId, zone })).resolves.toBeNull();
  }
  await db.update(stores).set({ zone }).where(reviewStoreFilter);
  await db.update(products).set({ zone }).where(reviewProductFilter);
  const savedDraft = await outsider.api.product.getOwnedById.query(draftDetails);
  const reviewMerchant = await getUserById(outsider.id);
  if (!reviewMerchant) throw new Error("Missing isolated product review merchant");
  const reviewCaller = appRouter.createCaller({
    user: reviewMerchant, session: null, req: { headers: {} }, res: {},
  } as TrpcContext);
  const reviewMerchantFilter = eq(users.id, outsider.id);
  const readStoredReviewDraft = () => db.select().from(products).where(reviewProductFilter);
  const storedReviewDraft = await readStoredReviewDraft();
  try {
    for (const change of [
      { isActive: false, dropiRole: "merchant", channel: "C1" },
      { isActive: true, dropiRole: "customer", channel: "C1" },
      { isActive: true, dropiRole: "merchant", channel: "C2" },
    ] as const) {
      await db.update(users).set(change).where(reviewMerchantFilter);
      await expect(reviewCaller.product.submitForReview(reviewInput)).rejects.toMatchObject({
        code: "FORBIDDEN", message: "Submitting a product for review requires an active C1 merchant account.",
      });
      await expect(readStoredReviewDraft()).resolves.toEqual(storedReviewDraft);
      await expect(reviewSubmissionAudits()).resolves.toEqual([]);
      expect(notifyOwner).not.toHaveBeenCalled();
    }
  } finally {
    await db.update(users).set({
      isActive: reviewMerchant.isActive, dropiRole: reviewMerchant.dropiRole, channel: reviewMerchant.channel,
    }).where(reviewMerchantFilter);
  }
  await expect(reviewSubmissionAudits()).resolves.toEqual([]);
  await db.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT marketplace_submission_qa_audit_failure
      CHECK (action <> 'marketplace.product.submitted_for_review')
  `);
  try {
    await expect(outsider.api.product.submitForReview.mutate(reviewInput)).rejects.toMatchObject({
      data: { code: "INTERNAL_SERVER_ERROR" },
      message: "The submission could not be recorded. Refresh the product before trying again.",
    });
    await expect(outsider.api.product.getOwnedById.query(draftDetails)).resolves.toEqual(savedDraft);
    await expect(reviewSubmissionAudits()).resolves.toEqual([]);
    expect(notifyOwner).not.toHaveBeenCalled();
  } finally {
    await db.execute(sql`ALTER TABLE auditLogs DROP CHECK marketplace_submission_qa_audit_failure`);
  }

  const reviewAttempts = await Promise.allSettled([
    outsider.api.product.submitForReview.mutate(reviewInput),
    outsider.api.product.submitForReview.mutate({ productId: reviewDraft.productId }),
  ]);
  expect(reviewAttempts).toContainEqual({
    status: "fulfilled", value: expect.objectContaining({ success: true, action: "pending_review" }),
  });
  expect(reviewAttempts).toContainEqual({
    status: "rejected", reason: expect.objectContaining({ data: expect.objectContaining({ code: "CONFLICT" }) }),
  });
  expect(notifyOwner).toHaveBeenCalledTimes(1);
  await expect(reviewSubmissionAudits()).resolves.toEqual([expect.objectContaining({
    userId: outsider.id, channel: "C1", severity: "info",
    details: { storeId: currencyStore.id, previousStatus: "draft", newStatus: "pending_review" },
  })]);
  await expect(outsider.api.product.getOwnedById.query(draftDetails))
    .resolves.toMatchObject({ currency: "PHP", price: "250.75", status: "pending_review", isActive: false });
  await expect(client().product.getById.query({ id: reviewDraft.productId, zone })).resolves.toBeNull();

  const reviewFilter = { status: "pending_review" as const, limit: 5 };
  await expect(outsider.api.product.myProducts.query({ ...reviewFilter, viewerId: outsider.id }))
    .resolves.toMatchObject({
      total: 1,
      products: [expect.objectContaining({ id: reviewDraft.productId, currency: "PHP", price: "250.75" })],
    });
  await expect(outsider.api.product.myProducts.query({ status: "approved", viewerId: outsider.id }))
    .resolves.toMatchObject({ products: [], total: 0 });
  await expect(owner.api.product.myProducts.query({ ...reviewFilter, viewerId: outsider.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(owner.api.product.myProducts.query({ ...reviewFilter, viewerId: owner.id }))
    .resolves.toMatchObject({ products: [], total: 0 });
  await expect(outsider.api.product.myProducts.query(reviewFilter))
    .resolves.toMatchObject({ total: 1 });
  await expect(client().product.myProducts.query(reviewFilter))
    .rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });

  const rejectedDraft = await outsider.api.product.create.mutate({
    ...catalogueItem, name: "Synthetic rejected listing", currency: "EUR",
  });
  await db.update(products).set({ status: "rejected" }).where(eq(products.id, rejectedDraft.productId));
  await expect(outsider.api.product.submitForReview.mutate({ ...reviewInput, productId: rejectedDraft.productId }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(outsider.api.product.getOwnedById.query({ id: rejectedDraft.productId, viewerId: outsider.id }))
    .resolves.toMatchObject({ currency: "EUR", status: "rejected", isActive: false });

  const parcelEdit = { productId, viewerId: outsider.id, expectedStatus: "draft" as const };
  const editingMerchant = await getUserById(outsider.id);
  if (!editingMerchant) throw new Error("Missing isolated catalogue edit merchant");
  const admittedEdit = appRouter.createCaller({
    user: editingMerchant, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).product;
  const editingMerchantFilter = eq(users.id, outsider.id);
  const editProductIds = [parcelEdit.productId, rejectedDraft.productId];
  const readEditedProducts = () => db.select().from(products)
    .where(inArray(products.id, editProductIds)).orderBy(products.id);
  const readEditBadges = () => db.select().from(deliveryBadges)
    .where(inArray(deliveryBadges.productId, editProductIds)).orderBy(deliveryBadges.productId, deliveryBadges.mode);
  const productsBeforeEdit = await readEditedProducts();
  const badgesBeforeEdit = await readEditBadges();
  try {
    for (const change of [
      { isActive: false, dropiRole: "merchant", channel: "C1" },
      { isActive: true, dropiRole: "customer", channel: "C1" },
      { isActive: true, dropiRole: "merchant", channel: "C2" },
    ] as const) {
      await db.update(users).set(change).where(editingMerchantFilter);
      for (const edit of [
        { ...parcelEdit, weight: 1500, dimensions: exactFit },
        {
          productId: rejectedDraft.productId, viewerId: outsider.id, expectedStatus: "rejected" as const,
          name: "Synthetic attempted correction", price: 275, weight: 1500, dimensions: exactFit,
        },
      ]) {
        await expect(admittedEdit.update(edit)).rejects.toMatchObject({
          code: "FORBIDDEN", message: "Editing a product requires an active C1 merchant account.",
        });
      }
      await expect(readEditedProducts()).resolves.toEqual(productsBeforeEdit);
      await expect(readEditBadges()).resolves.toEqual(badgesBeforeEdit);
    }
  } finally {
    await db.update(users).set({
      isActive: editingMerchant.isActive, dropiRole: editingMerchant.dropiRole, channel: editingMerchant.channel,
    }).where(editingMerchantFilter);
  }
  await expect(owner.api.product.update.mutate({ ...parcelEdit, weight: 1500 }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(outsider.api.product.update.mutate({ ...parcelEdit, dimensions: { ...exactFit, h: 0 } }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  await db.update(stores).set({ status: "suspended" }).where(eq(stores.id, currencyStore.id));
  await expect(outsider.api.product.update.mutate({ ...parcelEdit, weight: 1500 }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await db.update(stores).set({ status: "active" }).where(eq(stores.id, currencyStore.id));

  await expect(outsider.api.product.update.mutate({ ...parcelEdit, weight: 1500.25, dimensions: null }))
    .resolves.toEqual({ success: true });
  await expect(readAtomicDraft()).resolves.toMatchObject({
    weight: "1500.25", dimensions: null, deliveryModes: ["terrestrial"], status: "draft",
    deliveryBadges: expect.arrayContaining([expect.objectContaining({ mode: "drone", isEligible: false })]),
  });
  const [editAttempt, submission] = await Promise.allSettled([
    outsider.api.product.update.mutate({ ...parcelEdit, weight: 50001, dimensions: exactFit }),
    outsider.api.product.submitForReview.mutate(parcelEdit),
  ]);
  if (submission.status !== "fulfilled") throw submission.reason;
  expect(submission.value.action).toBe("pending_review");
  const warnings = submission.value.violations.map(({ rule }) => rule);
  if (editAttempt.status === "fulfilled") {
    expect(warnings).toContain("WEIGHT_EXCEEDS_LIMIT");
    await expect(readAtomicDraft()).resolves.toMatchObject({ weight: "50001.00", dimensions: exactFit });
  } else {
    expect(editAttempt.reason).toMatchObject({ data: { code: "CONFLICT" } });
    expect(warnings).not.toContain("WEIGHT_EXCEEDS_LIMIT");
    await expect(readAtomicDraft()).resolves.toMatchObject({ weight: "1500.25", dimensions: null });
  }
  await expect(outsider.api.product.update.mutate({ ...parcelEdit, weight: 1600 }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(client().product.getById.query({ id: productId, zone })).resolves.toBeNull();

  const photoDraft = await outsider.api.product.create.mutate({
    ...catalogueItem, name: "Synthetic photo evidence", description: "Synthetic catalogue photo for moderation.",
  });
  const photoInput = { productId: photoDraft.productId, viewerId: outsider.id };
  const makePhoto = (background: string) => sharp({ create: { width: 4, height: 6, channels: 3, background } })
    .withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const fileBase64 = (await makePhoto("#992211")).toString("base64");
  const fetchPhoto = (path: string, token?: string, requestedZone = zone) => {
    const { port } = server.address() as AddressInfo;
    return fetch(`http://127.0.0.1:${port}${path}?zone=${encodeURIComponent(requestedZone)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };

  await expect(owner.api.product.saveDraftPhoto.mutate({ ...photoInput, fileBase64 }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(owner.api.product.saveDraftPhoto.mutate({ ...photoInput, viewerId: owner.id, fileBase64 }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(outsider.api.product.saveDraftPhoto.mutate({ ...photoInput, fileBase64: "bm90IGFuIGltYWdl" }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  await db.update(stores).set({ status: "suspended" }).where(eq(stores.id, currencyStore.id));
  await expect(outsider.api.product.saveDraftPhoto.mutate({ ...photoInput, fileBase64 }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await db.update(stores).set({ status: "active" }).where(eq(stores.id, currencyStore.id));

  const firstPhoto = (await outsider.api.product.saveDraftPhoto.mutate({ ...photoInput, fileBase64 })).photoUrl!;
  expect(firstPhoto.startsWith("/api/dropi-media/product/")).toBe(true);
  expect((await fetchPhoto(firstPhoto)).status).toBe(401);
  expect((await fetchPhoto(firstPhoto, owner.token)).status).toBe(403);
  expect((await fetchPhoto(firstPhoto.replace("/product/", "/private/"), outsider.token)).status).toBe(404);
  const ownPhoto = await fetchPhoto(firstPhoto, outsider.token);
  expect(ownPhoto.status).toBe(200);
  expect(ownPhoto.headers.get("cache-control")).toBe("private, no-store");
  expect(ownPhoto.headers.get("content-type")).toMatch(/^image\/webp/);
  const normalized = await sharp(Buffer.from(await ownPhoto.arrayBuffer())).metadata();
  expect(normalized).toMatchObject({ format: "webp", width: 6, height: 4 });
  expect(normalized.exif).toBeUndefined();

  const replacementPhoto = (await makePhoto("#112299")).toString("base64");
  const photoMerchant = await getUserById(outsider.id);
  if (!photoMerchant) throw new Error("Missing isolated product photo merchant");
  const admittedPhotoEdit = appRouter.createCaller({
    user: photoMerchant, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).product;
  const photoMerchantFilter = eq(users.id, outsider.id);
  const ineligiblePhotoMerchantStates = [
    { isActive: false, dropiRole: "merchant", channel: "C1" },
    { isActive: true, dropiRole: "customer", channel: "C1" },
    { isActive: true, dropiRole: "merchant", channel: "C2" },
  ] as const;
  const readDraftPhoto = () => db.select({ images: products.images, status: products.status })
    .from(products).where(eq(products.id, photoDraft.productId));
  try {
    for (const change of ineligiblePhotoMerchantStates) {
      await db.update(users).set(change).where(photoMerchantFilter);
      for (const image of [replacementPhoto, null]) {
        await expect(admittedPhotoEdit.saveDraftPhoto({ ...photoInput, fileBase64: image })).rejects.toMatchObject({
          code: "FORBIDDEN", message: "Changing a product photo requires an active C1 merchant account.",
        });
      }
      await expect(readDraftPhoto()).resolves.toEqual([{ images: [firstPhoto], status: "draft" }]);
    }
  } finally {
    await db.update(users).set({
      isActive: photoMerchant.isActive, dropiRole: photoMerchant.dropiRole, channel: photoMerchant.channel,
    }).where(photoMerchantFilter);
  }
  expect((await fetchPhoto(firstPhoto, outsider.token)).status).toBe(200);

  const storedPhoto = (await outsider.api.product.saveDraftPhoto.mutate({
    ...photoInput, fileBase64: replacementPhoto,
  })).photoUrl!;
  expect((await fetchPhoto(firstPhoto, outsider.token)).status).toBe(404);
  await expect(outsider.api.product.getOwnedById.query({ id: photoDraft.productId, viewerId: outsider.id }))
    .resolves.toMatchObject({ images: [storedPhoto], status: "draft" });
  await expect(outsider.api.product.saveDraftPhoto.mutate({ ...photoInput, fileBase64: null }))
    .resolves.toEqual({ photoUrl: null });
  expect((await fetchPhoto(storedPhoto, outsider.token)).status).toBe(404);
  const attachedPhoto = (await outsider.api.product.saveDraftPhoto.mutate({ ...photoInput, fileBase64 })).photoUrl!;
  await expect(outsider.api.product.create.mutate({ ...catalogueItem, images: [attachedPhoto] }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });

  const listingBoundaryMessage = "Only stores that sell inside DROPi can list Marketplace products.";
  await db.update(stores).set({ type: "external" }).where(eq(stores.id, currencyStore.id));
  await expect(outsider.api.product.create.mutate(catalogueItem))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" }, message: listingBoundaryMessage });
  await expect(outsider.api.product.submitForReview.mutate({ ...photoInput, expectedStatus: "draft" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" }, message: listingBoundaryMessage });
  await expect(outsider.api.product.getOwnedById.query({ id: photoDraft.productId, viewerId: outsider.id }))
    .resolves.toMatchObject({ status: "draft", images: [attachedPhoto] });
  await db.update(stores).set({ type: "internal" }).where(eq(stores.id, currencyStore.id));

  const approveFromLegacyClient = () => admin.api.product.moderate.mutate({
    productId: photoDraft.productId, action: "approve",
  });
  const photoProductFilter = eq(products.id, photoDraft.productId);
  const draftBeforeReview = await outsider.api.product.getOwnedById.query({ id: photoDraft.productId });
  await db.update(products).set({ name: invisibleProductName }).where(photoProductFilter);
  try {
    await expect(outsider.api.product.submitForReview.mutate({ ...photoInput, expectedStatus: "draft" }))
      .rejects.toMatchObject(productNameError);
    await expect(outsider.api.product.getOwnedById.query({ id: photoDraft.productId }))
      .resolves.toMatchObject({ name: invisibleProductName, status: "draft", moderationRevision: draftBeforeReview!.moderationRevision });
  } finally {
    await db.update(products).set({ name: draftBeforeReview!.name, updatedAt: draftBeforeReview!.updatedAt }).where(photoProductFilter);
  }
  await expect(approveFromLegacyClient()).rejects.toMatchObject({
    data: { code: "CONFLICT" }, message: "This product is no longer pending review.",
  });
  await expect(outsider.api.product.getOwnedById.query({ id: photoDraft.productId })).resolves.toEqual(draftBeforeReview);
  await expect(client().product.getById.query({ id: photoDraft.productId, zone })).resolves.toBeNull();

  const submittedPhotoDraft = await outsider.api.product.submitForReview.mutate({ ...photoInput, expectedStatus: "draft" });
  expect(submittedPhotoDraft.action).toBe("pending_review");
  expect(submittedPhotoDraft.violations.some(({ rule }) => rule === "NO_IMAGES")).toBe(false);
  await expect(admin.api.product.pendingReview.query({}))
    .resolves.toMatchObject({ products: expect.arrayContaining([expect.objectContaining({ id: photoDraft.productId, images: [attachedPhoto] })]) });
  expect((await fetchPhoto(attachedPhoto, admin.token)).status).toBe(200);
  expect((await fetchPhoto(attachedPhoto)).status).toBe(401);
  await expect(outsider.api.product.saveDraftPhoto.mutate({ ...photoInput, fileBase64: null }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

  const photoDecision = {
    viewerId: admin.id, productId: photoDraft.productId, action: "approve", expectedStatus: "pending_review",
  } as const;
  const readModerationQueue = (status: "pending_review" | "approved" | "rejected") =>
    admin.api.product.pendingReview.query({ viewerId: admin.id, status, limit: 100 });
  await expect(outsider.api.product.pendingReview.query({ status: "approved" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(admin.api.product.pendingReview.query({ viewerId: owner.id, status: "approved" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(admin.api.product.moderate.mutate({ ...photoDecision, viewerId: owner.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  const pendingQueue = await readModerationQueue("pending_review");
  expect(pendingQueue.products.map(({ id }) => id)).toContain(photoDraft.productId);
  expect(pendingQueue.products.every(({ status }) => status === "pending_review")).toBe(true);
  await expect(admin.api.product.pendingReview.query({ limit: 1, offset: 0 })).resolves.toEqual({
    total: pendingQueue.total, products: pendingQueue.products.slice(0, 1),
  });
  await expect(admin.api.product.pendingReview.query({ status: "pending_review", limit: 1, offset: 1 })).resolves.toEqual({
    total: pendingQueue.total, products: pendingQueue.products.slice(1, 2),
  });
  const readPhotoDecisionAudits = () => db.select().from(auditLogs).where(and(
    eq(auditLogs.action, "marketplace.product.moderation_decision"),
    eq(auditLogs.resourceType, "product"),
    eq(auditLogs.resourceId, String(photoDraft.productId)),
  )).orderBy(auditLogs.id);
  await expect(outsider.api.product.moderate.mutate(photoDecision))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(readPhotoDecisionAudits()).resolves.toEqual([]);

  const readPhotoProduct = async () => {
    const [product] = await db.select().from(products).where(eq(products.id, photoDraft.productId));
    return product;
  };
  const pendingProduct = await readPhotoProduct();
  expect(pendingProduct.status).toBe("pending_review");
  const moderatorUser = (await getUserById(admin.id))!;
  const admittedProductModerator = appRouter.createCaller({
    user: moderatorUser, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).product;
  const readAdmittedQueue = () => admittedProductModerator.pendingReview({ viewerId: admin.id, limit: 100 });
  const account = eq(users.id, admin.id);
  const accessDenied = { code: "FORBIDDEN", message: "Product moderation requires current administrator access." };
  try {
    for (const change of [
      { isActive: false },
      { isActive: true, role: "user", dropiRole: "audit_manager", channel: "ADMIN" },
    ] as const) {
      await db.update(users).set(change).where(account);
      await expect(readAdmittedQueue()).rejects.toMatchObject(accessDenied);
      await expect(admittedProductModerator.pendingReview({ status: "approved" })).rejects.toMatchObject(accessDenied);
      await expect(admittedProductModerator.moderate(photoDecision)).rejects.toMatchObject(accessDenied);
      await expect(admittedProductModerator.moderate({ ...photoDecision, action: "reject", note: "Synthetic reason" }))
        .rejects.toMatchObject(accessDenied);
      await expect(readPhotoProduct()).resolves.toEqual(pendingProduct);
      await expect(readPhotoDecisionAudits()).resolves.toEqual([]);
    }

    await db.update(users).set({
      isActive: true, role: "user", dropiRole: "system_administrator", channel: "ADMIN",
    }).where(account);
    await expect(readAdmittedQueue()).resolves.toEqual(pendingQueue);
  } finally {
    await db.update(users).set({
      isActive: moderatorUser.isActive, role: moderatorUser.role,
      dropiRole: moderatorUser.dropiRole, channel: moderatorUser.channel,
    }).where(account);
  }
  await expect(readAdmittedQueue()).resolves.toEqual(pendingQueue);
  const inactiveMerchantError = {
    data: { code: "FORBIDDEN" },
    message: "The store owner needs an active Channel 1 merchant account before this product can be approved.",
  };
  try {
    for (const change of ineligiblePhotoMerchantStates) {
      await db.update(users).set(change).where(photoMerchantFilter);
      await expect(admin.api.product.moderate.mutate(photoDecision)).rejects.toMatchObject(inactiveMerchantError);
      await Promise.all([
        expect(readPhotoProduct()).resolves.toEqual(pendingProduct),
        expect(readPhotoDecisionAudits()).resolves.toEqual([]),
        expect(client().product.getById.query({ id: photoDraft.productId, zone })).resolves.toBeNull(),
      ]);
    }
  } finally {
    await db.update(users).set({
      isActive: photoMerchant.isActive, dropiRole: photoMerchant.dropiRole, channel: photoMerchant.channel,
    }).where(photoMerchantFilter);
  }
  for (const rejection of [
    { ...photoDecision, action: "reject" as const, note: " \t\n " },
    { productId: photoDraft.productId, action: "reject" as const },
  ]) {
    await expect(admin.api.product.moderate.mutate(rejection)).rejects.toMatchObject({
      data: { code: "BAD_REQUEST" }, message: "Enter a reason before rejecting this product.",
    });
  }
  await expect(readPhotoProduct()).resolves.toEqual(pendingProduct);
  await expect(readPhotoDecisionAudits()).resolves.toEqual([]);

  await db.update(stores).set({ type: "external" }).where(eq(stores.id, currencyStore.id));
  await expect(admin.api.product.moderate.mutate(photoDecision))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" }, message: listingBoundaryMessage });
  await expect(readPhotoProduct()).resolves.toEqual(pendingProduct);
  await expect(readPhotoDecisionAudits()).resolves.toEqual([]);
  await db.update(stores).set({ type: "internal" }).where(eq(stores.id, currencyStore.id));
  const storeZoneFilter = eq(stores.id, currencyStore.id);
  const productZoneFilter = eq(products.id, photoDraft.productId);
  await db.update(products).set({ name: invisibleProductName }).where(productZoneFilter);
  try {
    await expect(admin.api.product.moderate.mutate(photoDecision)).rejects.toMatchObject(productNameError);
    await expect(readPhotoProduct()).resolves.toMatchObject({
      name: invisibleProductName, status: "pending_review", moderationRevision: pendingProduct.moderationRevision,
    });
    await expect(readPhotoDecisionAudits()).resolves.toEqual([]);
  } finally {
    await db.update(products).set({ name: pendingProduct.name, updatedAt: pendingProduct.updatedAt }).where(productZoneFilter);
  }
  const missingApprovalZone = {
    data: { code: "BAD_REQUEST" },
    message: "The store and product both need a recorded operating zone before approval.",
  };
  try {
    for (const blank of ["", " \t\u00a0 "]) {
      await db.update(stores).set({ zone: blank }).where(storeZoneFilter);
      const beforeStoreZoneApproval = await readPhotoProduct();
      await expect(admin.api.product.moderate.mutate(photoDecision)).rejects.toMatchObject(missingApprovalZone);
      await expect(readPhotoProduct()).resolves.toEqual(beforeStoreZoneApproval);
      await db.update(stores).set({ zone }).where(storeZoneFilter);
      await db.update(products).set({ zone: blank }).where(productZoneFilter);
      // The fixture update itself advances updatedAt. Compare against the locked
      // record's committed state immediately before the approval attempt.
      const beforeProductZoneApproval = await readPhotoProduct();
      expect(beforeProductZoneApproval).toMatchObject({
        zone: blank, status: "pending_review", isActive: false, moderationRevision: pendingProduct.moderationRevision,
      });
      await expect(admin.api.product.moderate.mutate(photoDecision)).rejects.toMatchObject(missingApprovalZone);
      await expect(readPhotoProduct()).resolves.toEqual(beforeProductZoneApproval);
      await expect(readPhotoDecisionAudits()).resolves.toEqual([]);
      await expect(client().product.getById.query({ id: photoDraft.productId, zone })).resolves.toBeNull();
      await db.update(products).set({ zone: pendingProduct.zone }).where(productZoneFilter);
    }
  } finally {
    await db.update(stores).set({ zone }).where(storeZoneFilter);
    await db.update(products).set({ zone: pendingProduct.zone }).where(productZoneFilter);
  }
  for (const invalidPrice of [
    { price: "0.00", currency: pendingProduct.currency },
    { price: pendingProduct.price, currency: "BTC" },
  ]) {
    await db.update(products).set(invalidPrice).where(eq(products.id, photoDraft.productId));
    await expect(admin.api.product.moderate.mutate(photoDecision))
      .rejects.toThrow("A positive price with up to two decimals and a supported currency is required.");
    await expect(readPhotoProduct()).resolves.toMatchObject({ ...invalidPrice, status: "pending_review", isActive: false });
    await expect(readPhotoDecisionAudits()).resolves.toEqual([]);
  }
  await db.update(products).set({ price: pendingProduct.price, currency: pendingProduct.currency })
    .where(eq(products.id, photoDraft.productId));
  for (const weight of ["0.00", "-5.00"]) {
    await db.update(products).set({ weight }).where(eq(products.id, photoDraft.productId));
    await expect(admin.api.product.moderate.mutate(photoDecision))
      .rejects.toThrow("A positive recorded shipping weight is required before approval.");
    await expect(readPhotoProduct()).resolves.toMatchObject({ weight, status: "pending_review", isActive: false });
    await expect(readPhotoDecisionAudits()).resolves.toEqual([]);
  }
  await db.update(products).set({ weight: pendingProduct.weight }).where(eq(products.id, photoDraft.productId));
  const pendingProductWithPrice = await readPhotoProduct();
  await db.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT marketplace_moderation_qa_audit_failure
      CHECK (action <> 'marketplace.product.moderation_decision')
  `);
  try {
    await expect(admin.api.product.moderate.mutate(photoDecision)).rejects.toMatchObject({
      data: { code: "INTERNAL_SERVER_ERROR" },
      message: "The decision could not be recorded. Refresh the queue before trying again.",
    });
    await expect(readPhotoProduct()).resolves.toEqual(pendingProductWithPrice);
    await expect(readPhotoDecisionAudits()).resolves.toEqual([]);
  } finally {
    await db.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT marketplace_moderation_qa_audit_failure`);
  }

  const approvalAttempts = await Promise.allSettled([
    admin.api.product.moderate.mutate(photoDecision),
    approveFromLegacyClient(),
  ]);
  expect(approvalAttempts.filter((attempt) => attempt.status === "fulfilled")).toEqual([
    { status: "fulfilled", value: { success: true } },
  ]);
  expect(approvalAttempts.filter((attempt) => attempt.status === "rejected")).toEqual([
    expect.objectContaining({ reason: expect.objectContaining({
      data: expect.objectContaining({ code: "CONFLICT" }),
      message: "This product is no longer pending review.",
    }) }),
  ]);
  const approvedQueue = await readModerationQueue("approved");
  expect(approvedQueue.products.map(({ id }) => id)).toContain(photoDraft.productId);
  expect(approvedQueue.products.every(({ status }) => status === "approved")).toBe(true);
  expect((await readModerationQueue("pending_review")).products.map(({ id }) => id)).not.toContain(photoDraft.productId);
  await expect(admin.api.product.moderate.mutate({ ...photoDecision, action: "reject" }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  const approvalAudit = {
    userId: admin.id, userRole: "system_administrator", channel: "ADMIN",
    details: { previousStatus: "pending_review", newStatus: "approved" },
    severity: "info",
  };
  await expect(readPhotoDecisionAudits()).resolves.toEqual([expect.objectContaining(approvalAudit)]);
  await expect(client().product.getById.query({ id: photoDraft.productId, zone }))
    .resolves.toMatchObject({ images: [attachedPhoto], status: "approved" });
  const publicPhoto = await fetchPhoto(attachedPhoto);
  expect(publicPhoto.status).toBe(200);
  expect(publicPhoto.headers.get("cache-control")).toBe("private, no-store");
  const readPublicPhotoListing = () => client().product.getById.query({ id: photoDraft.productId, zone });
  const readPublicPhotoCatalogue = () => client().product.listActive.query({
    zone, storeId: currencyStore.id, search: pendingProduct.name,
  });
  const privateDecision = {
    moderationRevision: 17,
    moderationNote: "Synthetic internal review note.",
    moderatedBy: admin.id,
    moderatedAt: new Date("2026-01-03T11:00:00Z"),
  };
  await db.update(products).set(privateDecision).where(eq(products.id, photoDraft.productId));
  const [detail, catalogue] = await Promise.all([readPublicPhotoListing(), readPublicPhotoCatalogue()]);
  const publicListing = {
    id: photoDraft.productId, status: "approved", images: [attachedPhoto],
    price: pendingProduct.price, currency: pendingProduct.currency, stock: pendingProduct.stock,
  };
  expect(detail).toMatchObject(publicListing);
  expect(catalogue).toMatchObject({ total: 1, products: [publicListing] });
  for (const field of Object.keys(privateDecision)) {
    expect(detail).not.toHaveProperty(field);
    expect(catalogue.products[0]).not.toHaveProperty(field);
  }
  await expect(outsider.api.product.getOwnedById.query({ id: photoDraft.productId }))
    .resolves.toMatchObject(privateDecision);
  expect((await readModerationQueue("approved")).products).toContainEqual(
    expect.objectContaining({ id: photoDraft.productId, ...privateDecision }),
  );
  try {
    for (const change of ineligiblePhotoMerchantStates) {
      await db.update(users).set(change).where(photoMerchantFilter);
      await Promise.all([
        expect(readPublicPhotoListing()).resolves.toBeNull(),
        expect(readPublicPhotoCatalogue()).resolves.toEqual({ products: [], total: 0 }),
        expect(fetchPhoto(attachedPhoto)).resolves.toHaveProperty("status", 401),
        expect(fetchPhoto(attachedPhoto, admin.token)).resolves.toHaveProperty("status", 200),
        expect(readDraftPhoto()).resolves.toEqual([{ images: [attachedPhoto], status: "approved" }]),
      ]);
    }
  } finally {
    await db.update(users).set({
      isActive: photoMerchant.isActive, dropiRole: photoMerchant.dropiRole, channel: photoMerchant.channel,
    }).where(photoMerchantFilter);
  }
  await Promise.all([
    expect(readPublicPhotoListing()).resolves.toMatchObject(publicListing),
    expect(readPublicPhotoCatalogue()).resolves.toMatchObject({ total: 1, products: [publicListing] }),
    expect(fetchPhoto(attachedPhoto)).resolves.toHaveProperty("status", 200),
  ]);
  for (const unsupported of [
    { weight: "0.00" }, { weight: "-5.00" }, { price: "0.00" }, { currency: "BTC" }, { name: invisibleProductName },
  ]) {
    await db.update(products).set(unsupported).where(eq(products.id, photoDraft.productId));
    await expect(readPublicPhotoListing()).resolves.toBeNull();
    await expect(readPublicPhotoCatalogue()).resolves.toEqual({ products: [], total: 0 });
    expect((await fetchPhoto(attachedPhoto)).status).toBe(401);
    expect((await fetchPhoto(attachedPhoto, outsider.token)).status).toBe(200);
    expect((await fetchPhoto(attachedPhoto, admin.token)).status).toBe(200);
    await db.update(products).set({
      weight: pendingProduct.weight, price: pendingProduct.price, currency: pendingProduct.currency, name: pendingProduct.name,
    })
      .where(eq(products.id, photoDraft.productId));
  }
  await expect(readPublicPhotoListing()).resolves.toMatchObject({ id: photoDraft.productId, weight: pendingProduct.weight });
  await expect(readPublicPhotoCatalogue()).resolves.toMatchObject({
    total: 1, products: [expect.objectContaining({ id: photoDraft.productId })],
  });
  expect((await fetchPhoto(attachedPhoto)).status).toBe(200);
  expect((await fetchPhoto(attachedPhoto, undefined, "Outside authorized catalogue zone")).status).toBe(401);
  await db.update(stores).set({ type: "external" }).where(eq(stores.id, currencyStore.id));
  await expect(client().product.listActive.query({ zone, storeId: currencyStore.id }))
    .resolves.toEqual({ products: [], total: 0 });
  await expect(client().product.getById.query({ id: photoDraft.productId, zone })).resolves.toBeNull();
  await expect(client().store.getById.query({ id: currencyStore.id, zone })).resolves.toMatchObject({ type: "external" });
  expect((await fetchPhoto(attachedPhoto)).status).toBe(401);
  expect((await fetchPhoto(attachedPhoto, outsider.token)).status).toBe(200);
  expect((await fetchPhoto(attachedPhoto, admin.token)).status).toBe(200);
  await db.update(stores).set({ type: "internal" }).where(eq(stores.id, currencyStore.id));
  await db.update(stores).set({ status: "suspended" }).where(eq(stores.id, currencyStore.id));
  expect((await fetchPhoto(attachedPhoto)).status).toBe(401);
  await db.update(stores).set({ status: "active" }).where(eq(stores.id, currencyStore.id));
  await admin.api.product.moderate.mutate({
    productId: photoDraft.productId, action: "reject", note: "  Replace the photo with one of the actual item.  ",
  });
  await expect(outsider.api.product.getOwnedById.query({ id: photoDraft.productId })).resolves.toMatchObject({
    status: "rejected", moderationNote: "Replace the photo with one of the actual item.",
  });
  const rejectedQueue = await readModerationQueue("rejected");
  expect(rejectedQueue.products.map(({ id }) => id)).toContain(photoDraft.productId);
  expect(rejectedQueue.products.every(({ status }) => status === "rejected")).toBe(true);
  expect((await readModerationQueue("approved")).products.map(({ id }) => id)).not.toContain(photoDraft.productId);
  await expect(readPhotoDecisionAudits()).resolves.toEqual([
    expect.objectContaining(approvalAudit),
    expect.objectContaining({
      userId: admin.id, userRole: "system_administrator", channel: "ADMIN",
      details: { previousStatus: "approved", newStatus: "rejected" },
      severity: "warning",
    }),
  ]);
  expect((await fetchPhoto(attachedPhoto)).status).toBe(401);

  const correctionDraft = await outsider.api.product.create.mutate({
    ...catalogueItem, name: "Synthetic category correction", currency: "PHP",
  });
  const correction = { productId: correctionDraft.productId, viewerId: outsider.id, expectedStatus: "rejected" as const };
  const details = { id: correctionDraft.productId, viewerId: outsider.id };
  const readCorrection = () => outsider.api.product.getOwnedById.query(details);
  await db.update(products).set({ category: "Legacy unclassified" }).where(eq(products.id, correction.productId));
  await db.update(users).set({ isActive: false }).where(photoMerchantFilter);
  try {
    await admin.api.product.moderate.mutate({ productId: correction.productId, action: "reject", note: "Choose an eligible category." });
  } finally {
    await db.update(users).set({ isActive: photoMerchant.isActive }).where(photoMerchantFilter);
  }
  const failedCorrection = await outsider.api.product.submitForReview.mutate(correction);
  expect(failedCorrection).toMatchObject({
    success: false, action: "rejected",
    violations: expect.arrayContaining([expect.objectContaining({ rule: "CATEGORY_NOT_ELIGIBLE" })]),
  });
  await expect(readCorrection()).resolves.toMatchObject({
    moderationNote: "Choose an eligible category.", status: "rejected", isActive: false,
  });
  await expect(owner.api.product.update.mutate({ ...correction, name: "Another account" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(outsider.api.product.update.mutate({ ...correction, price: 250.755 }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  await expect(outsider.api.product.update.mutate({
    ...correction, name: "Synthetic corrected listing – Ceai de măceșe", description: "Synthetic corrections to the saved listing.",
    category: "Other", price: 269.50, weight: 1500, dimensions: exactFit,
  })).resolves.toEqual({ success: true });
  const correctionPhoto = (await outsider.api.product.saveDraftPhoto.mutate({ ...correction, fileBase64 })).photoUrl!;
  expect((await fetchPhoto(correctionPhoto)).status).toBe(401);
  await expect(readCorrection()).resolves.toMatchObject({
    name: "Synthetic corrected listing – Ceai de măceșe", category: "Other", currency: "PHP", price: "269.50",
    status: "rejected", moderationNote: "Choose an eligible category.", isActive: false,
    weight: "1500.00", dimensions: exactFit, images: [correctionPhoto],
  });
  await db.update(stores).set({ status: "suspended" }).where(eq(stores.id, currencyStore.id));
  await expect(outsider.api.product.update.mutate({ ...correction, weight: 1700 }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(outsider.api.product.submitForReview.mutate(correction))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await db.update(stores).set({ status: "active", trustScore: 100 }).where(eq(stores.id, currencyStore.id));

  vi.mocked(notifyOwner).mockClear();
  const resubmissions = await Promise.allSettled([
    outsider.api.product.submitForReview.mutate(correction),
    outsider.api.product.submitForReview.mutate(correction),
  ]);
  expect(resubmissions).toContainEqual({
    status: "fulfilled", value: expect.objectContaining({ success: true, action: "pending_review", autoModerated: false }),
  });
  expect(resubmissions).toContainEqual({
    status: "rejected", reason: expect.objectContaining({ data: expect.objectContaining({ code: "CONFLICT" }) }),
  });
  expect(notifyOwner).toHaveBeenCalledTimes(1);
  await expect(outsider.api.product.update.mutate({ ...correction, weight: 1600 }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(outsider.api.product.saveDraftPhoto.mutate({ ...correction, fileBase64: null }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(readCorrection()).resolves.toMatchObject({ status: "pending_review", images: [correctionPhoto], isActive: false });
  await expect(client().product.getById.query({ id: correction.productId, zone })).resolves.toBeNull();
  expect((await fetchPhoto(correctionPhoto)).status).toBe(401);
  const reviewRevision = async () => {
    const listing = (await readModerationQueue("pending_review")).products.find(({ id }) => id === correction.productId);
    expect(listing).toBeDefined();
    return listing!.moderationRevision;
  };
  const submitCorrectionDecision = (expectedRevision: number, action: "approve" | "reject") =>
    admin.api.product.moderate.mutate({
      viewerId: admin.id, productId: correction.productId, expectedStatus: "pending_review", expectedRevision, action,
      ...(action === "reject" ? { note: "Adjust the product description." } : {}),
    });
  const firstReview = await reviewRevision();
  await outsider.api.product.update.mutate({
    productId: correction.productId, description: "Synthetic pending catalogue edit.",
  });
  const editedReview = await reviewRevision();
  expect(editedReview).toBeGreaterThan(firstReview);
  await expect(submitCorrectionDecision(firstReview, "approve")).rejects.toMatchObject({
    data: { code: "CONFLICT" }, message: "This listing changed. Refresh and review it again.",
  });
  expect(await reviewRevision()).toBe(editedReview);
  await expect(submitCorrectionDecision(editedReview, "reject")).resolves.toEqual({ success: true });
  await expect(outsider.api.product.submitForReview.mutate(correction))
    .resolves.toMatchObject({ success: true, action: "pending_review" });
  const resubmittedReview = await reviewRevision();
  expect(resubmittedReview).toBeGreaterThan(editedReview);
  await expect(submitCorrectionDecision(editedReview, "approve")).rejects.toMatchObject({
    data: { code: "CONFLICT" }, message: "This listing changed. Refresh and review it again.",
  });
  expect(await reviewRevision()).toBe(resubmittedReview);
  await expect(submitCorrectionDecision(resubmittedReview, "approve")).resolves.toEqual({ success: true });
  await expect(client().product.getById.query({ id: correction.productId, zone }))
    .resolves.toMatchObject({ status: "approved", images: [correctionPhoto] });

  const withdrawProduct = () => outsider.api.product.remove.mutate({ productId: correction.productId });
  const withdrawalAudits = () => db.select().from(auditLogs).where(and(
    eq(auditLogs.action, "marketplace.product.deleted"),
    eq(auditLogs.resourceId, String(correction.productId)),
  ));
  await expect(owner.api.product.remove.mutate({ productId: correction.productId }))
    .rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
  await expect(withdrawalAudits()).resolves.toEqual([]);

  const currentMerchant = await getUserById(outsider.id);
  if (!currentMerchant) throw new Error("Missing isolated merchant fixture");
  const withdrawalCaller = appRouter.createCaller({
    user: currentMerchant, session: null, req: { headers: {} }, res: {},
  } as TrpcContext);
  const withdrawalAccount = eq(users.id, outsider.id);
  const readWithdrawalListing = () => client().product.getById.query({ id: correction.productId, zone });
  const publishedBeforeWithdrawal = await readWithdrawalListing();
  const readWithdrawalRecord = () => db.select().from(products).where(eq(products.id, correction.productId));
  const savedBeforeWithdrawal = await readWithdrawalRecord();
  expect(publishedBeforeWithdrawal).toMatchObject({ id: correction.productId, status: "approved" });
  try {
    for (const change of ineligiblePhotoMerchantStates) {
      await db.update(users).set(change).where(withdrawalAccount);
      await expect(withdrawalCaller.product.remove({ productId: correction.productId })).rejects.toMatchObject({
        code: "FORBIDDEN", message: "Withdrawing a product requires an active C1 merchant account.",
      });
      await expect(readWithdrawalListing()).resolves.toBeNull();
      await expect(readWithdrawalRecord()).resolves.toEqual(savedBeforeWithdrawal);
      await expect(withdrawalAudits()).resolves.toEqual([]);
    }
  } finally {
    await db.update(users).set({
      isActive: currentMerchant.isActive, dropiRole: currentMerchant.dropiRole, channel: currentMerchant.channel,
    }).where(withdrawalAccount);
  }
  await expect(readWithdrawalListing()).resolves.toEqual(publishedBeforeWithdrawal);

  const [suspendedListing] = await db.insert(products).values({
    storeId: currencyStore.id, name: "Synthetic suspended listing", zone, category: "Other",
    price: "15.00", currency: "EUR", weight: "300.00", status: "suspended", isActive: false,
    moderationRevision: 7, moderationNote: "Synthetic suspension evidence",
  }).$returningId();
  const suspendedDetails = { id: suspendedListing.id, viewerId: outsider.id };
  const originalSuspension = await outsider.api.product.getOwnedById.query(suspendedDetails);
  expect(originalSuspension).toMatchObject({ status: "suspended", isActive: false, moderationRevision: 7 });
  try {
    const suspensionSearch = { viewerId: outsider.id, search: "Synthetic suspended", limit: 1 };
    await expect(outsider.api.product.myProducts.query({ ...suspensionSearch, status: "suspended" }))
      .resolves.toMatchObject({
        products: [{ id: suspendedListing.id, status: "suspended", moderationNote: "Synthetic suspension evidence" }],
        total: 1,
      });
    await expect(outsider.api.product.myProducts.query({ ...suspensionSearch, status: "approved" }))
      .resolves.toEqual({ products: [], total: 0 });
    await expect(outsider.api.product.remove.mutate({ productId: suspendedListing.id })).rejects.toMatchObject({
      data: { code: "CONFLICT" },
      message: "This product is already unavailable because its listing is suspended.",
    });
    await expect(outsider.api.product.getOwnedById.query(suspendedDetails)).resolves.toEqual(originalSuspension);
    await expect(client().product.getById.query({ id: suspendedListing.id, zone })).resolves.toBeNull();
    const suspensionWrites = await db.select({ id: auditLogs.id }).from(auditLogs).where(and(
      eq(auditLogs.action, "marketplace.product.deleted"),
      eq(auditLogs.resourceId, String(suspendedListing.id)),
    ));
    expect(suspensionWrites).toEqual([]);
  } finally {
    await db.delete(products).where(eq(products.id, suspendedListing.id));
  }

  await db.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT marketplace_withdrawal_qa_audit_failure
      CHECK (action <> 'marketplace.product.deleted')
  `);
  try {
    await expect(withdrawProduct()).rejects.toMatchObject({
      data: { code: "INTERNAL_SERVER_ERROR" },
      message: "The product could not be deactivated. Refresh the product before trying again.",
    });
    await expect(client().product.getById.query({ id: correction.productId, zone }))
      .resolves.toMatchObject({ status: "approved" });
    await expect(withdrawalAudits()).resolves.toEqual([]);
  } finally {
    await db.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT marketplace_withdrawal_qa_audit_failure`);
  }

  await expect(Promise.all([withdrawProduct(), withdrawProduct()])).resolves.toEqual([
    { success: true }, { success: true },
  ]);
  await expect(readCorrection()).resolves.toMatchObject({ status: "draft", isActive: false });
  await expect(client().product.getById.query({ id: correction.productId, zone })).resolves.toBeNull();
  expect((await fetchPhoto(correctionPhoto)).status).toBe(401);
  expect((await fetchPhoto(correctionPhoto, outsider.token)).status).toBe(200);
  await expect(withdrawalAudits()).resolves.toEqual([expect.objectContaining({
    userId: outsider.id, channel: "C1", severity: "warning",
    details: {
      storeId: currencyStore.id, previousStatus: "approved", newStatus: "draft", reason: "merchant_requested",
    },
  })]);

  const newStoreZone = "Synthetic relocated Marketplace QA";
  const [{ id: listedProductId }] = await db.insert(products).values({
    storeId: currencyStore.id, name: "Synthetic approved relocation item", zone, category: "Other",
    price: "15.00", currency: "EUR", weight: "300.00", status: "approved", isActive: true, moderationRevision: 7,
  }).$returningId();
  const readRelocationProduct = (id: number) => outsider.api.product.getOwnedById.query({ id });
  const reviewForPublicListing = {
    productId: listedProductId, storeId: currencyStore.id, overallRating: 5, qualityRating: 4,
    comment: "Synthetic catalogue review", isVerifiedPurchase: true, createdAt: reviewTime,
  };
  const privateReviewLinks = { orderId: olderReady.id, userId: admin.id };
  const latestReviewForPublicListing = {
    ...reviewForPublicListing, overallRating: 4, comment: "Second synthetic catalogue review",
  };
  const [firstListingReview, latestListingReview, foreignStoreReview] = await db.insert(productReviews).values([
    { ...reviewForPublicListing, ...privateReviewLinks },
    { ...latestReviewForPublicListing, ...privateReviewLinks },
    { ...reviewForPublicListing, ...privateReviewLinks, storeId: store.id, comment: "Synthetic mismatched storefront" },
  ]).$returningId();
  try {
    const first = { id: firstListingReview.id, ...reviewForPublicListing };
    const latest = { id: latestListingReview.id, ...latestReviewForPublicListing };
    const listReviews = (offset: number, requestedZone = zone) => client().review.getForProduct.query({
      productId: listedProductId, zone: requestedZone, limit: 1, offset,
    });
    const detail = await client().product.getById.query({ id: listedProductId, zone });
    expect(detail?.reviews).toEqual([latest, first]);
    await expect(listReviews(0)).resolves.toEqual({ reviews: [latest], total: 2 });
    await expect(listReviews(1)).resolves.toEqual({ reviews: [first], total: 2 });
    const emptyReviews = { reviews: [], total: 0 };
    await expect(listReviews(0, newStoreZone)).resolves.toEqual(emptyReviews);
    await expect(client().review.getForProduct.query({ productId: listedProductId })).resolves.toEqual(emptyReviews);
    await expect(outsider.api.review.getForProduct.query({ productId: listedProductId, limit: 1 }))
      .resolves.toEqual({ reviews: [latest], total: 2 });

    const approvedProduct = eq(products.id, listedProductId);
    try {
      for (const change of [{ status: "pending_review", stock: 1 }, { status: "approved", stock: 0 }] as const) {
        await db.update(products).set(change).where(approvedProduct);
        await expect(listReviews(0)).resolves.toEqual(emptyReviews);
      }
    } finally {
      await db.update(products).set({ status: "approved", stock: null }).where(approvedProduct);
    }
    await db.update(users).set({ isActive: false }).where(reviewOwnerScope);
    try {
      await expect(listReviews(0)).resolves.toEqual(emptyReviews);
    } finally {
      await db.update(users).set({ isActive: true }).where(reviewOwnerScope);
    }
    await expect(listReviews(0)).resolves.toEqual({ reviews: [latest], total: 2 });
    const owned = await readRelocationProduct(listedProductId);
    expect(owned?.reviews).toEqual([{ ...latest, ...privateReviewLinks }, { ...first, ...privateReviewLinks }]);

    let deleted = false;
    const removeReviewBeforeCount = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
      const prepared: ReturnType<typeof prepareProductSelect> = Reflect.apply(prepareProductSelect, this, []);
      if (this.toSQL().sql.startsWith("select count(*) from `productReviews`")) {
        const execute = prepared.execute.bind(prepared);
        vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
          await db.delete(productReviews).where(eq(productReviews.id, firstListingReview.id));
          deleted = true;
          return execute(values);
        });
      }
      return prepared;
    });
    try {
      await expect(listReviews(1)).resolves.toEqual({ reviews: [first], total: 2 });
      expect(deleted).toBe(true);
    } finally {
      removeReviewBeforeCount.mockRestore();
    }
    await expect(listReviews(0)).resolves.toEqual({ reviews: [latest], total: 1 });
    await expect(listReviews(1)).resolves.toEqual({ reviews: [], total: 1 });
  } finally {
    await db.delete(productReviews).where(inArray(productReviews.id, [firstListingReview.id, latestListingReview.id, foreignStoreReview.id]));
  }
  const draftBeforeMove = await readRelocationProduct(legacy.productId);
  expect(draftBeforeMove).toMatchObject({ zone, status: "draft" });
  if (!draftBeforeMove) throw new Error("Missing synthetic relocation draft");
  const updateStore = outsider.api.store.update.mutate;
  const readStore = () => outsider.api.store.getMyStore.query();
  const readPublicStore = () => client().store.getById.query({ zone, id: currencyStore.id });
  const storeBeforeDeactivation = await readStore();
  const ownedCatalogueBeforeDeactivation = await readDraftPage(0);
  expect(ownedCatalogueBeforeDeactivation.products).toHaveLength(1);
  const admittedStoreOwner = appRouter.createCaller({
    user: await getUserById(outsider.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext);
  const marketplaceOwner = eq(users.id, outsider.id);
  await db.update(users).set({ isActive: false }).where(marketplaceOwner);
  try {
    await expect(admittedStoreOwner.store.getMyStore({ viewerId: outsider.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedStoreOwner.store.getMyStore()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedStoreOwner.store.update({
      zone: newStoreZone, physicalAddress: "Uncommitted synthetic pickup",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await db.update(users).set({ isActive: true }).where(marketplaceOwner);
  }
  try {
    for (const changedAccess of ineligibleStoreStates) {
      await db.update(users).set(changedAccess).where(marketplaceOwner);
      const storeAccessError = { code: "FORBIDDEN", message: "Opening Store Setup requires an active C1 merchant account." };
      await expect(admittedStoreOwner.store.getMyStore({ viewerId: outsider.id })).rejects.toMatchObject(storeAccessError);
      await expect(admittedStoreOwner.store.getMyStore()).rejects.toMatchObject(storeAccessError);
      await expect(admittedStoreOwner.product.myProducts({ viewerId: outsider.id, limit: 1 }))
        .rejects.toMatchObject(privateStoreAccessError);
      await expect(admittedStoreOwner.product.myProducts({ limit: 1 }))
        .rejects.toMatchObject(privateStoreAccessError);
      await expect(admittedStoreOwner.product.getOwnedById({ viewerId: outsider.id, id: legacy.productId }))
        .rejects.toMatchObject(privateStoreAccessError);
      await expect(admittedStoreOwner.product.getOwnedById({ id: legacy.productId }))
        .rejects.toMatchObject(privateStoreAccessError);
      await expect(admittedStoreOwner.store.update({
        zone: newStoreZone, physicalAddress: "Uncommitted synthetic pickup",
      })).rejects.toMatchObject({ code: "FORBIDDEN", message: "Editing a store requires an active C1 merchant account." });
    }
  } finally {
    await db.update(users).set(admittedMerchantState).where(marketplaceOwner);
  }
  await expect(readStore()).resolves.toEqual(storeBeforeDeactivation);
  await expect(readDraftPage(0)).resolves.toEqual(ownedCatalogueBeforeDeactivation);
  await expect(courier.api.product.myProducts.query({ viewerId: courier.id }))
    .resolves.toEqual({ products: [], total: 0 });
  await expect(courier.api.product.getOwnedById.query({ viewerId: courier.id, id: legacy.productId })).resolves.toBeNull();
  await expect(readRelocationProduct(legacy.productId)).resolves.toEqual(draftBeforeMove);
  await expect(updateStore({ physicalAddress: "  Synthetic pickup lane 7  ", contactPhone: "  0000000000  " }))
    .resolves.toEqual({ success: true });
  await expect(readStore()).resolves.toMatchObject({ physicalAddress: "Synthetic pickup lane 7", contactPhone: "0000000000" });
  await expect(readPublicStore()).resolves.toMatchObject({ physicalAddress: "Synthetic pickup lane 7" });
  await expect(updateStore({ description: "Synthetic updated description" })).resolves.toEqual({ success: true });
  await expect(readStore()).resolves.toMatchObject({ physicalAddress: "Synthetic pickup lane 7", contactPhone: "0000000000" });
  await expect(updateStore({ physicalAddress: null })).resolves.toEqual({ success: true });
  await expect(readStore()).resolves.toMatchObject({ physicalAddress: null, contactPhone: "0000000000" });
  await expect(readPublicStore()).resolves.toMatchObject({ physicalAddress: null });
  await expect(updateStore({ contactPhone: "  " })).resolves.toEqual({ success: true });
  await expect(readStore()).resolves.toMatchObject({ physicalAddress: null, contactPhone: null });
  await expect(readRelocationProduct(listedProductId)).resolves.toMatchObject({
    zone, status: "approved", isActive: true, moderationRevision: 7,
  });
  await expect(updateStore({ zone: "Z".repeat(101) })).rejects.toMatchObject({
    data: { code: "BAD_REQUEST" }, message: "Marketplace zone exceeds 100 characters.",
  });
  await expect(outsider.api.store.getMyStore.query()).resolves.toMatchObject({ id: currencyStore.id, zone });
  await expect(readRelocationProduct(listedProductId)).resolves.toMatchObject({
    zone, status: "approved", isActive: true, moderationRevision: 7,
  });
  const relocateStore = () => updateStore({ zone: newStoreZone });
  await db.execute(sql`
    ALTER TABLE products ADD CONSTRAINT marketplace_store_move_qa_failure
      CHECK (name <> 'Synthetic approved relocation item' OR zone <> 'Synthetic relocated Marketplace QA')
  `);
  try {
    await expect(relocateStore()).rejects.toMatchObject({
      data: { code: "INTERNAL_SERVER_ERROR" },
      message: "Store changes could not be saved. Reopen Store Setup before trying again.",
    });
    await expect(outsider.api.store.getMyStore.query()).resolves.toMatchObject({ id: currencyStore.id, zone });
    await expect(readRelocationProduct(legacy.productId)).resolves.toEqual(draftBeforeMove);
    await expect(readRelocationProduct(listedProductId)).resolves.toMatchObject({
      zone, status: "approved", isActive: true, moderationRevision: 7,
    });
    await expect(client().product.getById.query({ id: listedProductId, zone })).resolves.toMatchObject({ status: "approved" });
  } finally {
    await db.execute(sql`ALTER TABLE products DROP CONSTRAINT marketplace_store_move_qa_failure`);
  }

  await expect(relocateStore()).resolves.toEqual({ success: true });
  await expect(outsider.api.store.getMyStore.query()).resolves.toMatchObject({ id: currencyStore.id, zone: newStoreZone });
  await expect(readRelocationProduct(legacy.productId)).resolves.toMatchObject({
    zone: newStoreZone, status: "draft", moderationRevision: draftBeforeMove.moderationRevision + 1,
  });
  await expect(readRelocationProduct(listedProductId)).resolves.toMatchObject({
    zone: newStoreZone, status: "pending_review", isActive: false, moderationRevision: 8,
  });
  for (const publicZone of [zone, newStoreZone]) {
    await expect(client().product.getById.query({ id: listedProductId, zone: publicZone })).resolves.toBeNull();
  }
  await expect(relocateStore()).resolves.toEqual({ success: true });
  await expect(readRelocationProduct(listedProductId)).resolves.toMatchObject({ moderationRevision: 8 });

  // Simulate older unset store and product zones with a previously approved product.
  const blankLegacyZone = " \t\u00a0 ";
  const draftAfterZoneRepair = {
    name: "Synthetic draft after zone repair", price: 12, category: "Other", weight: 150,
  };
  const draftAfterZoneRepairFilter = and(eq(products.storeId, currencyStore.id), eq(products.name, draftAfterZoneRepair.name));
  const readBadgeCount = () => db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(deliveryBadges);
  const badgeCountBefore = await readBadgeCount();
  try {
    for (const change of [
      { isActive: false, dropiRole: "merchant", channel: "C1" },
      { isActive: true, dropiRole: "customer", channel: "C1" },
      { isActive: true, dropiRole: "merchant", channel: "C2" },
    ] as const) {
      await db.update(users).set(change).where(marketplaceOwner);
      await expect(admittedStoreOwner.product.create(draftAfterZoneRepair)).rejects.toMatchObject({
        code: "FORBIDDEN", message: "Adding a product requires an active C1 merchant account.",
      });
      await expect(db.select({ id: products.id }).from(products).where(draftAfterZoneRepairFilter)).resolves.toEqual([]);
      await expect(readBadgeCount()).resolves.toEqual(badgeCountBefore);
    }
  } finally {
    await db.update(users).set({ isActive: true, dropiRole: "merchant", channel: "C1" }).where(marketplaceOwner);
  }
  for (const blankZone of ["", blankLegacyZone]) {
    await db.update(stores).set({ zone: blankZone }).where(eq(stores.id, currencyStore.id));
    await expect(outsider.api.product.create.mutate(draftAfterZoneRepair)).rejects.toMatchObject({
      data: { code: "BAD_REQUEST" }, message: "Set your operating zone in Store Setup before adding a product.",
    });
    await expect(db.select({ id: products.id }).from(products).where(draftAfterZoneRepairFilter)).resolves.toEqual([]);
    await expect(readBadgeCount()).resolves.toEqual(badgeCountBefore);
  }
  await db.update(products).set({ zone: blankLegacyZone, status: "approved", isActive: true })
    .where(eq(products.id, listedProductId));
  await expect(client().product.getById.query({ id: listedProductId, zone: newStoreZone })).resolves.toBeNull();
  await expect(relocateStore()).resolves.toEqual({ success: true });
  await expect(readStore()).resolves.toMatchObject({ zone: newStoreZone });
  const correctedDraft = await outsider.api.product.create.mutate(draftAfterZoneRepair);
  await expect(readRelocationProduct(correctedDraft.productId)).resolves.toMatchObject({
    zone: newStoreZone, status: "draft", isActive: false,
  });
  const [before] = badgeCountBefore;
  await expect(readBadgeCount()).resolves.toEqual([{ count: before.count + 3 }]);
  await expect(readRelocationProduct(legacy.productId)).resolves.toMatchObject({
    zone: newStoreZone, status: "draft", moderationRevision: draftBeforeMove.moderationRevision + 2,
  });
  const correctedListing = { zone: newStoreZone, status: "pending_review", isActive: false, moderationRevision: 9 };
  await expect(readRelocationProduct(listedProductId)).resolves.toMatchObject(correctedListing);
  await expect(client().product.getById.query({ id: listedProductId, zone: newStoreZone })).resolves.toBeNull();
  await expect(relocateStore()).resolves.toEqual({ success: true });
  await expect(readRelocationProduct(listedProductId)).resolves.toMatchObject(correctedListing);

  const draftDuringMove = {
    name: "Synthetic draft during relocation", price: 15, category: "Other", weight: 300,
  };
  let pendingDraft: Promise<{ success: boolean; productId: number } | Error> | undefined;
  await db.transaction(async (move) => {
    await move.update(stores).set({ zone }).where(eq(stores.id, currencyStore.id));
    await move.update(products).set({ zone }).where(eq(products.storeId, currencyStore.id));
    pendingDraft = outsider.api.product.create.mutate(draftDuringMove).catch((error: Error) => error);
    // Observe the blocked read on the same store before committing the new zone.
    await vi.waitFor(async () => {
      const [waiting] = await move.execute(sql`
        SELECT ID FROM INFORMATION_SCHEMA.PROCESSLIST
        WHERE ID <> CONNECTION_ID()
          AND DB = DATABASE()
          AND LOWER(INFO) LIKE 'select % from \`stores\`% for update'
      `);
      expect(waiting).not.toEqual([]);
    }, { timeout: 3000, interval: 25 });
  });
  const relocatedDraft = await pendingDraft;
  if (!relocatedDraft || relocatedDraft instanceof Error) {
    throw new Error("Draft did not save after the store move", { cause: relocatedDraft });
  }
  await expect(readRelocationProduct(relocatedDraft.productId)).resolves.toMatchObject({
    zone, status: "draft", isActive: false,
  });
  await expect(outsider.api.product.create.mutate({ ...draftDuringMove, zone: newStoreZone }))
    .rejects.toMatchObject({ message: "Product zone must match the merchant store operating zone." });
  const matchingDrafts = await db.select({ id: products.id }).from(products).where(and(
    eq(products.storeId, currencyStore.id), eq(products.name, draftDuringMove.name),
  ));
  expect(matchingDrafts).toEqual([{ id: relocatedDraft.productId }]);

  // The earlier outside-merchant checks are complete. Reuse that disposable
  // identity as the buyer, without provisioning another QA account.
  await db.update(users).set({ dropiRole: "customer" }).where(eq(users.id, outsider.id));
  const buyer = outsider;
  const [{ id: checkoutStoreId }] = await db.insert(stores).values({
    ownerId: owner.id, name: "Synthetic lifecycle store", type: "internal",
    status: "active", zone, category: "Other",
  }).$returningId();
  const [{ id: checkoutProductId }] = await db.insert(products).values({
    storeId: checkoutStoreId, name: "Synthetic lifecycle item", price: "17.50", weight: "300.00",
    category: "Other", zone, status: "approved", isActive: true, stock: 1,
  }).$returningId();
  const checkout = await buyer.api.operations.placeOrder.mutate({
    storeId: checkoutStoreId, zone, deliveryAddress: "Synthetic lifecycle destination",
    items: [{ productId: checkoutProductId, quantity: 1 }],
  });
  const { orderId: readyOrderId, orderUid: readyOrderUid } = checkout;
  expect(checkout.status).toBe("initiated");
  await expect(owner.api.operations.myOrders.query({ viewerId: owner.id, view: "merchant_queue" }))
    .resolves.toMatchObject({ orders: expect.arrayContaining([expect.objectContaining({ id: readyOrderId, status: "initiated" })]) });
  const merchantTransition = (newStatus: "validated" | "preparing" | "ready") =>
    owner.api.operations.transitionOrder.mutate({ orderId: readyOrderId, newStatus });
  const markReady = () => merchantTransition("ready");
  const readReadyOrder = () => owner.api.operations.myOrderById.query({ viewerId: owner.id, id: readyOrderId });
  const readReadyTimeline = () => owner.api.operations.myOrderTimeline.query({ viewerId: owner.id, orderId: readyOrderId });
  const readReadyNotices = () => db.select().from(inAppNotifications).where(and(
    eq(inAppNotifications.userId, buyer.id),
    eq(inAppNotifications.body, `${readyOrderUid}: preparing → ready.`),
  ));
  await db.insert(pilotProfiles).values({ userId: courier.id, isAvailable: true });
  const readyCard = async () => {
    const result = await courier.api.operations.availableMarketplaceOrders.query({ viewerId: courier.id });
    return result.orders.find(({ id }) => id === readyOrderId);
  };
  const courierReadyNotices = async () => {
    const result = await courier.api.notifications.getNotifications.query();
    return result.notifications.filter(({ body }) =>
      body === `Order ${readyOrderUid} is READY and available for voluntary acceptance.`);
  };
  const queueMerchantAccount = eq(users.id, owner.id);
  const admittedQueueMerchant = appRouter.createCaller({
    user: await getUserById(owner.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const assertStaleMerchantDenied = async (
    newStatus: "validated" | "preparing" | "ready",
    change: Partial<Pick<typeof users.$inferInsert, "dropiRole" | "isActive" | "channel">>,
  ) => {
    const history = await readReadyTimeline();
    try {
      await db.update(users).set(change).where(queueMerchantAccount);
      await expect(admittedQueueMerchant.transitionOrder({ orderId: readyOrderId, newStatus }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      await db.update(users).set({ isActive: true, dropiRole: "merchant", channel: "C1" }).where(queueMerchantAccount);
    }
    await expect(readReadyTimeline()).resolves.toEqual(history);
  };

  for (const [from, to, accountChange] of [
    ["initiated", "validated", { dropiRole: "customer" }],
    ["validated", "preparing", { isActive: false }],
  ] as const) {
    await assertStaleMerchantDenied(to, accountChange);
    await expect(readReadyOrder()).resolves.toMatchObject({ status: from });
    const attempts = await Promise.all([merchantTransition(to), merchantTransition(to)]);
    expect(attempts).toEqual(expect.arrayContaining([
      expect.objectContaining({ previousStatus: from, status: to, readyPilotNotifications: 0 }),
      expect.objectContaining({ previousStatus: to, status: to, readyPilotNotifications: 0 }),
    ]));
    await expect(buyer.api.operations.transitionOrder.mutate({ orderId: readyOrderId, newStatus: to }))
      .rejects.toThrow(`Transition ${to} → ${to} is not allowed.`);
    const notices = await db.select().from(inAppNotifications).where(and(
      eq(inAppNotifications.userId, buyer.id),
      eq(inAppNotifications.body, `${readyOrderUid}: ${from} → ${to}.`),
    ));
    expect(notices).toHaveLength(1);
  }
  await expect(merchantTransition("validated")).rejects.toThrow("Transition preparing → validated is not allowed.");
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "preparing" });
  await expect(readyCard()).resolves.toBeUndefined();
  await expect(courierReadyNotices()).resolves.toEqual([]);
  await assertStaleMerchantDenied("ready", { channel: "C2" });
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "preparing" });
  await expect(readReadyNotices()).resolves.toEqual([]);
  await expect(readyCard()).resolves.toBeUndefined();
  await expect(courierReadyNotices()).resolves.toEqual([]);
  const historyBeforeReady = await readReadyTimeline();
  expect(historyBeforeReady.events).toHaveLength(3);
  await db.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT marketplace_ready_qa_audit_failure
      CHECK (
        action <> 'order.status_transition' OR resourceId <> '${sql.raw(String(readyOrderId))}'
        OR JSON_UNQUOTE(JSON_EXTRACT(details, '$.newStatus')) <> 'ready'
      )
  `);
  try {
    await expect(markReady()).rejects.toMatchObject({
      data: { code: "INTERNAL_SERVER_ERROR" },
      message: "The order status could not be recorded. Try again.",
    });
    await expect(readReadyOrder()).resolves.toMatchObject({ status: "preparing" });
    await expect(readReadyTimeline()).resolves.toEqual(historyBeforeReady);
    await expect(readReadyNotices()).resolves.toEqual([]);
    await expect(readyCard()).resolves.toBeUndefined();
    await expect(courierReadyNotices()).resolves.toEqual([]);
  } finally {
    await db.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT marketplace_ready_qa_audit_failure`);
  }
  const readyAttempts = await Promise.all([markReady(), markReady()]);
  expect(readyAttempts).toEqual(expect.arrayContaining([
    expect.objectContaining({ previousStatus: "preparing", status: "ready", readyPilotNotifications: 1 }),
    expect.objectContaining({ previousStatus: "ready", status: "ready", readyPilotNotifications: 0 }),
  ]));
  await expect(buyer.api.operations.transitionOrder.mutate({ orderId: readyOrderId, newStatus: "ready" }))
    .rejects.toThrow("Transition ready → ready is not allowed.");
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "ready" });
  // Force the transition records into the same second independently of runner speed.
  await db.update(auditLogs).set({ createdAt: new Date("2026-01-03T11:00:00Z") }).where(and(
    eq(auditLogs.resourceType, "order"), eq(auditLogs.resourceId, String(readyOrderId)),
  ));
  const transitions = [
    { previousStatus: "preparing", newStatus: "ready" },
    { previousStatus: "validated", newStatus: "preparing" },
    { previousStatus: "initiated", newStatus: "validated" },
  ];
  const timeline = { events: [
    ...transitions.map((transition) => expect.objectContaining({
      action: "order.status_transition",
      actorRole: "merchant",
      details: expect.objectContaining({ orderUid: readyOrderUid, ...transition }),
    })),
    expect.objectContaining({ action: "order.created", actorRole: "customer" }),
  ] };
  await expect(readReadyTimeline()).resolves.toEqual(timeline);
  await expect(readReadyTimeline()).resolves.toEqual(timeline);
  await assertStaleMerchantDenied("ready", { dropiRole: "customer" });
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "ready" });
  const buyerReadyNotices = await readReadyNotices();
  expect(buyerReadyNotices).toHaveLength(1);
  expect(JSON.parse(buyerReadyNotices[0].data ?? "null")).toMatchObject({
    orderId: readyOrderId, orderUid: readyOrderUid, status: "ready",
  });
  await Promise.all([
    expect(buyer.api.operations.myOrderById.query({ viewerId: buyer.id, id: readyOrderId }))
      .resolves.toMatchObject({ id: readyOrderId, status: "ready" }),
    expect(courier.api.operations.myOrderById.query({ viewerId: courier.id, id: readyOrderId }))
      .resolves.toBeNull(),
    expect(readyCard()).resolves.toMatchObject({ id: readyOrderId, orderUid: readyOrderUid, status: "ready" }),
  ]);
  const participants = await db.select({ id: users.id, name: users.name }).from(users)
    .where(inArray(users.id, [owner.id, courier.id]));
  const participantNames = new Map(participants.map(({ id, name }) => [id, name]));
  const namedMerchant = participantNames.get(owner.id);
  const namedCourier = participantNames.get(courier.id);
  const merchantFallback = `Merchant #${owner.id}`;
  await expect(readyCard()).resolves.toMatchObject({ merchantName: namedMerchant });
  await db.update(users).set({ name: null }).where(eq(users.id, owner.id));
  try {
    await expect(readyCard()).resolves.toMatchObject({ merchantName: merchantFallback });
  } finally {
    await db.update(users).set({ name: namedMerchant }).where(eq(users.id, owner.id));
  }
  const notices = await courierReadyNotices();
  expect(notices).toEqual([expect.objectContaining({ title: "Delivery available", category: "missions" })]);
  expect(JSON.parse(notices[0].data ?? "null")).toMatchObject({ type: "order_ready", orderId: readyOrderId });
  const deliveryPartnerAccount = eq(users.id, courier.id);
  const admittedDeliveryPartner = appRouter.createCaller({
    user: await getUserById(courier.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const assertStaleCourierDenied = async (
    input: Parameters<typeof admittedDeliveryPartner.transitionOrder>[0],
    change: Partial<Pick<typeof users.$inferInsert, "dropiRole" | "isActive" | "channel">>,
  ) => {
    const history = await readReadyTimeline();
    try {
      await db.update(users).set(change).where(deliveryPartnerAccount);
      await expect(admittedDeliveryPartner.transitionOrder(input)).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "Updating a Marketplace delivery requires an active C1 delivery partner account.",
      });
    } finally {
      await db.update(users).set({
        isActive: true, dropiRole: "delivery_partner", channel: "C1",
      }).where(deliveryPartnerAccount);
    }
    await expect(readReadyTimeline()).resolves.toEqual(history);
  };

  const licence = eq(verifications.id, courierLicenceId);
  const verificationDenied = {
    code: "FORBIDDEN",
    message: "Marketplace delivery updates require current approved courier verification.",
  };
  const expiredLicence = new Date(Date.now() - 86_400_000);
  const assertStaleCourierVerificationDenied = async (
    input: Parameters<typeof admittedDeliveryPartner.transitionOrder>[0],
    evidenceChange: Partial<Pick<typeof verifications.$inferInsert, "status" | "expiryDate">>,
  ) => {
    const history = await readReadyTimeline();
    try {
      await db.update(verifications).set(evidenceChange).where(licence);
      await expect(admittedDeliveryPartner.transitionOrder(input)).rejects.toMatchObject(verificationDenied);
    } finally {
      await db.update(verifications).set({ status: "approved", expiryDate: courierLicenceExpiry }).where(licence);
    }
    await expect(readReadyTimeline()).resolves.toEqual(history);
  };

  await assertStaleCourierDenied({ orderId: readyOrderId, newStatus: "accepted" }, { dropiRole: "merchant" });
  await assertStaleCourierVerificationDenied({ orderId: readyOrderId, newStatus: "accepted" }, { expiryDate: expiredLicence });
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "ready", pilotId: null });
  const acceptOrder = () => courier.api.operations.transitionOrder.mutate({ orderId: readyOrderId, newStatus: "accepted" });
  expect(await Promise.all([acceptOrder(), acceptOrder()])).toEqual(expect.arrayContaining([
    expect.objectContaining({ previousStatus: "ready", status: "accepted", pilotId: courier.id }),
    expect.objectContaining({ previousStatus: "accepted", status: "accepted", pilotId: courier.id }),
  ]));
  const acceptAs = (account: typeof courier) =>
    account.api.operations.transitionOrder.mutate({ orderId: readyOrderId, newStatus: "accepted" });
  await expect(acceptAs(buyer)).rejects.toThrow("Transition accepted → accepted is not allowed.");
  await expect(acceptAs(crossChannel)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

  // Reuse the other disposable courier to exercise the assignment check after
  // the normal role/channel gate, then restore its earlier test role context.
  const [{ id: otherLicence }] = await db.insert(verifications).values({
    userId: crossChannel.id, documentType: "driving_license", status: "approved",
    reviewedBy: admin.id, reviewedAt: new Date(), expiryDate: new Date(Date.now() + 86_400_000),
  }).$returningId();
  const otherCourier = (await getUserById(crossChannel.id))!;
  const [{ id: otherProfileId }] = await db.insert(pilotProfiles)
    .values({ userId: crossChannel.id, isAvailable: true }).$returningId();
  const readyFixtures = [
    { orderUid: randomUUID(), isAvailable: true, isAssigned: true, isOwnerQa: false },
    { orderUid: randomUUID(), isAvailable: false, isAssigned: true, isOwnerQa: false },
    { orderUid: randomUUID(), isAvailable: true, isAssigned: false, isOwnerQa: true },
    { orderUid: randomUUID(), isAvailable: true, isAssigned: false, isOwnerQa: false },
  ];
  const readyOrders = await db.insert(orders).values(readyFixtures.map(({ orderUid, isAssigned, isOwnerQa }) => ({
    orderUid, customerId: buyer.id, merchantId: owner.id, status: "preparing" as const,
    pilotId: isAssigned ? courier.id : null, zone,
    items: isOwnerQa ? [{
      name: "Synthetic Owner QA item",
      quantity: 1,
      ownerQaFixture: {
        issue: 380, kind: "terrestrial", label: "Synthetic QA mission", targetPilotId: courier.id,
        deliveryMode: "terrestrial", vehicleType: "van", vehicleId: "Synthetic QA van",
      },
    }] : [],
  }))).$returningId();
  const readyNotices = (orderUid: string) => ({
    availability: `Order ${orderUid} is READY and available for voluntary acceptance.`,
    status: `${orderUid}: preparing → ready.`,
  });
  const readyBodies = readyFixtures.flatMap(({ orderUid }) => Object.values(readyNotices(orderUid)));
  try {
    await db.update(users).set({ channel: "C1", isVerified: true }).where(eq(users.id, crossChannel.id));
    await expect(acceptAs(crossChannel)).rejects.toThrow("Transition accepted → accepted is not allowed.");

    for (const [index, { orderUid, isAvailable, isAssigned, isOwnerQa }] of readyFixtures.entries()) {
      const orderId = readyOrders[index].id;
      const isAvailableToOtherCourier = !isAssigned && !isOwnerQa;
      const readyPilotNotifications = Number(isAvailable) + Number(isAvailableToOtherCourier);
      await db.update(pilotProfiles).set({ isAvailable }).where(eq(pilotProfiles.userId, courier.id));
      await expect(owner.api.operations.transitionOrder.mutate({ orderId, newStatus: "ready" }))
        .resolves.toMatchObject({ status: "ready", pilotId: isAssigned ? courier.id : null, readyPilotNotifications });
      const { availability, status } = readyNotices(orderUid);
      const inboxNotices = await db.select({ userId: inAppNotifications.userId, body: inAppNotifications.body })
        .from(inAppNotifications).where(inArray(inAppNotifications.body, [availability, status]));
      expect(inboxNotices).toHaveLength(2 + Number(isAvailableToOtherCourier));
      expect(inboxNotices).toEqual(expect.arrayContaining([
        { userId: buyer.id, body: status },
        { userId: courier.id, body: isAvailable ? availability : status },
        ...(isAvailableToOtherCourier ? [{ userId: crossChannel.id, body: availability }] : []),
      ]));
      const orderPushes = vi.mocked(sendPushToUser).mock.calls
        .filter(([, message]) => message.data?.orderId === orderId)
        .map(([userId, message]) => ({ userId, title: message.title }));
      expect(orderPushes).toHaveLength(2 + Number(isAvailableToOtherCourier));
      expect(orderPushes).toEqual(expect.arrayContaining([
        { userId: buyer.id, title: "Order Ready" },
        { userId: courier.id, title: isAvailable ? "Delivery available" : "Mission Ready" },
        ...(isAvailableToOtherCourier ? [{ userId: crossChannel.id, title: "Delivery available" }] : []),
      ]));
      if (isOwnerQa) {
        const [targetRadar, otherRadar] = await Promise.all([
          courier.api.operations.availableMarketplaceOrders.query({ viewerId: courier.id }),
          crossChannel.api.operations.availableMarketplaceOrders.query({ viewerId: crossChannel.id }),
        ]);
        expect(targetRadar.orders.some(({ id }) => id === orderId)).toBe(true);
        expect(otherRadar.orders.some(({ id }) => id === orderId)).toBe(false);
      }
    }
  } finally {
    await db.update(pilotProfiles).set({ isAvailable: true }).where(eq(pilotProfiles.userId, courier.id));
    await db.update(users).set({ channel: otherCourier.channel, isVerified: otherCourier.isVerified })
      .where(eq(users.id, crossChannel.id));
    await db.delete(pilotProfiles).where(eq(pilotProfiles.id, otherProfileId));
    await db.delete(inAppNotifications).where(inArray(inAppNotifications.body, readyBodies));
    await db.delete(orders).where(inArray(orders.id, readyOrders.map(({ id }) => id)));
    await db.delete(verifications).where(eq(verifications.id, otherLicence));
  }
  const acceptedAudits = (await readReadyTimeline()).events.filter(({ action, details }) =>
    action === "order.status_transition" && details && typeof details === "object" &&
    "newStatus" in details && details.newStatus === "accepted");
  expect(acceptedAudits).toHaveLength(1);
  const acceptedNotices = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications).where(
    eq(inAppNotifications.body, `${readyOrderUid}: ready → accepted.`),
  );
  expect(acceptedNotices.map(({ userId }) => userId).sort((a, b) => a - b))
    .toEqual([buyer.id, owner.id].sort((a, b) => a - b));
  await expect(markReady()).rejects.toThrow("Transition accepted → ready is not allowed.");
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "accepted" });
  await expect(readyCard()).resolves.toBeUndefined();
  const assignedOrders = await courier.api.operations.myMarketplacePilotOrders.query({ viewerId: courier.id });
  expect(assignedOrders.orders).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: readyOrderId, status: "accepted" }),
  ]));
  const readAssignedOrderNames = async (merchantName: string | null, pilotName: string | null) => {
    for (const viewer of [buyer, owner]) {
      await expect(viewer.api.operations.myOrderById.query({ viewerId: viewer.id, id: readyOrderId }))
        .resolves.toMatchObject({ merchantName, pilotName });
      await expect(viewer.api.operations.myOrders.query({ viewerId: viewer.id }))
        .resolves.toMatchObject({ orders: expect.arrayContaining([expect.objectContaining({ id: readyOrderId, merchantName, pilotName })]) });
    }
  };
  await readAssignedOrderNames(namedMerchant ?? null, namedCourier ?? null);
  await db.update(users).set({ name: " \u200b\u2060 " }).where(eq(users.id, owner.id));
  await db.update(users).set({ name: "\u00a0\ufe0f" }).where(eq(users.id, courier.id));
  try {
    await readAssignedOrderNames(merchantFallback, null);
    await expect(courier.api.operations.myMarketplacePilotOrders.query({ viewerId: courier.id }))
      .resolves.toMatchObject({ orders: expect.arrayContaining([expect.objectContaining({ id: readyOrderId, merchantName: merchantFallback })]) });
  } finally {
    await db.update(users).set({ name: namedMerchant }).where(eq(users.id, owner.id));
    await db.update(users).set({ name: namedCourier }).where(eq(users.id, courier.id));
  }
  const assignedOrder = eq(orders.id, readyOrderId);
  const loadAssignedItems = () => db.select({ items: orders.items }).from(orders).where(assignedOrder);
  const [originalOrder] = await loadAssignedItems();
  const recordedItems = [
    { productId: checkoutProductId, name: " \u200b\u2060 ", quantity: 2, weight: 0.3 },
    { name: "\ufe0f", quantity: 3, weight: 0.4 },
    { productId: checkoutProductId, name: "Pâine  integrală", quantity: 1, weight: 0.5 },
  ];
  const displayedItems = [
    { name: `Product #${checkoutProductId}`, quantity: 2, weight: 0.3 },
    { name: "Product name unavailable", quantity: 3, weight: 0.4 },
    { name: "Pâine  integrală", quantity: 1, weight: 0.5 },
  ];
  await db.update(orders).set({ items: recordedItems }).where(assignedOrder);
  try {
    for (const viewer of [buyer, owner]) {
      await expect(viewer.api.operations.myOrderById.query({ viewerId: viewer.id, id: readyOrderId }))
        .resolves.toMatchObject({ items: displayedItems });
      const { orders: visibleOrders } = await viewer.api.operations.myOrders.query({ viewerId: viewer.id });
      expect(visibleOrders.find(({ id }) => id === readyOrderId)?.items).toEqual(displayedItems);
    }
    await expect(loadAssignedItems()).resolves.toEqual([{ items: recordedItems }]);
  } finally {
    await db.update(orders).set({ items: originalOrder.items }).where(assignedOrder);
  }
  const assignedLegUid = randomUUID();
  await db.insert(deliveries).values({
    deliveryUid: assignedLegUid, orderId: readyOrderId, pilotId: courier.id,
    droneId: "Synthetic original aircraft", status: "pre_flight",
  });
  const readAssignedCard = async () => {
    const { orders: cards } = await courier.api.operations.myMarketplacePilotOrders.query({ viewerId: courier.id });
    return cards.find(({ id }) => id === readyOrderId);
  };
  let assignmentCorrected = false;
  try {
    const beforeAssignedDeliveryRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
      const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
      if (this.toSQL().sql.includes(' from `deliveries` where')) {
        const execute = prepared.execute.bind(prepared);
        vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
          await db.transaction(async (tx) => {
            await tx.update(orders).set({ status: "in_execution" }).where(eq(orders.id, readyOrderId));
            await tx.update(deliveries).set({ droneId: "Synthetic replacement aircraft", status: "in_flight" })
              .where(eq(deliveries.deliveryUid, assignedLegUid));
          });
          assignmentCorrected = true;
          return execute(values);
        });
      }
      return prepared;
    });
    try {
      await expect(readAssignedCard()).resolves.toMatchObject({
        status: "accepted", vehicleType: "drone", vehicleId: "Synthetic original aircraft",
      });
      expect(assignmentCorrected).toBe(true);
    } finally {
      beforeAssignedDeliveryRead.mockRestore();
    }
    await expect(readAssignedCard()).resolves.toMatchObject({
      status: "in_execution", vehicleType: "drone", vehicleId: "Synthetic replacement aircraft",
    });
    await expect(buyer.api.operations.myMarketplacePilotOrders.query({ viewerId: buyer.id }))
      .resolves.toEqual({ orders: [] });

    const invisibleAircraft = " \u200B\u2060\uFE0F ";
    const assignedLeg = eq(deliveries.deliveryUid, assignedLegUid);
    await db.update(deliveries).set({ droneId: invisibleAircraft }).where(assignedLeg);
    try {
      await expect(readAssignedCard()).resolves.toMatchObject({
        status: "in_execution", vehicleType: null, vehicleId: null,
      });
      for (const viewer of [buyer, owner]) {
        await expect(viewer.api.operations.myOrderById.query({ viewerId: viewer.id, id: readyOrderId }))
          .resolves.toMatchObject({ transportAssignment: null, vehicleType: null, vehicleId: null });
        await expect(viewer.api.operations.myMarketplaceTrackingStops.query({ viewerId: viewer.id, orderId: readyOrderId }))
          .resolves.toMatchObject({ recordedDeliveryMode: null, recordedVehicleType: null });
      }
      await expect(loadMarketplacePilotVehicle(readyOrderId, courier.id)).resolves.toBeNull();
      await expect(db.select({ droneId: deliveries.droneId }).from(deliveries).where(assignedLeg))
        .resolves.toEqual([{ droneId: invisibleAircraft }]);
    } finally {
      await db.update(deliveries).set({ droneId: "Synthetic replacement aircraft" }).where(assignedLeg);
    }

    const vehicleReads: string[] = [];
    const inspectVehicleRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
      const query = this.toSQL().sql;
      if (query.includes(" from `orders`") || query.includes(" from `deliveries`")) vehicleReads.push(query);
      return Reflect.apply(prepareSelect, this, []);
    });
    try {
      await expect(loadMarketplacePilotVehicle(readyOrderId, courier.id)).resolves.toBe("drone");
      expect(vehicleReads).toHaveLength(1);
      expect(vehicleReads[0]).toContain("left join `deliveries` on `deliveries`.`orderId` = `orders`.`id`");
      await expect(loadMarketplacePilotVehicle(readyOrderId, crossChannel.id)).resolves.toBeNull();
    } finally {
      inspectVehicleRead.mockRestore();
    }
    await expect(canPilotKeepBroadcasting(courier.id)).resolves.toBe(true);
    try {
      await db.update(users).set({ dropiRole: "merchant" }).where(eq(users.id, courier.id));
      await expect(loadMarketplacePilotVehicle(readyOrderId, courier.id)).resolves.toBe("drone");
      await expect(canPilotKeepBroadcasting(courier.id)).resolves.toBe(false);
    } finally {
      await db.update(users).set({ dropiRole: "delivery_partner" }).where(eq(users.id, courier.id));
    }
    const unmatchedLegUid = randomUUID();
    await db.insert(deliveries).values({
      deliveryUid: unmatchedLegUid, orderId: readyOrderId, pilotId: crossChannel.id,
      droneId: "Synthetic mismatched aircraft", status: "in_flight", updatedAt: new Date("2030-01-01T00:00:00Z"),
    });
    try {
      await expect(loadMarketplacePilotVehicle(readyOrderId, courier.id)).resolves.toBeNull();
    } finally {
      await db.delete(deliveries).where(eq(deliveries.deliveryUid, unmatchedLegUid));
    }
  } finally {
    await db.update(orders).set({ status: "accepted" }).where(eq(orders.id, readyOrderId));
    await db.delete(deliveries).where(eq(deliveries.deliveryUid, assignedLegUid));
  }
  const assignmentTrace = await courier.api.operations.myOrderTrace.query({ viewerId: courier.id, orderId: readyOrderId });
  expect(assignmentTrace.events).toEqual([expect.objectContaining({
    eventType: "assignment", custodyToUserId: courier.id,
  })]);
  await assertStaleCourierDenied({ orderId: readyOrderId, newStatus: "in_execution" }, { isActive: false });
  await assertStaleCourierVerificationDenied({ orderId: readyOrderId, newStatus: "in_execution" }, { status: "rejected" });
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "accepted" });
  const startDelivery = () =>
    courier.api.operations.transitionOrder.mutate({ orderId: readyOrderId, newStatus: "in_execution" });
  expect(await Promise.all([startDelivery(), startDelivery()])).toEqual(expect.arrayContaining([
    expect.objectContaining({ previousStatus: "accepted", status: "in_execution", pilotId: courier.id }),
    expect.objectContaining({ previousStatus: "in_execution", status: "in_execution", pilotId: courier.id }),
  ]));
  await expect(buyer.api.operations.transitionOrder.mutate({ orderId: readyOrderId, newStatus: "in_execution" }))
    .rejects.toThrow("Transition in_execution → in_execution is not allowed.");
  await db.update(verifications).set({ expiryDate: expiredLicence }).where(licence);
  try {
    await expect(startDelivery()).rejects.toMatchObject({
      data: { code: verificationDenied.code },
      message: verificationDenied.message,
    });
    await expect(canPilotKeepBroadcasting(courier.id)).resolves.toBe(false);
  } finally {
    await db.update(verifications).set({ expiryDate: courierLicenceExpiry }).where(licence);
  }
  await expect(canPilotKeepBroadcasting(courier.id)).resolves.toBe(true);
  await expect(readAssignedCard()).resolves.toMatchObject({ status: "in_execution" });
  const startAudit = (await readReadyTimeline()).events.filter(({ action, details }) =>
    action === "order.status_transition" && details && typeof details === "object" &&
    "newStatus" in details && details.newStatus === "in_execution");
  expect(startAudit).toHaveLength(1);
  const pickupEvents = (await courier.api.operations.myOrderTrace.query({ viewerId: courier.id, orderId: readyOrderId }))
    .events.filter(({ eventType }) => eventType === "pickup");
  expect(pickupEvents).toEqual([expect.objectContaining({ custodyFromUserId: owner.id, custodyToUserId: courier.id })]);
  const startNotices = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications).where(
    eq(inAppNotifications.body, `${readyOrderUid}: accepted → in execution.`),
  );
  expect(startNotices.map(({ userId }) => userId).sort((a, b) => a - b))
    .toEqual([buyer.id, owner.id].sort((a, b) => a - b));
  await expect(acceptOrder()).rejects.toThrow("Transition in_execution → accepted is not allowed.");
  const completionProof = {
    receptionMethod: "personal_handover" as "personal_handover" | "leave_at_door", notes: "Synthetic delivery evidence",
    artifactUrl: "https://example.invalid/synthetic-proof", artifactHash: "synthetic-hash",
    latitude: -0.000000001, longitude: 24.12,
  };
  const submitCompletion = (proof: typeof completionProof) => courier.api.operations.transitionOrder.mutate({
    orderId: readyOrderId, newStatus: "completed", completionProof: proof,
  });
  await assertStaleCourierDenied({ orderId: readyOrderId, newStatus: "completed", completionProof }, { channel: "C2" });
  await assertStaleCourierVerificationDenied({ orderId: readyOrderId, newStatus: "completed", completionProof }, { expiryDate: expiredLicence });
  await expect(readReadyOrder()).resolves.toMatchObject({ status: "in_execution" });
  const readCourierProofs = async () => (await courier.api.operations.myOrderTrace.query({
    viewerId: courier.id, orderId: readyOrderId,
  })).proofs;
  await expect(readCourierProofs()).resolves.toEqual([]);
  const completions = await Promise.all([
    submitCompletion(completionProof),
    submitCompletion({ ...completionProof, notes: " Synthetic delivery evidence ", latitude: 0 }),
  ]);
  const proofId = completions[0].proofId!;
  expect(proofId).toBeGreaterThan(0);
  await assertStaleCourierVerificationDenied({ orderId: readyOrderId, newStatus: "completed", completionProof }, { status: "rejected" });
  expect(completions).toEqual(expect.arrayContaining([
    expect.objectContaining({ previousStatus: "in_execution", status: "completed", proofId }),
    expect.objectContaining({ previousStatus: "completed", status: "completed", proofId }),
  ]));
  await assertStaleCourierDenied({ orderId: readyOrderId, newStatus: "completed", completionProof }, { dropiRole: "merchant" });
  await expect(readCourierProofs()).resolves.toEqual([expect.objectContaining({ id: proofId })]);
  for (const change of [
    { notes: "A different note" }, { artifactUrl: "https://example.invalid/another-proof" },
    { artifactHash: "another-hash" }, { longitude: 24.13 }, { latitude: 0.001 },
    { receptionMethod: "leave_at_door" as const },
  ]) {
    await expect(submitCompletion({ ...completionProof, ...change })).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  }
  await expect(buyer.api.operations.transitionOrder.mutate({
    orderId: readyOrderId, newStatus: "completed", completionProof,
  })).rejects.toThrow("Transition completed → completed is not allowed.");
  const finishAudits = (await readReadyTimeline()).events.filter(({ action, details }) =>
    action === "order.status_transition" && details && typeof details === "object" &&
    "newStatus" in details && details.newStatus === "completed");
  expect(finishAudits).toHaveLength(1);
  const readCourierTimeline = () =>
    courier.api.operations.myOrderTimeline.query({ viewerId: courier.id, orderId: readyOrderId });
  const timelineBeforeCorrection = await readCourierTimeline();
  const timelineCorrection = eq(orders.id, readyOrderId);
  let correctionAuditId: number | undefined;
  const beforeTimelineRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
    if (this.toSQL().sql.includes(' from `auditLogs` where') && correctionAuditId === undefined) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        correctionAuditId = await db.transaction(async (tx) => {
          await tx.update(orders).set({ pilotId: null }).where(timelineCorrection);
          const [event] = await tx.insert(auditLogs).values({
            channel: "C1", userId: owner.id, userRole: "merchant",
            resourceType: "order", resourceId: String(readyOrderId), action: "order.synthetic_assignment_correction",
          }).$returningId();
          return event.id;
        });
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    try {
      await expect(readCourierTimeline()).resolves.toEqual(timelineBeforeCorrection);
      expect(correctionAuditId).toBeDefined();
    } finally {
      beforeTimelineRead.mockRestore();
    }
    await expect(readCourierTimeline()).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
    expect((await readReadyTimeline()).events).toContainEqual(expect.objectContaining({ id: correctionAuditId }));
  } finally {
    if (correctionAuditId !== undefined) {
      await db.transaction(async (tx) => {
        await tx.update(orders).set({ pilotId: courier.id }).where(timelineCorrection);
        await tx.delete(auditLogs).where(eq(auditLogs.id, correctionAuditId!));
      });
    }
  }
  const completionNotices = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications).where(
    eq(inAppNotifications.body, `${readyOrderUid}: in execution → completed.`),
  );
  expect(completionNotices.map(({ userId }) => userId).sort((a, b) => a - b))
    .toEqual([buyer.id, owner.id].sort((a, b) => a - b));
  await expect(startDelivery()).rejects.toThrow("Transition completed → in_execution is not allowed.");
  const confirm = () => buyer.api.operations.confirmOrderReceipt.mutate({ orderId: readyOrderId, proofId });
  const readBuyerTrace = () => buyer.api.operations.myOrderTrace.query({ viewerId: buyer.id, orderId: readyOrderId });
  const receiptInput = { orderId: readyOrderId, proofId };
  const receiptAccount = eq(users.id, buyer.id);
  const receiptBuyer = await getUserById(buyer.id);
  const receiptSession = await sdk.getPersistedSessionForToken(buyer.token);
  if (!receiptBuyer || !receiptSession) throw new Error("Expected existing buyer session");
  const receiptContext = { user: receiptBuyer, session: receiptSession, req: { headers: {} }, res: {} } as TrpcContext;
  const admittedReceipt = appRouter.createCaller(receiptContext).operations;
  const delegatedReceipt = appRouter.createCaller({
    ...receiptContext, session: { ...receiptSession, isPhantom: true, phantomAdminId: admin.id },
  }).operations;
  await expect(delegatedReceipt.confirmOrderReceipt(receiptInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
  try {
    await db.update(users).set({ isActive: false }).where(receiptAccount);
    await expect(admittedReceipt.confirmOrderReceipt(receiptInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ isActive: true, dropiRole: "merchant" }).where(receiptAccount);
    await expect(admittedReceipt.confirmOrderReceipt(receiptInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ dropiRole: "customer", channel: "C2" }).where(receiptAccount);
    await expect(admittedReceipt.confirmOrderReceipt(receiptInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await db.update(users).set({ isActive: true, dropiRole: "customer", channel: "C1" }).where(receiptAccount);
  }
  expect((await readBuyerTrace()).proofs[0].attestations).toHaveLength(1);

  let confirmationInserted = false;
  const beforeAttestationsRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
    if (!confirmationInserted && this.toSQL().sql.includes(' from `deliveryProofAttestations` where')) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        confirmationInserted = true;
        expect(await Promise.all([confirm(), confirm()])).toEqual(expect.arrayContaining([
          { confirmed: true, alreadyConfirmed: false },
          { confirmed: true, alreadyConfirmed: true },
        ]));
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    const beforeConfirmation = await readBuyerTrace();
    expect(confirmationInserted).toBe(true);
    expect(beforeConfirmation.proofs[0]).toMatchObject({
      id: proofId, attestations: [expect.objectContaining({ attestationKind: "recorded_by", signerUserId: courier.id })],
    });
  } finally {
    beforeAttestationsRead.mockRestore();
  }
  const sampleTime = new Date("2026-01-15T12:00:00Z");
  const saveSample = (latitude: number, recordedAt: Date) => recordTelemetrySample({
    channel: "C1", targetType: "order", targetId: readyOrderId,
    pilotUserId: courier.id, vehicleType: "drone", latitude, longitude: 0,
    speed: 0, heading: 0, recordedAt,
  });
  await saveSample(0.031, sampleTime);
  await saveSample(0.032, sampleTime);
  await saveSample(0.030, new Date(sampleTime.getTime() - 1_000));
  const buyerTrace = await readBuyerTrace();
  expect(buyerTrace.telemetry.map(({ latitude, recordedAt }) => [latitude, recordedAt])).toEqual([
    [0.030, "2026-01-15T11:59:59.000Z"],
    [0.031, "2026-01-15T12:00:00.000Z"],
    [0.032, "2026-01-15T12:00:00.000Z"],
  ]);
  expect(buyerTrace.proofs).toEqual([expect.objectContaining({
    id: proofId, recipientUserId: buyer.id, receptionMethod: "personal_handover",
    attestations: expect.arrayContaining([
      expect.objectContaining({ attestationKind: "recorded_by", signerUserId: courier.id }),
      expect.objectContaining({ attestationKind: "recipient_confirmed", signerUserId: buyer.id, signerRole: "customer" }),
    ]),
  })]);
  expect(buyerTrace.proofs[0].attestations).toHaveLength(2);
  expect(buyerTrace.events.filter(({ eventType }) => eventType === "delivery_completed")).toHaveLength(1);
  await expect(buyer.api.operations.myOrders.query({ viewerId: buyer.id, view: "history" }))
    .resolves.toMatchObject({ orders: [expect.objectContaining({ id: readyOrderId, status: "completed" })] });

  const buyerHistoryInput = { viewerId: buyer.id, view: "history" as const };
  const ownerHistoryInput = { viewerId: owner.id, view: "history" as const };
  const savedBuyerHistory = await buyer.api.operations.myOrders.query(buyerHistoryInput);
  const savedOwnerHistory = await owner.api.operations.myOrders.query(ownerHistoryInput);
  const admittedBuyerOrders = appRouter.createCaller({
    user: await getUserById(buyer.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const admittedMerchantOrders = appRouter.createCaller({
    user: await getUserById(owner.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const buyerDetailInput = { viewerId: buyer.id, id: readyOrderId };
  const buyerEvidenceInput = { viewerId: buyer.id, orderId: readyOrderId };
  const savedBuyerDetail = await buyer.api.operations.myOrderById.query(buyerDetailInput);
  const savedBuyerTimeline = await buyer.api.operations.myOrderTimeline.query(buyerEvidenceInput);
  try {
    await db.update(users).set({ isActive: false }).where(eq(users.id, buyer.id));
    await expect(admittedBuyerOrders.myOrderById(buyerDetailInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedBuyerOrders.myOrderTimeline(buyerEvidenceInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedBuyerOrders.myOrderTrace(buyerEvidenceInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedBuyerOrders.myOrders(buyerHistoryInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedBuyerOrders.myOrders()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.update(users).set({ dropiRole: "customer" }).where(eq(users.id, owner.id));
    await expect(admittedMerchantOrders.myOrders(ownerHistoryInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedMerchantOrders.myOrders({ viewerId: owner.id, view: "merchant_queue" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedMerchantOrders.myOrders({ viewerId: owner.id, view: "merchant_delivery" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await db.update(users).set({ isActive: true }).where(eq(users.id, buyer.id));
    await db.update(users).set({ dropiRole: "merchant" }).where(eq(users.id, owner.id));
  }
  // Keep the admitted request context while changing the persisted account.
  const historyAccounts = inArray(users.id, [buyer.id, owner.id]);
  for (const change of [{ channel: "C2" }, { role: "admin" }] as const) {
    try {
      await db.update(users).set(change).where(historyAccounts);
      await expect(admittedBuyerOrders.myOrders(buyerHistoryInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(admittedBuyerOrders.myOrders()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(admittedMerchantOrders.myOrders(ownerHistoryInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(admittedMerchantOrders.myOrders({ viewerId: owner.id, view: "merchant_queue" }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(admittedMerchantOrders.myOrders({ viewerId: owner.id, view: "merchant_delivery" }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      await db.update(users).set({ channel: "C1", role: "user" }).where(historyAccounts);
    }
  }
  await expect(buyer.api.operations.myOrders.query(buyerHistoryInput)).resolves.toEqual(savedBuyerHistory);
  await expect(owner.api.operations.myOrders.query(ownerHistoryInput)).resolves.toEqual(savedOwnerHistory);
  await expect(buyer.api.operations.myOrderById.query(buyerDetailInput)).resolves.toEqual(savedBuyerDetail);
  await expect(buyer.api.operations.myOrderTimeline.query(buyerEvidenceInput)).resolves.toEqual(savedBuyerTimeline);
  await expect(readBuyerTrace()).resolves.toEqual(buyerTrace);

  const admittedCourierOrders = appRouter.createCaller({
    user: await getUserById(courier.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const orderParticipants = [
    { id: buyer.id, role: "customer", differentRole: "merchant", api: admittedBuyerOrders },
    { id: owner.id, role: "merchant", differentRole: "customer", api: admittedMerchantOrders },
    { id: courier.id, role: "delivery_partner", differentRole: "customer", api: admittedCourierOrders },
  ] as const;
  for (const { id, role, differentRole, api } of orderParticipants) {
    const account = eq(users.id, id);
    const detail = { viewerId: id, id: readyOrderId };
    const evidence = { viewerId: id, orderId: readyOrderId };
    const verifyUnavailable = async () => {
      await expect(api.myOrderById(detail)).resolves.toBeNull();
      await expect(api.myOrderTimeline(evidence)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(api.myOrderTrace(evidence)).rejects.toMatchObject({ code: "NOT_FOUND" });
    };
    try {
      await db.update(users).set({ channel: "C2" }).where(account);
      await verifyUnavailable();
      await db.update(users).set({ channel: "C1", dropiRole: differentRole }).where(account);
      await verifyUnavailable();
    } finally {
      await db.update(users).set({ channel: "C1", dropiRole: role }).where(account);
    }
    await expect(api.myOrderById(detail)).resolves.toEqual(savedBuyerDetail);
    await expect(api.myOrderTimeline(evidence)).resolves.toEqual(savedBuyerTimeline);
    await expect(api.myOrderTrace(evidence)).resolves.toEqual(buyerTrace);
  }

  const staffAccount = eq(users.id, admin.id);
  const adminUser = (await getUserById(admin.id))!;
  const admittedAdmin = appRouter.createCaller({
    user: adminUser, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const staffDetailInput = { viewerId: admin.id, id: readyOrderId };
  const staffEvidenceInput = { viewerId: admin.id, orderId: readyOrderId };
  await expect(admittedAdmin.myOrderById(staffDetailInput)).resolves.toEqual(savedBuyerDetail);
  try {
    await db.update(users).set({ role: "user", dropiRole: "audit_manager" }).where(staffAccount);
    await expect(admittedAdmin.myOrderById(staffDetailInput)).resolves.toBeNull();
    await expect(admittedAdmin.myOrderTimeline(staffEvidenceInput)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(admittedAdmin.myOrderTrace(staffEvidenceInput)).resolves.toEqual(buyerTrace);

    await db.update(users).set({ dropiRole: "customer" }).where(staffAccount);
    await expect(admittedAdmin.myOrderTrace(staffEvidenceInput)).rejects.toMatchObject({ code: "NOT_FOUND" });
  } finally {
    await db.update(users).set({ role: adminUser.role, dropiRole: adminUser.dropiRole }).where(staffAccount);
  }
  await expect(admittedAdmin.myOrderById(staffDetailInput)).resolves.toEqual(savedBuyerDetail);

  // These rows are strictly synthetic. A completed leg for a different courier
  // cannot supply the finished order's recorded vehicle.
  const deliveryUid = randomUUID();
  await db.insert(deliveries).values({
    deliveryUid, orderId: readyOrderId, pilotId: crossChannel.id,
    droneId: "Synthetic historical aircraft", status: "completed",
  });
  const readCompletedTransport = async (transportAssignment: {
    deliveryMode: "drone"; vehicleType: "drone"; vehicleId: string;
  } | null) => {
    for (const viewer of [buyer, owner]) {
      await expect(viewer.api.operations.myOrderById.query({ viewerId: viewer.id, id: readyOrderId }))
        .resolves.toMatchObject({ transportAssignment });
      const { orders: history } = await viewer.api.operations.myOrders.query({ viewerId: viewer.id, view: "history" });
      expect(history).toContainEqual(expect.objectContaining({ id: readyOrderId, transportAssignment }));
    }
  };
  await readCompletedTransport(null);
  await db.update(deliveries).set({ pilotId: courier.id }).where(eq(deliveries.deliveryUid, deliveryUid));
  await readCompletedTransport({
    deliveryMode: "drone", vehicleType: "drone", vehicleId: "Synthetic historical aircraft",
  });

  const [originalLeg] = await db.select({ updatedAt: deliveries.updatedAt })
    .from(deliveries).where(eq(deliveries.deliveryUid, deliveryUid));
  const newerDeliveryUid = randomUUID();
  await db.insert(deliveries).values({
    deliveryUid: newerDeliveryUid, orderId: readyOrderId, pilotId: crossChannel.id,
    droneId: "Synthetic newer aircraft", status: "completed", updatedAt: originalLeg.updatedAt,
  });
  try {
    // At equal timestamps, the higher ID is current even if its assignment is unusable.
    await readCompletedTransport(null);
  } finally {
    await db.delete(deliveries).where(eq(deliveries.deliveryUid, newerDeliveryUid));
  }
  await readCompletedTransport({
    deliveryMode: "drone", vehicleType: "drone", vehicleId: "Synthetic historical aircraft",
  });

  const oldAircraft = "Synthetic historical aircraft";
  const correctedAircraft = "Synthetic corrected aircraft";
  const completedOrder = eq(orders.id, readyOrderId);
  const completedLeg = eq(deliveries.deliveryUid, deliveryUid);
  const correctAssignment = (pilotId: number, droneId: string) => db.transaction(async (tx) => {
    await tx.update(orders).set({ pilotId }).where(completedOrder);
    await tx.update(deliveries).set({ pilotId, droneId }).where(completedLeg);
  });
  const readCompletedDetail = () => buyer.api.operations.myOrderById.query({ viewerId: buyer.id, id: readyOrderId });
  const readCompletedPage = async () => {
    const { orders: history } = await owner.api.operations.myOrders.query({ viewerId: owner.id, view: "history" });
    return history.find(({ id }) => id === readyOrderId);
  };
  for (const [view, read] of [["detail", readCompletedDetail], ["page", readCompletedPage]] as const) {
    let corrected = false;
    let deliveryQuery: string | undefined;
    const beforeDeliveryRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
      const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
      const query = this.toSQL().sql.replace(/\s+/g, " ");
      if (query.includes(' from `deliveries` where')) {
        deliveryQuery = query;
        const execute = prepared.execute.bind(prepared);
        vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
          await correctAssignment(crossChannel.id, correctedAircraft);
          corrected = true;
          return execute(values);
        });
      }
      return prepared;
    });
    try {
      await expect(read()).resolves.toMatchObject({
        pilotId: courier.id, transportAssignment: { vehicleId: oldAircraft },
      });
      expect(corrected).toBe(true);
      const columns = 'select `orderId`, `pilotId`, `droneId`, `status`';
      if (view === "detail") {
        expect(deliveryQuery).toBe(columns + ' from `deliveries` where `deliveries`.`orderId` = ?'
          + ' order by `deliveries`.`updatedAt` desc, `deliveries`.`id` desc limit ?');
      } else {
        expect(deliveryQuery?.replace(/\(\?(?:, \?)*\)/, "(?)")).toBe(columns + ' from (' + columns
          + ', row_number() over ( partition by `orderId` order by `updatedAt` desc, `id` desc ) as `legPosition`'
          + ' from `deliveries` where `deliveries`.`orderId` in (?)) `ranked_legs` where `legPosition` = ?');
      }
    } finally {
      beforeDeliveryRead.mockRestore();
    }
    await expect(read()).resolves.toMatchObject({
      pilotId: crossChannel.id, transportAssignment: { vehicleId: correctedAircraft },
    });
    await correctAssignment(courier.id, oldAircraft);
  }

  // Keep the cursor between tied order timestamps. A new completion should
  // appear on refresh without shifting the older page for either participant.
  const [currentHistoryOrder] = await db.select({ createdAt: orders.createdAt }).from(orders).where(eq(orders.id, readyOrderId));
  const historyTime = new Date(currentHistoryOrder.createdAt.getTime() - 60_000);
  const historyOrder = { customerId: buyer.id, merchantId: owner.id, createdAt: historyTime };
  const readHistory = ({ api, id }: typeof owner, cursor?: { createdAt: Date; id: number }) =>
    api.operations.myOrders.query({ viewerId: id, view: "history", cursor });
  const baseline = await Promise.all([readHistory(buyer), readHistory(owner)]);
  const tiedHistory = await db.insert(orders).values(Array.from({ length: 101 }, (_, index) => ({
    ...historyOrder, orderUid: randomUUID(), status: index % 2 === 0 ? "completed" as const : "cancelled" as const,
  }))).$returningId();
  const [unrelatedOrder] = await db.insert(orders).values({
    orderUid: randomUUID(), createdAt: historyTime, customerId: admin.id, merchantId: crossChannel.id, status: "completed",
  }).$returningId();
  const missingOrderId = 2_147_483_647;
  const unavailableOrder = { message: "Order not found", data: { code: "NOT_FOUND", httpStatus: 404 } };
  for (const orderId of [unrelatedOrder.id, missingOrderId]) {
    await expect(owner.api.operations.myOrderById.query({ viewerId: owner.id, id: orderId }))
      .resolves.toBeNull();
    await expect(owner.api.operations.myOrderTimeline.query({ viewerId: owner.id, orderId }))
      .rejects.toMatchObject(unavailableOrder);
    await expect(owner.api.operations.myOrderTrace.query({ viewerId: owner.id, orderId }))
      .rejects.toMatchObject(unavailableOrder);
  }
  for (const [id, status] of [[readyOrderId, "completed"], [tiedHistory[1].id, "cancelled"]] as const) {
    await expect(owner.api.operations.myOrderById.query({ viewerId: owner.id, id }))
      .resolves.toMatchObject({ id, status, merchantId: owner.id });
  }
  const expectedFirstPage = [readyOrderId, ...tiedHistory.slice(2).reverse().map(({ id }) => id)];
  const firstPages = await Promise.all([readHistory(buyer), readHistory(owner)]);
  for (const page of firstPages) {
    expect(page.orders.map(({ id }) => id)).toEqual(expectedFirstPage);
    expect(page.nextCursor).toEqual({ createdAt: historyTime, id: tiedHistory[2].id });
  }

  const [newCompletion] = await db.insert(orders).values({
    ...historyOrder, orderUid: randomUUID(), status: "completed",
  }).$returningId();
  for (const [index, viewer] of [buyer, owner].entries()) {
    const olderHistory = await readHistory(viewer, firstPages[index].nextCursor);
    const baselineOlderIds = baseline[index].orders.map(({ id }) => id).filter((id) => id !== readyOrderId);
    expect(olderHistory.orders.map(({ id }) => id)).toEqual([tiedHistory[1].id, tiedHistory[0].id, ...baselineOlderIds]);
    expect(olderHistory.nextCursor).toBeUndefined();
    const refreshed = await readHistory(viewer);
    expect(refreshed.orders.map(({ id }) => id)).toEqual([readyOrderId, newCompletion.id, ...expectedFirstPage.slice(1, -1)]);
  }
  await db.delete(orders).where(inArray(orders.id, [...tiedHistory, unrelatedOrder, newCompletion].map(({ id }) => id)));

  const secondOrderUid = randomUUID();
  const [{ id: secondOrderId }] = await db.insert(orders).values({
    orderUid: secondOrderUid, customerId: buyer.id, merchantId: owner.id, status: "preparing", zone,
  }).$returningId();
  // Simulate an unavailable recipient lookup in the disposable schema.
  await db.execute(sql`RENAME TABLE pilotProfiles TO qa_unavailable_pilot_profiles`);
  try {
    await expect(owner.api.operations.transitionOrder.mutate({ orderId: secondOrderId, newStatus: "ready" }))
      .resolves.toMatchObject({ previousStatus: "preparing", status: "ready", readyPilotNotifications: 0 });
  } finally {
    await db.execute(sql`RENAME TABLE qa_unavailable_pilot_profiles TO pilotProfiles`);
  }
  await Promise.all([
    expect(owner.api.operations.myOrderById.query({ viewerId: owner.id, id: secondOrderId }))
      .resolves.toMatchObject({ status: "ready" }),
    expect(owner.api.operations.myOrderTimeline.query({ viewerId: owner.id, orderId: secondOrderId }))
      .resolves.toMatchObject({ events: [expect.objectContaining({
        action: "order.status_transition",
        details: expect.objectContaining({ previousStatus: "preparing", newStatus: "ready" }),
      })] }),
  ]);
  const readyAfterLookupFailure = await courier.api.operations.availableMarketplaceOrders.query({ viewerId: courier.id });
  expect(readyAfterLookupFailure.orders).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: secondOrderId, status: "ready" }),
  ]));
  const noticesAfterLookupFailure = await courier.api.notifications.getNotifications.query();
  expect(noticesAfterLookupFailure.notifications.some(({ body }) =>
    body === `Order ${secondOrderUid} is READY and available for voluntary acceptance.`)).toBe(false);

  const radarTimestamp = new Date("2026-01-03T11:00:00Z");
  const earlierRadarTimestamp = new Date("2026-01-03T10:00:00Z");
  await db.update(orders).set({ createdAt: radarTimestamp }).where(eq(orders.id, secondOrderId));
  const radarOrder = { customerId: buyer.id, merchantId: owner.id, zone };
  const [sameSecondReady, earlierReady, firstAssigned, secondAssigned, reservedReady] = await db.insert(orders).values([
    { ...radarOrder, orderUid: randomUUID(), status: "ready", createdAt: radarTimestamp,
      pickupAddress: "  Șoseaua Brăilei  12  ", deliveryAddress: " \u200b\u2060 " },
    { ...radarOrder, orderUid: randomUUID(), status: "ready", createdAt: earlierRadarTimestamp },
    { ...radarOrder, orderUid: randomUUID(), status: "accepted", pilotId: courier.id, updatedAt: radarTimestamp,
      pickupAddress: " \u00a0\u200b\u2060 ", deliveryAddress: "  Strada Școlii  12  " },
    { ...radarOrder, orderUid: randomUUID(), status: "in_execution", pilotId: courier.id, updatedAt: radarTimestamp },
    { ...radarOrder, orderUid: randomUUID(), status: "ready", pilotId: courier.id, createdAt: radarTimestamp },
  ]).$returningId();
  const readyRadarIds = async () => (await courier.api.operations.availableMarketplaceOrders
    .query({ viewerId: courier.id })).orders.map(({ id }) => id);
  const assignedRadarIds = async () => (await courier.api.operations.myMarketplacePilotOrders
    .query({ viewerId: courier.id })).orders.map(({ id }) => id);
  const expectedReadyRadarIds = [sameSecondReady.id, secondOrderId, earlierReady.id];
  await expect(readyRadarIds()).resolves.toEqual([reservedReady.id, ...expectedReadyRadarIds]);
  await expect(courier.api.operations.availableMarketplaceOrders.query({ viewerId: courier.id }))
    .resolves.toMatchObject({ orders: expect.arrayContaining([
      expect.objectContaining({ id: sameSecondReady.id, pickupZone: "Șoseaua Brăilei  12", deliveryZone: "" }),
    ]) });
  const [{ name: originalRadarMerchant }] = await db.select({ name: users.name }).from(users).where(eq(users.id, owner.id));
  try {
    await db.update(users).set({ name: "  Comerț  Brăila  " }).where(eq(users.id, owner.id));
    const renamed = await courier.api.operations.availableMarketplaceOrders.query({ viewerId: courier.id });
    expect(renamed.orders.map(({ id }) => id)).toEqual([reservedReady.id, ...expectedReadyRadarIds]);
    expect(renamed.orders.every(({ merchantName }) => merchantName === "Comerț  Brăila")).toBe(true);

    await db.update(users).set({ name: " \u200b\u2060 " }).where(eq(users.id, owner.id));
    const unnamed = await courier.api.operations.availableMarketplaceOrders.query({ viewerId: courier.id });
    expect(unnamed.orders).toHaveLength(4);
    expect(unnamed.orders.every(({ merchantName }) => merchantName === `Merchant #${owner.id}`)).toBe(true);
  } finally {
    await db.update(users).set({ name: originalRadarMerchant }).where(eq(users.id, owner.id));
  }
  await db.update(orders).set({ pilotId: crossChannel.id }).where(eq(orders.id, reservedReady.id));
  await expect(readyRadarIds()).resolves.toEqual(expectedReadyRadarIds);
  await expect(readyRadarIds()).resolves.toEqual(expectedReadyRadarIds);
  await db.delete(orders).where(eq(orders.id, reservedReady.id));
  await expect(assignedRadarIds()).resolves.toEqual([secondAssigned.id, firstAssigned.id]);
  const assignedCards = (await courier.api.operations.myMarketplacePilotOrders.query({ viewerId: courier.id })).orders;
  expect(assignedCards).toContainEqual(expect.objectContaining({
    id: firstAssigned.id, pickupZone: "", deliveryZone: "Strada Școlii  12",
  }));
  await db.update(orders).set({ updatedAt: new Date("2026-01-03T12:00:00Z") }).where(eq(orders.id, firstAssigned.id));
  await expect(assignedRadarIds()).resolves.toEqual([firstAssigned.id, secondAssigned.id]);

  const radarInput = { viewerId: courier.id };
  const radarCourier = (await getUserById(courier.id))!;
  const radar = appRouter.createCaller({
    user: radarCourier, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const radarViewer = eq(users.id, courier.id);
  try {
    await db.update(users).set({ zone: "Synthetic new radar zone" }).where(radarViewer);
    await expect(radar.availableMarketplaceOrders(radarInput)).resolves.toEqual({ orders: [] });
    const stillAssigned = await radar.myMarketplacePilotOrders(radarInput);
    expect(stillAssigned.orders.map(({ id }) => id)).toEqual([firstAssigned.id, secondAssigned.id]);
    await db.update(users).set({ zone: radarCourier.zone }).where(radarViewer);

    for (const [change, restore] of [
      [{ isActive: false }, { isActive: true }],
      [{ isVerified: false }, { isVerified: true }],
      [{ dropiRole: "customer" }, { dropiRole: "delivery_partner" }],
      [{ channel: "C2" }, { channel: radarCourier.channel }],
      [{ role: "admin" }, { role: radarCourier.role }],
    ] as const) {
      await db.update(users).set(change).where(radarViewer);
      await expect(radar.availableMarketplaceOrders(radarInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(radar.myMarketplacePilotOrders(radarInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await db.update(users).set(restore).where(radarViewer);
    }
  } finally {
    await db.update(users).set({
      zone: radarCourier.zone, isActive: radarCourier.isActive,
      isVerified: radarCourier.isVerified, dropiRole: radarCourier.dropiRole,
      channel: radarCourier.channel, role: radarCourier.role,
    }).where(radarViewer);
  }
  await expect(readyRadarIds()).resolves.toEqual(expectedReadyRadarIds);
  await expect(assignedRadarIds()).resolves.toEqual([firstAssigned.id, secondAssigned.id]);

  await db.update(b2bDeliveries).set({ assignedPilotId: crossChannel.id, deliveryAddress: " " })
    .where(eq(b2bDeliveries.id, mission.id));
  await expect(read(crossChannel)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(subscribe(crossChannel.token, "b2b", mission.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(read(courier)).resolves.toBeNull();
  await expect(read(owner)).resolves.toEqual({ ...expected, destination: null });
  await expect(isTrackingSubscriberCurrent(b2bCourierViewer)).resolves.toBe(false);
  await expect(isTrackingSubscriberCurrent(b2bOwnerViewer)).resolves.toBe(true);
  await expect(isB2bBroadcastCurrent(mission.id, courier.id)).resolves.toBe(false);

  await db.update(b2bDeliveries).set({ assignedPilotId: null, status: "cancelled" })
    .where(eq(b2bDeliveries.id, mission.id));
  await expect(isB2bBroadcastCurrent(mission.id, courier.id)).resolves.toBe(false);
  const cancelled = await owner.api.b2bDelivery.list.query({ viewerId: owner.id, status: "cancelled" });
  expect(cancelled.deliveries).toEqual([expect.objectContaining({
    id: mission.id, status: "cancelled", actualPickupAt: null, actualDeliveryAt: null,
  })]);
  const actualPickupAt = new Date("2026-01-03T08:30:00Z");
  const actualDeliveryAt = new Date("2026-01-03T10:00:00Z");
  await db.update(b2bDeliveries).set({ assignedPilotId: courier.id, status: "delivered", actualPickupAt, actualDeliveryAt })
    .where(eq(b2bDeliveries.id, mission.id));
  const completed = await owner.api.b2bDelivery.list.query({ viewerId: owner.id, status: "delivered" });
  await expect(isB2bBroadcastCurrent(mission.id, courier.id)).resolves.toBe(false);
  await expect(isTrackingSubscriberCurrent(b2bOwnerViewer)).resolves.toBe(true);
  expect(completed.deliveries).toEqual([expect.objectContaining({
    id: mission.id, status: "delivered",
    actualPickupAt: actualPickupAt.toISOString(), actualDeliveryAt: actualDeliveryAt.toISOString(),
  })]);
  await expect(read(owner)).resolves.toBeNull();
  await expect(read(courier)).resolves.toBeNull();

  const early = new Date("2026-01-03T08:00:00Z");
  const newer = new Date("2026-01-03T09:00:00Z");
  const sameSecond = new Date("2026-01-03T10:00:00Z");
  const later = new Date("2026-01-03T11:00:00Z");
  const [olderMission, newerMission, sameSecondMission] = await db.insert(b2bDeliveries).values(
    [[early, sameSecond], [newer, newer], [newer, sameSecond]].map(([createdAt, updatedAt]) => ({
      storeId: store.id, externalOrderId: randomUUID(), trackingCode: randomUUID(),
      pickupAddress: "Synthetic pickup", deliveryAddress: "Synthetic destination",
      status: "assigned" as const, assignedPilotId: courier.id, createdAt, updatedAt,
    })),
  ).$returningId();
  expect((await missionList()).missions.map(({ id }) => id))
    .toEqual([sameSecondMission.id, olderMission.id, newerMission.id]);

  await db.update(b2bDeliveries).set({ status: "pickup_enroute", updatedAt: later })
    .where(eq(b2bDeliveries.id, olderMission.id));
  const refreshed = (await missionList()).missions;
  expect(refreshed.map(({ id }) => id)).toEqual([olderMission.id, sameSecondMission.id, newerMission.id]);
  expect(refreshed[0].recordedDeliveryStatus).toBe("pickup_enroute");

  const outcomes = [
    { status: "delivered", assignedPilotId: courier.id, actualDeliveryAt, actualPickupAt: later, updatedAt: later },
    { status: "delivered", assignedPilotId: courier.id, actualDeliveryAt: null, updatedAt: newer },
    { status: "failed", assignedPilotId: courier.id, updatedAt: later },
    { status: "cancelled", assignedPilotId: courier.id, updatedAt: later },
    { status: "delivered", assignedPilotId: crossChannel.id, actualDeliveryAt, updatedAt: later },
  ] satisfies Pick<typeof b2bDeliveries.$inferInsert, "status" | "assignedPilotId" | "actualPickupAt" | "actualDeliveryAt" | "updatedAt">[];
  const [deliveredSameSecond, legacyDelivered] = await db.insert(b2bDeliveries).values(
    outcomes.map((scenario) => ({
      storeId: store.id, externalOrderId: randomUUID(), trackingCode: randomUUID(),
      pickupAddress: "Synthetic pickup", deliveryAddress: "Synthetic destination",
      createdAt: early, ...scenario,
    })),
  ).$returningId();
  const missionHistory = () => courier.api.operations.myPilotMissionHistory.query({ viewerId: courier.id });
  const history = await missionHistory();
  await expect(courier.api.operations.myPilotMissionHistory.query()).resolves.toEqual(history);
  await expect(courier.api.operations.myPilotMissionHistory.query({ viewerId: owner.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(owner.api.operations.myPilotMissionHistory.query({ viewerId: owner.id }))
    .resolves.toEqual({ missions: [] });
  expect(history.missions.map(({ id, status, date, completedAt, time }) => ({ id, status, date, completedAt, time }))).toEqual([
    { id: deliveredSameSecond.id, status: "delivered", date: actualDeliveryAt.toISOString(), completedAt: actualDeliveryAt.toISOString(), time: "—" },
    { id: mission.id, status: "delivered", date: actualDeliveryAt.toISOString(), completedAt: actualDeliveryAt.toISOString(), time: "90 min" },
    { id: legacyDelivered.id, status: "delivered", date: newer.toISOString(), completedAt: null, time: "—" },
  ]);
  expect(history.missions.map(({ merchantName }) => merchantName)).toEqual(Array(3).fill("Synthetic B2B store"));
  const oldMission = eq(b2bDeliveries.id, legacyDelivered.id);
  const unreadablePickup = " \u200b\u2060 ";
  const readableDestination = "  Strada Școlii  12  ";
  await db.update(b2bDeliveries).set({ pickupAddress: unreadablePickup, deliveryAddress: readableDestination }).where(oldMission);
  try {
    await expect(missionHistory()).resolves.toMatchObject({ missions: expect.arrayContaining([
      expect.objectContaining({ id: legacyDelivered.id, pickupZone: "", deliveryZone: "Strada Școlii  12" }),
    ]) });
    await expect(db.select({ pickup: b2bDeliveries.pickupAddress, destination: b2bDeliveries.deliveryAddress })
      .from(b2bDeliveries).where(oldMission)).resolves.toEqual([{ pickup: unreadablePickup, destination: readableDestination }]);
  } finally {
    await db.update(b2bDeliveries).set({
      pickupAddress: "Synthetic pickup", deliveryAddress: "Synthetic destination", updatedAt: newer,
    }).where(oldMission);
  }

  const historyCourier = (await getUserById(courier.id))!;
  const admittedHistory = appRouter.createCaller({
    user: historyCourier, session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const historyAccount = eq(users.id, courier.id);
  const historyScope = { viewerId: courier.id };
  const olderMissionScope = {
    ...historyScope, cursor: { recordedAt: actualDeliveryAt, id: deliveredSameSecond.id },
  };
  try {
    await db.update(users).set({ isActive: false }).where(historyAccount);
    await expect(admittedHistory.myPilotMissionHistory()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedHistory.myPilotMissionHistory(olderMissionScope)).rejects.toMatchObject({ code: "FORBIDDEN" });

    await db.update(users).set({ isActive: true, dropiRole: "customer" }).where(historyAccount);
    await expect(admittedHistory.myPilotMissionHistory(historyScope)).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await db.update(users).set({
      isActive: historyCourier.isActive, dropiRole: historyCourier.dropiRole,
    }).where(historyAccount);
  }
  await expect(missionHistory()).resolves.toEqual(history);
  await expect(courier.api.operations.myPilotMissionHistory.query(olderMissionScope))
    .resolves.toEqual({ missions: history.missions.slice(1) });
  try {
    await db.update(stores).set({ name: "  Renamed synthetic history store  " }).where(eq(stores.id, store.id));
    const renamed = await missionHistory();
    expect(renamed.missions).toEqual(history.missions.map((row) => ({
      ...row, merchantName: "Renamed synthetic history store",
    })));
    await db.update(stores).set({ name: " \u00a0\u200b\u2060 " }).where(eq(stores.id, store.id));
    const unnamed = await missionHistory();
    expect(unnamed.missions).toEqual(history.missions.map((row) => ({ ...row, merchantName: `Store #${store.id}` })));
  } finally {
    await db.update(stores).set({ name: "Synthetic B2B store" }).where(eq(stores.id, store.id));
  }
  const readPortfolio = () => owner.api.store.portfolioSummary.query({ viewerId: owner.id });
  const baselinePortfolio = await readPortfolio();
  expect(baselinePortfolio?.completedOrderTotals.byCurrency).toEqual([{ totalCurrency: "RON", totalAmount: 17.5 }]);
  const unknownBefore = baselinePortfolio!.completedOrderTotals.unavailableOrders;
  const portfolioOrder = { customerId: buyer.id, merchantId: owner.id, status: "completed" as const, zone };
  await db.insert(orders).values([
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "2.50", items: [{ currency: "RON" }] },
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "12.00", items: [{ currency: "EUR" }] },
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "900.00" },
    { ...portfolioOrder, orderUid: randomUUID(), merchantId: admin.id, totalAmount: "17.00", items: [{ currency: "EUR" }] },
    { ...portfolioOrder, orderUid: randomUUID(), status: "cancelled", totalAmount: "20.00", items: [{ currency: "EUR" }] },
  ]);
  const totals = {
    byCurrency: [{ totalCurrency: "EUR", totalAmount: 12 }, { totalCurrency: "RON", totalAmount: 20 }],
    unavailableOrders: unknownBefore + 1,
  };
  await expect(readPortfolio()).resolves.toMatchObject({ completedOrderTotals: totals });
  await expect(owner.api.store.portfolioSummary.query()).resolves.toMatchObject({ completedOrderTotals: totals });

  const currentPortfolio = await readPortfolio();
  const portfolioAccount = await getUserById(owner.id);
  if (!portfolioAccount) throw new Error("Missing synthetic portfolio owner");
  const admittedMerchant = appRouter.createCaller({
    user: portfolioAccount, session: null, req: { headers: {} }, res: {},
  } as TrpcContext);
  const portfolioOwner = eq(users.id, owner.id);
  const eligiblePortfolioIdentity = {
    isActive: portfolioAccount.isActive, dropiRole: portfolioAccount.dropiRole,
    role: portfolioAccount.role, channel: portfolioAccount.channel,
  };
  await expect(admittedMerchant.store.portfolioSummary({ viewerId: buyer.id }))
    .rejects.toMatchObject({ code: "FORBIDDEN" });
  try {
    for (const change of [
      { isActive: false },
      { dropiRole: "customer" },
      { channel: "C2" },
      { role: "admin" },
    ] as const) {
      await db.update(users).set({ ...eligiblePortfolioIdentity, ...change }).where(portfolioOwner);
      await expect(admittedMerchant.store.portfolioSummary({ viewerId: owner.id }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(admittedMerchant.store.portfolioSummary()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  } finally {
    await db.update(users).set(eligiblePortfolioIdentity).where(portfolioOwner);
  }
  await expect(admittedMerchant.store.portfolioSummary({ viewerId: owner.id })).resolves.toEqual(currentPortfolio);
  await expect(readPortfolio()).resolves.toEqual(currentPortfolio);

  const [portfolioProduct] = await db.insert(products).values({
    storeId: baselinePortfolio!.store.id, name: "Synthetic last item", price: "3.00", weight: "300.00",
    category: "Other", zone, status: "approved", isActive: true, stock: 1,
  }).$returningId();
  const beforeSale = await readPortfolio();
  const saleUid = randomUUID();
  const preparePortfolioSelect = MySqlSelectBase.prototype.prepare;
  let saleCommitted = false;
  const commitSaleBeforeStockRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof preparePortfolioSelect> = Reflect.apply(preparePortfolioSelect, this, []);
    if (this.toSQL().sql.includes(" from `products` where `products`.`storeId`")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await db.transaction(async (tx) => {
          await tx.update(products).set({ stock: 0 }).where(eq(products.id, portfolioProduct.id));
          await tx.insert(orders).values({ ...portfolioOrder, orderUid: saleUid, status: "initiated" });
        });
        saleCommitted = true;
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    try {
      await expect(readPortfolio()).resolves.toEqual(beforeSale);
      expect(saleCommitted).toBe(true);
    } finally {
      commitSaleBeforeStockRead.mockRestore();
    }
    await expect(readPortfolio()).resolves.toMatchObject({
      products: { outOfStock: beforeSale!.products.outOfStock + 1 },
      orders: { new: beforeSale!.orders.new + 1 },
      completedOrderTotals: totals,
    });
    await db.update(products).set({ status: "suspended", isActive: false }).where(eq(products.id, portfolioProduct.id));
    await expect(readPortfolio()).resolves.toMatchObject({
      products: {
        outOfStock: beforeSale!.products.outOfStock + 1,
        suspended: beforeSale!.products.suspended + 1,
      },
      listingQuality: { needsAttention: beforeSale!.listingQuality.needsAttention + 1 },
      orders: { new: beforeSale!.orders.new + 1 },
      completedOrderTotals: totals,
    });
  } finally {
    await db.delete(orders).where(eq(orders.orderUid, saleUid));
    await db.delete(products).where(eq(products.id, portfolioProduct.id));
  }

  // The earlier C2 checks are complete. Reuse this disposable identity for the C1 analyst read.
  await db.update(users).set({ dropiRole: "analyst", channel: "C1" }).where(eq(users.id, crossChannel.id));
  const analystEmail = (await getUserById(crossChannel.id))!.email;
  const analystSession = await client().dropiAuth.login.mutate({ identifier: analystEmail!, password });
  const analyst = client(analystSession.token);
  const staffSummary = () => analyst.dashboard.c1OperationsSummary.query({ includeCompletedTotals: true });
  const staffTotals = {
    byCurrency: [{ totalCurrency: "EUR", totalAmount: 29 }, { totalCurrency: "RON", totalAmount: 20 }],
    unavailableOrders: unknownBefore + 1,
  };
  await expect(staffSummary()).resolves.toMatchObject({ completedOrderTotals: staffTotals });
  await expect(analyst.dashboard.c1OperationsSummary.query()).resolves.toMatchObject({ completedOrderTotals: null });
  // Legacy orders can retain lifecycle evidence without a valid commercial total.
  const unverifiedAmounts = await db.insert(orders).values([
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "-7.25", items: [{ currency: "RON" }] },
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "0.00", items: [{ currency: "USD" }] },
  ]).$returningId();
  for (const viewer of [buyer, owner]) {
    const history = await viewer.api.operations.myOrders.query({ viewerId: viewer.id, view: "history" });
    for (const { id } of unverifiedAmounts) {
      expect(history.orders).toContainEqual(expect.objectContaining({ id, status: "completed", totalCurrency: null }));
      await expect(viewer.api.operations.myOrderById.query({ viewerId: viewer.id, id }))
        .resolves.toMatchObject({ status: "completed", totalCurrency: null });
    }
  }
  await expect(readPortfolio()).resolves.toMatchObject({
    completedOrderTotals: { ...totals, unavailableOrders: totals.unavailableOrders + 2 },
  });
  await expect(staffSummary()).resolves.toMatchObject({
    completedOrderTotals: { ...staffTotals, unavailableOrders: staffTotals.unavailableOrders + 2 },
  });

  // Reject malformed snapshot currency evidence without discarding the lifecycle counts.
  await db.insert(orders).values([
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "9.00", items: [{ currency: "EUR" }, { currency: "RON" }] },
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "8.00", items: [{ currency: "eur" }] },
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: null, items: [{ currency: "RON" }] },
    { ...portfolioOrder, orderUid: randomUUID(), totalAmount: "7.00", items: [{ currency: "EUR" }, { quantity: 1 }] },
  ]);
  await expect(staffSummary()).resolves.toMatchObject({
    completedOrderTotals: { ...staffTotals, unavailableOrders: staffTotals.unavailableOrders + 6 },
  });

  // Restore the courier before the later concurrent B2B dispatch and mission read.
  await db.update(users).set({ dropiRole: otherCourier.dropiRole, channel: otherCourier.channel })
    .where(eq(users.id, crossChannel.id));

  const createdAt = new Date(Date.now() + 60_000);
  const notice = { title: "Synthetic inbox evidence", body: "Isolated HTTP QA", createdAt };
  const [firstNotice, latestNotice, otherNotice] = await db.insert(inAppNotifications).values([
    { ...notice, userId: courier.id },
    { ...notice, userId: courier.id },
    { ...notice, userId: owner.id },
  ]).$returningId();
  const courierInbox = courier.api.notifications;
  const courierViewer = { viewerId: courier.id };
  const ownerViewer = { viewerId: owner.id };
  const listOwnNotices = () => courierInbox.getNotifications.query({ ...courierViewer, limit: 2 });
  const expectedIds = [latestNotice.id, firstNotice.id];
  expect((await listOwnNotices()).notifications.map(({ id }) => id)).toEqual(expectedIds);
  await expect(courierInbox.getNotifications.query({ limit: 2 })).resolves.toEqual(await listOwnNotices());
  await expect(courierInbox.getNotifications.query({ limit: 1, offset: 1 })).resolves.toMatchObject({
    notifications: [{ id: firstNotice.id }],
  });
  const firstPage = await courierInbox.getNotifications.query({ ...courierViewer, limit: 1 });
  expect(firstPage).toMatchObject({
    notifications: [{ id: latestNotice.id }], hasMore: true, nextCursor: { id: latestNotice.id, createdAt: expect.any(Date) },
  });
  const [newArrival, backdated] = await db.insert(inAppNotifications).values([
    { ...notice, userId: courier.id },
    { ...notice, userId: courier.id, createdAt: new Date(createdAt.getTime() - 10_000) },
  ]).$returningId();
  try {
    const secondPage = await courierInbox.getNotifications.query({ ...courierViewer, limit: 2, cursor: firstPage.nextCursor });
    expect(secondPage.notifications.map(({ id }) => id)).toEqual([firstNotice.id, backdated.id]);
    await expect(courierInbox.getNotifications.query({ ...courierViewer, limit: 1 })).resolves.toMatchObject({
      notifications: [{ id: newArrival.id }],
    });
    const ownerPage = await owner.api.notifications.getNotifications.query({ ...ownerViewer, limit: 50 });
    expect(ownerPage.hasMore).toBe(false);
    const exactOwnerPage = await owner.api.notifications.getNotifications.query({ ...ownerViewer, limit: ownerPage.notifications.length });
    expect(exactOwnerPage).toMatchObject({ notifications: ownerPage.notifications, hasMore: false });
    expect(exactOwnerPage.nextCursor).toBeUndefined();
  } finally {
    await db.delete(inAppNotifications).where(inArray(inAppNotifications.id, [newArrival.id, backdated.id]));
  }
  const unreadBefore = await courierInbox.getUnreadCount.query();
  expect(unreadBefore.count).toBeGreaterThanOrEqual(2);
  await expect(courierInbox.getUnreadCount.query(courierViewer)).resolves.toEqual(unreadBefore);

  const forbidden = { data: { code: "FORBIDDEN" } };
  await Promise.all([
    expect(courierInbox.getNotifications.query(ownerViewer)).rejects.toMatchObject(forbidden),
    expect(courierInbox.getUnreadCount.query(ownerViewer)).rejects.toMatchObject(forbidden),
    expect(courierInbox.markAsRead.mutate({ ...ownerViewer, notificationId: otherNotice.id })).rejects.toMatchObject(forbidden),
    expect(courierInbox.markAllAsRead.mutate(ownerViewer)).rejects.toMatchObject(forbidden),
  ]);
  await expect(courierInbox.markAsRead.mutate({ ...courierViewer, notificationId: otherNotice.id })).rejects.toMatchObject({
    data: { code: "NOT_FOUND" },
  });
  await courierInbox.markAsRead.mutate({ ...courierViewer, notificationId: latestNotice.id });
  await courierInbox.markAsRead.mutate({ ...courierViewer, notificationId: latestNotice.id });
  await expect(courierInbox.getUnreadCount.query(courierViewer)).resolves.toEqual({ count: unreadBefore.count - 1 });
  await expect(listOwnNotices()).resolves.toMatchObject({
    notifications: [{ id: latestNotice.id, isRead: true }, { id: firstNotice.id, isRead: false }],
  });

  await courierInbox.markAllAsRead.mutate(courierViewer);
  await expect(courierInbox.getUnreadCount.query(courierViewer)).resolves.toEqual({ count: 0 });
  await expect(owner.api.notifications.getNotifications.query({ ...ownerViewer, limit: 1 })).resolves.toMatchObject({
    notifications: [{ id: otherNotice.id, isRead: false }],
  });

  const originalOwnerPrefs = await owner.api.notifications.getPreferences.query();
  expect(await courierInbox.getPreferences.query(courierViewer)).toMatchObject({
    pushOrders: true, pushPromotions: false, inAppMissions: true,
  });
  await Promise.all([
    expect(courierInbox.getPreferences.query(ownerViewer)).rejects.toMatchObject(forbidden),
    expect(courierInbox.updatePreferences.mutate({ ...ownerViewer, pushOrders: false })).rejects.toMatchObject(forbidden),
  ]);
  await Promise.all([
    courierInbox.updatePreferences.mutate({ ...courierViewer, pushOrders: false }),
    courierInbox.updatePreferences.mutate({ inAppMissions: false }),
  ]);
  const courierStoredPrefs = await db.select().from(notificationPreferences)
    .where(eq(notificationPreferences.userId, courier.id));
  expect(courierStoredPrefs).toMatchObject([{ pushOrders: false, inAppMissions: false }]);
  await expect(courierInbox.getPreferences.query(courierViewer)).resolves.toMatchObject({
    pushOrders: false, pushPromotions: false, inAppMissions: false,
  });
  await expect(courierInbox.getPreferences.query()).resolves.toEqual(
    await courierInbox.getPreferences.query(courierViewer),
  );
  await expect(owner.api.notifications.getPreferences.query(ownerViewer)).resolves.toEqual(originalOwnerPrefs);

  const [unreadAfterMarkAll] = await db.insert(inAppNotifications)
    .values({ ...notice, userId: courier.id }).$returningId();
  const savedInbox = await listOwnNotices();
  const savedCourierPreferences = await courierInbox.getPreferences.query(courierViewer);
  const courierBeforeDeactivation = await getUserById(courier.id);
  expect(courierBeforeDeactivation?.isActive).toBe(true);
  const admittedCourier = appRouter.createCaller({
    user: courierBeforeDeactivation, session: null, req: { headers: {} }, res: {},
  } as TrpcContext);
  const courierAccount = eq(users.id, courier.id);
  await db.update(users).set({ isActive: false }).where(courierAccount);
  try {
    const denied = { code: "FORBIDDEN" };
    await Promise.all([
      expect(admittedCourier.notifications.getPreferences(courierViewer)).rejects.toMatchObject(denied),
      expect(admittedCourier.notifications.getPreferences()).rejects.toMatchObject(denied),
      expect(admittedCourier.notifications.getNotifications(courierViewer)).rejects.toMatchObject(denied),
      expect(admittedCourier.notifications.getNotifications({ offset: 100 })).rejects.toMatchObject(denied),
      expect(admittedCourier.notifications.getUnreadCount(courierViewer)).rejects.toMatchObject(denied),
      expect(admittedCourier.notifications.getUnreadCount()).rejects.toMatchObject(denied),
      expect(admittedCourier.notifications.markAsRead({ ...courierViewer, notificationId: unreadAfterMarkAll.id }))
        .rejects.toMatchObject(denied),
      expect(admittedCourier.notifications.markAllAsRead()).rejects.toMatchObject(denied),
    ]);
  } finally {
    await db.update(users).set({ isActive: true }).where(courierAccount);
  }
  await expect(admittedCourier.notifications.getPreferences(courierViewer)).resolves.toEqual(savedCourierPreferences);

  await expect(listOwnNotices()).resolves.toEqual(savedInbox);
  await expect(admittedCourier.notifications.getUnreadCount(courierViewer)).resolves.toEqual({ count: 1 });
  await expect(admittedCourier.notifications.getNotifications({ ...courierViewer, offset: 100 }))
    .resolves.toEqual({ notifications: [], hasMore: false, nextCursor: undefined });
  await db.delete(inAppNotifications).where(eq(inAppNotifications.id, unreadAfterMarkAll.id));

  const singleTitle = "Synthetic notice for disabled in-app missions";
  const bulkTitle = "Synthetic mission notice for two inboxes";
  const securityTitle = "Synthetic security notice";
  const enabledTitle = "Synthetic notice after in-app missions were re-enabled";
  const body = "Isolated HTTP QA";
  await createInAppNotification({ userId: courier.id, title: singleTitle, body, category: "missions" });
  await createBulkNotifications([courier.id, owner.id], bulkTitle, body, "missions");
  await courierInbox.updatePreferences.mutate({ ...courierViewer, inAppSecurity: false });
  await createInAppNotification({ userId: courier.id, title: securityTitle, body, category: "security" });
  await courierInbox.updatePreferences.mutate({ ...courierViewer, inAppMissions: true });
  await createInAppNotification({ userId: courier.id, title: enabledTitle, body, category: "missions" });

  const courierNotices = (await courierInbox.getNotifications.query({ ...courierViewer, limit: 50 })).notifications;
  expect(courierNotices).toEqual(expect.arrayContaining([
    expect.objectContaining({ title: securityTitle }),
    expect.objectContaining({ title: enabledTitle }),
    expect.objectContaining({ id: latestNotice.id, isRead: true }),
  ]));
  expect(courierNotices.some(({ title }) => title === singleTitle || title === bulkTitle)).toBe(false);
  await expect(owner.api.notifications.getNotifications.query({ ...ownerViewer, limit: 50 }))
    .resolves.toMatchObject({ notifications: expect.arrayContaining([expect.objectContaining({ title: bulkTitle })]) });

  const verificationPush = { title: "Synthetic verification result", body, channelId: "verification" };
  const suspensionPush = { ...verificationPush, title: "Synthetic operational verification suspension" };
  const outboundPush = vi.mocked(sendPushToUser);
  outboundPush.mockClear();
  await sendVerificationPush(owner.id, verificationPush);
  await courierInbox.updatePreferences.mutate({ ...courierViewer, pushVerification: false });
  await sendVerificationPush(courier.id, verificationPush);
  await sendVerificationPush(courier.id, suspensionPush, true);
  await courierInbox.updatePreferences.mutate({ ...courierViewer, pushVerification: true });
  await sendVerificationPush(courier.id, verificationPush);
  expect(outboundPush.mock.calls).toEqual([
    [owner.id, verificationPush], [courier.id, suspensionPush], [courier.id, verificationPush],
  ]);

  await db.update(users).set({ isVerified: true }).where(eq(users.id, courier.id));
  const assignments = [
    { preferredMode: "drone", deliveryMode: null, route: "pilot" },
    { preferredMode: "any", deliveryMode: null, route: "admin" },
    { preferredMode: "drone", deliveryMode: "terrestrial", route: "pilot" },
    { preferredMode: "terrestrial", deliveryMode: "drone", route: "admin" },
  ] as const;
  const assignedFixtures = await db.insert(b2bDeliveries).values(assignments.map(({ preferredMode, deliveryMode }) => ({
    storeId: store.id, externalOrderId: randomUUID(), trackingCode: randomUUID(),
    pickupAddress: "Synthetic B2B pickup", deliveryAddress: "Synthetic B2B destination",
    preferredMode, deliveryMode, status: "pending" as const,
  }))).$returningId();
  const guardedAssignment = { deliveryId: assignedFixtures[0].id, newStatus: "assigned" as const };
  const b2bAsAdmittedCourier = appRouter.createCaller({
    user: await getUserById(courier.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).b2bDelivery;
  const readGuardedAssignment = async () => {
    const [mission] = await db.select({
      status: b2bDeliveries.status,
      assignee: b2bDeliveries.assignedPilotId,
    }).from(b2bDeliveries).where(eq(b2bDeliveries.id, guardedAssignment.deliveryId));
    return mission;
  };
  await db.update(verifications).set({ expiryDate: expiredLicence }).where(licence);
  try {
    await expect(b2bAsAdmittedCourier.pilotUpdateStatus(guardedAssignment)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "B2B mission progress requires current approved courier verification.",
    });
  } finally {
    await db.update(verifications).set({ expiryDate: courierLicenceExpiry }).where(licence);
  }
  await expect(readGuardedAssignment()).resolves.toEqual({ status: "pending", assignee: null });

  const guardedMissionFilter = eq(b2bDeliveries.id, guardedAssignment.deliveryId);
  const startB2bTransaction = db.transaction.bind(db);
  const assignBeforeWrite = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await db.update(b2bDeliveries).set({ status: "assigned", assignedPilotId: otherCourier.id }).where(guardedMissionFilter);
    return startB2bTransaction(callback, config);
  });
  try {
    await expect(b2bAsAdmittedCourier.pilotUpdateStatus(guardedAssignment)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This B2B mission changed. Refresh its status and assignment before trying again.",
    });
    await expect(readGuardedAssignment()).resolves.toEqual({ status: "assigned", assignee: otherCourier.id });
  } finally {
    assignBeforeWrite.mockRestore();
    await db.update(b2bDeliveries).set({ status: "pending", assignedPilotId: null }).where(guardedMissionFilter);
  }
  expect(await db.select({ id: operationalEvidenceEvents.id }).from(operationalEvidenceEvents).where(and(
    eq(operationalEvidenceEvents.targetType, "b2b"),
    eq(operationalEvidenceEvents.targetId, guardedAssignment.deliveryId),
  ))).toEqual([]);

  for (const [index, { preferredMode, deliveryMode, route }] of assignments.entries()) {
    const { id } = assignedFixtures[index];
    const request = { deliveryId: id, newStatus: "assigned" as const };
    const result = route === "pilot"
      ? await courier.api.b2bDelivery.pilotUpdateStatus.mutate(request)
      : await admin.api.b2bDelivery.updateStatus.mutate({ ...request, pilotId: courier.id });
    expect(result.success).toBe(true);
    const [saved] = await db.select().from(b2bDeliveries).where(eq(b2bDeliveries.id, id));
    expect(saved).toMatchObject({ status: "assigned", assignedPilotId: courier.id, preferredMode, deliveryMode });
    const assignmentEvidence = await db.select({ actorUserId: operationalEvidenceEvents.actorUserId,
      custodyToUserId: operationalEvidenceEvents.custodyToUserId,
    }).from(operationalEvidenceEvents).where(and(
      eq(operationalEvidenceEvents.targetType, "b2b"),
      eq(operationalEvidenceEvents.targetId, id),
      eq(operationalEvidenceEvents.eventType, "assignment"),
    ));
    expect(assignmentEvidence).toEqual([{ actorUserId: route === "pilot" ? courier.id : admin.id, custodyToUserId: courier.id }]);
    await expect(courier.api.operations.myPilotMissionById.query({ id, viewerId: courier.id }))
      .resolves.toMatchObject({ recordedDeliveryMode: deliveryMode, vehicleType: null });
    await expect(owner.api.b2bDelivery.list.query({ viewerId: owner.id, status: "assigned" }))
      .resolves.toMatchObject({ deliveries: expect.arrayContaining([expect.objectContaining({ id, deliveryMode })]) });
  }

  const completionId = assignedFixtures[0].id;
  await db.update(b2bDeliveries).set({ status: "in_transit" }).where(eq(b2bDeliveries.id, completionId));
  const proof = { receptionMethod: "personal_handover" as const, notes: "Synthetic B2B proof" };
  const submitB2bCompletion = (notes: string) => courier.api.b2bDelivery.pilotUpdateStatus.mutate({
    deliveryId: completionId, newStatus: "delivered", completionProof: { ...proof, notes },
  });
  const results = await Promise.all([submitB2bCompletion(proof.notes), submitB2bCompletion(` ${proof.notes} `)]);
  expect(results.map(({ message }) => message)).toEqual(expect.arrayContaining([
    "Status updated: in_transit → delivered",
    "Delivery completion already recorded.",
  ]));
  const readB2bProof = () => db.select().from(deliveryProofs).where(and(
    eq(deliveryProofs.channel, "C2"), eq(deliveryProofs.targetType, "b2b"), eq(deliveryProofs.targetId, completionId),
  ));
  const savedProof = await readB2bProof();
  expect(savedProof).toMatchObject([{ recordedByUserId: courier.id, notes: proof.notes }]);
  const readCompletedMission = () => db.select({
    status: b2bDeliveries.status, actualDeliveryAt: b2bDeliveries.actualDeliveryAt,
  }).from(b2bDeliveries).where(eq(b2bDeliveries.id, completionId));
  const savedMission = await readCompletedMission();
  expect(savedMission).toEqual([{ status: "delivered", actualDeliveryAt: expect.any(Date) }]);

  await expect(submitB2bCompletion(proof.notes)).resolves.toEqual({
    success: true, message: "Delivery completion already recorded.", webhooksTriggered: 0,
  });
  await expect(submitB2bCompletion("Different synthetic proof")).rejects.toMatchObject({
    data: { code: "CONFLICT" },
    message: "This B2B mission is already delivered. The saved completion could not be matched to this proof.",
  });
  await expect(readB2bProof()).resolves.toEqual(savedProof);
  await expect(readCompletedMission()).resolves.toEqual(savedMission);
  expect(await db.select({ id: operationalEvidenceEvents.id }).from(operationalEvidenceEvents).where(and(
    eq(operationalEvidenceEvents.targetType, "b2b"),
    eq(operationalEvidenceEvents.targetId, completionId),
    eq(operationalEvidenceEvents.eventType, "delivery_completed"),
  ))).toHaveLength(1);

  const adminMissionId = assignedFixtures[1].id;
  const adminMissionFilter = eq(b2bDeliveries.id, adminMissionId);
  const adminCancellation = {
    deliveryId: adminMissionId, newStatus: "cancelled" as const, cancellationReason: "Synthetic dispatch cancellation",
  };
  const b2bAsAdmittedAdmin = appRouter.createCaller({
    user: await getUserById(admin.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).b2bDelivery;
  const staleAdminConflict = {
    code: "CONFLICT",
    message: "This B2B mission changed. Refresh its status and assignment before trying again.",
  };

  const reassignBeforeAdminWrite = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await db.update(b2bDeliveries).set({ assignedPilotId: otherCourier.id }).where(adminMissionFilter);
    return startB2bTransaction(callback, config);
  });
  try {
    await expect(b2bAsAdmittedAdmin.updateStatus(adminCancellation)).rejects.toMatchObject(staleAdminConflict);
    await expect(db.select().from(b2bDeliveries).where(adminMissionFilter)).resolves.toMatchObject([
      { status: "assigned", assignedPilotId: otherCourier.id, cancellationReason: null },
    ]);
  } finally {
    reassignBeforeAdminWrite.mockRestore();
  }

  await db.update(b2bDeliveries).set({ status: "in_transit", assignedPilotId: courier.id }).where(adminMissionFilter);
  const finishBeforeAdminWrite = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await courier.api.b2bDelivery.pilotUpdateStatus.mutate({
      deliveryId: adminMissionId, newStatus: "delivered", completionProof: proof,
    });
    return startB2bTransaction(callback, config);
  });
  try {
    await expect(b2bAsAdmittedAdmin.updateStatus(adminCancellation)).rejects.toMatchObject(staleAdminConflict);
  } finally {
    finishBeforeAdminWrite.mockRestore();
  }

  await expect(db.select().from(b2bDeliveries).where(adminMissionFilter)).resolves.toMatchObject([
    { status: "delivered", assignedPilotId: courier.id, cancellationReason: null, actualDeliveryAt: expect.any(Date) },
  ]);
  const custody = await db.select({ type: operationalEvidenceEvents.eventType }).from(operationalEvidenceEvents).where(and(
    eq(operationalEvidenceEvents.channel, "C2"),
    eq(operationalEvidenceEvents.targetType, "b2b"),
    eq(operationalEvidenceEvents.targetId, adminMissionId),
  ));
  expect(custody.map(({ type }) => type).sort()).toEqual(["assignment", "delivery_completed"]);
  await expect(courier.api.operations.myPilotMissionHistory.query({ viewerId: courier.id }))
    .resolves.toMatchObject({ missions: expect.arrayContaining([expect.objectContaining({
      id: adminMissionId, status: "delivered", completedAt: expect.any(String),
    })]) });
  await expect(owner.api.b2bDelivery.list.query({ viewerId: owner.id, status: "delivered" }))
    .resolves.toMatchObject({ deliveries: expect.arrayContaining([expect.objectContaining({
      id: adminMissionId, status: "delivered",
    })]) });

  await db.update(stores).set({ status: "active" }).where(eq(stores.id, store.id));
  const { apiKey } = await owner.api.apiKey.generate.mutate({ name: "Synthetic cancellation test" });
  const fixtures = ["pickup_enroute", "assigned"] as const;
  const [pickedUpDuringCancellation, concurrentlyCancelled] = await db.insert(b2bDeliveries).values(
    fixtures.map((status) => ({
      storeId: store.id, externalOrderId: randomUUID(), trackingCode: randomUUID(),
      pickupAddress: "Synthetic pickup address", deliveryAddress: "Synthetic destination",
      status, assignedPilotId: courier.id,
    })),
  ).$returningId();

  const cancelViaRest = async (id: number, reason: string) => {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/delivery/${id}/cancel`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-dropi-api-key": apiKey },
      body: JSON.stringify({ reason }),
    });
    return { status: response.status, body: await response.json() };
  };
  const restReason = "Synthetic REST cancellation";
  const trpcReason = "Synthetic tRPC cancellation";

  const pickupBeforeCancellation = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await courier.api.b2bDelivery.pilotUpdateStatus.mutate({
      deliveryId: pickedUpDuringCancellation.id, newStatus: "picked_up",
    });
    return startB2bTransaction(callback, config);
  });
  try {
    await expect(cancelViaRest(pickedUpDuringCancellation.id, restReason)).resolves.toMatchObject({
      status: 409, body: { error: "INVALID_STATE", message: expect.stringContaining('"picked_up"') },
    });
  } finally {
    pickupBeforeCancellation.mockRestore();
  }

  await expect(owner.api.b2bDelivery.cancel.mutate({ deliveryId: pickedUpDuringCancellation.id, reason: trpcReason }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" }, message: expect.stringContaining('"picked_up"') });
  await expect(owner.api.b2bDelivery.list.query({ viewerId: owner.id, status: "picked_up" }))
    .resolves.toMatchObject({ deliveries: expect.arrayContaining([expect.objectContaining({
      id: pickedUpDuringCancellation.id, status: "picked_up", actualPickupAt: expect.any(String),
    })]) });
  await expect(db.select().from(b2bDeliveries).where(eq(b2bDeliveries.id, pickedUpDuringCancellation.id)))
    .resolves.toMatchObject([{ status: "picked_up", cancellationReason: null, cancelledBy: null }]);

  const [rest, trpc] = await Promise.allSettled([
    cancelViaRest(concurrentlyCancelled.id, restReason),
    owner.api.b2bDelivery.cancel.mutate({ deliveryId: concurrentlyCancelled.id, reason: trpcReason }),
  ]);
  if (rest.status !== "fulfilled") throw rest.reason;
  if (trpc.status === "fulfilled") {
    expect(trpc.value).toMatchObject({ success: true });
    expect(rest.value).toMatchObject({ status: 409, body: { error: "INVALID_STATE" } });
  } else {
    expect(trpc.reason).toMatchObject({ data: { code: "CONFLICT" } });
    expect(rest.value).toMatchObject({ status: 200, body: { success: true } });
  }
  await expect(db.select().from(b2bDeliveries).where(eq(b2bDeliveries.id, concurrentlyCancelled.id)))
    .resolves.toMatchObject([{
      status: "cancelled", cancelledBy: "partner", cancellationReason: rest.value.status === 200 ? restReason : trpcReason,
    }]);

  const cancellationPushes = vi.mocked(sendPushToUser).mock.calls.filter(
    ([userId, push]) => userId === courier.id && push.data?.status === "cancelled"
      && push.data?.deliveryId === concurrentlyCancelled.id,
  );
  expect(cancellationPushes).toHaveLength(1);

  const [competingDispatch, cancelledBeforeDispatch] = await db.insert(b2bDeliveries).values(
    [1, 2].map(() => ({
      storeId: store.id, externalOrderId: randomUUID(), trackingCode: randomUUID(), deliveryMode: "terrestrial" as const,
      pickupAddress: "Synthetic dispatch pickup", deliveryAddress: "Synthetic dispatch destination",
    })),
  ).$returningId();

  const candidates = [courier, crossChannel];
  const dispatch = await Promise.allSettled(candidates.map(({ id }) =>
    admin.api.b2bDelivery.assignPilot.mutate({ deliveryId: competingDispatch.id, pilotId: id }),
  ));
  const winningIndex = dispatch.findIndex((attempt) => attempt.status === "fulfilled");
  expect(winningIndex).toBeGreaterThanOrEqual(0);
  expect(dispatch[winningIndex]).toMatchObject({ status: "fulfilled", value: { success: true } });
  expect(dispatch[1 - winningIndex]).toMatchObject({ status: "rejected", reason: { data: { code: "CONFLICT" } } });

  const winner = candidates[winningIndex];
  const other = candidates[1 - winningIndex];
  const readDispatchEvidence = (id: number) => db.select({
    actor: operationalEvidenceEvents.actorUserId, courier: operationalEvidenceEvents.custodyToUserId,
  }).from(operationalEvidenceEvents).where(and(
    eq(operationalEvidenceEvents.channel, "C2"),
    eq(operationalEvidenceEvents.targetType, "b2b"),
    eq(operationalEvidenceEvents.targetId, id),
    eq(operationalEvidenceEvents.eventType, "assignment"),
  ));
  await expect(readDispatchEvidence(competingDispatch.id)).resolves.toEqual([{ actor: admin.id, courier: winner.id }]);
  await expect(winner.api.operations.myPilotMissionById.query({ viewerId: winner.id, id: competingDispatch.id }))
    .resolves.toMatchObject({ recordedDeliveryStatus: "assigned", recordedDeliveryMode: "terrestrial" });
  await expect(other.api.operations.myPilotMissionById.query({ viewerId: other.id, id: competingDispatch.id })).resolves.toBeNull();

  const cancelBeforeDispatch = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await owner.api.b2bDelivery.cancel.mutate({ deliveryId: cancelledBeforeDispatch.id, reason: "Synthetic dispatch race" });
    return startB2bTransaction(callback, config);
  });
  try {
    await expect(b2bAsAdmittedAdmin.assignPilot({ deliveryId: cancelledBeforeDispatch.id, pilotId: courier.id }))
      .rejects.toMatchObject(staleAdminConflict);
  } finally {
    cancelBeforeDispatch.mockRestore();
  }
  await expect(readDispatchEvidence(cancelledBeforeDispatch.id)).resolves.toEqual([]);
  await expect(db.select().from(b2bDeliveries).where(eq(b2bDeliveries.id, cancelledBeforeDispatch.id)))
    .resolves.toMatchObject([{ status: "cancelled", assignedPilotId: null, cancellationReason: "Synthetic dispatch race" }]);

}, 10_000); // This scenario includes real HTTP, MySQL and several authenticated role handoffs.

it("keeps account profiles consistent in the directory and when switching sessions", async () => {
  const adminEmail = `qa-admin-${randomUUID()}@example.invalid`;
  const email = `qa-customer-${randomUUID()}@example.invalid`;
  const password = `Qa1${randomBytes(18).toString("hex")}`;
  const passwordHash = await bcrypt.hash(password, 4);
  await createUser({ email: adminEmail, name: "QA admin", passwordHash, dropiRole: "system_administrator", channel: "ADMIN" });
  const customer = await createUser({ email, name: "QA customer", passwordHash, dropiRole: "customer", channel: "C1" });
  const login = await client().dropiAuth.login.mutate({ identifier: adminEmail, password });
  const admin = client(login.token);
  const page = await admin.adminAuth.listUsers.query({ search: email, page: 1, limit: 10 });
  expect(page.total).toBe(1);
  expectAccountProfile(page.users[0], email);
  const targetScope = { expectedUserId: customer.id };
  await expect(client().dropiAuth.currencyPreference.query(targetScope)).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  await expect(admin.dropiAuth.currencyPreference.query(targetScope)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(admin.dropiAuth.setCurrencyPreference.mutate({ ...targetScope, displayCurrency: "USD" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  const directLogin = await client().dropiAuth.login.mutate({ identifier: email, password });
  let direct = client(directLogin.token);
  await expect(direct.notifications.getSystemStats.query()).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(direct.notifications.sendTestPush.mutate()).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

  vi.mocked(getPushProviderStatus)
    .mockReturnValueOnce({ provider: "FCM", configured: true, projectId: "qa-firebase" })
    .mockReturnValueOnce({ provider: "EXPO_FALLBACK", configured: false });
  await expect(admin.notifications.getSystemStats.query()).resolves.toMatchObject({ push: { fcmConfigured: true } });
  await expect(admin.notifications.getSystemStats.query()).resolves.toMatchObject({ push: { fcmConfigured: false } });

  const testPush = () => admin.notifications.sendTestPush.mutate();
  await expect(testPush()).resolves.toMatchObject({ success: false, message: expect.stringContaining("No registered push tokens") });
  await admin.notifications.registerPushToken.mutate({ token: `synthetic-${randomUUID()}`, platform: "android" });
  vi.mocked(sendPushToUser).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  await expect(testPush()).resolves.toMatchObject({
    success: true, sent: 1, failed: 0,
    message: "Push provider accepted 1 test request(s). Check the device for receipt.",
  });
  await expect(testPush()).resolves.toMatchObject({
    success: false, sent: 0, failed: 1,
    message: expect.stringContaining("accepted no test requests"),
  });

  const store = (await getDb())!;
  const sameSecond = new Date("2026-01-03T10:00:00Z");
  const orderScenarios = [
    { status: "preparing", createdAt: sameSecond },
    { status: "completed", createdAt: sameSecond },
    { status: "ready", createdAt: sameSecond },
    { status: "cancelled", createdAt: sameSecond },
    { status: "initiated", createdAt: new Date("2026-01-03T09:00:00Z") },
  ] satisfies Pick<typeof orders.$inferInsert, "status" | "createdAt">[];
  const orderIds = await store.insert(orders).values(orderScenarios.map((scenario) => ({
    orderUid: randomUUID(), customerId: customer.id, merchantId: login.user.id, ...scenario,
  }))).$returningId();
  const [preparing, completed, ready, cancelled, older] = orderIds;
  const customerOrders = async (includeCompleted: boolean) => {
    const result = await direct.operations.myOrders.query({ viewerId: customer.id, includeCompleted });
    return result.orders.map(({ id }) => id);
  };
  await expect(customerOrders(true)).resolves.toEqual([cancelled.id, ready.id, completed.id, preparing.id, older.id]);
  await expect(customerOrders(false)).resolves.toEqual([ready.id, preparing.id, older.id]);
  const recentActive = await store.insert(orders).values(Array.from({ length: 100 }, () => ({
    orderUid: randomUUID(), customerId: customer.id, merchantId: login.user.id, status: "ready" as const,
    createdAt: new Date("2026-01-03T11:00:00Z"),
  }))).$returningId();
  const customerHistory = await direct.operations.myOrders.query({ viewerId: customer.id, view: "history" });
  expect(customerHistory.orders.map(({ id }) => id)).toEqual([cancelled.id, completed.id]);
  await expect(direct.operations.myOrders.query({ viewerId: customer.id, view: "merchant_queue" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await store.delete(orders).where(inArray(orders.id, [...orderIds, ...recentActive].map(({ id }) => id)));

  const checkoutZone = "Isolated checkout QA";
  const merchantEmail = "qa-checkout-" + randomUUID() + "@example.invalid";
  const checkoutMerchant = await createUser({
    email: merchantEmail, name: "Synthetic checkout merchant", passwordHash,
    dropiRole: "merchant", channel: "C1", zone: checkoutZone,
  });
  const merchantLogin = await client().dropiAuth.login.mutate({ identifier: merchantEmail, password });
  const merchantCheckoutClient = client(merchantLogin.token);
  const [{ id: checkoutStoreId }] = await store.insert(stores).values({
    ownerId: checkoutMerchant.id, name: "Synthetic checkout store", type: "internal",
    status: "active", zone: checkoutZone, category: "Other",
  }).$returningId();
  const [{ id: externalStoreId }] = await store.insert(stores).values({
    ownerId: login.user.id, name: "Synthetic partner storefront", type: "external",
    status: "active", zone: checkoutZone, category: "Other", trustScore: 15,
    description: "Synthetic public details", logoUrl: "https://example.invalid/logo.png",
    coverImageUrl: "https://example.invalid/cover.png", externalUrl: "https://example.invalid/shop",
    workingHours: { monday: "09:00–17:00" }, physicalAddress: "Synthetic public storefront",
    apiKey: "synthetic-store-value", webhookUrl: "https://example.invalid/private-settings",
    contactPhone: "0000000000", suspensionReason: "Synthetic internal record",
  }).$returningId();
  const publicPartner = {
    id: externalStoreId, type: "external", status: "active", name: "Synthetic partner storefront",
    zone: checkoutZone, category: "Other", trustScore: 15, totalOrders: 0, totalReviews: 0,
    description: "Synthetic public details", logoUrl: "https://example.invalid/logo.png",
    coverImageUrl: "https://example.invalid/cover.png", externalUrl: "https://example.invalid/shop",
    workingHours: { monday: "09:00–17:00" }, physicalAddress: "Synthetic public storefront",
  };
  const storefront = (zone: string) => client().store.getById.query({ zone, id: externalStoreId });
  const storefronts = (zone: string) => client().store.listActive.query({ zone, limit: 1 });
  await expect(storefront(checkoutZone)).resolves.toEqual(publicPartner);
  await expect(storefronts(checkoutZone)).resolves.toEqual({ stores: [publicPartner], total: 2 });
  const internalStorefront = () => client().store.getById.query({ zone: checkoutZone, id: checkoutStoreId });
  const internalStoreProfile = await internalStorefront();
  expect(internalStoreProfile).toMatchObject({ id: checkoutStoreId, type: "internal", status: "active" });
  const storefrontOwner = eq(users.id, checkoutMerchant.id);
  try {
    for (const change of [
      { isActive: false, dropiRole: "merchant", channel: "C1" },
      { isActive: true, dropiRole: "customer", channel: "C1" },
      { isActive: true, dropiRole: "merchant", channel: "C2" },
    ] as const) {
      await store.update(users).set(change).where(storefrontOwner);
      await Promise.all([
        expect(internalStorefront()).resolves.toBeNull(),
        expect(storefront(checkoutZone)).resolves.toEqual(publicPartner),
        expect(storefronts(checkoutZone)).resolves.toEqual({ stores: [publicPartner], total: 1 }),
      ]);
    }
    await expect(store.select({ status: stores.status }).from(stores).where(eq(stores.id, checkoutStoreId)))
      .resolves.toEqual([{ status: "active" }]);
  } finally {
    await store.update(users).set({ isActive: true, dropiRole: "merchant", channel: "C1" }).where(storefrontOwner);
  }
  await expect(internalStorefront()).resolves.toEqual(internalStoreProfile);
  await expect(storefronts(checkoutZone)).resolves.toEqual({ stores: [publicPartner], total: 2 });
  const differentZone = "Synthetic unrelated storefront zone";
  await expect(storefront(differentZone)).resolves.toBeNull();
  await expect(storefronts(differentZone)).resolves.toEqual({ stores: [], total: 0 });
  await store.update(stores).set({ status: "suspended" }).where(eq(stores.id, externalStoreId));
  await expect(storefront(checkoutZone)).resolves.toBeNull();
  await expect(storefronts(checkoutZone)).resolves.toMatchObject({ stores: [{ id: checkoutStoreId }], total: 1 });
  await store.delete(stores).where(eq(stores.id, externalStoreId));

  const [{ id: checkoutProductId }] = await store.insert(products).values({
    storeId: checkoutStoreId, name: "Synthetic final item", price: "17.50", weight: "300.00",
    category: "Other", zone: checkoutZone, status: "approved", isActive: true, stock: 2, orderCount: 4,
  }).$returningId();
  const [{ id: tiedProductId }] = await store.insert(products).values({
    storeId: checkoutStoreId, name: "Synthetic tied item", price: "15.00", weight: "300.00",
    category: "Other", zone: checkoutZone, status: "approved", isActive: true, stock: 1, orderCount: 4,
    dimensions: { l: 30, w: 30, h: 30 },
    deliveryModes: ["drone", "terrestrial"],
  }).$returningId();
  const browse = (offset: number, storeId?: number) => client().product.listActive.query({
    zone: checkoutZone, category: "Other", storeId, limit: 1, offset,
  });
  await expect(browse(0)).resolves.toMatchObject({ products: [{ id: tiedProductId }], total: 2 });
  await expect(browse(1, checkoutStoreId)).resolves.toMatchObject({ products: [{ id: checkoutProductId }], total: 2 });

  const tiedListing = eq(products.id, tiedProductId);
  const unreadableCatalogueName = "\u00a0\u200b\u2060\ufe0f";
  await store.update(products).set({ name: unreadableCatalogueName }).where(tiedListing);
  try {
    await expect(browse(0, checkoutStoreId)).resolves.toMatchObject({ products: [{ id: checkoutProductId }], total: 1 });
    await expect(browse(1)).resolves.toEqual({ products: [], total: 1 });
    await expect(client().product.getById.query({ zone: checkoutZone, id: tiedProductId })).resolves.toBeNull();
    await expect(store.select({ name: products.name, status: products.status }).from(products).where(tiedListing))
      .resolves.toEqual([{ name: unreadableCatalogueName, status: "approved" }]);
  } finally {
    await store.update(products).set({ name: "Synthetic tied item" }).where(tiedListing);
  }

  const prepareSelect = MySqlSelectBase.prototype.prepare;
  const detailBadge = and(eq(deliveryBadges.productId, tiedProductId), eq(deliveryBadges.mode, "drone"));
  await store.insert(deliveryBadges).values({ productId: tiedProductId, mode: "drone", isEligible: true });
  const readConcurrentDetail = () => client().product.getById.query({ id: tiedProductId, zone: checkoutZone });
  let editedDetail = false;
  const editBeforeBadgeRead = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
    if (this.toSQL().sql.includes(" from `deliveryBadges` where")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await store.transaction(async (edit) => {
          await edit.update(products).set({ weight: "6000.00", deliveryModes: ["terrestrial"] })
            .where(eq(products.id, tiedProductId));
        });
        editedDetail = true;
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    await expect(readConcurrentDetail()).resolves.toMatchObject({
      weight: "300.00", deliveryBadges: [{ mode: "drone", isEligible: true }],
    });
    expect(editedDetail).toBe(true);
  } finally {
    editBeforeBadgeRead.mockRestore();
  }
  await expect(readConcurrentDetail()).resolves.toMatchObject({
    weight: "6000.00", deliveryModes: ["terrestrial"], deliveryBadges: [{ mode: "drone", isEligible: false }],
  });
  const [persistedBadge] = await store.select().from(deliveryBadges).where(detailBadge);
  expect(persistedBadge.isEligible).toBe(true);
  await store.update(products).set({ weight: "300.00", deliveryModes: ["drone", "terrestrial"] })
    .where(eq(products.id, tiedProductId));
  await store.update(deliveryBadges).set({ isEligible: false }).where(detailBadge);
  await expect(readConcurrentDetail()).resolves.toMatchObject({
    deliveryModes: ["drone", "terrestrial"], deliveryBadges: [{ mode: "drone", isEligible: false }],
  });
  await store.update(products).set({ deliveryModes: null }).where(eq(products.id, tiedProductId));
  await store.update(deliveryBadges).set({ isEligible: true }).where(detailBadge);
  await expect(readConcurrentDetail()).resolves.toMatchObject({
    deliveryModes: null, deliveryBadges: [{ mode: "drone", isEligible: false }],
  });
  await store.delete(deliveryBadges).where(detailBadge);

  const savedModes = ["drone", "terrestrial"];
  const earlierCalculation = new Date("2026-01-01T10:00:00Z");
  const latestCalculation = new Date("2026-01-01T11:00:00Z");
  await store.update(products).set({ deliveryModes: savedModes }).where(eq(products.id, tiedProductId));
  const [{ id: latestBadgeId }] = await store.insert(deliveryBadges).values({
    productId: tiedProductId, mode: "drone", isEligible: false, calculatedAt: latestCalculation,
  }).$returningId();
  await store.insert(deliveryBadges).values([
    { productId: tiedProductId, mode: "drone", isEligible: true, calculatedAt: earlierCalculation },
    { productId: tiedProductId, mode: "terrestrial", isEligible: true, calculatedAt: earlierCalculation },
  ]);
  const latestBadges = (await readConcurrentDetail())?.deliveryBadges;
  expect(latestBadges).toHaveLength(2);
  expect(latestBadges).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: latestBadgeId, mode: "drone", isEligible: false }),
    expect.objectContaining({ mode: "terrestrial", isEligible: true }),
  ]));
  const [{ id: tiedBadgeId }] = await store.insert(deliveryBadges).values({
    productId: tiedProductId, mode: "drone", isEligible: true, calculatedAt: latestCalculation,
  }).$returningId();
  const tiedBadges = (await readConcurrentDetail())?.deliveryBadges;
  expect(tiedBadges).toHaveLength(2);
  expect(tiedBadges).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: tiedBadgeId, mode: "drone", isEligible: true }),
    expect.objectContaining({ mode: "terrestrial", isEligible: true }),
  ]));
  expect(await store.select().from(deliveryBadges).where(detailBadge)).toHaveLength(3);

  const boundaryParcel = { weight: "2000.00", dimensions: { l: 30, w: 30, h: 30 } };
  const eligibleParcelModes = ["drone", "terrestrial", "multimodal"];
  const badgeRows = eq(deliveryBadges.productId, tiedProductId);
  const parcelProduct = eq(products.id, tiedProductId);
  await store.update(products).set({ ...boundaryParcel, deliveryModes: eligibleParcelModes }).where(parcelProduct);
  await store.insert(deliveryBadges).values({ productId: tiedProductId, mode: "multimodal", isEligible: true });
  const savedBadgeRows = await store.select().from(deliveryBadges).where(badgeRows).orderBy(deliveryBadges.id);
  const publicEligibleModes = async () => (await readConcurrentDetail())?.deliveryBadges
    .filter((badge) => badge.isEligible).map((badge) => badge.mode).sort();

  const browseParcel = (deliveryMode?: "drone" | "terrestrial" | "multimodal") => client().product.listActive.query({
    zone: checkoutZone, storeId: checkoutStoreId, search: "Synthetic tied item", deliveryMode, limit: 1,
  });
  const expectedParcelPage = (deliveryModes: string[]) => ({
    products: [expect.objectContaining({ id: tiedProductId, deliveryModes })], total: 1,
  });
  const emptyParcelPage = { products: [], total: 0 };

  await Promise.all([
    expect(publicEligibleModes()).resolves.toEqual([...eligibleParcelModes].sort()),
    expect(browseParcel("drone")).resolves.toEqual(expectedParcelPage(eligibleParcelModes)),
    expect(browseParcel("multimodal")).resolves.toEqual(expectedParcelPage(eligibleParcelModes)),
  ]);
  try {
    for (const invalidParcel of [
      { ...boundaryParcel, weight: "2000.01" },
      { ...boundaryParcel, dimensions: { ...boundaryParcel.dimensions, h: 30.01 } },
      { ...boundaryParcel, dimensions: { ...boundaryParcel.dimensions, l: 0 } },
      { ...boundaryParcel, dimensions: { ...boundaryParcel.dimensions, w: "30" } },
      { ...boundaryParcel, dimensions: null },
    ]) {
      await store.update(products).set(invalidParcel).where(parcelProduct);
      await Promise.all([
        expect(publicEligibleModes()).resolves.toEqual(["terrestrial"]),
        expect(browseParcel()).resolves.toEqual(expectedParcelPage(["terrestrial"])),
        expect(browseParcel("terrestrial")).resolves.toEqual(expectedParcelPage(["terrestrial"])),
        expect(browseParcel("drone")).resolves.toEqual(emptyParcelPage),
        expect(browseParcel("multimodal")).resolves.toEqual(emptyParcelPage),
      ]);
    }
    await store.update(products).set({ ...boundaryParcel, deliveryModes: [["drone"], "terrestrial"] }).where(parcelProduct);
    await Promise.all([
      expect(browseParcel()).resolves.toEqual(expectedParcelPage(["terrestrial"])),
      expect(browseParcel("drone")).resolves.toEqual(emptyParcelPage),
    ]);
    await expect(store.select().from(deliveryBadges).where(badgeRows).orderBy(deliveryBadges.id))
      .resolves.toEqual(savedBadgeRows);
  } finally {
    await store.update(products).set({ ...boundaryParcel, deliveryModes: eligibleParcelModes }).where(parcelProduct);
  }
  await Promise.all([
    expect(publicEligibleModes()).resolves.toEqual([...eligibleParcelModes].sort()),
    expect(browseParcel("drone")).resolves.toEqual(expectedParcelPage(eligibleParcelModes)),
  ]);
  await store.delete(deliveryBadges).where(badgeRows);
  await store.update(products).set({ weight: "300.00", dimensions: null, deliveryModes: null }).where(parcelProduct);

  let changedStock = false;
  const sellOutBeforeCount = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareSelect> = Reflect.apply(prepareSelect, this, []);
    if (/^select count\(\*\) from `products` inner join `stores`/.test(this.toSQL().sql)) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await store.update(products).set({ stock: 0 }).where(eq(products.id, tiedProductId));
        changedStock = true;
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    await expect(browse(0, checkoutStoreId)).resolves.toMatchObject({ products: [{ id: tiedProductId }], total: 2 });
    expect(changedStock).toBe(true);
  } finally {
    sellOutBeforeCount.mockRestore();
  }
  await expect(browse(0)).resolves.toMatchObject({ products: [{ id: checkoutProductId }], total: 1 });
  await expect(browse(1)).resolves.toEqual({ products: [], total: 1 });

  const readableDestination = "Strada Școlii\u200b, nr. 5";
  const checkout = () => direct.operations.placeOrder.mutate({
    storeId: checkoutStoreId, zone: checkoutZone, deliveryAddress: readableDestination,
    items: [{ productId: checkoutProductId, quantity: 1 }, { productId: checkoutProductId, quantity: 1 }],
  });
  const readCheckoutStock = () => store.select({ stock: products.stock, orderCount: products.orderCount })
    .from(products).where(eq(products.id, checkoutProductId));
  const readCheckoutNotices = () => store.select().from(inAppNotifications).where(and(
    eq(inAppNotifications.userId, checkoutMerchant.id), eq(inAppNotifications.title, "New Marketplace order"),
  ));
  const readCheckoutAudits = () => store.select({ id: auditLogs.id }).from(auditLogs).where(and(
    eq(auditLogs.userId, customer.id), eq(auditLogs.action, "order.created"),
  )).orderBy(auditLogs.id);
  await store.update(products).set({ currency: "EUR", stock: 1 }).where(eq(products.id, tiedProductId));
  const readMixedCurrencyStock = () => store.select({ stock: products.stock, orderCount: products.orderCount })
    .from(products).where(inArray(products.id, [checkoutProductId, tiedProductId])).orderBy(products.id);
  const mixedCurrencyCart = {
    storeId: checkoutStoreId,
    zone: checkoutZone,
    deliveryAddress: "Synthetic checkout destination",
    items: [{ productId: checkoutProductId, quantity: 1 }, { productId: tiedProductId, quantity: 1 }],
  };
  const currencyError = {
    data: { code: "BAD_REQUEST" },
    message: "Current Marketplace prices use EUR (Synthetic tied item), RON (Synthetic final item). Keep items in one currency and order the others separately.",
  };
  await expect(direct.operations.placeOrder.mutate(mixedCurrencyCart)).rejects.toMatchObject(currencyError);
  await expect(direct.operations.placeOrder.mutate({
    ...mixedCurrencyCart,
    items: [
      { productId: checkoutProductId, quantity: 1, acceptedPrice: { minor: 1750, currency: "RON" } },
      { productId: tiedProductId, quantity: 1, acceptedPrice: { minor: 1500, currency: "RON" } },
    ],
  })).rejects.toMatchObject(currencyError);
  await expect(readMixedCurrencyStock()).resolves.toEqual([{ stock: 2, orderCount: 4 }, { stock: 1, orderCount: 4 }]);
  await expect(customerOrders(true)).resolves.toEqual([]);
  await expect(readCheckoutNotices()).resolves.toEqual([]);
  await expect(readCheckoutAudits()).resolves.toEqual([]);
  await store.delete(products).where(eq(products.id, tiedProductId));

  const invisibleAddressAttempt = { id: randomUUID(), viewerId: customer.id };
  const invisibleAddressCart = {
    ...mixedCurrencyCart, deliveryAddress: "\u200b\u2060\u200d",
    items: [{ productId: checkoutProductId, quantity: 1, acceptedPrice: { minor: 1750, currency: "RON" } }],
  };
  const addressCorrection = {
    data: { code: "BAD_REQUEST" }, message: "Enter the delivery address before placing the order.",
  };
  await expect(direct.operations.placeOrder.mutate(invisibleAddressCart)).rejects.toMatchObject(addressCorrection);
  await expect(direct.operations.placeOrderWithRecovery.mutate({
    ...invisibleAddressCart, checkoutAttempt: invisibleAddressAttempt,
  })).rejects.toMatchObject(addressCorrection);
  await expect(direct.operations.myMarketplaceCheckoutReceipt.query(invisibleAddressAttempt)).resolves.toBeNull();
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 2, orderCount: 4 }]);
  await expect(customerOrders(true)).resolves.toEqual([]);
  await expect(readCheckoutNotices()).resolves.toEqual([]);
  await expect(readCheckoutAudits()).resolves.toEqual([]);

  const merchantAccount = eq(users.id, checkoutMerchant.id);
  const merchantAvailabilityError = {
    data: { code: "BAD_REQUEST" },
    message: "This store is no longer available for DROPi orders. Choose another store in Marketplace.",
  };
  const unavailableMerchantAttempt = { id: randomUUID(), viewerId: customer.id };
  const newCheckoutForMerchant = {
    storeId: checkoutStoreId, zone: checkoutZone, deliveryAddress: readableDestination,
    items: [{ productId: checkoutProductId, quantity: 1 }],
    checkoutAttempt: unavailableMerchantAttempt,
  };
  try {
    for (const change of [
      { isActive: false }, { isActive: true, dropiRole: "customer" }, { dropiRole: "merchant", channel: "C2" },
    ] as const) {
      await store.update(users).set(change).where(merchantAccount);
      await expect(checkout()).rejects.toMatchObject(merchantAvailabilityError);
      await expect(direct.operations.placeOrderWithRecovery.mutate(newCheckoutForMerchant))
        .rejects.toMatchObject(merchantAvailabilityError);
    }
    await Promise.all([
      expect(direct.operations.myMarketplaceCheckoutReceipt.query(unavailableMerchantAttempt)).resolves.toBeNull(),
      expect(readCheckoutStock()).resolves.toEqual([{ stock: 2, orderCount: 4 }]),
      expect(customerOrders(true)).resolves.toEqual([]),
      expect(readCheckoutNotices()).resolves.toEqual([]),
      expect(readCheckoutAudits()).resolves.toEqual([]),
    ]);
  } finally {
    await store.update(users).set({ isActive: true, dropiRole: "merchant", channel: "C1" }).where(merchantAccount);
  }

  const blankCheckoutZones = ["", " \t\u00a0 "];
  const checkoutStoreAvailabilityCases = [
    {
      storeData: { status: "suspended" as const, type: "internal" as const, zone: checkoutZone },
      message: "This store is no longer available for DROPi orders. Choose another store in Marketplace.",
    },
    {
      storeData: { status: "active" as const, type: "external" as const, zone: checkoutZone },
      message: "This store is no longer available for DROPi orders. Choose another store in Marketplace.",
    },
    {
      storeData: { status: "active" as const, type: "internal" as const, zone: differentZone },
      message: "This store is unavailable in your cart's zone. Browse Marketplace and add products for your zone again.",
    },
    ...blankCheckoutZones.map(zone => ({
      storeData: { status: "active" as const, type: "internal" as const, zone },
      message: "This store is unavailable in your cart's zone. Browse Marketplace and add products for your zone again.",
    })),
  ];
  for (const { storeData, message } of checkoutStoreAvailabilityCases) {
    await store.update(stores).set(storeData).where(eq(stores.id, checkoutStoreId));
    await expect(checkout()).rejects.toMatchObject({ data: { code: "BAD_REQUEST" }, message });
    await expect(readCheckoutStock()).resolves.toEqual([{ stock: 2, orderCount: 4 }]);
    await expect(customerOrders(true)).resolves.toEqual([]);
    await expect(readCheckoutNotices()).resolves.toEqual([]);
    await expect(readCheckoutAudits()).resolves.toEqual([]);
  }
  await store.update(stores).set({ zone: checkoutZone }).where(eq(stores.id, checkoutStoreId));

  const checkoutAvailabilityCases = [
    {
      listing: { status: "draft" as const, isActive: false, stock: 2 },
      message: "An item in your cart is no longer available. Remove unavailable items to continue.",
    },
    {
      listing: { status: "approved" as const, isActive: true, stock: 0 },
      message: "An item in your cart is no longer available. Remove unavailable items to continue.",
    },
    {
      listing: { status: "approved" as const, isActive: true, stock: 1 },
      message: "Reduce the quantity of Synthetic final item to 1 or remove it from your cart.",
    },
    ...blankCheckoutZones.map(zone => ({
      listing: { status: "approved" as const, isActive: true, stock: 2, zone },
      message: "An item in your cart is no longer available. Remove unavailable items to continue.",
    })),
    {
      listing: { status: "approved" as const, isActive: true, stock: 2, zone: checkoutZone, name: "\u200b\u2060" },
      message: "An item in your cart is no longer available. Remove unavailable items to continue.",
    },
  ];
  for (const { listing, message } of checkoutAvailabilityCases) {
    await store.update(products).set(listing).where(eq(products.id, checkoutProductId));
    await expect(checkout()).rejects.toMatchObject({ data: { code: "BAD_REQUEST" }, message });
    await expect(readCheckoutStock()).resolves.toEqual([{ stock: listing.stock, orderCount: 4 }]);
    await expect(customerOrders(true)).resolves.toEqual([]);
    await expect(readCheckoutNotices()).resolves.toEqual([]);
    await expect(readCheckoutAudits()).resolves.toEqual([]);
  }
  await store.update(products).set({ stock: 2, zone: checkoutZone, name: "Synthetic final item" })
    .where(eq(products.id, checkoutProductId));

  for (const invalidPrice of [{ price: "0.00", currency: "RON" }, { price: "17.50", currency: "BTC" }]) {
    await store.update(products).set(invalidPrice).where(eq(products.id, checkoutProductId));
    await expect(browse(0, checkoutStoreId)).resolves.toEqual({ products: [], total: 0 });
    await expect(client().product.getById.query({ id: checkoutProductId, zone: checkoutZone })).resolves.toBeNull();
    await expect(checkout()).rejects.toMatchObject({
      data: { code: "BAD_REQUEST" },
      message: "An item in your cart has an invalid price or currency. Remove it to continue.",
    });
    await expect(readCheckoutStock()).resolves.toEqual([{ stock: 2, orderCount: 4 }]);
    await expect(customerOrders(true)).resolves.toEqual([]);
    await expect(readCheckoutNotices()).resolves.toEqual([]);
  }
  await store.update(products).set({ price: "17.50", currency: "RON" }).where(eq(products.id, checkoutProductId));
  for (const weight of ["0.00", "-1.00", "499997.50"]) {
    await store.update(products).set({ weight }).where(eq(products.id, checkoutProductId));
    await expect(checkout()).rejects.toMatchObject({
      data: { code: "BAD_REQUEST" },
      message: Number(weight) <= 0
        ? "An item in your cart has no valid shipping weight. Remove it to continue."
        : "Your cart is too heavy for one order. Reduce the quantities or remove an item.",
    });
    await expect(readCheckoutStock()).resolves.toEqual([{ stock: 2, orderCount: 4 }]);
    await expect(customerOrders(true)).resolves.toEqual([]);
    await expect(readCheckoutNotices()).resolves.toEqual([]);
    await expect(readCheckoutAudits()).resolves.toEqual([]);
  }
  await store.update(products).set({ weight: "300.00" }).where(eq(products.id, checkoutProductId));
  await store.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT marketplace_checkout_qa_audit_failure
      CHECK (action <> 'order.created' OR userId <> ${sql.raw(String(customer.id))})
  `);
  try {
    await expect(checkout()).rejects.toMatchObject({
      data: { code: "INTERNAL_SERVER_ERROR" },
      message: "The order could not be recorded. Try again.",
    });
    await expect(readCheckoutStock()).resolves.toEqual([{ stock: 2, orderCount: 4 }]);
    await expect(customerOrders(true)).resolves.toEqual([]);
    await expect(readCheckoutNotices()).resolves.toEqual([]);
  } finally {
    await store.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT marketplace_checkout_qa_audit_failure`);
  }
  const placed = await checkout();
  expect(placed.status).toBe("initiated");
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 0, orderCount: 5 }]);
  const [storedCheckout] = await store.select({
    items: orders.items, totalAmount: orders.totalAmount, pickupAddress: orders.pickupAddress, packageWeight: orders.packageWeight,
  })
    .from(orders).where(eq(orders.id, placed.orderId));
  expect(storedCheckout).toMatchObject({
    items: [expect.objectContaining({ productId: checkoutProductId, quantity: 2 })],
    totalAmount: "35.00",
    pickupAddress: null,
    packageWeight: "0.60",
  });
  await expect(direct.operations.myOrderById.query({ viewerId: customer.id, id: placed.orderId }))
    .resolves.toMatchObject({ pickupAddress: "", deliveryAddress: readableDestination });
  await expect(customerOrders(true)).resolves.toEqual([placed.orderId]);
  await expect(direct.operations.myOrderTimeline.query({ viewerId: customer.id, orderId: placed.orderId }))
    .resolves.toEqual({ events: [expect.objectContaining({
      action: "order.created",
      actorRole: "customer",
      details: { orderUid: placed.orderUid, storeId: checkoutStoreId, status: "initiated", itemCount: 1 },
    })] });
  await expect(readCheckoutNotices()).resolves.toEqual([expect.objectContaining({
    body: `${placed.orderUid} is waiting for validation.`,
  })]);
  const cancellation = {
    orderId: placed.orderId, newStatus: "cancelled" as const, reason: "Synthetic customer cancellation",
  };
  const cancellationAccount = eq(users.id, customer.id);
  const admittedCustomer = appRouter.createCaller({
    user: await getUserById(customer.id), session: null, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const cancelAsAdmittedCustomer = () => admittedCustomer.transitionOrder(cancellation);

  try {
    await store.update(users).set({ isActive: false }).where(cancellationAccount);
    await expect(cancelAsAdmittedCustomer()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await store.update(users).set({ isActive: true, dropiRole: "merchant" }).where(cancellationAccount);
    await expect(cancelAsAdmittedCustomer()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await store.update(users).set({ dropiRole: "customer", channel: "C2" }).where(cancellationAccount);
    await expect(cancelAsAdmittedCustomer()).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await store.update(users).set({ isActive: true, dropiRole: "customer", channel: "C1" }).where(cancellationAccount);
  }
  await expect(store.select({ status: orders.status, reason: orders.cancellationReason })
    .from(orders).where(eq(orders.id, placed.orderId))).resolves.toEqual([{ status: "initiated", reason: null }]);
  await expect(direct.operations.myOrderTimeline.query({ viewerId: customer.id, orderId: placed.orderId }))
    .resolves.toMatchObject({ events: [{ action: "order.created" }] });

  const cancellations = await Promise.all([
    direct.operations.transitionOrder.mutate(cancellation),
    direct.operations.transitionOrder.mutate(cancellation),
  ]);
  expect(cancellations.map(({ status }) => status)).toEqual(["cancelled", "cancelled"]);
  expect(cancellations.map(({ previousStatus }) => previousStatus).sort()).toEqual(["cancelled", "initiated"]);
  await expect(direct.operations.transitionOrder.mutate({ ...cancellation, reason: "Synthetic retry reason" }))
    .resolves.toMatchObject({ previousStatus: "cancelled", status: "cancelled", readyPilotNotifications: 0 });
  try {
    await store.update(users).set({ channel: "C2" }).where(cancellationAccount);
    await expect(cancelAsAdmittedCustomer()).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await store.update(users).set({ channel: "C1" }).where(cancellationAccount);
  }
  await expect(admin.operations.transitionOrder.mutate(cancellation))
    .rejects.toThrow("Transition cancelled → cancelled is not allowed.");
  const [cancelledOrder] = await store.select({
    status: orders.status, reason: orders.cancellationReason,
  }).from(orders).where(eq(orders.id, placed.orderId));
  expect(cancelledOrder).toEqual({ status: "cancelled", reason: cancellation.reason });
  const cancelledHistory = await direct.operations.myOrderTimeline.query({ viewerId: customer.id, orderId: placed.orderId });
  expect(cancelledHistory.events.filter(({ action }) => action === "order.status_transition"))
    .toEqual([expect.objectContaining({
      actorRole: "customer",
      details: expect.objectContaining({ previousStatus: "initiated", newStatus: "cancelled", reason: cancellation.reason }),
    })]);
  await expect(store.select({ id: inAppNotifications.id }).from(inAppNotifications).where(and(
    eq(inAppNotifications.userId, checkoutMerchant.id),
    eq(inAppNotifications.body, `${placed.orderUid}: initiated → cancelled.`),
  ))).resolves.toHaveLength(1);
  await store.delete(orders).where(eq(orders.id, placed.orderId));

  const [{ id: otherProductId }] = await store.insert(products).values({
    storeId: checkoutStoreId, name: "Synthetic second item", price: "10.00", weight: "300.00",
    category: "Other", zone: checkoutZone, status: "approved", isActive: true, stock: 2, orderCount: 0,
  }).$returningId();
  await store.update(products).set({ stock: 2 }).where(eq(products.id, checkoutProductId));
  const placeCart = (productIds: number[]) => direct.operations.placeOrder.mutate({
    storeId: checkoutStoreId, zone: checkoutZone, deliveryAddress: "Synthetic checkout destination",
    items: productIds.map((productId) => ({ productId, quantity: 1 })),
  });
  await store.update(stores).set({ physicalAddress: "   " }).where(eq(stores.id, checkoutStoreId));
  const overlappingCarts = await Promise.all([
    placeCart([checkoutProductId, otherProductId]),
    placeCart([otherProductId, checkoutProductId]),
  ]);
  expect(new Set(overlappingCarts.map(({ orderId }) => orderId)).size).toBe(2);
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 0, orderCount: 7 }]);
  await expect(store.select({ stock: products.stock, orderCount: products.orderCount })
    .from(products).where(eq(products.id, otherProductId))).resolves.toEqual([{ stock: 0, orderCount: 2 }]);
  const overlappingOrderIds = overlappingCarts.map(({ orderId }) => orderId);
  await expect(store.select({ pickupAddress: orders.pickupAddress })
    .from(orders).where(inArray(orders.id, overlappingOrderIds)))
    .resolves.toEqual([{ pickupAddress: null }, { pickupAddress: null }]);
  await store.delete(orders).where(inArray(orders.id, overlappingOrderIds));

  await store.update(stores).set({ physicalAddress: "  Synthetic pickup lane 7  " }).where(eq(stores.id, checkoutStoreId));
  await store.update(products).set({ stock: 1 }).where(eq(products.id, checkoutProductId));
  let pendingCheckout: Promise<(typeof overlappingCarts)[number] | Error> | undefined;
  await store.transaction(async (catalogueEdit) => {
    await catalogueEdit.update(products).set({ price: "21.25", stock: 2 }).where(eq(products.id, checkoutProductId));
    pendingCheckout = placeCart([checkoutProductId]).catch((error: Error) => error);
    // Wait until checkout reaches the product row before releasing the edit.
    // Both connections belong to the same disposable MySQL user.
    await vi.waitFor(async () => {
      const [waiting] = await catalogueEdit.execute(sql`
        SELECT ID FROM INFORMATION_SCHEMA.PROCESSLIST
        WHERE ID <> CONNECTION_ID()
          AND DB = DATABASE()
          AND LOWER(INFO) LIKE '%products%'
          AND (LOWER(INFO) LIKE '%for update' OR LOWER(INFO) LIKE 'update%')
      `);
      expect(waiting).not.toEqual([]);
    }, { timeout: 3000, interval: 25 });
  });
  const updatedPriceOrder = await pendingCheckout;
  if (!updatedPriceOrder || updatedPriceOrder instanceof Error) {
    throw new Error("Checkout did not complete after the catalogue edit", { cause: updatedPriceOrder });
  }
  const [updatedPriceSnapshot] = await store.select({ items: orders.items, totalAmount: orders.totalAmount })
    .from(orders).where(eq(orders.id, updatedPriceOrder.orderId));
  expect(updatedPriceSnapshot).toMatchObject({
    items: [expect.objectContaining({ productId: checkoutProductId, unitPrice: 21.25 })],
    totalAmount: "21.25",
  });
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 1, orderCount: 8 }]);
  await store.delete(orders).where(eq(orders.id, updatedPriceOrder.orderId));

  const placeReviewedCart = (minor: number, currency: string) => direct.operations.placeOrder.mutate({
    storeId: checkoutStoreId, zone: checkoutZone, deliveryAddress: "Synthetic checkout destination",
    items: [{ productId: checkoutProductId, quantity: 1, acceptedPrice: { minor, currency } }],
  });
  const noticesBeforeReview = await readCheckoutNotices();
  await expect(placeReviewedCart(1750, "RON")).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(placeReviewedCart(2125, "PHP")).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 1, orderCount: 8 }]);
  await expect(customerOrders(true)).resolves.toEqual([]);
  await expect(readCheckoutNotices()).resolves.toEqual(noticesBeforeReview);
  await store.update(products).set({ currency: "EUR", stock: 1 }).where(eq(products.id, otherProductId));
  await expect(placeCart([checkoutProductId, otherProductId])).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 1, orderCount: 8 }]);
  await expect(store.select({ stock: products.stock, orderCount: products.orderCount })
    .from(products).where(eq(products.id, otherProductId))).resolves.toEqual([{ stock: 1, orderCount: 2 }]);
  await expect(customerOrders(true)).resolves.toEqual([]);
  await expect(readCheckoutNotices()).resolves.toEqual(noticesBeforeReview);
  await store.update(products).set({ currency: "rOn" }).where(eq(products.id, checkoutProductId));
  const [quotedProduct, quotedCatalogue] = await Promise.all([
    client().product.getById.query({ zone: checkoutZone, id: checkoutProductId }),
    client().product.listActive.query({ zone: checkoutZone, storeId: checkoutStoreId }),
  ]);
  expect(quotedProduct).toMatchObject({ price: "21.25", currency: "RON" });
  expect(quotedCatalogue.products).toContainEqual(expect.objectContaining({
    id: checkoutProductId, price: "21.25", currency: "RON",
  }));
  if (!quotedProduct) throw new Error("Checkout requires a public quote");
  const reviewedOrder = await placeReviewedCart(Math.round(Number(quotedProduct.price) * 100), quotedProduct.currency);
  await expect(customerOrders(true)).resolves.toEqual([reviewedOrder.orderId]);
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 0, orderCount: 9 }]);
  const [currencySnapshot] = await store.select({ items: orders.items }).from(orders).where(eq(orders.id, reviewedOrder.orderId));
  expect(currencySnapshot.items).toEqual([expect.objectContaining({ unitPrice: 21.25, currency: "RON" })]);
  await expect(store.select({ currency: products.currency }).from(products).where(eq(products.id, checkoutProductId)))
    .resolves.toEqual([{ currency: "rOn" }]);
  await store.update(products).set({ currency: "EUR" }).where(eq(products.id, checkoutProductId));
  await expect(merchantCheckoutClient.store.update.mutate({ physicalAddress: null })).resolves.toEqual({ success: true });
  await expect(merchantCheckoutClient.store.getMyStore.query()).resolves.toMatchObject({ id: checkoutStoreId, physicalAddress: null });
  await expect(direct.operations.myOrderById.query({ viewerId: customer.id, id: reviewedOrder.orderId }))
    .resolves.toMatchObject({ totalAmount: 21.25, totalCurrency: "RON", pickupAddress: "Synthetic pickup lane 7" });
  await expect(direct.operations.myOrders.query({ viewerId: customer.id, includeCompleted: true }))
    .resolves.toMatchObject({ orders: [expect.objectContaining({
      id: reviewedOrder.orderId, totalAmount: 21.25, totalCurrency: "RON",
    })] });
  await store.delete(orders).where(eq(orders.id, reviewedOrder.orderId));

  await store.update(products).set({ price: "99999999.98", stock: 1 }).where(eq(products.id, checkoutProductId));
  await store.update(products).set({ price: "0.02", stock: 1 }).where(eq(products.id, otherProductId));
  const noticesBeforeTotalCheck = await readCheckoutNotices();
  const auditsBeforeTotalCheck = await readCheckoutAudits();
  await expect(placeCart([checkoutProductId, otherProductId])).rejects.toMatchObject({
    data: { code: "BAD_REQUEST" },
    message: "Your cart total is too high for one order. Reduce the quantities or remove an item.",
  });
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 1, orderCount: 9 }]);
  await expect(store.select({ stock: products.stock, orderCount: products.orderCount })
    .from(products).where(eq(products.id, otherProductId))).resolves.toEqual([{ stock: 1, orderCount: 2 }]);
  await expect(customerOrders(true)).resolves.toEqual([]);
  await expect(readCheckoutNotices()).resolves.toEqual(noticesBeforeTotalCheck);
  await expect(readCheckoutAudits()).resolves.toEqual(auditsBeforeTotalCheck);

  await store.update(products).set({ weight: "499995.00" }).where(eq(products.id, checkoutProductId));
  await store.update(products).set({ price: "0.01", weight: "499995.00" }).where(eq(products.id, otherProductId));
  const maxTotalOrder = await placeCart([checkoutProductId, otherProductId]);
  await expect(store.select({ totalAmount: orders.totalAmount, packageWeight: orders.packageWeight })
    .from(orders).where(eq(orders.id, maxTotalOrder.orderId)))
    .resolves.toEqual([{ totalAmount: "99999999.99", packageWeight: "999.99" }]);
  await expect(direct.operations.myOrderById.query({ viewerId: customer.id, id: maxTotalOrder.orderId }))
    .resolves.toMatchObject({ totalAmount: 99999999.99, totalCurrency: "EUR", packageWeight: 999.99 });
  await store.delete(orders).where(eq(orders.id, maxTotalOrder.orderId));

  await store.update(products).set({ stock: 1, weight: "4.99" }).where(eq(products.id, otherProductId));
  const lightOrder = await placeCart([otherProductId]);
  await expect(store.select({ packageWeight: orders.packageWeight, items: orders.items })
    .from(orders).where(eq(orders.id, lightOrder.orderId)))
    .resolves.toEqual([{ packageWeight: null, items: [expect.objectContaining({ weight: 0.00499 })] }]);
  await store.delete(orders).where(eq(orders.id, lightOrder.orderId));

  // Treat one successful response as lost and recover it from the same
  // account and request. The other simultaneous request must also recover.
  await store.update(products).set({ price: "21.25", currency: "RON", stock: 2, weight: "300.00" })
    .where(eq(products.id, checkoutProductId));
  const stockBeforeRetry = await readCheckoutStock();
  const noticesBeforeRetry = await readCheckoutNotices();
  const auditsBeforeRetry = await readCheckoutAudits();
  const attempt = {
    storeId: checkoutStoreId, zone: checkoutZone, deliveryAddress: "Synthetic retry destination",
    checkoutAttempt: { id: randomUUID(), viewerId: customer.id },
    items: [{ productId: checkoutProductId, quantity: 1, acceptedPrice: { minor: 2125, currency: "RON" } }],
  };
  const attemptScope = attempt.checkoutAttempt;
  const readCheckoutReceipt = () => direct.operations.myMarketplaceCheckoutReceipt.query(attemptScope);
  await expect(client().operations.myMarketplaceCheckoutReceipt.query(attemptScope))
    .rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  await expect(direct.operations.myMarketplaceCheckoutReceipt.query({ ...attemptScope, viewerId: login.user.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(admin.operations.myMarketplaceCheckoutReceipt.query({ ...attemptScope, viewerId: login.user.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(readCheckoutReceipt()).resolves.toBeNull();
  await expect(direct.operations.placeOrderWithRecovery.mutate({
    ...attempt, checkoutAttempt: { ...attempt.checkoutAttempt, viewerId: login.user.id },
  })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  const attempts = await Promise.all([
    direct.operations.placeOrderWithRecovery.mutate(attempt),
    direct.operations.placeOrderWithRecovery.mutate(attempt),
  ]);
  const [savedOrderId] = await customerOrders(true);
  expect(await customerOrders(true)).toEqual([savedOrderId]);
  expect(attempts.map(({ orderId }) => orderId)).toEqual([savedOrderId, savedOrderId]);
  expect(attempts.filter(({ recovery }) => recovery?.cartMatches === true)).toHaveLength(1);
  expect(attempts.filter(({ recovery }) => !recovery)).toHaveLength(1);
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 1, orderCount: stockBeforeRetry[0].orderCount + 1 }]);
  await expect(readCheckoutAudits()).resolves.toHaveLength(auditsBeforeRetry.length + 1);
  await expect(readCheckoutNotices()).resolves.toHaveLength(noticesBeforeRetry.length + 1);

  await store.update(products).set({ stock: 0, price: "40.00" }).where(eq(products.id, checkoutProductId));
  await expect(readCheckoutReceipt()).resolves.toEqual({ orderId: savedOrderId });

  const checkoutViewer = (await getUserById(customer.id))!;
  const checkoutSession = await sdk.getPersistedSessionForToken(directLogin.token);
  const admittedCheckout = appRouter.createCaller({
    user: checkoutViewer, session: checkoutSession, req: { headers: {} }, res: {},
  } as TrpcContext).operations;
  const checkoutAccount = eq(users.id, customer.id);
  try {
    await store.update(users).set({ isActive: false }).where(checkoutAccount);
    await expect(readCheckoutReceipt()).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(admittedCheckout.myMarketplaceCheckoutReceipt(attemptScope)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admittedCheckout.myMarketplaceCheckoutReceipt({ ...attemptScope, id: randomUUID() }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });

    await store.update(users).set({ isActive: true, dropiRole: "merchant" }).where(checkoutAccount);
    await expect(admittedCheckout.myMarketplaceCheckoutReceipt(attemptScope)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await store.update(users).set({ dropiRole: "customer", channel: "C2" }).where(checkoutAccount);
    await expect(admittedCheckout.myMarketplaceCheckoutReceipt(attemptScope)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { checkoutAttempt, ...legacyAttempt } = attempt;
    await expect(admittedCheckout.placeOrder(legacyAttempt)).rejects.toMatchObject({
      code: "FORBIDDEN", message: "Marketplace orders require a C1 customer account.",
    });
    await expect(admittedCheckout.placeOrderWithRecovery({ ...legacyAttempt, checkoutAttempt })).rejects.toMatchObject({
      code: "FORBIDDEN", message: "Marketplace orders require a C1 customer account.",
    });
  } finally {
    await store.update(users).set({
      isActive: checkoutViewer.isActive, dropiRole: checkoutViewer.dropiRole, channel: checkoutViewer.channel,
    }).where(checkoutAccount);
  }
  await expect(admittedCheckout.myMarketplaceCheckoutReceipt(attemptScope)).resolves.toEqual({ orderId: savedOrderId });
  await expect(readCheckoutReceipt()).resolves.toEqual({ orderId: savedOrderId });
  await expect(direct.operations.myMarketplaceCheckoutReceipt.query({ ...attemptScope, id: randomUUID() }))
    .resolves.toBeNull();
  await expect(customerOrders(true)).resolves.toEqual([savedOrderId]);
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 0, orderCount: stockBeforeRetry[0].orderCount + 1 }]);
  await expect(readCheckoutAudits()).resolves.toHaveLength(auditsBeforeRetry.length + 1);
  await expect(readCheckoutNotices()).resolves.toHaveLength(noticesBeforeRetry.length + 1);
  await store.update(users).set({ isActive: false }).where(merchantAccount);
  try {
    await expect(direct.operations.placeOrderWithRecovery.mutate(attempt))
      .resolves.toMatchObject({ orderId: savedOrderId, recovery: { cartMatches: true } });
    await expect(readCheckoutReceipt()).resolves.toEqual({ orderId: savedOrderId });
  } finally {
    await store.update(users).set({ isActive: true }).where(merchantAccount);
  }
  const alternateZoneSpelling = "  isolated\tCHECKOUT  qa  ";
  await expect(direct.operations.placeOrderWithRecovery.mutate({ ...attempt, zone: alternateZoneSpelling }))
    .resolves.toMatchObject({ orderId: savedOrderId, recovery: { cartMatches: true } });
  await expect(direct.operations.placeOrderWithRecovery.mutate({ ...attempt, zone: "Isoláted checkout QA" }))
    .resolves.toMatchObject({ orderId: savedOrderId, recovery: { cartMatches: false } });
  await expect(direct.operations.placeOrderWithRecovery.mutate({
    ...attempt, zone: alternateZoneSpelling, deliveryAddress: "Another synthetic destination",
  })).resolves.toMatchObject({ orderId: savedOrderId, recovery: { cartMatches: false } });
  await expect(customerOrders(true)).resolves.toEqual([savedOrderId]);
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 0, orderCount: stockBeforeRetry[0].orderCount + 1 }]);
  await expect(readCheckoutAudits()).resolves.toHaveLength(auditsBeforeRetry.length + 1);
  await expect(readCheckoutNotices()).resolves.toHaveLength(noticesBeforeRetry.length + 1);
  const retryTimeline = await direct.operations.myOrderTimeline.query({ viewerId: customer.id, orderId: savedOrderId });
  expect(retryTimeline.events[0].details).not.toHaveProperty("checkoutFingerprint");
  await store.update(products).set({ price: "21.25", stock: 1 }).where(eq(products.id, checkoutProductId));
  const secondOrder = await direct.operations.placeOrderWithRecovery.mutate({
    ...attempt, checkoutAttempt: { ...attempt.checkoutAttempt, id: randomUUID() },
  });
  expect(secondOrder.orderId).not.toBe(savedOrderId);
  expect(secondOrder.recovery).toBeUndefined();
  await expect(readCheckoutStock()).resolves.toEqual([{ stock: 0, orderCount: stockBeforeRetry[0].orderCount + 2 }]);
  await expect(readCheckoutAudits()).resolves.toHaveLength(auditsBeforeRetry.length + 2);
  await expect(readCheckoutNotices()).resolves.toHaveLength(noticesBeforeRetry.length + 2);
  await store.delete(orders).where(inArray(orders.id, [savedOrderId, secondOrder.orderId]));

  const [tracked] = await store.insert(orders).values({
    orderUid: randomUUID(), customerId: customer.id, merchantId: login.user.id,
    status: "in_execution", pickupAddress: " Synthetic pickup ", deliveryAddress: "Synthetic destination", totalAmount: "5.00",
  }).$returningId();
  await expect(direct.operations.myOrderById.query({ viewerId: customer.id, id: tracked.id }))
    .resolves.toMatchObject({ totalAmount: 5, totalCurrency: null });
  const trackingScope = { orderId: tracked.id, viewerId: customer.id };
  const readStops = () => direct.operations.myMarketplaceTrackingStops.query(trackingScope);
  await expect(client().operations.myMarketplaceTrackingStops.query(trackingScope))
    .rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  await expect(admin.operations.myMarketplaceTrackingStops.query({ ...trackingScope, viewerId: login.user.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(direct.operations.myMarketplaceTrackingStops.query({ ...trackingScope, viewerId: login.user.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  expect(await readStops()).toEqual({
    pickup: "Synthetic pickup",
    destination: "Synthetic destination",
    recordedDeliveryMode: null,
    recordedVehicleType: null,
  });
  await store.update(orders).set({ customerId: login.user.id, pilotId: customer.id }).where(eq(orders.id, tracked.id));
  expect(await readStops()).toBeNull();
  await store.update(orders).set({ customerId: customer.id, pilotId: null, status: "completed" }).where(eq(orders.id, tracked.id));
  expect(await readStops()).toBeNull();
  const trackedOrder = eq(orders.id, tracked.id);
  const unreadableStop = " \u00a0\u200b\u2060 ";
  const readableStop = "Strada Școlii  12";
  const detail = () => direct.operations.myOrderById.query({ viewerId: customer.id, id: tracked.id });
  for (const [pickupAddress, deliveryAddress, expectedPickup, expectedDelivery] of [
    [unreadableStop, readableStop, "", readableStop],
    [readableStop, unreadableStop, readableStop, ""],
  ]) {
    await store.update(orders).set({ status: "in_execution", pickupAddress, deliveryAddress }).where(trackedOrder);
    const expected = { id: tracked.id, pickupAddress: expectedPickup, deliveryAddress: expectedDelivery };
    await expect(detail()).resolves.toMatchObject(expected);
    const list = await direct.operations.myOrders.query({ viewerId: customer.id, includeCompleted: false });
    expect(list.orders).toContainEqual(expect.objectContaining(expected));
    await expect(readStops()).resolves.toEqual({
      pickup: expectedPickup || null,
      destination: expectedDelivery || null,
      recordedDeliveryMode: null,
      recordedVehicleType: null,
    });
    await expect(store.select({ pickupAddress: orders.pickupAddress, deliveryAddress: orders.deliveryAddress })
      .from(orders).where(trackedOrder)).resolves.toEqual([{ pickupAddress, deliveryAddress }]);
  }
  const subscription = { token: directLogin.token, target: "order", resourceId: tracked.id, mode: "subscriber" } as const;
  const tracking = await authorizeTrackingSession(subscription);
  expect(tracking.mode).toBe("subscriber");
  await expect(isTrackingSessionCurrent(tracking.session)).resolves.toBe(true);
  await direct.dropiAuth.logout.mutate();
  await expect(isTrackingSessionCurrent(tracking.session)).resolves.toBe(false);
  await expect(authorizeTrackingSession(subscription)).rejects.toMatchObject({ code: "AUTH_INVALID" });
  const freshLogin = await client().dropiAuth.login.mutate({ identifier: email, password });
  expect(freshLogin.token).not.toBe(directLogin.token);
  await expect(authorizeTrackingSession(subscription)).rejects.toMatchObject({ code: "AUTH_INVALID" });
  direct = client(freshLogin.token);
  await expect(authorizeTrackingSession({ ...subscription, token: freshLogin.token }))
    .resolves.toMatchObject({ mode: "subscriber" });
  const saveAddress = {
    ...targetScope, action: "save" as const, label: " Test address ", address: " Synthetic lane 7 ",
  };
  const capturedLocation = { latitude: 10.123456, longitude: 20.654321 };
  const location = { latitude: 10.12346, longitude: 20.65432 };
  expect(await direct.dropiAuth.savedAddresses.query(targetScope)).toEqual([]);
  await expect(client().dropiAuth.savedAddresses.query(targetScope)).rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  await expect(admin.dropiAuth.changeSavedAddress.mutate(saveAddress)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

  const replies = await Promise.all([
    direct.dropiAuth.changeSavedAddress.mutate({ ...saveAddress, capturedLocation }),
    direct.dropiAuth.changeSavedAddress.mutate({ ...saveAddress, capturedLocation }),
  ]);
  expect(replies[0]).toEqual(replies[1]);
  expect(replies[0]).toHaveLength(1);
  const [bookAddress] = replies[0];
  expect(bookAddress).toMatchObject({ label: "Test address", address: "Synthetic lane 7", location });
  await expect(direct.dropiAuth.changeSavedAddress.mutate({ ...saveAddress, capturedLocation: { latitude: 91, longitude: 0 } }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  await expect(direct.dropiAuth.changeSavedAddress.mutate({ ...saveAddress, capturedLocation: null }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(direct.dropiAuth.changeSavedAddress.mutate(saveAddress))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual([bookAddress]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({ ...saveAddress, label: "test ADDRESS", address: "Other synthetic lane" }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  const updateAddress = { ...saveAddress, id: bookAddress.id, label: "Renamed address" };
  const expectedAddress = { label: bookAddress.label, address: bookAddress.address, location: bookAddress.location };
  const prepareAddressSelect = MySqlSelectBase.prototype.prepare;
  const convertBeforeAddressLock = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const prepared: ReturnType<typeof prepareAddressSelect> = Reflect.apply(prepareAddressSelect, this, []);
    const query = this.toSQL().sql;
    if (query.includes(" from `users` where `users`.`id` = ") && query.endsWith(" for update")) {
      const execute = prepared.execute.bind(prepared);
      vi.spyOn(prepared, "execute").mockImplementationOnce(async (values) => {
        await store.update(users).set({ isAIAgent: true }).where(eq(users.id, customer.id));
        return execute(values);
      });
    }
    return prepared;
  });
  try {
    await expect(direct.dropiAuth.changeSavedAddress.mutate({ ...updateAddress, expectedAddress }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" }, message: "Saved addresses require your own active account session." });
    const [persisted] = await store.select({ isAIAgent: users.isAIAgent }).from(users).where(eq(users.id, customer.id));
    expect(persisted.isAIAgent).toBe(true);
  } finally {
    convertBeforeAddressLock.mockRestore();
    await store.update(users).set({ isAIAgent: false }).where(eq(users.id, customer.id));
  }
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual([bookAddress]);
  const updateReplies = await Promise.allSettled([
    direct.dropiAuth.changeSavedAddress.mutate({ ...updateAddress, expectedAddress }),
    direct.dropiAuth.changeSavedAddress.mutate({ ...updateAddress, expectedAddress, label: "Other saved label" }),
  ]);
  expect(updateReplies.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(updateReplies.filter(({ status }) => status === "rejected")).toEqual([
    expect.objectContaining({ reason: expect.objectContaining({ data: expect.objectContaining({ code: "PRECONDITION_FAILED", httpStatus: 412 }) }) }),
  ]);
  const [savedEdit] = await direct.dropiAuth.savedAddresses.query(targetScope);
  expect(savedEdit).toMatchObject({ address: bookAddress.address, location: bookAddress.location });
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...updateAddress, label: savedEdit.label, expectedAddress,
  })).resolves.toEqual([savedEdit]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...targetScope, action: "remove", id: bookAddress.id, expectedAddress,
  })).rejects.toMatchObject({ data: { code: "PRECONDITION_FAILED" } });
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual([savedEdit]);
  expect(await direct.dropiAuth.changeSavedAddress.mutate({ ...updateAddress, expectedAddress: savedEdit }))
    .toContainEqual({ ...bookAddress, label: updateAddress.label });
  const updatedAddress = "Synthetic lane 9";
  const moved = { ...updateAddress, address: updatedAddress };
  const movedAddress = { ...bookAddress, label: moved.label, address: moved.address };
  const reviewedBeforeMove = { ...expectedAddress, label: updateAddress.label };
  const move = () => direct.dropiAuth.changeSavedAddress.mutate({ ...moved, expectedAddress: reviewedBeforeMove });
  const prepareAddressUpdate = MySqlUpdateBase.prototype.prepare;
  let addressWrites = 0;
  const inspectAddressWrites = vi.spyOn(MySqlUpdateBase.prototype, "prepare").mockImplementation(function (this: typeof MySqlUpdateBase.prototype) {
    if (this.toSQL().sql.startsWith("update `savedAccountAddresses`")) addressWrites++;
    return Reflect.apply(prepareAddressUpdate, this, []);
  });
  try {
    await expect(Promise.all([move(), move()])).resolves.toEqual([
      [{ ...movedAddress, location: null }],
      [{ ...movedAddress, location: null }],
    ]);
    expect(addressWrites).toBe(1);
  } finally {
    inspectAddressWrites.mockRestore();
  }
  await direct.dropiAuth.changeSavedAddress.mutate({ ...moved, capturedLocation });
  await expect(move()).rejects.toMatchObject({ data: { code: "PRECONDITION_FAILED" } });
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...moved, capturedLocation: null, expectedAddress: { ...movedAddress, location: null },
  })).rejects.toMatchObject({ data: { code: "PRECONDITION_FAILED" } });
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual([movedAddress]);
  expect(await direct.dropiAuth.changeSavedAddress.mutate({ ...moved, capturedLocation: null }))
    .toEqual([{ ...movedAddress, location: null }]);
  await direct.dropiAuth.changeSavedAddress.mutate({ ...moved, capturedLocation });
  const addressById = eq(savedAccountAddresses.id, bookAddress.id);
  const paddedStreet = "  " + updatedAddress + " \u00a0 ";
  await store.update(savedAccountAddresses).set({ address: paddedStreet }).where(addressById);
  const [paddedAddress] = await direct.dropiAuth.savedAddresses.query(targetScope);
  expect(paddedAddress).toEqual({ ...movedAddress, address: paddedStreet });
  const renamePaddedAddress = {
    ...moved, label: "Renamed padded address", address: paddedAddress.address, expectedAddress: paddedAddress,
  };
  const renamedAddress = { ...movedAddress, label: renamePaddedAddress.label };
  await expect(direct.dropiAuth.changeSavedAddress.mutate(renamePaddedAddress)).resolves.toEqual([renamedAddress]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate(renamePaddedAddress)).resolves.toEqual([renamedAddress]);
  await expect(store.select({ address: savedAccountAddresses.address, location: savedAccountAddresses.location })
    .from(savedAccountAddresses).where(addressById)).resolves.toEqual([{ address: updatedAddress, location }]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({ ...moved, expectedAddress: renamedAddress }))
    .resolves.toEqual([movedAddress]);

  await store.update(savedAccountAddresses).set({ location: sql`JSON_OBJECT('latitude', '10.12346', 'longitude', 20.65432)` })
    .where(addressById);
  const [legacyAddress] = await direct.dropiAuth.savedAddresses.query(targetScope);
  expect(legacyAddress).toEqual({ ...movedAddress, location: null });
  const [storedLegacy] = await store.select({ location: savedAccountAddresses.location })
    .from(savedAccountAddresses).where(addressById);
  expect(storedLegacy.location).toEqual({ latitude: "10.12346", longitude: 20.65432 });

  const replacementPoint = { latitude: 0, longitude: 20.65432 };
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...moved, expectedAddress: legacyAddress, capturedLocation: replacementPoint,
  })).resolves.toEqual([{ ...movedAddress, location: replacementPoint }]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...targetScope, action: "remove", id: bookAddress.id, expectedAddress: legacyAddress,
  })).rejects.toMatchObject({ data: { code: "PRECONDITION_FAILED" } });
  await expect(direct.dropiAuth.savedAddresses.query(targetScope))
    .resolves.toEqual([{ ...movedAddress, location: replacementPoint }]);
  await direct.dropiAuth.changeSavedAddress.mutate({ ...moved, capturedLocation });

  const unreadableStreet = " \u00a0\u200b\u2060 ";
  await store.update(savedAccountAddresses).set({ address: unreadableStreet }).where(addressById);
  const unreadableAddress = { ...movedAddress, address: unreadableStreet, location: null };
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual([unreadableAddress]);
  await expect(store.select({ address: savedAccountAddresses.address, location: savedAccountAddresses.location })
    .from(savedAccountAddresses).where(addressById)).resolves.toEqual([{ address: unreadableStreet, location }]);

  await expect(direct.dropiAuth.changeSavedAddress.mutate({ ...moved, expectedAddress: unreadableAddress }))
    .resolves.toEqual([{ ...movedAddress, location: null }]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({ ...moved, capturedLocation }))
    .resolves.toEqual([movedAddress]);

  const savedAddressBook = await direct.dropiAuth.savedAddresses.query(targetScope);
  expect(savedAddressBook).toEqual([movedAddress]);
  expect(JSON.parse((await direct.privacy.subjectExport.query()).content).savedAddresses)
    .toEqual([{ label: movedAddress.label, address: updatedAddress, location }]);
  const saveWithoutPoint = { ...saveAddress, label: "Alternate" };
  const lostSaveReply = client(freshLogin.token, async (input, init) => {
    const response = await fetch(input, init);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
    throw new Error("Synthetic saved address creation response interrupted");
  });
  await expect(lostSaveReply.dropiAuth.changeSavedAddress.mutate(saveWithoutPoint))
    .rejects.toThrow("Synthetic saved address creation response interrupted");
  const accentedDraft = { ...saveAddress, label: "Álternate", address: "Strada Școlii  11, Brăila" };
  const afterAccentedSave = await direct.dropiAuth.changeSavedAddress.mutate(accentedDraft);
  const accentedAddress = afterAccentedSave.find(({ label }) => label === accentedDraft.label);
  expect(afterAccentedSave).toHaveLength(3);
  expect(accentedAddress).toMatchObject({ label: accentedDraft.label, address: accentedDraft.address });
  for (const [field, message] of [
    ["label", "Enter a readable address label."],
    ["address", "Enter a readable street address."],
  ] as const) {
    const unreadable = { [field]: " \u200b\u2060 " };
    const refusal = { data: { code: "BAD_REQUEST", httpStatus: 400 }, message };
    await expect(direct.dropiAuth.changeSavedAddress.mutate({
      ...saveAddress, label: "New entry", ...unreadable,
    })).rejects.toMatchObject(refusal);
    await expect(direct.dropiAuth.changeSavedAddress.mutate({
      ...saveAddress, id: movedAddress.id, label: movedAddress.label, address: movedAddress.address,
      expectedAddress: movedAddress, ...unreadable,
    })).rejects.toMatchObject(refusal);
  }
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual(afterAccentedSave);

  const legacyInvisible = { id: randomUUID(), label: "\u200b", address: "\u2060", location: null };
  await store.insert(savedAccountAddresses).values({ ...legacyInvisible, ownerId: customer.id });
  const withLegacy = await direct.dropiAuth.savedAddresses.query(targetScope);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...saveAddress, label: legacyInvisible.label, address: legacyInvisible.address,
  })).resolves.toEqual(withLegacy);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...saveAddress, id: legacyInvisible.id, label: legacyInvisible.label, address: legacyInvisible.address,
    expectedAddress: legacyInvisible,
  })).resolves.toEqual(withLegacy);
  const repaired = { ...legacyInvisible, label: "Adresa veche", address: "Șoseaua Brăilei  12" };
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...saveAddress, id: repaired.id, label: repaired.label, address: repaired.address,
    expectedAddress: legacyInvisible,
  })).resolves.toContainEqual(repaired);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...targetScope, action: "remove", id: repaired.id, expectedAddress: repaired,
  })).resolves.toEqual(afterAccentedSave);

  const blankLabel = { id: randomUUID(), label: "", address: "Synthetic legacy street", location };
  const blankStreet = { id: randomUUID(), label: "Legacy without street", address: "", location: null };
  await store.insert(savedAccountAddresses).values([
    { ...blankLabel, ownerId: customer.id },
    { ...blankStreet, ownerId: customer.id, location },
  ]);
  const legacyBook = await direct.dropiAuth.savedAddresses.query(targetScope);
  expect(legacyBook).toContainEqual(blankLabel);
  expect(legacyBook).toContainEqual(blankStreet);
  for (const field of ["label", "address"] as const) {
    await expect(direct.dropiAuth.changeSavedAddress.mutate({
      ...saveAddress, label: "New entry", [field]: "",
    })).rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  }
  const relabeled = { ...blankLabel, label: "Repaired legacy label" };
  const repairLabel = {
    ...saveAddress, id: relabeled.id, label: relabeled.label, address: relabeled.address, expectedAddress: blankLabel,
  };
  const withRelabeled = await direct.dropiAuth.changeSavedAddress.mutate(repairLabel);
  expect(withRelabeled).toContainEqual(relabeled);
  await expect(direct.dropiAuth.changeSavedAddress.mutate(repairLabel)).resolves.toEqual(withRelabeled);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...targetScope, action: "remove", id: blankLabel.id, expectedAddress: blankLabel,
  })).rejects.toMatchObject({ data: { code: "PRECONDITION_FAILED" } });
  const removeBlankStreet = {
    ...targetScope, action: "remove", id: blankStreet.id, expectedAddress: blankStreet,
  } as const;
  const withoutBlankStreet = withRelabeled.filter(({ id }) => id !== blankStreet.id);
  await expect(direct.dropiAuth.changeSavedAddress.mutate(removeBlankStreet)).resolves.toEqual(withoutBlankStreet);
  await expect(direct.dropiAuth.changeSavedAddress.mutate(removeBlankStreet)).resolves.toEqual(withoutBlankStreet);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...targetScope, action: "remove", id: relabeled.id, expectedAddress: relabeled,
  })).resolves.toEqual(afterAccentedSave);

  const equivalentLabel = "a\u0301LTERNATE";
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...accentedDraft, label: equivalentLabel, address: "Synthetic other destination",
  })).rejects.toMatchObject({ data: { code: "CONFLICT" }, message: "Use a different label for this address." });
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...saveAddress, id: movedAddress.id, label: equivalentLabel, expectedAddress: movedAddress,
  })).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual(afterAccentedSave);
  const paddedLabel = " \u00a0" + accentedDraft.label + "  ";
  const accentedAddressById = eq(savedAccountAddresses.id, accentedAddress!.id);
  await store.update(savedAccountAddresses).set({ label: paddedLabel, location }).where(accentedAddressById);
  const bookWithPaddedLabel = await direct.dropiAuth.savedAddresses.query(targetScope);
  expect(bookWithPaddedLabel).toContainEqual({ ...accentedAddress, label: paddedLabel, location });
  try {
    const duplicateLabel = { data: { code: "CONFLICT" }, message: "Use a different label for this address." };
    await expect(direct.dropiAuth.changeSavedAddress.mutate({
      ...accentedDraft, label: equivalentLabel, address: "Synthetic other destination",
    })).rejects.toMatchObject(duplicateLabel);
    await expect(direct.dropiAuth.changeSavedAddress.mutate({
      ...moved, label: equivalentLabel, expectedAddress: movedAddress,
    })).rejects.toMatchObject(duplicateLabel);
    await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual(bookWithPaddedLabel);
  } finally {
    await store.update(savedAccountAddresses).set({ label: accentedDraft.label, location: null }).where(accentedAddressById);
  }
  const listOrderClauses: string[] = [];
  const inspectAddressOrder = vi.spyOn(MySqlSelectBase.prototype, "prepare").mockImplementation(function (this: { toSQL: () => { sql: string } }) {
    const sql = this.toSQL().sql;
    if (sql.includes(" left join `savedAccountAddresses` ") && sql.includes(" order by ")) {
      listOrderClauses.push(sql.split(" order by ")[1]);
    }
    return Reflect.apply(prepareAddressSelect, this, []);
  });
  try {
    await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual(afterAccentedSave);
    await expect(direct.dropiAuth.changeSavedAddress.mutate(saveWithoutPoint)).resolves.toEqual(afterAccentedSave);
    expect(listOrderClauses).toEqual(Array(2).fill("`savedAccountAddresses`.`label`, `savedAccountAddresses`.`id`"));
  } finally {
    inspectAddressOrder.mockRestore();
  }
  const withoutPoint = await direct.dropiAuth.changeSavedAddress.mutate({
    ...targetScope, action: "remove", id: accentedAddress!.id, expectedAddress: accentedAddress!,
  });
  const [removable] = withoutPoint.filter(({ label }) => label === "Alternate");
  expect(removable.location).toBeNull();
  const removeAddress = { ...targetScope, action: "remove", id: removable.id, expectedAddress: removable } as const;
  const lostRemovalReply = client(freshLogin.token, async (input, init) => {
    const response = await fetch(input, init);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
    throw new Error("Synthetic saved address removal response interrupted");
  });
  await expect(lostRemovalReply.dropiAuth.changeSavedAddress.mutate(removeAddress))
    .rejects.toThrow("Synthetic saved address removal response interrupted");
  const [replacementAddress] = (await direct.dropiAuth.changeSavedAddress.mutate({
    ...saveAddress, label: removable.label, address: "Synthetic replacement address",
  })).filter(({ label }) => label === removable.label);
  expect(replacementAddress.id).not.toBe(removable.id);
  const removalRetries = await Promise.all([
    direct.dropiAuth.changeSavedAddress.mutate(removeAddress),
    direct.dropiAuth.changeSavedAddress.mutate(removeAddress),
  ]);
  expect(removalRetries).toEqual([[replacementAddress, movedAddress], [replacementAddress, movedAddress]]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...targetScope, action: "remove", id: replacementAddress.id, expectedAddress: replacementAddress,
  })).resolves.toEqual([movedAddress]);
  await expect(direct.dropiAuth.changeSavedAddress.mutate({
    ...saveAddress, id: removable.id, label: removable.label, expectedAddress: removable,
  })).rejects.toMatchObject({ data: { code: "PRECONDITION_FAILED" } });
  const parcel = {
    viewerId: customer.id, pickupAddress: "Synthetic pickup", deliveryAddress: "Synthetic delivery",
    packageDescription: "Synthetic contents", zone: "Isolated parcel location QA", weightGrams: 100,
    pickupLocation: savedAddressBook[0].location ?? undefined,
  };
  const readParcelCreationAudit = () => store.select().from(auditLogs).where(and(
    eq(auditLogs.userId, customer.id),
    eq(auditLogs.action, "p2p.private_parcel.created"),
  ));

  // Keep the customer and session as read by request authentication, then
  // change the role before the service opens its parcel transaction.
  const [customerSnapshot, parcelSession] = await Promise.all([
    getUserById(customer.id),
    sdk.getPersistedSessionForToken(freshLogin.token),
  ]);
  expect(customerSnapshot).toMatchObject({ dropiRole: "customer", channel: "C1" });
  expect(parcelSession).toMatchObject({ userId: customer.id, isPhantom: false });
  const staleCaller = appRouter.createCaller({
    user: customerSnapshot, session: parcelSession, req: { headers: {} }, res: {},
  } as TrpcContext);
  await store.update(users).set({ dropiRole: "merchant" }).where(eq(users.id, customer.id));
  try {
    const roleDenied = {
      data: { code: "FORBIDDEN", httpStatus: 403 },
      message: "P2P is a non-commercial customer capability, not a merchant storefront.",
    };
    await expect(direct.p2p.createPrivateParcel.mutate(parcel)).rejects.toMatchObject(roleDenied);
    await expect(direct.p2p.createPrivateParcelWithReference.mutate({ ...parcel, attemptId: randomUUID() }))
      .rejects.toMatchObject(roleDenied);
    await expect(staleCaller.p2p.createPrivateParcel(parcel)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(store.select().from(p2pParcelRequests).where(eq(p2pParcelRequests.ownerId, customer.id)))
      .resolves.toEqual([]);
    await expect(readParcelCreationAudit()).resolves.toEqual([]);
  } finally {
    await store.update(users).set({ dropiRole: "customer" }).where(eq(users.id, customer.id));
  }

  const parcelAttempt = { ...parcel, attemptId: randomUUID() };
  const submitParcel = () => direct.p2p.createPrivateParcelWithReference.mutate(parcelAttempt);
  const parcelReceiptInput = { viewerId: customer.id, attemptId: parcelAttempt.attemptId };
  const readParcelReceipt = () => direct.p2p.myPrivateParcelReceipt.query(parcelReceiptInput);
  for (const [field, message] of [
    ["pickupAddress", "Enter a pickup address."],
    ["deliveryAddress", "Enter a delivery address."],
    ["packageDescription", "Enter a package description."],
  ] as const) {
    const visuallyEmpty = { ...parcel, [field]: " \u200b\u2060 " };
    const rejection = { data: { code: "BAD_REQUEST", httpStatus: 400 }, message };
    await expect(direct.p2p.createPrivateParcel.mutate(visuallyEmpty)).rejects.toMatchObject(rejection);
    await expect(direct.p2p.createPrivateParcelWithReference.mutate({ ...visuallyEmpty, attemptId: parcelAttempt.attemptId }))
      .rejects.toMatchObject(rejection);
  }
  await expect(readParcelReceipt()).resolves.toBeNull();
  await expect(direct.p2p.myPrivateParcels.query({ viewerId: customer.id })).resolves.toEqual([]);
  await expect(readParcelCreationAudit()).resolves.toEqual([]);
  await store.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT parcel_create_qa_audit_failure
      CHECK (action <> 'p2p.private_parcel.created' OR userId <> ${sql.raw(String(customer.id))})
  `);
  try {
    await expect(submitParcel()).rejects.toMatchObject({
      data: { code: "INTERNAL_SERVER_ERROR" },
      message: "Private parcel request could not be recorded",
    });
    expect(await direct.p2p.myPrivateParcels.query({ viewerId: customer.id })).toEqual([]);
    expect(await readParcelReceipt()).toBeNull();
    expect(await readParcelCreationAudit()).toHaveLength(0);
  } finally {
    await store.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT parcel_create_qa_audit_failure`);
  }

  // Let the first HTTP write complete, then discard its reply at the client transport.
  const interrupted = client(freshLogin.token, async (input, init) => {
    const response = await fetch(input, init);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
    throw new Error("Synthetic parcel response interrupted");
  });
  await expect(interrupted.p2p.createPrivateParcelWithReference.mutate(parcelAttempt))
    .rejects.toThrow("Synthetic parcel response interrupted");
  const historyAfterInterruptedReply = await direct.p2p.myPrivateParcels.query({
    viewerId: customer.id, includeLocations: true,
  });
  expect(historyAfterInterruptedReply).toHaveLength(1);
  const [recordedParcel] = historyAfterInterruptedReply;
  // Simulate a parcel persisted before visible address text was required.
  const legacyPickupAddress = "\u200b\u2060";
  const parcelRow = eq(p2pParcelRequests.id, recordedParcel.id);
  await store.update(p2pParcelRequests).set({ pickupAddress: legacyPickupAddress }).where(parcelRow);
  try {
    const originalReceipt = {
      requestId: recordedParcel.id, requestUid: recordedParcel.requestUid, status: "initiated",
    };
    const exactRetry = { ...parcelAttempt, pickupAddress: legacyPickupAddress };
    await expect(direct.p2p.createPrivateParcelWithReference.mutate(exactRetry)).resolves.toEqual(originalReceipt);
    await expect(readParcelReceipt()).resolves.toEqual(originalReceipt);
    await expect(direct.p2p.createPrivateParcelWithReference.mutate({
      ...exactRetry, packageDescription: "Different synthetic parcel",
    })).rejects.toMatchObject({ data: { code: "CONFLICT" } });
    await expect(store.select({ id: p2pParcelRequests.id, pickupAddress: p2pParcelRequests.pickupAddress })
      .from(p2pParcelRequests).where(eq(p2pParcelRequests.ownerId, customer.id)))
      .resolves.toEqual([{ id: recordedParcel.id, pickupAddress: legacyPickupAddress }]);
    expect(await readParcelCreationAudit()).toHaveLength(1);
  } finally {
    await store.update(p2pParcelRequests).set({
      pickupAddress: recordedParcel.pickupAddress,
      updatedAt: recordedParcel.updatedAt,
    }).where(parcelRow);
  }
  const parcelHistoryInput = { viewerId: customer.id, includeLocations: true };
  await expect(staleCaller.p2p.myPrivateParcels(parcelHistoryInput)).resolves.toEqual(historyAfterInterruptedReply);
  const currentOwner = eq(users.id, customer.id);
  try {
    await store.update(users).set({ isAIAgent: true }).where(currentOwner);
    await expect(staleCaller.p2p.myPrivateParcels(parcelHistoryInput)).resolves.toEqual([
      { ...recordedParcel, pickupLocation: null, deliveryLocation: null },
    ]);
    await store.update(users).set({ isAIAgent: false, dropiRole: "merchant" }).where(currentOwner);
    await expect(staleCaller.p2p.myPrivateParcels(parcelHistoryInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await store.update(users).set({ dropiRole: "customer", channel: "C2" }).where(currentOwner);
    await expect(staleCaller.p2p.myPrivateParcels(parcelHistoryInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await store.update(users).set({ channel: "C1", isActive: false }).where(currentOwner);
    await expect(staleCaller.p2p.myPrivateParcels(parcelHistoryInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await store.update(users).set({ isAIAgent: false, dropiRole: "customer", channel: "C1", isActive: true }).where(currentOwner);
  }
  await expect(staleCaller.p2p.myPrivateParcels(parcelHistoryInput)).resolves.toEqual(historyAfterInterruptedReply);
  expect(await readParcelReceipt()).toEqual({
    requestId: recordedParcel.id, requestUid: recordedParcel.requestUid, status: "initiated",
  });
  expect(await direct.p2p.myPrivateParcelReceipt.query({ ...parcelReceiptInput, attemptId: randomUUID() })).toBeNull();
  await expect(direct.p2p.myPrivateParcelReceipt.query({ ...parcelReceiptInput, viewerId: login.user.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(client().p2p.myPrivateParcelReceipt.query(parcelReceiptInput))
    .rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  const currencyBefore = await direct.dropiAuth.currencyPreference.query(targetScope);
  const updatedCurrency = currencyBefore.displayCurrency === "PHP" ? "EUR" : "PHP";
  await expect(direct.dropiAuth.setCurrencyPreference.mutate({ ...targetScope, displayCurrency: updatedCurrency }))
    .resolves.toEqual({ displayCurrency: updatedCurrency });
  await expect(staleCaller.dropiAuth.currencyPreference(targetScope)).resolves.toEqual({ displayCurrency: updatedCurrency });
  await store.update(users).set({ isAIAgent: true }).where(eq(users.id, customer.id));
  try {
    await expect(staleCaller.dropiAuth.currencyPreference(targetScope)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(staleCaller.dropiAuth.setCurrencyPreference({ ...targetScope, displayCurrency: currencyBefore.displayCurrency }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(staleCaller.dropiAuth.savedAddresses(targetScope)).rejects.toMatchObject({
      code: "FORBIDDEN", message: "Saved addresses require your own active account session.",
    });
    await expect(staleCaller.p2p.myPrivateParcelReceipt(parcelReceiptInput))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(staleCaller.p2p.createPrivateParcelWithReference(parcelAttempt))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(staleCaller.p2p.createPrivateParcelWithReference({ ...parcelAttempt, attemptId: randomUUID() }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(staleCaller.p2p.createPrivateParcel(parcel))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(staleCaller.p2p.cancelPrivateParcel({ requestId: recordedParcel.id, viewerId: customer.id }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    await store.update(users).set({ isAIAgent: false }).where(eq(users.id, customer.id));
  }
  await expect(readParcelReceipt()).resolves.toEqual({
    requestId: recordedParcel.id, requestUid: recordedParcel.requestUid, status: "initiated",
  });
  await expect(direct.dropiAuth.savedAddresses.query(targetScope)).resolves.toEqual(savedAddressBook);
  await expect(direct.dropiAuth.currencyPreference.query(targetScope)).resolves.toEqual({ displayCurrency: updatedCurrency });
  await expect(direct.dropiAuth.setCurrencyPreference.mutate({ ...targetScope, displayCurrency: currencyBefore.displayCurrency }))
    .resolves.toEqual(currencyBefore);
  const [saved, concurrentReceipt] = await Promise.all([submitParcel(), submitParcel()]);
  expect(saved).toEqual({ requestId: recordedParcel.id, requestUid: recordedParcel.requestUid, status: "initiated" });
  expect(concurrentReceipt).toEqual(saved);
  await expect(direct.p2p.createPrivateParcelWithReference.mutate({ ...parcelAttempt, zone: "isolated  PARCEL location QA" }))
    .resolves.toEqual(saved);
  const differentZoneAttempt = { ...parcelAttempt, zone: "Outside the parcel QA zone" };
  try {
    for (const zone of ["", " \t\u00a0 "]) {
      await store.update(users).set({ zone }).where(currentOwner);
      await expect(submitParcel()).resolves.toEqual(saved);
      await expect(readParcelReceipt()).resolves.toEqual(saved);
      await expect(direct.p2p.createPrivateParcelWithReference.mutate({ ...parcelAttempt, attemptId: randomUUID() }))
        .rejects.toMatchObject({ data: { code: "FORBIDDEN" }, message: expect.stringContaining("in its operating zone") });
      await expect(direct.p2p.createPrivateParcel.mutate(parcel))
        .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    }

    const invisibleZone = "\u200b\u2060";
    await store.update(users).set({ zone: invisibleZone }).where(currentOwner);
    await expect(submitParcel()).resolves.toEqual(saved);
    const invalidZone = { data: { code: "BAD_REQUEST" }, message: "Enter a readable operating zone for this private parcel." };
    await expect(direct.p2p.createPrivateParcel.mutate({ ...parcel, zone: invisibleZone })).rejects.toMatchObject(invalidZone);
    const unreadableDraft = { ...parcelAttempt, zone: invisibleZone, attemptId: randomUUID() };
    await expect(direct.p2p.createPrivateParcelWithReference.mutate(unreadableDraft)).rejects.toMatchObject(invalidZone);
    await expect(direct.p2p.myPrivateParcelReceipt.query({ viewerId: customer.id, attemptId: unreadableDraft.attemptId }))
      .resolves.toBeNull();

    await store.update(p2pParcelRequests).set({ zone: invisibleZone }).where(parcelRow);
    try {
      await expect(direct.p2p.createPrivateParcelWithReference.mutate({ ...parcelAttempt, zone: invisibleZone })).resolves.toEqual(saved);
    } finally {
      await store.update(p2pParcelRequests).set({ zone: recordedParcel.zone, updatedAt: recordedParcel.updatedAt }).where(parcelRow);
    }

    await store.update(users).set({ zone: null }).where(currentOwner);
    await expect(direct.p2p.createPrivateParcelWithReference.mutate(unreadableDraft)).rejects.toMatchObject(invalidZone);
    await expect(direct.p2p.createPrivateParcelWithReference.mutate(differentZoneAttempt))
      .rejects.toMatchObject({ data: { code: "CONFLICT" } });
    await store.update(users).set({ zone: parcel.zone }).where(eq(users.id, customer.id));
    await expect(direct.p2p.createPrivateParcelWithReference.mutate(differentZoneAttempt))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await store.update(users).set({ zone: differentZoneAttempt.zone }).where(eq(users.id, customer.id));
    await expect(submitParcel()).resolves.toEqual(saved);
    await expect(direct.p2p.createPrivateParcelWithReference.mutate({ ...parcelAttempt, attemptId: randomUUID() }))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(direct.p2p.createPrivateParcel.mutate(parcel))
      .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(direct.p2p.createPrivateParcelWithReference.mutate(differentZoneAttempt))
      .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  } finally {
    await store.update(users).set({ zone: customerSnapshot?.zone ?? null }).where(eq(users.id, customer.id));
  }
  await expect(direct.p2p.createPrivateParcelWithReference.mutate({ ...parcelAttempt, weightGrams: 101 }))
    .rejects.toMatchObject({ data: { code: "CONFLICT" } });
  await expect(client().p2p.createPrivateParcelWithReference.mutate(parcelAttempt))
    .rejects.toMatchObject({ data: { code: "UNAUTHORIZED" } });
  expect(await direct.p2p.myPrivateParcels.query({ viewerId: customer.id, includeLocations: true }))
    .toEqual(historyAfterInterruptedReply);
  const creationAudit = await readParcelCreationAudit();
  expect(creationAudit).toHaveLength(1);
  expect(creationAudit[0]).toMatchObject({
    resourceType: "p2p_private_parcel",
    resourceId: String(saved.requestId),
    channel: "C1",
    retentionClass: "operational",
  });
  expect(creationAudit[0].details).toEqual({ requestUid: saved.requestUid, zone: parcel.zone, weightGrams: parcel.weightGrams });
  expect(JSON.parse((await direct.privacy.subjectExport.query()).content).p2p.privateParcelRequests).toContainEqual(
    expect.objectContaining({ requestUid: saved.requestUid, pickupLocation: parcel.pickupLocation }),
  );
  const cancel = { requestId: saved.requestId, viewerId: customer.id };
  const readCancellationAudit = () => store.select({ id: auditLogs.id }).from(auditLogs).where(and(
    eq(auditLogs.userId, customer.id),
    eq(auditLogs.action, "p2p.private_parcel.cancelled"),
    eq(auditLogs.resourceId, String(saved.requestId)),
  ));
  const viewing = await admin.adminAuth.phantomLogin.mutate({ targetUserId: customer.id });
  expectAccountProfile(viewing.user, email);
  expect(viewing.user).toMatchObject({ id: customer.id, dropiRole: "customer", channel: "C1" });
  const phantom = client(viewing.token);
  await expect(phantom.dropiAuth.profileLanguage.query(targetScope)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.dropiAuth.setProfileLanguage.mutate({ ...targetScope, profileLanguage: "tl" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.operations.myMarketplaceCheckoutReceipt.query(attemptScope))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.operations.myMarketplaceTrackingStops.query(trackingScope))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await store.delete(orders).where(eq(orders.id, tracked.id));
  expect(await readStops()).toBeNull();
  await expect(phantom.dropiAuth.savedAddresses.query(targetScope)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.dropiAuth.changeSavedAddress.mutate({ ...targetScope, action: "remove", id: bookAddress.id }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  expect(JSON.parse((await phantom.privacy.subjectExport.query()).content).savedAddresses).toEqual([]);
  await expect(phantom.p2p.createPrivateParcel.mutate(parcel)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.p2p.myPrivateParcelReceipt.query(parcelReceiptInput))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.p2p.createPrivateParcelWithReference.mutate(parcelAttempt))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.p2p.createPrivateParcelWithReference.mutate({
    ...parcelAttempt, attemptId: randomUUID(), pickupLocation: undefined, deliveryLocation: undefined,
  })).rejects.toMatchObject({
    data: { code: "FORBIDDEN" },
    message: "Submission checks require your own account session.",
  });
  expect(await readParcelCreationAudit()).toEqual(creationAudit);
  await expect(phantom.p2p.cancelPrivateParcel.mutate(cancel)).rejects.toMatchObject({
    data: { code: "FORBIDDEN" },
    message: "Cancel this private parcel from your own account session.",
  });
  await expect(phantom.p2p.cancelPrivateParcel.mutate({ requestId: saved.requestId }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  expect(await readCancellationAudit()).toHaveLength(0);
  expect(await phantom.p2p.myPrivateParcels.query({ viewerId: customer.id, includeLocations: true })).toContainEqual(
    expect.objectContaining({ requestUid: saved.requestUid, status: "initiated", pickupLocation: null, deliveryLocation: null }),
  );
  expect(JSON.parse((await phantom.privacy.subjectExport.query()).content).p2p.privateParcelRequests).toContainEqual(
    expect.objectContaining({ requestUid: saved.requestUid, pickupLocation: null, deliveryLocation: null }),
  );
  await expect(phantom.dropiAuth.currencyPreference.query(targetScope)).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  await expect(phantom.dropiAuth.setCurrencyPreference.mutate({ ...targetScope, displayCurrency: "USD" }))
    .rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  expect((await getUserById(customer.id))?.displayCurrency).toBeNull();
  const returned = await phantom.adminAuth.exitPhantom.mutate();
  expectAccountProfile(returned.user, adminEmail);
  expect(returned.user).toMatchObject({ id: login.user.id, dropiRole: "system_administrator", channel: "ADMIN" });
  await store.execute(sql`
    ALTER TABLE auditLogs ADD CONSTRAINT parcel_cancel_qa_audit_failure
      CHECK (action <> 'p2p.private_parcel.cancelled' OR userId <> ${sql.raw(String(customer.id))})
  `);
  try {
    await expect(direct.p2p.cancelPrivateParcel.mutate(cancel))
      .rejects.toMatchObject({ data: { code: "INTERNAL_SERVER_ERROR" } });
    expect(await direct.p2p.myPrivateParcels.query({ viewerId: customer.id })).toContainEqual(
      expect.objectContaining({ requestUid: saved.requestUid, status: "initiated" }),
    );
    expect(await readCancellationAudit()).toHaveLength(0);
  } finally {
    await store.execute(sql`ALTER TABLE auditLogs DROP CONSTRAINT parcel_cancel_qa_audit_failure`);
  }

  expect(await Promise.all([
    direct.p2p.cancelPrivateParcel.mutate(cancel),
    direct.p2p.cancelPrivateParcel.mutate({ requestId: saved.requestId }),
  ])).toEqual([{ success: true }, { success: true }]);
  await expect(direct.p2p.cancelPrivateParcel.mutate(cancel)).resolves.toEqual({ success: true });
  expect(await readParcelReceipt()).toEqual({ ...saved, status: "cancelled" });
  await expect(submitParcel()).resolves.toEqual({ ...saved, status: "cancelled" });
  expect(await direct.p2p.myPrivateParcels.query({ viewerId: customer.id, includeLocations: true })).toEqual([
    expect.objectContaining({ requestUid: saved.requestUid, status: "cancelled", pickupLocation: parcel.pickupLocation }),
  ]);
  expect(await readParcelCreationAudit()).toHaveLength(1);
  expect(await readCancellationAudit()).toHaveLength(1);
  await expect(direct.dropiAuth.setProfileLanguage.mutate({ ...targetScope, profileLanguage: "ro" }))
    .resolves.toEqual({ profileLanguage: "ro" });
  await direct.privacy.eraseAccount.mutate({ confirm: "ERASE_MY_DROPI_ACCOUNT", currentPassword: password });
  expect((await getUserById(customer.id))?.profileLanguage).toBeNull();
  expect(await store.select().from(savedAccountAddresses).where(eq(savedAccountAddresses.ownerId, customer.id))).toEqual([]);
});

it("keeps accent-distinct operating zones separate in public storefronts and product catalogues", async () => {
  const db = (await getDb())!;
  const suffix = randomUUID();
  const zone = "QA Valea Nouă " + suffix;
  const savedZone = "\tQA  Valea\u00a0Nouă " + suffix + "  ";
  const nearbySpelling = "QA Valea Noua " + suffix;
  const [merchant] = await db.insert(users).values({
    openId: "catalogue-zone-merchant-" + suffix, dropiRole: "merchant", channel: "C1", zone,
  }).$returningId();
  const storefront = {
    ownerId: merchant.id, name: "Synthetic boutique", type: "internal", status: "active", category: "Other",
  } as const;
  const [local, other] = await db.insert(stores).values([
    { ...storefront, zone: savedZone },
    { ...storefront, zone: nearbySpelling, trustScore: 90 },
  ]).$returningId();
  const listing = {
    name: "Synthetic item", price: "15.00", currency: "RON", weight: "300.00", category: "Other",
    status: "approved", isActive: true, stock: 2,
  } as const;
  const [first, second, nonLocal, mismatchedProduct, mismatchedStore] = await db.insert(products).values([
    { ...listing, name: "Synthetic shirt 100% !A_B", storeId: local.id, zone: savedZone, orderCount: 2 },
    { ...listing, name: "Synthetic shirt 1000 !AXB", storeId: local.id, zone, orderCount: 1 },
    { ...listing, storeId: other.id, zone: nearbySpelling, orderCount: 99 },
    { ...listing, storeId: local.id, zone: nearbySpelling, orderCount: 99 },
    { ...listing, storeId: other.id, zone, orderCount: 99 },
  ]).$returningId();
  const api = client();

  await expect(api.store.listActive.query({ zone, limit: 1 }))
    .resolves.toMatchObject({ stores: [{ id: local.id, zone }], total: 1 });
  await expect(api.store.getById.query({ zone: zone.toUpperCase(), id: local.id }))
    .resolves.toMatchObject({ id: local.id, zone });
  await expect(api.store.getById.query({ zone, id: other.id })).resolves.toBeNull();

  await expect(api.product.listActive.query({ zone: zone.toUpperCase(), limit: 1 }))
    .resolves.toMatchObject({ products: [{ id: first.id, zone }], total: 2 });
  await expect(api.product.listActive.query({ zone, storeId: local.id, limit: 1, offset: 1 }))
    .resolves.toMatchObject({ products: [{ id: second.id, zone }], total: 2 });
  await expect(api.product.listActive.query({ zone, storeId: local.id, search: "100% !A_B", limit: 1 }))
    .resolves.toMatchObject({ products: [{ id: first.id, zone }], total: 1 });
  await expect(api.product.getById.query({ zone, id: first.id })).resolves.toMatchObject({ id: first.id, zone });
  const [storedZone] = await db.select({ zone: products.zone }).from(products).where(eq(products.id, first.id));
  expect(storedZone.zone).toBe(savedZone);
  for (const hidden of [nonLocal, mismatchedProduct, mismatchedStore]) {
    await expect(api.product.getById.query({ zone, id: hidden.id })).resolves.toBeNull();
  }
  await expect(api.product.getById.query({ zone: nearbySpelling, id: nonLocal.id }))
    .resolves.toMatchObject({ id: nonLocal.id, zone: nearbySpelling });

  const canonicalCategory = "Clothing & Fashion";
  const legacyCategory = "\tCLOTHING-FASHION\u00a0";
  const [alias, canonical, bookAlias, accented, dotted, extraSpace] = await db.insert(products).values([
    { ...listing, storeId: local.id, zone, category: legacyCategory, orderCount: 6 },
    { ...listing, storeId: local.id, zone, category: canonicalCategory, orderCount: 5 },
    { ...listing, storeId: local.id, zone, category: "BooKs & Stationery", orderCount: 3 },
    { ...listing, storeId: local.id, zone, category: "Clôthing & Fashion", orderCount: 100 },
    { ...listing, storeId: local.id, zone, category: "Clothİng & Fashion", orderCount: 100 },
    { ...listing, storeId: local.id, zone, category: "Clothing  & Fashion", orderCount: 100 },
  ]).$returningId();
  await expect(api.product.listActive.query({ zone, storeId: local.id })).resolves.toMatchObject({
    products: [
      { id: alias.id, category: canonicalCategory }, { id: canonical.id, category: canonicalCategory },
      { id: bookAlias.id, category: "Books & Stationery" }, { id: first.id }, { id: second.id },
    ],
    total: 5,
  });
  await expect(api.product.listActive.query({ zone, category: canonicalCategory, limit: 1 })).resolves.toMatchObject({
    products: [{ id: alias.id, category: canonicalCategory }],
    total: 2,
  });
  await expect(api.product.listActive.query({ zone, category: " clothing-fashion ", limit: 1, offset: 1 }))
    .resolves.toMatchObject({ products: [{ id: canonical.id, category: canonicalCategory }], total: 2 });
  await expect(api.product.getById.query({ zone, id: alias.id }))
    .resolves.toMatchObject({ id: alias.id, category: canonicalCategory });
  for (const hidden of [accented, dotted, extraSpace]) {
    await expect(api.product.getById.query({ zone, id: hidden.id })).resolves.toBeNull();
  }
  await expect(api.product.listActive.query({ zone, category: "Clôthing & Fashion" }))
    .rejects.toMatchObject({ data: { code: "BAD_REQUEST" } });
  const [storedCategory] = await db.select({ category: products.category }).from(products).where(eq(products.id, alias.id));
  expect(storedCategory.category).toBe(legacyCategory);
});
