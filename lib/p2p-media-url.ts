const P2P_MEDIA_PATH = /^\/api\/p2p-media\/[0-9a-f-]{36}$/i;

export function p2pMediaSource(value: unknown, token: string | null, apiBaseUrl: string) {
  if (typeof value !== "string") return null;

  const uri = value.trim();
  const base = apiBaseUrl.replace(/\/+$/, "");
  const path = base && uri.startsWith(`${base}/`) ? uri.slice(base.length) : uri;
  if (P2P_MEDIA_PATH.test(path)) {
    return {
      uri: `${base}${path}`,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    };
  }

  // Historical external photo URLs can still be viewed without session credentials.
  return /^https?:\/\//i.test(uri) ? { uri } : null;
}
