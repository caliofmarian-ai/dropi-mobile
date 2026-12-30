import { beforeEach, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { storage.set(key, value); },
  },
}));

const key = "@dropi_marketplace_cart_v1";
const storedLine = {
  productId: 1,
  storeId: 2,
  zone: "  Brăila\u00a0  Vest\t",
  name: "Test product",
  unitPriceDisplay: 10,
  currency: "RON",
  quantity: 2,
  stock: 7,
};

beforeEach(() => {
  vi.resetModules();
  storage.set(key, JSON.stringify([storedLine]));
});

it("adds and merges products in the same operating zone after loading a legacy cart", async () => {
  const cart = await import("../lib/marketplace-cart");
  await cart.addMarketplaceCartItem({ ...storedLine, productId: 3, zone: "brăila vest", quantity: 1 });
  await cart.addMarketplaceCartItem({ ...storedLine, zone: "BRĂILA VEST", quantity: 1 });

  expect(JSON.parse(storage.get(key)!)).toEqual([
    { ...storedLine, zone: "Brăila Vest", quantity: 3 },
    { ...storedLine, productId: 3, zone: "Brăila Vest", quantity: 1 },
  ]);
});

it("keeps the saved cart when the next product belongs to a different zone or store", async () => {
  const cart = await import("../lib/marketplace-cart");
  await expect(cart.addMarketplaceCartItem({ ...storedLine, productId: 3, zone: "Braila Vest" }))
    .rejects.toThrow("one zone");
  await expect(cart.addMarketplaceCartItem({ ...storedLine, productId: 4, storeId: 5 }))
    .rejects.toThrow("one store");
  expect(JSON.parse(storage.get(key)!)).toEqual([storedLine]);
});
