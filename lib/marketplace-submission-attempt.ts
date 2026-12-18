import AsyncStorage from "@react-native-async-storage/async-storage";

const pendingAttempts = new Map<string, Promise<string>>();

export async function readMarketplaceSubmissionAttempt(key: string): Promise<string | null> {
  const saved = await AsyncStorage.getItem(key);
  return saved && /^[a-z0-9-]{24,64}$/.test(saved) ? saved : null;
}

export function newMarketplaceSubmissionAttemptId(): string {
  // This identifier only distinguishes attempts. The server authorizes by session.
  const suffix = Array.from({ length: 3 }, () =>
    Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0")).join("");
  return `${Date.now().toString(36)}-${suffix}`;
}

export async function getMarketplaceSubmissionAttempt(key: string): Promise<string> {
  const running = pendingAttempts.get(key);
  if (running) return running;
  const attempt = (async () => {
    const saved = await readMarketplaceSubmissionAttempt(key);
    if (saved) return saved;

    const id = newMarketplaceSubmissionAttemptId();
    await AsyncStorage.setItem(key, id);
    return id;
  })();
  pendingAttempts.set(key, attempt);
  try {
    return await attempt;
  } finally {
    pendingAttempts.delete(key);
  }
}

export async function finishMarketplaceSubmissionAttempt(key: string, id: string) {
  if (await AsyncStorage.getItem(key) === id) await AsyncStorage.removeItem(key);
}
