import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  finishMarketplaceSubmissionAttempt,
  readMarketplaceSubmissionAttempt,
  replaceMarketplaceSubmissionAttempt,
  restoreMarketplaceSubmissionAttempt,
  saveMarketplaceSubmissionAttempt,
} from "../lib/marketplace-submission-attempt";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { storage.set(key, value); },
    removeItem: async (key: string) => { storage.delete(key); },
  },
}));

const key = "@dropi_private_parcel_submission_v1:11";
const earlier = "synthetic-parcel-attempt-earlier";
const denied = "synthetic-parcel-attempt-denied";
const newer = "synthetic-parcel-attempt-newer";

describe("Private parcel receipt storage after a denied submission", () => {
  beforeEach(() => storage.clear());

  it("restores the earlier receipt for the same owner", async () => {
    await saveMarketplaceSubmissionAttempt(key, earlier);
    const previous = await replaceMarketplaceSubmissionAttempt(key, denied);
    expect(await readMarketplaceSubmissionAttempt(key)).toBe(denied);

    await restoreMarketplaceSubmissionAttempt(key, denied, previous);
    expect(await readMarketplaceSubmissionAttempt(key)).toBe(earlier);
  });

  it("clears a denied attempt when no earlier receipt was stored", async () => {
    const previous = await replaceMarketplaceSubmissionAttempt(key, denied);
    await restoreMarketplaceSubmissionAttempt(key, denied, previous);
    expect(await readMarketplaceSubmissionAttempt(key)).toBeNull();
  });

  it("keeps a previously uncertain receipt when the same attempt is denied on retry", async () => {
    await saveMarketplaceSubmissionAttempt(key, denied);
    const previous = await replaceMarketplaceSubmissionAttempt(key, denied);
    await restoreMarketplaceSubmissionAttempt(key, denied, previous);
    expect(await readMarketplaceSubmissionAttempt(key)).toBe(denied);
  });

  it("does not overwrite a newer queued attempt or recreate an acknowledged receipt", async () => {
    await saveMarketplaceSubmissionAttempt(key, earlier);
    const previous = await replaceMarketplaceSubmissionAttempt(key, denied);
    await Promise.all([
      replaceMarketplaceSubmissionAttempt(key, newer),
      restoreMarketplaceSubmissionAttempt(key, denied, previous),
    ]);
    expect(await readMarketplaceSubmissionAttempt(key)).toBe(newer);

    await finishMarketplaceSubmissionAttempt(key, newer);
    await restoreMarketplaceSubmissionAttempt(key, denied, previous);
    expect(await readMarketplaceSubmissionAttempt(key)).toBeNull();
  });
});
