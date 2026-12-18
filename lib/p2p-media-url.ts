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
  const uris = values.map(value => firstPartyP2pMediaUri(value, apiBaseUrl))
    .filter((uri): uri is string => uri !== null);
  return [...new Set(uris)].slice(0, MARKETPLACE_MAX_LISTING_IMAGES);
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
