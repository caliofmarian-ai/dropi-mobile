import { createHash } from "node:crypto";
import { users } from "../drizzle/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMarketplaceOrder } from "../server/order-management-service";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", () => ({ getDb }));

const checkout = {
  actor: { id: 11, dropiRole: "customer", isActive: true, channel: "C1" as const },
  storeId: 7,
  items: [{ productId: 8, quantity: 1 }],
  deliveryAddress: "Synthetic delivery address",
  zone: "Synthetic zone",
};
const attemptId = "synthetic-checkout-reference";

describe("Marketplace checkout account eligibility", () => {
  beforeEach(() => getDb.mockReset());

  it.each([
    { actor: { id: 11, dropiRole: "merchant", isActive: true }, message: "Only customer accounts" },
    { actor: { ...checkout.actor, isActive: false }, message: "Inactive accounts" },
    { actor: { ...checkout.actor, channel: "C2" as const }, message: "C1 customer account" },
  ])("returns an explicit denial from the account context ($message)", async ({ actor, message }) => {
    await expect(createMarketplaceOrder({ ...checkout, actor })).rejects.toMatchObject({
      code: "FORBIDDEN", message: expect.stringContaining(message),
    });
    expect(getDb).not.toHaveBeenCalled();
  });

  it.each([
    { attempt: undefined, current: { dropiRole: "merchant", isActive: true }, message: "Only customer accounts" },
    { attempt: attemptId, current: { dropiRole: "merchant", isActive: true }, message: "Only customer accounts" },
    { attempt: undefined, current: { dropiRole: "customer", isActive: false }, message: "Inactive accounts" },
    { attempt: attemptId, current: { dropiRole: "customer", isActive: false }, message: "Inactive accounts" },
    { attempt: undefined, current: { ...checkout.actor, channel: "C2" }, message: "C1 customer account" },
    { attempt: attemptId, current: { ...checkout.actor, channel: "C2" }, message: "C1 customer account" },
  ])("stops at the current locked account before reads or writes ($attempt / $message)", async ({ attempt, current, message }) => {
    const lock = vi.fn(async () => [current]);
    const from = vi.fn(() => ({ where: () => ({ for: lock }) }));
    const select = vi.fn(() => ({ from }));
    const tx = { select, insert: vi.fn(), update: vi.fn() };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    await expect(createMarketplaceOrder({ ...checkout, checkoutAttemptId: attempt })).rejects.toMatchObject({
      code: "FORBIDDEN", message: expect.stringContaining(message),
    });
    expect(from).toHaveBeenCalledWith(users);
    expect(lock).toHaveBeenCalledWith("update");
    expect(select).toHaveBeenCalledTimes(1);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });

  it.each([
    { zone: "  synthetic\tZONE  ", cartMatches: true },
    { zone: "Synthétic zone", cartMatches: false },
    { zone: "Another zone", cartMatches: false },
    { zone: checkout.zone, cartMatches: true, deliveryAddress: "\u200b\u2060\u200d" },
  ])("recovers a saved attempt and compares its cart and zone ($zone)", async ({
    zone, cartMatches, deliveryAddress = checkout.deliveryAddress,
  }) => {
    const savedOrder = { id: 21, zone: checkout.zone };
    const fingerprint = createHash("sha256").update(JSON.stringify([
      attemptId, checkout.storeId, savedOrder.zone, deliveryAddress, [[checkout.items[0].productId, 1, null, null]],
    ])).digest("hex");
    const select = vi.fn()
      .mockReturnValueOnce({ from: () => ({ where: () => ({ for: async () => [checkout.actor] }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [savedOrder] }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [{ fingerprint }] }) }) });
    const tx = { select, insert: vi.fn(), update: vi.fn() };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    await expect(createMarketplaceOrder({ ...checkout, zone, deliveryAddress, checkoutAttemptId: attemptId })).resolves.toMatchObject({
      orderId: savedOrder.id, recovery: { cartMatches },
    });
    expect(select).toHaveBeenCalledTimes(3);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });

  it.each([
    { address: "   ", message: "Enter the delivery address before placing the order." },
    { address: "  AB  ", message: "Enter the delivery address before placing the order." },
    { address: "A".repeat(1001), message: "Shorten the delivery address to 1,000 characters or fewer." },
  ])("returns an address correction before opening the database ($message)", async ({ address, message }) => {
    for (const checkoutAttemptId of [undefined, attemptId]) {
      await expect(createMarketplaceOrder({ ...checkout, deliveryAddress: address, checkoutAttemptId }))
        .rejects.toMatchObject({ code: "BAD_REQUEST", message });
    }
    expect(getDb).not.toHaveBeenCalled();
  });

  it.each([undefined, attemptId])("refuses a new order with an invisible-only address (%s)", async (checkoutAttemptId) => {
    const select = vi.fn().mockReturnValueOnce({ from: () => ({ where: () => ({ for: async () => [checkout.actor] }) }) });
    if (checkoutAttemptId) {
      select.mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [] }) }) });
    }
    const tx = { select, insert: vi.fn(), update: vi.fn() };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    await expect(createMarketplaceOrder({ ...checkout, deliveryAddress: "\u200b\u2060\u200d", checkoutAttemptId }))
      .rejects.toMatchObject({ code: "BAD_REQUEST", message: "Enter the delivery address before placing the order." });
    expect(select).toHaveBeenCalledTimes(checkoutAttemptId ? 2 : 1);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });

  it.each([
    { storeZone: "", productZone: checkout.zone, message: "This store is unavailable in your cart's zone." },
    { storeZone: " \t\u00a0 ", productZone: checkout.zone, message: "This store is unavailable in your cart's zone." },
    { storeZone: checkout.zone, productZone: "", message: "An item in your cart is no longer available." },
    { storeZone: checkout.zone, productZone: " \t\u00a0 ", message: "An item in your cart is no longer available." },
  ])("returns an availability correction for a blank recorded zone (%j)", async ({ storeZone, productZone, message }) => {
    const customer = vi.fn(async () => [checkout.actor]);
    const storefront = vi.fn(async () => [{ id: checkout.storeId, zone: storeZone }]);
    const catalogue = vi.fn(async () => [{
      id: checkout.items[0].productId, zone: productZone, status: "approved", isActive: true, stock: 2, category: "Other",
    }]);
    const select = vi.fn()
      .mockReturnValueOnce({ from: () => ({ where: () => ({ for: customer }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [{ ownerId: 25 }] }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: () => ({ for: async () => [{ id: 25 }] }) }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: () => ({ for: storefront }) }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ orderBy: () => ({ for: catalogue }) }) }) });
    const tx = { select, insert: vi.fn(), update: vi.fn() };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    await expect(createMarketplaceOrder(checkout)).rejects.toMatchObject({
      code: "BAD_REQUEST", message: expect.stringContaining(message),
    });
    expect(tx.insert).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });

  it.each([undefined, attemptId])("stops a new checkout if the current merchant is unavailable (%s)", async (checkoutAttemptId) => {
    const customer = vi.fn(async () => [checkout.actor]);
    const merchant = vi.fn(async () => []);
    const select = vi.fn().mockReturnValueOnce({ from: () => ({ where: () => ({ for: customer }) }) });
    if (checkoutAttemptId) {
      select.mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [] }) }) });
    }
    select.mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [{ ownerId: 25 }] }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: () => ({ for: merchant }) }) }) });
    const tx = { select, insert: vi.fn(), update: vi.fn() };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    await expect(createMarketplaceOrder({ ...checkout, checkoutAttemptId })).rejects.toMatchObject({
      code: "BAD_REQUEST", message: expect.stringContaining("This store is no longer available"),
    });
    expect(merchant).toHaveBeenCalledWith("share");
    expect(customer.mock.invocationCallOrder[0]).toBeLessThan(merchant.mock.invocationCallOrder[0]);
    expect(select).toHaveBeenCalledTimes(checkoutAttemptId ? 4 : 3);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });

  it.each(["  ABC  ", `  ${"A".repeat(1000)}  `])("accepts a trimmed boundary address", async (deliveryAddress) => {
    const customer = vi.fn(async () => [checkout.actor]);
    const store = vi.fn(async () => []);
    const select = vi.fn()
      .mockReturnValueOnce({ from: () => ({ where: () => ({ for: customer }) }) })
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: store }) }) });
    getDb.mockResolvedValueOnce({ transaction: (run: (tx: { select: typeof select }) => unknown) => run({ select }) });

    await expect(createMarketplaceOrder({ ...checkout, deliveryAddress })).rejects.toMatchObject({
      code: "BAD_REQUEST", message: expect.stringContaining("This store is no longer available"),
    });
    expect(customer).toHaveBeenCalledWith("update");
    expect(store).toHaveBeenCalledWith(1);
  });
});
