const MAX_SAMPLE_AGE_MS = 30_000;
const MAX_FUTURE_SKEW_MS = 5_000;

export function liveTrackingSampleDeadline(timestamp: string, now: number): number | null {
  const recordedAt = Date.parse(timestamp);
  if (!Number.isFinite(recordedAt) || recordedAt > now + MAX_FUTURE_SKEW_MS) return null;

  const expiresAt = Math.min(recordedAt, now) + MAX_SAMPLE_AGE_MS;
  return expiresAt > now ? expiresAt : null;
}
