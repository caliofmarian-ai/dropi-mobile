import type { Express, Request, Response } from "express";
import { and, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { renderMarketplacePhoto as renderCommunityOfferPhoto } from "./marketplace-photo";
import { p2pCommunityListings, p2pListingMedia } from "../drizzle/p2p-schema";
import { p2pMediaSource, publicCommunityOfferPhotoUris } from "../lib/p2p-media-url";
import { MARKETPLACE_MAX_IMAGE_BYTES, MARKETPLACE_MAX_LISTING_IMAGES } from "../shared/marketplace-policy";
import { sdk } from "./_core/sdk";
import { getDb } from "./db";
import { communityOfferCategoryEligible, communityOfferTitleEligible, communityOfferZoneEligible, hasValidCommunityOfferPrice } from "./p2p-policy";
import { evaluateRbacAccess } from "./rbac-policy";

export function p2pMediaPath(mediaUid: string): string {
  return `/api/p2p-media/${mediaUid}`;
}

type OfferGallery = { id: number; ownerId: number; imageUrls: unknown };
type GalleryDatabase = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">;

export async function readAttachedCommunityOfferGalleries(database: GalleryDatabase, listings: readonly OfferGallery[]) {
  const galleries = listings.map(({ id, ownerId, imageUrls }) => ({
    id, ownerId, paths: publicCommunityOfferPhotoUris(imageUrls, ""),
  }));
  const prefix = p2pMediaPath("").length;
  const mediaUids = [...new Set(galleries.flatMap(({ paths }) =>
    paths.map((path) => path.slice(prefix).toLowerCase())))];
  if (mediaUids.length === 0) return new Map<number, string[]>();

  // Read only attachment metadata for the bounded paths on this page.
  const attachments = await database.select({
    mediaUid: p2pListingMedia.mediaUid,
    listingId: p2pListingMedia.listingId,
    ownerId: p2pListingMedia.ownerId,
  }).from(p2pListingMedia).where(and(
    inArray(p2pListingMedia.mediaUid, mediaUids),
    gt(p2pListingMedia.byteLength, 0),
    lte(p2pListingMedia.byteLength, MARKETPLACE_MAX_IMAGE_BYTES),
  ));
  const byPath = new Map(attachments.map((row) => [p2pMediaPath(row.mediaUid).toLowerCase(), row]));
  return new Map(galleries.map(({ id, ownerId, paths }) => [id, paths.filter((path) => {
    const attachment = byPath.get(path.toLowerCase());
    return attachment?.listingId === id && attachment.ownerId === ownerId;
  })]));
}

export function sellerCommunityOfferPhotoUris(imageUrls: unknown, attachedPaths: readonly string[]) {
  if (!Array.isArray(imageUrls)) return null;
  const unusedAttachments = new Set(attachedPaths.map((path) => path.toLowerCase()));
  return imageUrls.flatMap((url) => {
    const source = p2pMediaSource(url, null, "");
    if (!source) return [];
    // Historical external photos continue to open without session credentials.
    return /^https?:\/\//i.test(source.uri) || unusedAttachments.delete(source.uri.toLowerCase()) ? [source.uri] : [];
  }).slice(0, MARKETPLACE_MAX_LISTING_IMAGES);
}

async function authenticateOptional(req: Request) {
  try {
    return await sdk.authenticateRequest(req);
  } catch {
    return null;
  }
}

export const COMMUNITY_OFFER_PHOTO_CONTENT_TYPE = "image/webp";

export { renderMarketplacePhoto as renderCommunityOfferPhoto } from "./marketplace-photo";

export function decodeStoredCommunityOfferPhoto({ byteLength, dataBase64 }: {
  byteLength: number;
  dataBase64: string;
}): Buffer | null {
  if (byteLength <= 0 || byteLength > MARKETPLACE_MAX_IMAGE_BYTES ||
      dataBase64.length > 4 * Math.ceil(byteLength / 3)) {
    return null;
  }

  const buffer = Buffer.from(dataBase64, "base64");
  return buffer.length === byteLength ? buffer : null;
}

export function registerP2pMediaRoutes(app: Express): void {
  app.get("/api/p2p-media/:mediaUid", async (req: Request, res: Response) => {
    // A public offer can close before its expiry. Every new photo request must
    // use the current listing state, including requests that follow a denial.
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const mediaUid = String(req.params.mediaUid || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(mediaUid)) {
        res.status(404).end();
        return;
      }

      const db = await getDb();
      if (!db) {
        res.status(503).json({ error: "Database unavailable" });
        return;
      }

      const [row] = await db
        .select({
          mediaUid: p2pListingMedia.mediaUid,
          ownerId: p2pListingMedia.ownerId,
          listingOwnerId: p2pCommunityListings.ownerId,
          imageUrls: p2pCommunityListings.imageUrls,
          byteLength: p2pListingMedia.byteLength,
          dataBase64: p2pListingMedia.dataBase64,
          listingStatus: p2pCommunityListings.status,
          categoryEligible: communityOfferCategoryEligible,
          titleEligible: communityOfferTitleEligible,
          hasOperatingZone: communityOfferZoneEligible,
          offerType: p2pCommunityListings.offerType,
          fixedPrice: p2pCommunityListings.fixedPrice,
          currency: p2pCommunityListings.currency,
          unexpired: gt(p2pCommunityListings.expiresAt, sql`CURRENT_TIMESTAMP`).mapWith(Number),
        })
        .from(p2pListingMedia)
        .innerJoin(p2pCommunityListings, eq(p2pListingMedia.listingId, p2pCommunityListings.id))
        .where(eq(p2pListingMedia.mediaUid, mediaUid))
        .limit(1);

      if (!row || row.ownerId !== row.listingOwnerId) {
        res.status(404).end();
        return;
      }

      const publicReadable = row.listingStatus === "approved" && row.categoryEligible === 1 && row.titleEligible === 1 &&
        row.hasOperatingZone === 1 && row.unexpired === 1 &&
        hasValidCommunityOfferPrice(row) &&
        publicCommunityOfferPhotoUris(row.imageUrls, "").some(
          (path) => path.toLowerCase() === p2pMediaPath(row.mediaUid).toLowerCase(),
        );

      if (!publicReadable) {
        const user = await authenticateOptional(req);
        if (!user) {
          res.status(401).end();
          return;
        }

        const canPreviewAsSeller = Number(user.id) === Number(row.ownerId) && evaluateRbacAccess(user, {
          channels: ["C1"],
          roles: ["customer"],
          allowPlatformAdmin: false,
        }).allowed;
        const canPreviewAsReviewer = evaluateRbacAccess(user, {
          channels: ["ADMIN"],
          roles: ["system_administrator"],
        }).allowed;
        if (!canPreviewAsSeller && !canPreviewAsReviewer) {
          res.status(403).end();
          return;
        }
      }

      const buffer = decodeStoredCommunityOfferPhoto(row);
      if (!buffer) {
        res.status(500).json({ error: "Stored media integrity mismatch" });
        return;
      }

      const photo = await renderCommunityOfferPhoto(buffer);
      res.setHeader("Content-Type", COMMUNITY_OFFER_PHOTO_CONTENT_TYPE);
      res.setHeader("Content-Length", String(photo.length));
      res.setHeader("Content-Disposition", "inline");
      res.status(200).send(photo);
    } catch (error) {
      console.error("[P2P_MEDIA] media read failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "Media unavailable" });
    }
  });
}
