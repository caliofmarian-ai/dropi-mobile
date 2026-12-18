import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import bcrypt from "bcryptjs";
import { createTRPCClient, httpLink } from "@trpc/client";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { eq } from "drizzle-orm";
import superjson from "superjson";
import { expect, it } from "vitest";
import { dropiAccountMedia } from "../../drizzle/account-media-schema";
import { users, verifications } from "../../drizzle/schema";
import { verificationEvidenceAttachments } from "../../drizzle/verification-evidence-schema";
import { createContext } from "../../server/_core/context";
import { createUser, getDb, getUserById } from "../../server/db";
import { registerDropiMediaRoutes } from "../../server/dropi-media";
import { appRouter, type AppRouter } from "../../server/routers";

it("erases the subject's username and media through the signed-in account endpoint", async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toBe("/dropi_privacy_qa");
  const db = (await getDb())!;
  const password = randomUUID();
  const email = `privacy-${randomUUID()}@example.invalid`;
  const fixture = { email, name: "Privacy QA", passwordHash: await bcrypt.hash(password, 4), dropiRole: "customer", channel: "C1" };
  const subject = await createUser(fixture);
  const control = await createUser({ ...fixture, email: `control-${email}` });
  const username = `qa-${randomUUID()}`;
  await db.update(users).set({ username }).where(eq(users.id, subject.id));

  const bytes = Buffer.from("isolated privacy test");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const file = { fileName: "fixture.png", contentType: "image/png", byteLength: bytes.length, sha256 };
  const photo = { ...file, sourceKey: "qa", dataBase64: bytes.toString("base64"), purpose: "profile_photo" as const };
  const photoId = randomUUID();
  const verificationId = randomUUID();
  const controlPhotoId = randomUUID();
  await db.insert(dropiAccountMedia).values([
    { ...photo, ownerId: subject.id, mediaUid: photoId },
    { ...photo, ownerId: subject.id, purpose: "verification_document", mediaUid: verificationId },
    { ...photo, ownerId: control.id, mediaUid: controlPhotoId },
  ]);
  const [verification] = await db.insert(verifications).values({ userId: subject.id, documentType: "other" });
  await db.insert(verificationEvidenceAttachments).values({ ...file, mediaUid: verificationId, verificationId: verification.insertId });

  const app = express();
  app.use(express.json());
  registerDropiMediaRoutes(app);
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    function client(token?: string) {
      return createTRPCClient<AppRouter>({ links: [httpLink({
        url: `${base}/api/trpc`, transformer: superjson,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })] });
    }
    const photoUrl = (uid: string) => `${base}/api/dropi-media/profile/${uid}/${sha256}`;
    expect((await fetch(photoUrl(photoId))).status).toBe(200);
    const { token } = await client().dropiAuth.login.mutate({ identifier: email, password });
    const result = await client(token).privacy.eraseAccount.mutate({ confirm: "ERASE_MY_DROPI_ACCOUNT", currentPassword: password });
    expect(result.success).toBe(true);
    expect(await getUserById(subject.id)).toMatchObject({ isActive: false, email: null, username: null, passwordHash: null });
    expect(await db.select().from(dropiAccountMedia).where(eq(dropiAccountMedia.ownerId, subject.id))).toHaveLength(0);
    expect(await db.select().from(verificationEvidenceAttachments).where(eq(verificationEvidenceAttachments.mediaUid, verificationId))).toHaveLength(0);
    expect((await fetch(photoUrl(photoId))).status).toBe(404);
    expect((await fetch(photoUrl(controlPhotoId))).status).toBe(200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
