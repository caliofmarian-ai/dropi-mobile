import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

const CART_KEY = "@dropi_marketplace_cart_v1";

export type MarketplaceCartItem = {
  productId: number;
  storeId: number;
  zone: string;
  name: string;
  unitPriceDisplay: number;
  currency: string;
  quantity: number;
  stock: number | null;
};

type CartState = {
  hydrated: boolean;
  items: MarketplaceCartItem[];
};

let state: CartState = { hydrated: false, items: [] };
let hydrationPromise: Promise<void> | null = null;
const listeners = new Set<(next: CartState) => void>();

function emit() {
  for (const listener of listeners) listener(state);
}

async function persist() {
  await AsyncStorage.setItem(CART_KEY, JSON.stringify(state.items));
}

export async function hydrateMarketplaceCart() {
  if (state.hydrated) return;
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(CART_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        state = { hydrated: true, items: Array.isArray(parsed) ? parsed : [] };
      } catch {
        state = { hydrated: true, items: [] };
      }
      emit();
    })();
  }
  await hydrationPromise;
}

export async function addMarketplaceCartItem(item: MarketplaceCartItem) {
  await hydrateMarketplaceCart();
  if (!Number.isSafeInteger(item.productId) || item.productId <= 0 || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
    throw new Error("Invalid cart item.");
  }
  const existingStoreId = state.items[0]?.storeId;
  const existingZone = state.items[0]?.zone;
  if (existingStoreId != null && existingStoreId !== item.storeId) {
    throw new Error("A Marketplace order can contain products from only one store.");
  }
  if (existingZone && existingZone.toLowerCase() !== item.zone.toLowerCase()) {
    throw new Error("A Marketplace order can contain products from only one zone.");
  }

  const current = state.items.find((entry) => entry.productId === item.productId);
  const nextQuantity = (current?.quantity || 0) + item.quantity;
  if (item.stock != null && nextQuantity > item.stock) {
    throw new Error("Requested quantity exceeds the currently displayed stock.");
  }
  const nextItem = { ...item, quantity: nextQuantity };
  state = {
    hydrated: true,
    items: current
      ? state.items.map((entry) => entry.productId === item.productId ? nextItem : entry)
      : [...state.items, nextItem],
  };
  emit();
  await persist();
}

export async function setMarketplaceCartQuantity(productId: number, quantity: number) {
  await hydrateMarketplaceCart();
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new Error("Invalid quantity.");
  if (quantity === 0) return removeMarketplaceCartItem(productId);
  const current = state.items.find((entry) => entry.productId === productId);
  if (!current) return;
  if (current.stock != null && quantity > current.stock) throw new Error("Requested quantity exceeds the currently displayed stock.");
  state = { hydrated: true, items: state.items.map((entry) => entry.productId === productId ? { ...entry, quantity } : entry) };
  emit();
  await persist();
}

export async function removeMarketplaceCartItem(productId: number) {
  await hydrateMarketplaceCart();
  state = { hydrated: true, items: state.items.filter((entry) => entry.productId !== productId) };
  emit();
  await persist();
}

export async function refreshMarketplaceCartPrices(
  currentItems: MarketplaceCartItem[],
  refreshedItems: MarketplaceCartItem[],
) {
  if (state.items !== currentItems) throw new Error("The cart changed. Try again with the current items.");
  state = { hydrated: true, items: refreshedItems };
  emit();
  await persist();
}

const pendingAttempts = new Map<number, Promise<string>>();

function checkoutAttemptStorageKey(viewerId: number) {
  return `@dropi_marketplace_checkout_v1:${viewerId}`;
}

export async function readMarketplaceCheckoutAttempt(viewerId: number): Promise<string | null> {
  const saved = await AsyncStorage.getItem(checkoutAttemptStorageKey(viewerId));
  return saved && /^[a-z0-9-]{24,64}$/.test(saved) ? saved : null;
}

export async function getMarketplaceCheckoutAttempt(viewerId: number): Promise<string> {
  const running = pendingAttempts.get(viewerId);
  if (running) return running;
  const key = checkoutAttemptStorageKey(viewerId);
  const attempt = (async () => {
    const saved = await readMarketplaceCheckoutAttempt(viewerId);
    if (saved) return saved;

    // This identifier only distinguishes attempts. The server authorizes by session.
    const suffix = Array.from({ length: 3 }, () =>
      Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0")).join("");
    const id = `${Date.now().toString(36)}-${suffix}`;
    await AsyncStorage.setItem(key, id);
    return id;
  })();
  pendingAttempts.set(viewerId, attempt);
  try {
    return await attempt;
  } finally {
    pendingAttempts.delete(viewerId);
  }
}

export async function finishMarketplaceCheckoutAttempt(viewerId: number, id: string) {
  const key = checkoutAttemptStorageKey(viewerId);
  if (await AsyncStorage.getItem(key) === id) await AsyncStorage.removeItem(key);
}

export async function clearMarketplaceCart(expectedItems: MarketplaceCartItem[]) {
  if (state.items !== expectedItems) return false;
  state = { hydrated: true, items: [] };
  emit();
  await AsyncStorage.removeItem(CART_KEY);
  return true;
}

export function useMarketplaceCart() {
  const [snapshot, setSnapshot] = useState(state);
  useEffect(() => {
    const listener = (next: CartState) => setSnapshot(next);
    listeners.add(listener);
    void hydrateMarketplaceCart();
    return () => { listeners.delete(listener); };
  }, []);
  return snapshot;
}
