import { MARKETPLACE_MAX_LISTING_IMAGES } from "../shared/marketplace-policy";

const P2P_MEDIA_PATH = /^\/api\/p2p-media\/[0-9a-f-]{36}$/i;

function firstPartyP2pMediaUri(value: unknown, apiBaseUrl: string) {
  if (typeof value !== "string") return null;

  const uri = value.trim();
  const base = apiBaseUrl.replace(/\/+$/, "");
  const path = base && uri.startsWith(`${base}/`) ? uri.slice(base.length) : uri;
  return P2P_MEDIA_PATH.test(path) ? `${base}${path}` : null;
}

export function communityOfferPhotoLabel(number: number) {
  return number === 1 ? "Primary photo" : `Item photo ${number}`;
}

export function publicCommunityOfferPhotoUris(values: unknown, apiBaseUrl: string) {
  if (!Array.isArray(values)) return [];
  const uris: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const uri = firstPartyP2pMediaUri(value, apiBaseUrl);
    if (!uri) continue;
    // The photo route treats path and UUID case variants as the same attachment.
    const key = uri.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uris.push(uri);
    if (uris.length === MARKETPLACE_MAX_LISTING_IMAGES) break;
  }
  return uris;
}

export function p2pMediaSource(value: unknown, token: string | null, apiBaseUrl: string) {
  const firstPartyUri = firstPartyP2pMediaUri(value, apiBaseUrl);
  if (firstPartyUri) {
    return {
      uri: firstPartyUri,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    };
  }

  // Historical external photo URLs can still be viewed without session credentials.
  if (typeof value !== "string") return null;
  const uri = value.trim();
  return /^https?:\/\//i.test(uri) ? { uri } : null;
}
