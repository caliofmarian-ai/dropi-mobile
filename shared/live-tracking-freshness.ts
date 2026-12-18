const MAX_SAMPLE_AGE_MS = 30_000;
const MAX_FUTURE_SKEW_MS = 5_000;

export function hasValidTrackingCoordinates(latitude: unknown, longitude: unknown): boolean {
  return typeof latitude === "number" && Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    typeof longitude === "number" && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

export function liveTrackingPositionTime(timestamp: unknown, now: number, previous = -Infinity): number | null {
  if (typeof timestamp !== "string") return null;
  const recordedAt = Date.parse(timestamp);
  if (!Number.isFinite(recordedAt) || recordedAt > now + MAX_FUTURE_SKEW_MS || recordedAt <= previous) return null;
  return recordedAt;
}

export function liveTrackingSampleDeadline(timestamp: string, now: number): number | null {
  const recordedAt = liveTrackingPositionTime(timestamp, now);
  if (recordedAt === null) return null;

  const expiresAt = Math.min(recordedAt, now) + MAX_SAMPLE_AGE_MS;
  return expiresAt > now ? expiresAt : null;
}
