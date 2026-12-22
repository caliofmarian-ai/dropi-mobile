// The persisted MySQL TIMESTAMP has a fixed upper bound.
export const MAX_COMMUNITY_OFFER_EXPIRY_MS = Date.parse("2038-01-19T03:14:07Z");

export function communityOfferExpiryOn(day: Date): Date {
  const expiry = new Date(day);
  expiry.setHours(23, 59, 59, 0);
  return expiry;
}

export function isFutureCommunityOfferExpiry(expiry: Date | null, now: Date): expiry is Date {
  return expiry !== null && expiry.getTime() > now.getTime();
}

export function isSelectableCommunityOfferExpiry(expiry: Date | null, now: Date): expiry is Date {
  return isFutureCommunityOfferExpiry(expiry, now) && expiry.getTime() <= MAX_COMMUNITY_OFFER_EXPIRY_MS;
}

export function latestCommunityOfferExpiryDay(): Date {
  const cutoffDay = new Date(MAX_COMMUNITY_OFFER_EXPIRY_MS);
  cutoffDay.setHours(12, 0, 0, 0);
  if (communityOfferExpiryOn(cutoffDay).getTime() > MAX_COMMUNITY_OFFER_EXPIRY_MS) {
    cutoffDay.setDate(cutoffDay.getDate() - 1);
  }
  return cutoffDay;
}

export function formatCommunityOfferExpiry(expiry: Date): string {
  const localTime = expiry.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const offsetMinutes = -expiry.getTimezoneOffset();
  if (offsetMinutes === 0) return `${localTime} (UTC)`;

  const sign = offsetMinutes > 0 ? "+" : "-";
  const hours = String(Math.floor(Math.abs(offsetMinutes) / 60)).padStart(2, "0");
  const minutes = String(Math.abs(offsetMinutes) % 60).padStart(2, "0");
  return `${localTime} (UTC${sign}${hours}:${minutes})`;
}

export function communityOfferExpiryRefreshDelay(nextExpiry: number, now: number): number {
  return Math.min(30_000, Math.max(0, nextExpiry - now));
}

export function communityOfferHistoryExpiry(expiresAt: Date | string, now: Date) {
  const date = new Date(expiresAt);
  if (!Number.isFinite(date.getTime())) return null;
  return { date, expired: !isFutureCommunityOfferExpiry(date, now) };
}

export function communityOfferCalendarWeeks(month: Date): (Date | null)[][] {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1, 12);
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12).getDate();
  const leadingEmptyDays = (firstDay.getDay() + 6) % 7;
  const cells = Array.from({ length: Math.ceil((leadingEmptyDays + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - leadingEmptyDays + 1;
    return day > 0 && day <= daysInMonth ? new Date(year, monthIndex, day, 12) : null;
  });

  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
