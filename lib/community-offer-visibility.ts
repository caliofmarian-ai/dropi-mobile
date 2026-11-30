export function visibleCommunityOffers<T extends { expiresAt: Date | string }>(
  offers: readonly T[],
  now: number,
): { offers: T[]; nextExpiry: number | null } {
  const currentOffers: T[] = [];
  let nextExpiry: number | null = null;

  for (const offer of offers) {
    const expiry = new Date(offer.expiresAt).getTime();
    if (!Number.isFinite(expiry) || expiry <= now) continue;
    currentOffers.push(offer);
    nextExpiry = nextExpiry === null ? expiry : Math.min(nextExpiry, expiry);
  }

  return { offers: currentOffers, nextExpiry };
}
