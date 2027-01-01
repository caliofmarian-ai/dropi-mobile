import { describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { TrpcContext } from "../server/_core/context";
import { productRouter, storeRouter } from "../server/marketplace-router";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", () => ({ getDb }));
vi.mock("../server/_core/sdk", () => ({ sdk: {} }));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

const context = { user: null, req: { headers: {} }, res: {} } as TrpcContext;
const products = productRouter.createCaller(context);
const stores = storeRouter.createCaller(context);

it.each([-1, 1.5, 2_147_483_648])("rejects stock %s before catalogue writes", async stock => {
  const merchant = productRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  const error = {
    code: "BAD_REQUEST",
    message: "Enter a whole stock quantity from 0 to 2,147,483,647 units.",
  };
  getDb.mockClear();
  await expect(merchant.create({
    name: "Synthetic catalogue product", category: "Other", currency: "EUR", price: 10, weight: 150, stock,
  })).rejects.toMatchObject(error);
  await expect(merchant.update({ productId: 7, stock })).rejects.toMatchObject(error);
  expect(getDb).not.toHaveBeenCalled();
});

it.each(["", " \t\u00a0 "])("does not create a draft or delivery badges for a blank store zone (%j)", async zone => {
  const merchant = productRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  const owned = { from: () => owned, where: () => owned, limit: async () => [{ id: 7 }] };
  const locked = { from: () => locked, where: () => locked,
    for: vi.fn(async () => [{ id: 7, type: "internal", status: "active", zone }]) };
  const account = { from: () => account, where: () => account, limit: () => account,
    for: vi.fn(async () => [{ id: 11 }]) };
  const select = vi.fn().mockReturnValueOnce(account).mockReturnValueOnce(owned).mockReturnValueOnce(locked);
  const insert = vi.fn();
  const tx = { select, insert };
  getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

  await expect(merchant.create({
    name: "Synthetic catalogue product", category: "Other", currency: "EUR", price: 10, weight: 150,
  })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Set your operating zone in Store Setup before adding a product." });
  expect(locked.for).toHaveBeenCalledWith("update");
  expect(insert).not.toHaveBeenCalled();
});

it("checks the current merchant before creating a draft", async () => {
  const merchant = productRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  const forAccount = vi.fn(async () => []);
  const account = { from: () => account, where: () => account, limit: () => account, for: forAccount };
  const tx = { select: vi.fn(() => account), insert: vi.fn() };
  getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

  await expect(merchant.create({
    name: "Synthetic catalogue product", category: "Other", currency: "EUR", price: 10, weight: 150,
  })).rejects.toMatchObject({
    code: "FORBIDDEN", message: "Adding a product requires an active C1 merchant account.",
  });
  expect(forAccount).toHaveBeenCalledWith("share");
  expect(tx.select).toHaveBeenCalledTimes(1);
  expect(tx.insert).not.toHaveBeenCalled();
});

it.each([
  { operation: "update", message: "Editing a product requires an active C1 merchant account." },
  { operation: "remove", message: "Withdrawing a product requires an active C1 merchant account." },
  { operation: "submitForReview", message: "Submitting a product for review requires an active C1 merchant account." },
] as const)("checks the current merchant before $operation", async ({ operation, message }) => {
  const merchant = productRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  const forAccount = vi.fn(async () => []);
  const account = { from: () => account, where: () => account, limit: () => account, for: forAccount };
  const select = vi.fn().mockReturnValueOnce(account);
  const tx = { select, insert: vi.fn(), update: vi.fn() };
  getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

  await expect(merchant[operation]({ productId: 7 })).rejects.toMatchObject({ code: "FORBIDDEN", message });
  expect(forAccount).toHaveBeenCalledWith("share");
  expect(select).toHaveBeenCalledTimes(1);
  expect(tx.update).not.toHaveBeenCalled();
  expect(tx.insert).not.toHaveBeenCalled();
});

it("checks the current merchant before removing a draft photo", async () => {
  const merchant = productRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  const forAccount = vi.fn(async () => []);
  const account = { from: () => account, where: () => account, limit: () => account, for: forAccount };
  const draft = { from: () => draft, innerJoin: () => draft, where: async () => [{ storeId: 3 }] };
  const tx = { select: vi.fn(() => account), update: vi.fn(), delete: vi.fn(), insert: vi.fn() };
  getDb.mockResolvedValueOnce({
    select: () => draft, transaction: (run: (transaction: typeof tx) => unknown) => run(tx),
  });

  await expect(merchant.saveDraftPhoto({ productId: 7, viewerId: 11, fileBase64: null })).rejects.toMatchObject({
    code: "FORBIDDEN", message: "Changing a product photo requires an active C1 merchant account.",
  });
  expect(forAccount).toHaveBeenCalledWith("share");
  expect(tx.select).toHaveBeenCalledTimes(1);
  expect(tx.update).not.toHaveBeenCalled();
  expect(tx.delete).not.toHaveBeenCalled();
  expect(tx.insert).not.toHaveBeenCalled();
});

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

it.each([
  { scope: { category: "Electronics" }, filter: "cast(lower(convert(replace(regexp_replace(`products`.`category`", value: "electronics" },
  { scope: { storeId: 37 }, filter: "`products`.`storeId` = ?", value: 37 },
  { scope: { deliveryMode: "drone" as const }, filter: "JSON_SCHEMA_VALID(", value: '["drone"]' },
])("preserves scope $scope and total beyond the first product page", async ({ scope, filter, value }) => {
  const zone = "Synthetic catalogue zone";
  const lastProduct = { id: 501, category: " ELECTRONICS\t", deliveryModes: null };
  const page = {
    from: () => page,
    innerJoin: () => page,
    where: vi.fn((_condition: SQL) => page),
    orderBy: vi.fn((..._columns: SQL[]) => page),
    limit: vi.fn((_limit: number) => page),
    offset: vi.fn(async (_offset: number) => [lastProduct]),
  };
  const count = {
    from: () => count,
    innerJoin: () => count,
    where: vi.fn(async (_condition: SQL) => [{ count: 51 }]),
  };
  const select = vi.fn().mockReturnValueOnce(page).mockReturnValueOnce(count);
  const transaction = vi.fn(async (read: (tx: { select: typeof select }) => unknown) => read({ select }));
  getDb.mockResolvedValueOnce({ transaction });

  await expect(products.listActive({ ...scope, zone, limit: 50, offset: 50 })).resolves.toEqual({
    products: [{ ...lastProduct, category: "Electronics" }], total: 51,
  });
  expect(page.limit.mock.calls).toEqual([[50]]);
  expect(page.offset.mock.calls).toEqual([[50]]);
  expect(transaction.mock.calls).toEqual([[expect.any(Function), {
    isolationLevel: "repeatable read", accessMode: "read only",
  }]]);
  const dialect = new MySqlDialect();
  const pageFilter = dialect.sqlToQuery(page.where.mock.calls[0][0]);
  const countFilter = dialect.sqlToQuery(count.where.mock.calls[0][0]);
  expect(countFilter).toEqual(pageFilter);
  expect(pageFilter.sql).toContain(filter);
  expect(pageFilter.sql).toContain("exists (select 1 from `users` where (`users`.`id` = `stores`.`ownerId`");
  expect(pageFilter.params).toEqual(expect.arrayContaining(["user", "merchant", "C1", true]));
  expect(pageFilter.sql).toContain("cast(lower(trim(regexp_replace(`products`.`zone`, ?, ' '))) as binary) = cast(lower(?) as binary)");
  expect(pageFilter.sql).toContain("cast(lower(trim(regexp_replace(`stores`.`zone`, ?, ' '))) as binary) = cast(lower(?) as binary)");
  expect(pageFilter.params).toContain(value);
  expect(pageFilter.params.filter(param => param === zone)).toHaveLength(2);
  const order = page.orderBy.mock.calls[0].map(condition => dialect.sqlToQuery(condition).sql);
  expect(order).toEqual(["`products`.`orderCount` desc", "`products`.`id` desc"]);
});

it("distinguishes a failed product detail read from a confirmed absent product", async () => {
  const input = { id: 8, zone: "Synthetic catalogue zone" };
  getDb.mockResolvedValueOnce(null);
  await expect(products.getById(input)).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE", message: "Product availability could not be checked.",
  });

  const query = { from: () => query, innerJoin: () => query, where: () => query, limit: async () => [] };
  const tx = { select: vi.fn(() => query) };
  getDb.mockResolvedValueOnce({ transaction: (read: (transaction: typeof tx) => unknown) => read(tx) });
  await expect(products.getById(input)).resolves.toBeNull();
  expect(tx.select).toHaveBeenCalledTimes(1);
});

it("distinguishes a failed storefront read from an absent store", async () => {
  const input = { id: 7, zone: "Synthetic catalogue zone" };
  getDb.mockResolvedValueOnce(null);
  await expect(stores.getById(input)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

  const query = { from: () => query, where: () => query, limit: async () => [] };
  getDb.mockResolvedValueOnce({ select: () => query });
  await expect(stores.getById(input)).resolves.toBeNull();
});

it("uses the same storefront filter for the page and total", async () => {
  const page = {
    from: () => page,
    where: vi.fn((_condition: SQL) => page),
    orderBy: vi.fn((..._conditions: SQL[]) => page),
    limit: () => page,
    offset: async () => [{ id: 8 }],
  };
  const total = {
    from: () => total,
    where: vi.fn(async (_condition: SQL) => [{ count: 2 }]),
  };
  const select = vi.fn().mockReturnValueOnce(page).mockReturnValueOnce(total);
  const transaction = vi.fn(async (read: (tx: { select: typeof select }) => unknown) => read({ select }));
  getDb.mockResolvedValueOnce({ transaction });

  await expect(stores.listActive({ zone: "Synthetic catalogue zone", limit: 1, offset: 1 }))
    .resolves.toEqual({ stores: [{ id: 8 }], total: 2 });
  expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
    isolationLevel: "repeatable read", accessMode: "read only",
  });
  const dialect = new MySqlDialect();
  const storefrontFilter = dialect.sqlToQuery(page.where.mock.calls[0][0]);
  expect(dialect.sqlToQuery(total.where.mock.calls[0][0])).toEqual(storefrontFilter);
  expect(storefrontFilter.sql).toContain("`stores`.`type` = ? or exists (select 1 from `users` where");
  expect(storefrontFilter.params).toEqual(expect.arrayContaining(["active", "external", "merchant", "C1", true]));
  expect(page.orderBy.mock.calls[0].map(condition => dialect.sqlToQuery(condition).sql))
    .toEqual(["`stores`.`trustScore` desc", "`stores`.`id` desc"]);
});

it("distinguishes a failed merchant store read from a confirmed first-store state", async () => {
  const merchant = storeRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  getDb.mockResolvedValueOnce(null);
  await expect(merchant.getMyStore({ viewerId: 11 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  await expect(merchant.getMyStore({ viewerId: 12 })).rejects.toMatchObject({ code: "FORBIDDEN" });

  const limit = vi.fn().mockResolvedValueOnce([{ store: null }]).mockResolvedValueOnce([]);
  const where = vi.fn((_condition: SQL) => ({ limit }));
  const query = { from: () => query, leftJoin: () => query, where };
  getDb.mockResolvedValueOnce({ select: () => query }).mockResolvedValueOnce({ select: () => query });
  await expect(merchant.getMyStore({ viewerId: 11 })).resolves.toBeNull();
  await expect(merchant.getMyStore()).rejects.toMatchObject({
    code: "FORBIDDEN", message: "Opening Store Setup requires an active C1 merchant account.",
  });
  const dialect = new MySqlDialect();
  for (const [condition] of where.mock.calls) {
    expect(dialect.sqlToQuery(condition).params).toEqual([11, "user", "merchant", "C1", true]);
  }
});

const approvalCases: {
  status: string;
  zone: string;
  productZone?: string;
  images?: string[] | null;
  merchantActive?: boolean;
  code: string | null;
  message: string | null;
}[] = [
  { status: "active", zone: "Synthetic catalogue zone", merchantActive: false, code: "FORBIDDEN",
    message: "The store owner needs an active Channel 1 merchant account before this product can be approved." },
  { status: "suspended", zone: "Synthetic catalogue zone", code: "CONFLICT", message: "The store is no longer active." },
  { status: "active", zone: "A different zone", code: "CONFLICT", message: "The product no longer matches the store's zone." },
  ...["", " \t\u00a0 "].flatMap(blank => [
    { status: "active", zone: blank, productZone: "Synthetic catalogue zone" },
    { status: "active", zone: "Synthetic catalogue zone", productZone: blank },
  ]).map(record => ({
    ...record, code: "BAD_REQUEST", message: "The store and product both need a recorded operating zone before approval.",
  })),
  { status: "active", zone: "Synthetic catalogue zone", images: null, code: "BAD_REQUEST", message: "At least one product image is required" },
  { status: "active", zone: "Synthetic catalogue zone", images: [], code: "BAD_REQUEST", message: "At least one product image is required" },
  { status: "active", zone: "Synthetic catalogue zone", images: ["   "], code: "BAD_REQUEST", message: "At least one product image is required" },
  { status: "active", zone: "Synthetic catalogue zone", code: null, message: null },
];

it.each(approvalCases)("checks locked store and product eligibility for approval ($status / $zone / $productZone / $code)", async ({
  status, zone, productZone = "Synthetic catalogue zone", images = ["https://example.test/notebook.jpg"],
  merchantActive = true, code, message,
}) => {
  const identity = { id: 11, role: "admin", dropiRole: "system_administrator", channel: "ADMIN", isActive: true };
  const moderator = productRouter.createCaller({
    ...context,
    user: identity as TrpcContext["user"],
  });
  const product = {
    id: 8, storeId: 7, status: "pending_review", moderationRevision: 3, zone: productZone,
    name: "Synthetic notebook", description: "An ordinary notebook for a test catalogue.", price: "15.00",
    currency: "EUR", category: "Books & Stationery", weight: "120", stock: 3, isFragile: false,
    requiresSpecialPackaging: false, images,
  };
  const merchantId = 24;
  const lookup = { from: () => lookup, innerJoin: () => lookup, where: () => lookup,
    limit: async () => [{ storeId: product.storeId, ownerId: merchantId }] };
  const lockMerchant = vi.fn(async () => merchantActive ? [{ id: merchantId }] : []);
  const merchantRead = { from: () => merchantRead, where: () => merchantRead, limit: () => merchantRead, for: lockMerchant };
  const lockStore = vi.fn(async () => [{ id: 7, status, type: "internal", zone }]);
  const lockProduct = vi.fn(async () => [product]);
  const lockModerator = vi.fn(async () => [identity]);
  const moderatorRead = { from: () => moderatorRead, where: () => moderatorRead, for: lockModerator };
  const storeRead = { from: () => storeRead, where: () => storeRead, for: lockStore };
  const productRead = { from: () => productRead, where: () => productRead, for: lockProduct };
  const count = { from: () => count, where: async () => [{ count: 0 }] };
  const select = vi.fn().mockReturnValueOnce(moderatorRead).mockReturnValueOnce(lookup)
    .mockReturnValueOnce(merchantRead).mockReturnValueOnce(storeRead).mockReturnValueOnce(productRead).mockReturnValueOnce(count);
  const writeProduct = vi.fn(() => ({ where: async () => [{ affectedRows: 1 }] }));
  const writeAudit = vi.fn().mockResolvedValue(undefined);
  const update = vi.fn(() => ({ set: writeProduct }));
  const insert = vi.fn(() => ({ values: writeAudit }));
  const tx = { select, update, insert };
  getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

  const approval = moderator.moderate({
    productId: 8, viewerId: 11, action: "approve", expectedStatus: "pending_review", expectedRevision: 3,
  });
  if (message) {
    await expect(approval).rejects.toMatchObject({ code, message: expect.stringContaining(message) });
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  } else {
    await expect(approval).resolves.toEqual({ success: true });
    expect(writeProduct).toHaveBeenCalledWith(expect.objectContaining({ status: "approved", isActive: true }));
    expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "marketplace.product.moderation_decision" }));
  }
  expect(lockModerator).toHaveBeenCalledWith("share");
  expect(lockMerchant).toHaveBeenCalledWith("share");
  expect(lockModerator.mock.invocationCallOrder[0]).toBeLessThan(lockMerchant.mock.invocationCallOrder[0]);
  if (merchantActive) {
    expect(lockStore).toHaveBeenCalledWith("update");
    expect(lockProduct).toHaveBeenCalledWith("update");
    expect(lockMerchant.mock.invocationCallOrder[0]).toBeLessThan(lockStore.mock.invocationCallOrder[0]);
    expect(lockStore.mock.invocationCallOrder[0]).toBeLessThan(lockProduct.mock.invocationCallOrder[0]);
  } else {
    expect(lockStore).not.toHaveBeenCalled();
    expect(lockProduct).not.toHaveBeenCalled();
  }
});

it.each([
  { storeZone: "", productZone: "Synthetic catalogue zone" },
  { storeZone: "Synthetic catalogue zone", productZone: " \t\u00a0 " },
  { storeZone: "Synthetic catalogue zone", productZone: "Different zone" },
])("rejects a merchant submission with an unavailable catalogue zone (%j)", async ({ storeZone, productZone }) => {
  const identity = { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true };
  const merchant = productRouter.createCaller({ ...context, user: identity as TrpcContext["user"] });
  const storeRows = [{ id: 7, name: "Synthetic store", status: "active", type: "internal", zone: storeZone }];
  const lockStore = vi.fn(async () => storeRows);
  const storeRead = { from: () => storeRead, where: () => storeRead,
    limit: () => Object.assign(Promise.resolve(storeRows), { for: lockStore }) };
  const lockProduct = vi.fn(async () => [{ id: 8, storeId: 7, status: "draft", zone: productZone }]);
  const productRead = { from: () => productRead, where: () => productRead, for: lockProduct };
  const lockOwner = vi.fn(async () => [{ id: identity.id }]);
  const ownerRead = { from: () => ownerRead, where: () => ownerRead, limit: () => ownerRead, for: lockOwner };
  const select = vi.fn().mockReturnValueOnce(ownerRead).mockReturnValueOnce(storeRead).mockReturnValueOnce(productRead);
  const tx = { select, insert: vi.fn(), update: vi.fn() };
  getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

  await expect(merchant.submitForReview({ productId: 8, viewerId: 11, expectedStatus: "draft" }))
    .rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "The store and product need the same recorded operating zone before submission.",
    });
  expect(lockOwner).toHaveBeenCalledWith("share");
  expect(lockStore).toHaveBeenCalledWith("share");
  expect(lockProduct).toHaveBeenCalledWith("update");
  expect(lockOwner.mock.invocationCallOrder[0]).toBeLessThan(lockStore.mock.invocationCallOrder[0]);
  expect(lockStore.mock.invocationCallOrder[0]).toBeLessThan(lockProduct.mock.invocationCallOrder[0]);
  expect(tx.insert).not.toHaveBeenCalled();
  expect(tx.update).not.toHaveBeenCalled();
});

describe("Marketplace store details", () => {
  const merchant = storeRouter.createCaller({
    ...context,
    user: { id: 11, role: "user", dropiRole: "merchant", channel: "C1", isActive: true } as TrpcContext["user"],
  });
  const storeDraft = { name: "Synthetic store", type: "internal", zone: "Synthetic zone", category: "Other" } as const;

  it.each([
    ["", "Marketplace zone is required."],
    [" \t ", "Marketplace zone is required."],
    ["Z".repeat(101), "Marketplace zone exceeds 100 characters."],
  ])("returns an operating zone correction before opening the database (%s)", async (zone, message) => {
    getDb.mockClear();
    await expect(merchant.create({ ...storeDraft, zone })).rejects.toMatchObject({ code: "BAD_REQUEST", message });
    await expect(merchant.update({ zone })).rejects.toMatchObject({ code: "BAD_REQUEST", message });
    expect(getDb).not.toHaveBeenCalled();
  });

  it.each(["", " \t\u00a0 "])("repairs a blank stored zone through catalogue relocation (%j)", async (zone) => {
    const lockOwner = vi.fn(async () => [{ id: 11 }]);
    const owner = { from: () => owner, where: () => owner, limit: () => owner, for: lockOwner };
    const lockedStore = { from: () => lockedStore, where: () => lockedStore, limit: () => lockedStore,
      for: async () => [{ id: 7, zone }] };
    const select = vi.fn().mockReturnValueOnce(owner).mockReturnValueOnce(lockedStore);
    const set = vi.fn(() => ({ where: async () => [{ affectedRows: 1 }] }));
    const tx = { select, update: () => ({ set }) };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    await expect(merchant.update({ zone: "  Synthetic corrected zone  " })).resolves.toEqual({ success: true });
    expect(lockOwner).toHaveBeenCalledWith("share");
    expect(set).toHaveBeenNthCalledWith(1, { zone: "Synthetic corrected zone" });
    expect(set).toHaveBeenNthCalledWith(2, expect.objectContaining({ zone: "Synthetic corrected zone" }));
    expect(set).toHaveBeenNthCalledWith(3, expect.objectContaining({
      zone: "Synthetic corrected zone", status: "pending_review", isActive: false,
    }));
  });

  it("explains an oversized phone before a create or update reaches the database", async () => {
    getDb.mockClear();
    const contactPhone = "1".repeat(21);
    for (const action of [
      () => merchant.create({ ...storeDraft, contactPhone }),
      () => merchant.update({ contactPhone }),
    ]) {
      await expect(action()).rejects.toMatchObject({
        code: "BAD_REQUEST", message: "Enter a contact phone number with at most 20 characters.",
      });
    }
    expect(getDb).not.toHaveBeenCalled();
  });

  it("normalizes the operating zone and contact phone before storing a new store", async () => {
    const lockOwner = vi.fn(async () => [{ id: 11 }]);
    const owner = { from: () => owner, where: () => owner, limit: () => owner, for: lockOwner };
    const existing = { from: () => existing, where: () => existing, limit: async () => [] };
    const select = vi.fn().mockReturnValueOnce(owner).mockReturnValueOnce(existing);
    const values = vi.fn().mockResolvedValue(undefined);
    const tx = { select, insert: () => ({ values }) };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    const phone = "+" + "1".repeat(19);
    const zonePrefix = "Z".repeat(95);
    await expect(merchant.create({ ...storeDraft, contactPhone: `  ${phone}  `, zone: `  ${zonePrefix}   West  ` }))
      .resolves.toMatchObject({ success: true });
    expect(lockOwner).toHaveBeenCalledWith("update");
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ contactPhone: phone, zone: `${zonePrefix} West` }));
  });

  it.each([
    { input: { contactPhone: "  " }, expected: { contactPhone: null } },
    { input: { contactPhone: null }, expected: { contactPhone: null } },
    { input: { contactPhone: "  +123  " }, expected: { contactPhone: "+123" } },
    { input: { name: "Renamed store" }, expected: { name: "Renamed store" } },
  ])("preserves clear, edit and omitted phone semantics ($input)", async ({ input, expected }) => {
    const target = { from: () => target, where: () => target, limit: () => target, for: async () => [{ id: 7 }] };
    const set = vi.fn(() => ({ where: async () => [{ affectedRows: 1 }] }));
    const tx = { select: () => target, update: () => ({ set }) };
    getDb.mockResolvedValueOnce({ transaction: (run: (transaction: typeof tx) => unknown) => run(tx) });

    await expect(merchant.update(input)).resolves.toEqual({ success: true });
    expect(set).toHaveBeenCalledWith(expected);
  });
});
