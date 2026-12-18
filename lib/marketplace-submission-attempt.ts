import AsyncStorage from "@react-native-async-storage/async-storage";

const pendingAttempts = new Map<string, Promise<string>>();
const attemptWrites = new Map<string, Promise<void>>();

async function updateStoredAttempt(key: string, operation: () => Promise<void>) {
  const previous = attemptWrites.get(key);
  const write = (previous ?? Promise.resolve()).catch(() => undefined).then(operation);
  attemptWrites.set(key, write);
  try {
    await write;
  } finally {
    if (attemptWrites.get(key) === write) attemptWrites.delete(key);
  }
}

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
    await saveMarketplaceSubmissionAttempt(key, id);
    return id;
  })();
  pendingAttempts.set(key, attempt);
  try {
    return await attempt;
  } finally {
    pendingAttempts.delete(key);
  }
}

export function saveMarketplaceSubmissionAttempt(key: string, id: string) {
  return updateStoredAttempt(key, () => AsyncStorage.setItem(key, id));
}

export function finishMarketplaceSubmissionAttempt(key: string, id: string) {
  return updateStoredAttempt(key, async () => {
    if (await AsyncStorage.getItem(key) === id) await AsyncStorage.removeItem(key);
  });
}
