import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { communityOfferPhotoLabel, p2pMediaSource, publicCommunityOfferPhotoUris } from "../lib/p2p-media-url";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("P2P listing media is persisted in its own canonical DB table", () => {
  const schema = source("drizzle/p2p-schema.ts");
  const migration = source("drizzle/0020_p2p_db_media.sql");
  assert.match(schema, /p2pListingMedia/);
  assert.match(schema, /dataBase64: longtext/);
  assert.match(migration, /CREATE TABLE `p2pListingMedia`/);
  assert.match(migration, /`dataBase64` longtext NOT NULL/);
});

test("Community Offer media persistence is atomic and no longer requires Forge storage", () => {
  const router = source("server/p2p-router.ts");
  assert.doesNotMatch(router, /storagePut|BUILT_IN_FORGE_API/);
  assert.match(router, /prepareListingImages/);
  assert.match(router, /await db\.transaction\(async \(tx\)/);
  assert.match(router, /tx\.insert\(p2pListingMedia\)/);
  assert.match(router, /p2pMediaPath\(image\.mediaUid\)/);
  assert.match(router, /mediaStorage: "dropi_db"/);
});

test("P2P media route is public only for approved unexpired listings", () => {
  const route = source("server/p2p-media.ts");
  const index = source("server/_core/index.ts");
  assert.match(index, /registerP2pMediaRoutes\(app\)/);
  assert.match(route, /row\.listingStatus === "approved"/);
  assert.match(route, /unexpired: gt\(p2pCommunityListings\.expiresAt, sql`CURRENT_TIMESTAMP`\)\.mapWith\(Number\)/);
  assert.match(route, /row\.unexpired === 1/);
  assert.match(route, /sdk\.authenticateRequest/);
  assert.match(route, /Number\(user\.id\) === Number\(row\.ownerId\) && evaluateRbacAccess\(user, \{\s*channels: \["C1"\],\s*roles: \["customer"\],\s*allowPlatformAdmin: false,/);
  assert.match(route, /evaluateRbacAccess\(user, \{\s*channels: \["ADMIN"\],\s*roles: \["system_administrator"\],/);
  assert.match(route, /"private, no-store"/);
});

test("P2P moderation requests protected media with the authenticated session token", () => {
  const moderation = source("app/admin/p2p-moderation.tsx");
  assert.match(moderation, /const \{ user, token \} = useDropiAuth\(\)/);
  assert.match(moderation, /p2pMediaSource\(url, token, apiBaseUrl\)/);
  assert.match(moderation, /<ModerationPhotoPreview\s+url=\{preview\.url\}\s+token=\{token\}\s+apiBaseUrl=\{apiBaseUrl\}/);
});

test("only the canonical DROPi media route receives the moderator session token", () => {
  const apiBaseUrl = "https://api.dropi.example";
  const mediaPath = "/api/p2p-media/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const uri = `${apiBaseUrl}${mediaPath}`;
  const token = "test-session";
  const authenticated = { uri, headers: { Authorization: "Bearer test-session" } };

  assert.deepEqual(p2pMediaSource(mediaPath, token, `${apiBaseUrl}/`), authenticated);
  assert.deepEqual(p2pMediaSource(uri, token, apiBaseUrl), authenticated);
  assert.deepEqual(p2pMediaSource(mediaPath, null, apiBaseUrl), { uri });

  for (const url of [
    `https://legacy.example${mediaPath}`,
    `${apiBaseUrl}.example${mediaPath}`,
    `${apiBaseUrl}/photos/legacy.jpg`,
  ]) {
    assert.deepEqual(p2pMediaSource(url, token, apiBaseUrl), { uri: url });
  }

  assert.equal(p2pMediaSource("file:///private/photo.jpg", token, apiBaseUrl), null);
  assert.equal(p2pMediaSource(null, token, apiBaseUrl), null);
});

test("moderators can open complete photo evidence and close it with Android Back", () => {
  const moderation = source("app/admin/p2p-moderation.tsx");
  assert.match(moderation, /onOpen=\{\(\) => setPreview/);
  assert.match(moderation, /<Modal[^>]*onRequestClose=\{onClose\}/);
  assert.match(moderation, /import \{ Image \} from "expo-image"/);
  assert.match(moderation, /contentFit="contain"/);
  assert.equal([...moderation.matchAll(/<Image\s[^>]*source=\{source\}\s+cachePolicy="none"/g)].length, 2);
  assert.match(moderation, /onError=\{\(\) => setFailed\(true\)\}/);
  assert.match(moderation, /Photo unavailable/);
});

test("the stored first photo is identified in both moderation views", () => {
  const moderation = source("app/admin/p2p-moderation.tsx");
  assert.equal(communityOfferPhotoLabel(1), "Primary photo");
  assert.equal(communityOfferPhotoLabel(2), "Item photo 2");
  assert.match(moderation, /images\.map\(\(url, index\) => \([\s\S]*?number=\{index \+ 1\}/);
  assert.match(moderation, /function ModerationPhotoThumbnail[\s\S]*?const label = communityOfferPhotoLabel\(number\)[\s\S]*?\{label\}/);
  const preview = moderation.slice(
    moderation.indexOf("function ModerationPhotoPreview("),
    moderation.indexOf("export default function P2pModerationScreen"),
  );
  assert.match(preview, /const label = communityOfferPhotoLabel\(number\)/);
  assert.match(preview, /accessibilityRole="header"[^>]*>\s*Offer #\{listingId\}/);
  assert.match(preview, /\{total > 1 \? `\$\{label\} · \$\{number\}\/\$\{total\}` : label\}/);
  assert.match(moderation, /onOpen=\{\(\) => setPreview\(\{ listingId: listing\.id,/);
  assert.match(moderation, /if \(url\) setPreview\(\{ \.\.\.preview, url, number \}\)/);
  assert.match(moderation, /preview && previewAvailable && \(\s*<ModerationPhotoPreview[^>]*listingId=\{preview\.listingId\}/);
});

test("a failed moderation photo can retry the same scoped source inside the preview", () => {
  const moderation = source("app/admin/p2p-moderation.tsx");
  const preview = moderation.slice(
    moderation.indexOf("function ModerationPreviewImage("),
    moderation.indexOf("function ModerationPhotoPreview("),
  );
  assert.match(preview, /p2pMediaSource\(url, token, apiBaseUrl\)/);
  assert.match(preview, /source=\{source\}[\s\S]*?cachePolicy="none"[\s\S]*?onError=\{\(\) => setLoadState\("failed"\)\}/);
  assert.match(preview, /Photo unavailable[\s\S]*?\{source && \([\s\S]*?onPress=\{\(\) => setLoadState\("loading"\)\}[\s\S]*?Retry photo/);
  assert.doesNotMatch(preview, /refetch\(|mutate\(|mutateAsync\(/);
});

test("the enlarged moderation photo must still belong to an item in the current queue", () => {
  const moderation = source("app/admin/p2p-moderation.tsx");
  assert.match(moderation, /const offers = queueReady \? pending\.data : \[\]/);
  assert.match(moderation, /previewImages = offers\.find\(\(listing\) => listing\.id === preview\?\.listingId\)\?\.imageUrls/);
  assert.match(moderation, /preview\.token === token && previewImages\[preview\.number - 1\] === preview\.url/);
  assert.match(moderation, /setPreview\(\{ listingId: listing\.id, url, number: index \+ 1, token \}\)/);
  assert.match(moderation, /if \(!preview \|\| !previewAvailable \|\| !mounted\.current \|\| !isCurrentSession\(token\)\) return;/);
  assert.match(moderation, /if \(url\) setPreview\(\{ \.\.\.preview, url, number \}\)/);
  assert.match(moderation, /disabled=\{number <= 1\}[\s\S]*?onPhotoChange\(number - 1\)/);
  assert.match(moderation, /disabled=\{number >= total\}[\s\S]*?onPhotoChange\(number \+ 1\)/);
  assert.match(moderation, /onPhotoChange=\{showPreviewPhoto\}/);
  assert.match(moderation, /if \(!previewAvailable\) setPreview\(null\)/);
  assert.match(moderation, /preview && previewAvailable && \([\s\S]*?<ModerationPhotoPreview/);
});

test("offer history loads protected item photos with the owner session at the configured API", () => {
  const base = "https://dropi.example.invalid";
  const path = "/api/p2p-media/12345678-1234-1234-1234-123456789abc";
  const token = "synthetic-session";
  for (const value of [path, base + path]) {
    assert.deepEqual(p2pMediaSource(value, token, base), { uri: base + path, headers: { Authorization: `Bearer ${token}` } });
  }
  const legacy = "https://images.example.invalid" + path;
  assert.deepEqual(p2pMediaSource(legacy, token, base), { uri: legacy });
  assert.equal(p2pMediaSource("//images.example.invalid" + path, token, base), null);
  const form = source("app/p2p.tsx");
  assert.match(form, /<OfferHistoryPhotos urls=\{offer\.imageUrls\}/);
  assert.match(form, /p2pMediaSource\(url, token, getApiBaseUrl\(\)\)/);
});

test("seller history displays submitted photos in order and retries only a failed image", () => {
  const form = source("app/p2p.tsx");
  const gallery = form.slice(form.indexOf("function OfferHistoryPhoto("), form.indexOf("export default function P2pScreen()"));

  assert.match(gallery, /communityOfferPhotoLabel\(number\)/);
  assert.match(gallery, /urls\.slice\(0, expanded \? MARKETPLACE_MAX_LISTING_IMAGES : 1\)/);
  assert.match(gallery, /photos\.map\(\(url, index\) => [^\n]+number=\{index \+ 1\}/);
  assert.match(gallery, /source=\{source\}\s+cachePolicy="none"[\s\S]*?onError=\{\(\) => setFailedSource\(source\)\}/);
  assert.match(gallery, /Photo unavailable[\s\S]*?onPress=\{\(\) => setFailedSource\(null\)\}/);
  assert.doesNotMatch(gallery, /mutate|refetch/);
});
test("public offer details use only bounded and distinct DROPi photo URLs", () => {
  const base = "https://dropi.example.invalid";
  const paths = [1, 2, 3, 4].map(number => `/api/p2p-media/3d000000-0000-4000-8000-00000000000${number}`);
  assert.deepEqual(publicCommunityOfferPhotoUris([
    `https://outside.example.invalid${paths[0]}`, `//dropi.example.invalid${paths[0]}`,
    null, "file:///tmp/test-photo.jpg", `${base}${paths[0]}?private=1`,
    paths[0], base + paths[0], base + paths[0].toUpperCase(), base + paths[1], paths[2], paths[3],
  ], base + "/"), paths.slice(0, 3).map(path => base + path));
  assert.deepEqual(publicCommunityOfferPhotoUris([paths[0].toUpperCase(), paths[0], paths[1]], base),
    [base + paths[0].toUpperCase(), base + paths[1]]);
  assert.deepEqual(publicCommunityOfferPhotoUris(null, base), []);
});
