import { expect, it, vi } from "vitest";
import type { TrpcContext } from "../server/_core/context";
import { productRouter, storeRouter } from "../server/marketplace-router";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", () => ({ getDb }));
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const context = { user: null, req: { headers: {} }, res: {} } as TrpcContext;
const products = productRouter.createCaller(context);
const stores = storeRouter.createCaller(context);

it("distinguishes a failed product catalogue read from a confirmed empty result", async () => {
  const input = { zone: "Synthetic catalogue zone" };
  getDb.mockResolvedValueOnce(null);
  await expect(products.listActive(input)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

  const page = {
    from: () => page,
    innerJoin: () => page,
    where: () => page,
    orderBy: () => page,
    limit: () => page,
    offset: async () => [],
  };
  const count = { from: () => count, innerJoin: () => count, where: async () => [{ count: 0 }] };
  const select = vi.fn().mockReturnValueOnce(page).mockReturnValueOnce(count);
  getDb.mockResolvedValueOnce({ transaction: (read: (tx: { select: typeof select }) => unknown) => read({ select }) });

  await expect(products.listActive(input)).resolves.toEqual({ products: [], total: 0 });
});

it("distinguishes a failed storefront read from an absent store", async () => {
  const input = { id: 7, zone: "Synthetic catalogue zone" };
  getDb.mockResolvedValueOnce(null);
  await expect(stores.getById(input)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

  const query = { from: () => query, where: () => query, limit: async () => [] };
  getDb.mockResolvedValueOnce({ select: () => query });
  await expect(stores.getById(input)).resolves.toBeNull();
});

it("distinguishes a failed merchant store read from a confirmed first-store state", async () => {
  const merchant = storeRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  getDb.mockResolvedValueOnce(null);
  await expect(merchant.getMyStore({ viewerId: 11 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  await expect(merchant.getMyStore({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });

  const query = { from: () => query, where: () => query, limit: async () => [] };
  getDb.mockResolvedValueOnce({ select: () => query });
  await expect(merchant.getMyStore({ viewerId: 11 })).resolves.toBeNull();
});
