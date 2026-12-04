import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import bcrypt from "bcryptjs";
import { createTRPCClient, httpLink } from "@trpc/client";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import superjson from "superjson";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createContext } from "../../server/_core/context";
import { sendPlatformEmail } from "../../server/_core/mail";
import { hashOneTimeCode } from "../../server/account-lifecycle";
import { createUser, getUserById } from "../../server/db";
import { appRouter, type AppRouter } from "../../server/routers";

// Capture outbound test mail. HTTP, sessions, the router and the migrated SQL database are real.
vi.mock("../../server/_core/mail", async (original) => ({
  ...(await original<typeof import("../../server/_core/mail")>()), sendPlatformEmail: vi.fn(),
}));
const mail = vi.mocked(sendPlatformEmail);
const app = express();
app.use(express.json());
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

function client(token?: string) {
  const { port } = server.address() as AddressInfo;
  return createTRPCClient<AppRouter>({ links: [httpLink({
    url: `http://127.0.0.1:${port}/api/trpc`, transformer: superjson,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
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
  const registration = await client().dropiAuth.register.mutate({ name: "QA customer", email, password, dropiRole: "customer", channel: "C1" });
  expect(registration.token).toBeTruthy();
  expectAccountProfile(registration.user, email);
  const account = client(registration.token!);
  expectAccountProfile(await account.dropiAuth.me.query(), email);
  expectAccountProfile(await account.auth.me.query(), email);
  expect(await client().auth.me.query()).toBeNull();
  const updated = await account.dropiAuth.updateProfile.mutate({ name: "Updated QA customer" });
  expectAccountProfile(updated, email);
  expect(updated?.name).toBe("Updated QA customer");
  if (!firstDeliverySucceeds) {
    expect((await getUserById(registration.user!.id))?.emailVerifyToken).toBeNull();
    await account.dropiAuth.resendVerificationCode.mutate();
  }
  const message = mail.mock.lastCall?.[0];
  expect(message?.to).toBe(email);
  const code = message?.html.match(/>\s*(\d{6})\s*<\//)?.[1];
  expect(code).toBeTruthy();
  const user = await getUserById(registration.user!.id);
  expect(user?.emailVerifyToken).toEqual(hashOneTimeCode("email-verification", code!));
  expect(user?.emailVerifyExpires!.getTime()).toBeGreaterThan(Date.now());
  expect((await account.dropiAuth.verifyEmail.mutate({ code: code! })).success).toBe(true);
  await account.dropiAuth.logout.mutate();
  const login = await client().dropiAuth.login.mutate({ identifier: email, password });
  expectAccountProfile(login.user, email);
  expect(login.user?.id).toBe(registration.user!.id);
  expect((await client(login.token).dropiAuth.me.query())?.emailVerified).toBeTruthy();
  expect(await getUserById(registration.user!.id)).toMatchObject({ emailVerifyToken: null, emailVerifyExpires: null });
});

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
  const viewing = await admin.adminAuth.phantomLogin.mutate({ targetUserId: customer.id });
  expectAccountProfile(viewing.user, email);
  expect(viewing.user).toMatchObject({ id: customer.id, dropiRole: "customer", channel: "C1" });
  const returned = await client(viewing.token).adminAuth.exitPhantom.mutate();
  expectAccountProfile(returned.user, adminEmail);
  expect(returned.user).toMatchObject({ id: login.user.id, dropiRole: "system_administrator", channel: "ADMIN" });
});
