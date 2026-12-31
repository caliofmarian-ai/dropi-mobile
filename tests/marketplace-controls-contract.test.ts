import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { moderateProduct } from "../server/moderation-engine";

const marketplaceRouter = readFileSync("server/marketplace-router.ts", "utf8");
const orderService = readFileSync("server/order-management-service.ts", "utf8");
const operationsRouter = readFileSync("server/operations-router.ts", "utf8");
const productNew = readFileSync("app/merchant/product-new.tsx", "utf8");
const storeSetup = readFileSync("app/merchant/store-setup.tsx", "utf8");
const merchantProduct = readFileSync("app/merchant/product/[id].tsx", "utf8");
const adminOverview = readFileSync("app/admin/marketplace-overview.tsx", "utf8");

test("unknown category becomes a critical moderation rejection", () => {
  const result = moderateProduct({
    name: "Ordinary Product",
    description: "A sufficiently detailed product description for review.",
    price: 100,
    currency: "RON",
    category: "Anything Goes",
    weight: 100,
    dimensions: { l: 10, w: 10, h: 10 },
    images: ["https://example.test/product.jpg"],
    isFragile: false,
    requiresSpecialPackaging: false,
    stock: 1,
  }, { trustScore: 90, totalOrders: 100, previousRejections: 0 });

  assert.equal(result.autoAction, "reject");
  assert.ok(result.violations.some((violation) => violation.rule === "CATEGORY_NOT_ELIGIBLE" && violation.severity === "critical"));
});

test("public store and product discovery are explicitly zone scoped", () => {
  assert.match(marketplaceRouter, /getById: publicProcedure[\s\S]*zone: z\.string\(\)\.min\(1\)\.max\(100\)/);
  assert.match(marketplaceRouter, /listActive: publicProcedure[\s\S]*zone: z\.string\(\)\.min\(1\)\.max\(100\)/);
  const storefrontFilter = marketplaceRouter.match(/function publicStoreAvailability\(zone: string\) \{[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(storefrontFilter, /eq\(stores\.status, "active"\)/);
  assert.match(storefrontFilter, /matchesMarketplaceZone\(stores\.zone, zone\)/);
  const storefrontReads = marketplaceRouter.slice(marketplaceRouter.indexOf("export const storeRouter"), marketplaceRouter.indexOf("  adminSummary:"));
  assert.match(storefrontReads, /getById: publicProcedure[\s\S]*?where\(and\(\s*eq\(stores\.id, input\.id\),\s*publicStoreAvailability\(zone\)/);
  assert.match(storefrontReads, /listActive: publicProcedure[\s\S]*?const where = and\(\s*publicStoreAvailability\(zone\)/);

  const productFilter = marketplaceRouter.match(/function publicProductAvailability\(zone: string,[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(productFilter, /matchesMarketplaceZone\(products\.zone, zone\)/);
  assert.match(productFilter, /matchesMarketplaceZone\(stores\.zone, zone\)/);
  const productReads = marketplaceRouter.slice(marketplaceRouter.indexOf("export const productRouter"));
  assert.match(productReads, /getById: publicProcedure[\s\S]*?eq\(products\.id, input\.id\),\s*publicProductAvailability\(zone\)/);
  assert.match(productReads, /listActive: publicProcedure[\s\S]*?const conditions = \[publicProductAvailability\(zone, category\)\]/);
  assert.match(productReads, /getForProduct: publicProcedure[\s\S]*?eq\(products\.id, input\.productId\), publicProductAvailability\(zone\)/);
});

test("public product discovery suppresses unstocked and uncontrolled listings", () => {
  assert.match(marketplaceRouter, /publicProductCategoryWhere = matchesMarketplaceCategories\(products\.category\)/);
  assert.match(marketplaceRouter, /category \? matchesMarketplaceCategories\(products\.category, \[category\]\) : publicProductCategoryWhere/);
  assert.match(marketplaceRouter, /or\(isNull\(products\.stock\), gt\(products\.stock, 0\)\)/);
  assert.match(marketplaceRouter, /JSON_OVERLAPS/);
  assert.match(marketplaceRouter, /JSON_SCHEMA_VALID/);
  assert.match(marketplaceRouter, /gte\(products\.price/);
  assert.match(marketplaceRouter, /lte\(products\.price/);
});

test("merchant product detail is private and public detail cannot expose drafts", () => {
  assert.match(marketplaceRouter, /getOwnedById: protectedProcedure/);
  assert.match(merchantProduct, /trpc\.product\.getOwnedById\.useQuery/);
  assert.doesNotMatch(merchantProduct, /trpc\.product\.getById\.useQuery/);
  assert.match(marketplaceRouter, /eq\(products\.status, "approved"\)/);
  assert.match(marketplaceRouter, /eq\(products\.isActive, true\)/);
});

test("admin approval reruns policy and blocks critical violations", () => {
  assert.match(marketplaceRouter, /if \(input\.action === "approve"\)/);
  assert.match(marketplaceRouter, /const policyCheck = moderateProduct/);
  assert.match(marketplaceRouter, /violation\.severity === "critical"/);
});

test("product zone derives from store and merchant form cannot override it", () => {
  assert.match(marketplaceRouter, /const storeZone = normalizeMarketplaceZone\(store\.zone\)/);
  assert.match(marketplaceRouter, /zone: storeZone/);
  assert.doesNotMatch(productNew, /const \[zone, setZone\]/);
  assert.doesNotMatch(productNew, /zone: zone\.trim\(\)/);
  assert.match(productNew, /Product listings inherit the store zone and cannot override it/);
});

test("the current merchant form requires a currency and submits the parsed amount", () => {
  assert.match(productNew, /useState<FiatCurrency \| null>\(null\)/);
  assert.match(productNew, /if \(!currency\).*Price currency required/);
  assert.match(productNew, /const amount = parseFixedPrice\(price\)/);
  assert.match(productNew, /mutateAsync\(\{[\s\S]*?price: amount,\s*currency,/);
  assert.match(productNew, /Change currency[\s\S]*?setCurrency\(value\); setPrice\(""\)/);
  assert.match(merchantProduct, /\{product\.currency\} \{product\.price\}/);
});


test("the product form validates the original stock text before both save actions", () => {
  assert.match(productNew, /const stockQuantity = parseMarketplaceProductStock\(stock\)/);
  assert.match(productNew, /if \(stockQuantity === null\) \{\s*Alert\.alert\("Invalid stock", MARKETPLACE_PRODUCT_STOCK_ERROR\);\s*return;\s*\}[\s\S]*?createMutation\.mutateAsync\([\s\S]*?stock: stockQuantity,/);
  assert.match(productNew, /onPress=\{\(\) => handleSubmit\(true\)\}/);
  assert.match(productNew, /onPress=\{\(\) => handleSubmit\(false\)\}/);
  assert.doesNotMatch(productNew, /parseInt\(stock\)/);
});

test("moving a store to another zone forces approved listings back through review", () => {
  assert.match(marketplaceRouter, /updateData\.zone && \(!store\.zone\.trim\(\) \|\| !sameMarketplaceZone\(updateData\.zone, store\.zone\)\)/);
  assert.match(marketplaceRouter, /status: "pending_review", isActive: false/);
  assert.match(marketplaceRouter, /eq\(products\.status, "approved"\)/);
});

test("store setup uses governed categories and no fake default zone or category", () => {
  assert.match(storeSetup, /MARKETPLACE_CATEGORY_POLICIES/);
  assert.doesNotMatch(storeSetup, /zone: zone\.trim\(\) \|\| "default"/);
  assert.doesNotMatch(storeSetup, /category: category\.trim\(\) \|\| "general"/);
});

test("checkout prep requires zone and validates listing visibility", () => {
  assert.match(operationsRouter, /zone: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(100\)/);
  assert.match(orderService, /requestedZone = normalizeMarketplaceZone\(input\.zone\)/);
  assert.match(orderService, /evaluateMarketplaceListingVisibility/);
  assert.match(orderService, /zone: requestedZone/);
});

test("admin overview no longer misuses public product discovery for moderation stats", () => {
  assert.match(adminOverview, /trpc\.product\.pendingReview\.useQuery/);
  assert.doesNotMatch(adminOverview, /trpc\.product\.listActive\.useQuery/);
});

test("admin overview confirms the pending count for its current moderator and offers a targeted retry", () => {
  assert.match(adminOverview, /pendingReview\.useQuery\(\s*\{ viewerId: user\?\.id, limit: 1, offset: 0 \},\s*\{ enabled: canReadMarketplaceOverview, retry: false, staleTime: 0, refetchOnMount: "always" \}/);
  assert.match(adminOverview, /!canReadMarketplaceOverview \|\| pendingProducts\.isPaused\s*\? "Unavailable"\s*:\s*pendingProducts\.isFetching\s*\? "Checking…"/);
  assert.match(adminOverview, /pendingProducts\.isSuccess && pendingProducts\.isFetchedAfterMount\s*\? String\(pendingProducts\.data\.total\)\s*:\s*"Unavailable"/);
  assert.match(adminOverview, /label="Pending Products"\s*value=\{pendingProductCount\}/);
  assert.match(adminOverview, /canRetryPendingProducts && \([\s\S]*?onPress=\{\(\) => void pendingProducts\.refetch\(\)\}[\s\S]*?Retry pending products/);
});


test("admin overview opens the signed-in, read-only store directory", () => {
  const view = readFileSync("app/admin/marketplace-stores.tsx", "utf8");
  assert.match(adminOverview, /router\.push\("\/admin\/marketplace-stores"/);
  assert.match(view, /"system_administrator"/);
  assert.match(view, /key=\{`\$\{user\.id\}:\$\{initialStatus\}`\}/);
  assert.match(view, /STATUS_FILTERS\.find\(\(filter\) => filter\.status === status\)\?\.status \?\? "pending"/);
  assert.match(view, /useState<StoreStatus>\(initialStatus\)/);
  assert.match(view, /useState\(0\)/);
  assert.match(view, /trpc\.store\.adminList\.useQuery\(\s*\{ viewerId, status, limit: PAGE_SIZE, offset \},\s*\{ retry: false, staleTime: 0, refetchOnMount: "always" \}/);
  assert.match(view, /const unavailable = review\.isPaused \|\| \(!review\.isFetching && review\.isError\)/);
  assert.match(view, /const data = review\.isSuccess && review\.isFetchedAfterMount && !review\.isFetching && !review\.isPaused\s*\? review\.data\s*:\s*undefined/);
  assert.match(view, /!unavailable && !data && \([\s\S]*?Checking stores…/);
  assert.match(view, /unavailable && \([\s\S]*?Store list unavailable[\s\S]*?onPress=\{refresh\}[\s\S]*?Retry/);
  assert.match(view, /const hasNext = Boolean\(data && nextOffset < data\.total\)/);
  assert.match(view, /data\.stores\.map\(\(store\) => \([\s\S]*?Recorded trust score: \{store\.trustScore\}\/100/);
  assert.match(adminOverview, /title="Review Stores"\s+subtitle="See store zones, review status and trust scores"/);
  assert.doesNotMatch(adminOverview, /\/admin\/trust-management/);
  assert.doesNotMatch(view, /\.useMutation\(/);
});

test("admin store cards open the directory at the matching filter", () => {
  assert.match(adminOverview, /router\.push\(\{ pathname: "\/admin\/marketplace-stores", params: \{ status \} \}\)/);
  for (const [label, status] of [["Pending Stores", "pending"], ["Active Stores", "active"], ["Suspended", "suspended"]]) {
    assert.match(adminOverview, new RegExp(`label="${label}"[^>]+onPress=\\{canReadMarketplaceOverview \\? \\(\\) => openStoreDirectory\\("${status}"\\) : undefined\\}`));
  }
  assert.doesNotMatch(adminOverview, /label="(?:Trust Alerts|Avg Trust Score)"[^>]+onPress=/);
  assert.match(adminOverview, /return onPress \? \(\s*<Pressable accessibilityRole="button"/);
});

test("admin overview uses confirmed store aggregates instead of the directory page", () => {
  assert.match(adminOverview, /trpc\.store\.adminSummary\.useQuery\(\s*\{ viewerId: user\?\.id \}/);
  assert.doesNotMatch(adminOverview, /store\.adminList\.useQuery|stores\.length/);
  assert.match(adminOverview, /storeSummary\.isSuccess && storeSummary\.isFetchedAfterMount\s*&& !storeSummary\.isPaused && !storeSummary\.isFetching \? storeSummary\.data : undefined/);
  assert.match(adminOverview, /label="Closed" count=\{summary\.closed\} total=\{summary\.total\}/);
  assert.match(adminOverview, /distribution=\{summary\.trustDistribution\} total=\{summary\.total\}/);
  assert.match(adminOverview, /onPress=\{\(\) => void storeSummary\.refetch\(\)\}[\s\S]*?Retry store summary/);
});
