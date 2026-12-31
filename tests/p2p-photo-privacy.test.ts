import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Request } from "express";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { MARKETPLACE_MAX_IMAGE_BYTES } from "../shared/marketplace-policy";
import { registerP2pMediaRoutes } from "../server/p2p-media";
import type { P2pOfferType } from "../server/p2p-policy";

const { getDb, authenticateRequest } = vi.hoisted(() => ({
  getDb: vi.fn(),
  authenticateRequest: vi.fn(),
}));
vi.mock("../server/db", () => ({ getDb }));
vi.mock("../server/_core/sdk", () => ({ sdk: { authenticateRequest } }));

const app = express();
registerP2pMediaRoutes(app);
const server = createServer(app);
let url: string;
const seller = { id: 11, role: "user", channel: "C1", dropiRole: "customer", isActive: true };
const moderator = { id: 12, role: "user", channel: "ADMIN", dropiRole: "system_administrator", isActive: true };
const mediaUid = "cf5ec51d-9e2f-4199-93c0-7deabdf5dedb";
const metadataMarker = "Synthetic device owner";

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/p2p-media/${mediaUid}`;
  authenticateRequest.mockImplementation(async (request: Request) => {
    if (request.headers.authorization === "Bearer owner") return seller;
    if (request.headers.authorization === "Bearer reviewer") return { ...moderator, role: "admin" };
    if (request.headers.authorization === "Bearer other") return { ...seller, id: 13 };
    throw new Error("No session");
  });
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

function storedPhoto(buffer: Buffer, changes: {
  listingStatus?: string;
  categoryEligible?: number | null;
  titleEligible?: number;
  hasOperatingZone?: number;
  unexpired?: number;
  byteLength?: number;
  listingOwnerId?: number;
  imageUrls?: string[];
  offerType?: P2pOfferType;
  fixedPrice?: string | null;
  currency?: string;
} = {}) {
  const row = {
    mediaUid, byteLength: buffer.length, dataBase64: buffer.toString("base64"),
    listingStatus: "approved", categoryEligible: 1, titleEligible: 1, hasOperatingZone: 1, ownerId: 11, listingOwnerId: 11,
    imageUrls: [`/api/p2p-media/${mediaUid}`], unexpired: 1,
    offerType: "donation", fixedPrice: null, currency: "RON", ...changes,
  };
  getDb.mockResolvedValue({
    select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => [row] }) }) }) }),
  });
}

function pixels() {
  return sharp({ create: { width: 60, height: 24, channels: 4, background: { r: 230, g: 40, b: 40, alpha: 0.6 } } });
}

it("removes EXIF from an approved JPEG and keeps the apparent orientation", async () => {
  const source = await pixels()
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { Artist: metadataMarker } })
    .jpeg().toBuffer();
  expect((await sharp(source).metadata()).orientation).toBe(6);
  expect(source.includes(metadataMarker)).toBe(true);
  storedPhoto(source);

  const response = await fetch(url);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/webp");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const delivered = Buffer.from(await response.arrayBuffer());
  expect(Number(response.headers.get("content-length"))).toBe(delivered.length);
  expect(delivered.includes(metadataMarker)).toBe(false);
  const metadata = await sharp(delivered).metadata();
  expect(metadata).toMatchObject({ format: "webp", width: 24, height: 60 });
  expect(metadata.exif).toBeUndefined();
  expect(metadata.icc).toBeUndefined();
});

it("removes XMP from stored WebP without losing transparency", async () => {
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" dc:creator="${metadataMarker}"/></rdf:RDF></x:xmpmeta>`;
  const source = await pixels().withXmp(xmp).webp().toBuffer();
  expect((await sharp(source).metadata()).xmp).toBeDefined();
  storedPhoto(source);
  const response = await fetch(url);
  expect(response.status).toBe(200);
  const delivered = Buffer.from(await response.arrayBuffer());
  const metadata = await sharp(delivered).metadata();
  expect(metadata).toMatchObject({ hasAlpha: true, width: 60, height: 24 });
  expect(metadata.xmp).toBeUndefined();
  expect(delivered.includes(metadataMarker)).toBe(false);
});

it("keeps pending and expired photos restricted and returns a usable PNG preview to authorized roles", async () => {
  const source = await pixels().png().toBuffer();
  storedPhoto(source, { listingStatus: "pending_review" });
  expect((await fetch(url)).status).toBe(401);
  expect((await fetch(url, { headers: { authorization: "Bearer other" } })).status).toBe(403);
  for (const role of ["owner", "reviewer"]) {
    const response = await fetch(url, { headers: { authorization: `Bearer ${role}` } });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const delivered = Buffer.from(await response.arrayBuffer());
    expect(await sharp(delivered).metadata()).toMatchObject({ format: "webp", hasAlpha: true });
  }
  storedPhoto(source, { unexpired: 0 });
  expect((await fetch(url)).status).toBe(401);
});

it("uses the current seller and moderation roles for private previews", async () => {
  const source = await pixels().png().toBuffer();
  storedPhoto(source, { listingStatus: "pending_review" });
  const readAs = (role: string) => fetch(url, { headers: { Authorization: `Bearer ${role}` } });

  for (const change of [{ channel: "C2" }, { dropiRole: "merchant" }, { isActive: false }]) {
    authenticateRequest.mockResolvedValueOnce({ ...seller, ...change });
    expect((await readAs("owner")).status).toBe(403);
  }
  const restoredSeller = await readAs("owner");
  expect(restoredSeller.status).toBe(200);
  await restoredSeller.arrayBuffer();

  authenticateRequest.mockResolvedValueOnce({ ...moderator, dropiRole: "audit_manager" });
  expect((await readAs("reviewer")).status).toBe(403);
  authenticateRequest.mockResolvedValueOnce(moderator);
  const restoredModerator = await readAs("reviewer");
  expect(restoredModerator.status).toBe(200);
  await restoredModerator.arrayBuffer();
});

it("rechecks a previously public photo when its offer closes, expires or has an unreadable title", async () => {
  const source = await pixels().png().toBuffer();
  storedPhoto(source);
  const published = await fetch(url);
  expect(published.status).toBe(200);
  expect(published.headers.get("cache-control")).toBe("private, no-store");
  const etag = published.headers.get("etag");
  expect(etag).toBeTruthy();
  await published.arrayBuffer();

  for (const change of [{ listingStatus: "closed" }, { unexpired: 0 }, { titleEligible: 0 }]) {
    storedPhoto(source, change);
    const signedOut = await fetch(url, { headers: { "If-None-Match": etag! } });
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.get("cache-control")).toBe("private, no-store");
    expect(await signedOut.text()).toBe("");

    for (const role of ["owner", "reviewer"]) {
      const preview = await fetch(url, { headers: { Authorization: `Bearer ${role}` } });
      expect(preview.status).toBe(200);
      expect(preview.headers.get("cache-control")).toBe("private, no-store");
      await preview.arrayBuffer();
    }
  }
});

it("keeps a removed gallery photo private and preserves authorized previews", async () => {
  const source = await pixels().png().toBuffer();
  storedPhoto(source, { imageUrls: [`/api/p2p-media/${mediaUid.toUpperCase()}`] });
  const published = await fetch(url);
  expect(published.status).toBe(200);
  const etag = published.headers.get("etag")!;
  await published.arrayBuffer();

  storedPhoto(source, { imageUrls: [`https://example.invalid/api/p2p-media/${mediaUid}`] });
  const revoked = await fetch(url, { headers: { "If-None-Match": etag } });
  expect(revoked.status).toBe(401);
  expect(revoked.headers.get("cache-control")).toBe("private, no-store");
  await expect(fetch(url, { headers: { Authorization: "Bearer other" } })).resolves.toMatchObject({ status: 403 });
  for (const role of ["owner", "reviewer"]) {
    const preview = await fetch(url, { headers: { Authorization: `Bearer ${role}` } });
    expect(preview.status).toBe(200);
    await preview.arrayBuffer();
  }
});

it("does not return a photo whose stored owner differs from the listing owner", async () => {
  storedPhoto(await pixels().png().toBuffer(), { listingOwnerId: 13 });
  await expect(fetch(url)).resolves.toMatchObject({ status: 404 });
  await expect(fetch(url, { headers: { Authorization: "Bearer reviewer" } })).resolves.toMatchObject({ status: 404 });
});

it("keeps a fixed-price photo in authorized previews when the stored price is invalid", async () => {
  const source = await pixels().png().toBuffer();
  storedPhoto(source, { offerType: "fixed_price", fixedPrice: "12.35", currency: "EUR" });
  const published = await fetch(url);
  expect(published.status).toBe(200);
  await published.arrayBuffer();
  storedPhoto(source, { offerType: "fixed_price", fixedPrice: "12.35", currency: "BTC" });
  await expect(fetch(url)).resolves.toMatchObject({ status: 401 });
  await expect(fetch(url, { headers: { Authorization: "Bearer other" } })).resolves.toMatchObject({ status: 403 });
  for (const role of ["owner", "reviewer"]) {
    const preview = await fetch(url, { headers: { Authorization: `Bearer ${role}` } });
    expect(preview.status).toBe(200);
    await preview.arrayBuffer();
  }
});

it("returns unavailable when stored bytes cannot be decoded instead of returning the original file", async () => {
  const source = Buffer.from("Synthetic undecodable photo");
  storedPhoto(source);
  const response = await fetch(url);
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Media unavailable" });
  storedPhoto(source, { byteLength: source.length - 1 });
  const mismatch = await fetch(url);
  expect(mismatch.status).toBe(500);
  expect(await mismatch.json()).toEqual({ error: "Stored media integrity mismatch" });
  storedPhoto(source, { byteLength: MARKETPLACE_MAX_IMAGE_BYTES + 1 });
  const oversized = await fetch(url);
  expect(oversized.status).toBe(500);
  expect(await oversized.json()).toEqual({ error: "Stored media integrity mismatch" });
});

it("keeps an otherwise public gallery private when the offer lacks an operating zone", async () => {
  storedPhoto(await pixels().png().toBuffer(), { hasOperatingZone: 0 });
  const denied = await fetch(url);
  expect(denied.status).toBe(401);
  expect(denied.headers.get("cache-control")).toBe("private, no-store");
  await expect(fetch(url, { headers: { Authorization: "Bearer other" } })).resolves.toMatchObject({ status: 403 });
  for (const role of ["owner", "reviewer"]) {
    const preview = await fetch(url, { headers: { Authorization: `Bearer ${role}` } });
    expect(preview.status).toBe(200);
    await preview.arrayBuffer();
  }
});

it.each([0, null])("keeps photos private when the listing has no eligible category (%s)", async (categoryEligible) => {
  storedPhoto(await pixels().png().toBuffer(), { categoryEligible });
  await expect(fetch(url)).resolves.toMatchObject({ status: 401 });
  await expect(fetch(url, { headers: { Authorization: "Bearer other" } })).resolves.toMatchObject({ status: 403 });
  for (const role of ["owner", "reviewer"]) {
    const preview = await fetch(url, { headers: { Authorization: `Bearer ${role}` } });
    expect(preview.status).toBe(200);
    await preview.arrayBuffer();
  }
});
