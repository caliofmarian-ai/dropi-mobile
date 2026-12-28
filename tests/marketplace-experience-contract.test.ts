import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { managedProductPhotoSource, publicProductPhotoSource } from "../lib/marketplace-product-photo-source";

const marketplaceRouter = readFileSync("server/marketplace-router.ts", "utf8");
const trustEngine = readFileSync("server/trust-engine.ts", "utf8");
const home = readFileSync("components/c1-transactional-dashboards.tsx", "utf8");
const storeSetup = readFileSync("app/merchant/store-setup.tsx", "utf8");
const merchantDashboard = readFileSync("app/merchant/dashboard.tsx", "utf8");
const portfolioService = readFileSync("server/merchant-portfolio-service.ts", "utf8");

test("review submit verifies authenticated completed purchase before setting verified flag", () => {
  assert.match(marketplaceRouter, /assertVerifiedMarketplaceReview/);
  assert.match(marketplaceRouter, /db\.select\(\)\.from\(orders\).*eq\(orders\.id, input\.orderId\)/s);
  assert.match(marketplaceRouter, /storeOwnerId: store\.ownerId/);
  assert.match(marketplaceRouter, /isVerifiedPurchase: true/);
});

test("review submit reuses canonical trust engine instead of rating average shortcut", () => {
  assert.match(marketplaceRouter, /updateStoreTrustScore\(product\.storeId\)/);
  assert.doesNotMatch(marketplaceRouter, /const trustScore = Math\.round\(\(avgResult\.avg/);
});

test("trust engine derives order evidence from canonical Marketplace orders", () => {
  assert.match(trustEngine, /from\(orders\)/);
  assert.match(trustEngine, /eq\(orders\.merchantId, store\.ownerId\)/);
  assert.match(trustEngine, /order\.status === "completed"/);
  assert.match(trustEngine, /order\.status === "cancelled"/);
  assert.doesNotMatch(trustEngine, /\|\| store\.totalOrders/);
});

test("merchant portfolio endpoint is private and derives full DB aggregates", () => {
  assert.match(marketplaceRouter, /portfolioSummary: protectedProcedure/);
  assert.match(marketplaceRouter, /getMerchantPortfolioSummary\(user\.id\)/);
  assert.match(portfolioService, /where\(eq\(products\.storeId, store\.id\)\)/);
  assert.match(portfolioService, /where\(eq\(orders\.merchantId, ownerId\)\)/);
});

test("merchant dashboard uses portfolio summary for counts, not first five products", () => {
  assert.match(merchantDashboard, /trpc\.store\.portfolioSummary\.useQuery/);
  assert.match(merchantDashboard, /portfolio\?\.products\.live/);
  assert.match(merchantDashboard, /portfolio\?\.orders\.total/);
  assert.match(merchantDashboard, /portfolio\?\.orders\.new/);
  assert.match(merchantDashboard, /portfolio\?\.listingQuality\.needsAttention/);
  assert.doesNotMatch(merchantDashboard, /products\?\.products\.filter\(\(p: any\) => p\.status === "approved"\)/);
});

test("the normal merchant queue opens its existing store dashboard and keeps the order list", () => {
  const merchantHome = home.slice(home.indexOf("function MerchantDashboard"), home.indexOf("function DeliveryPartnerDashboard"));
  assert.match(home, /case "merchant":\s*return <MerchantDashboard viewerId=\{viewerId\}/);
  assert.match(merchantHome, /useState<[^>]+>\("merchant_queue"\)/);
  assert.match(merchantHome, /myOrders\.useInfiniteQuery\(\s*\{ view, viewerId \}/);
  assert.match(merchantHome, /value: "merchant_delivery", label: "In delivery"/);
  assert.match(merchantHome, /getNextPageParam: \(lastPage\) => lastPage\.nextCursor/);
  assert.match(merchantHome, /router\.push\(`\/merchant-order\/\$\{order\.id\}`\)/);
  assert.match(merchantHome, /router\.push\("\/merchant\/dashboard"\)[\s\S]*?Manage store/);
  assert.match(merchantDashboard, /Back to order queue/);
  assert.match(merchantDashboard, /storeQuery\.isError \|\| storeQuery\.isPaused[\s\S]*?Retry store[\s\S]*?storeQuery\.isSuccess && store === null/);
  assert.match(merchantDashboard, /accessibilityLabel="Store Setup"/);
  assert.match(merchantDashboard, /router\.push\("\/merchant\/reviews"\)/);
  assert.match(storeSetup, /<StoreSetupForm key=\{user.id\} viewerId=\{user.id\}/);
  assert.match(storeSetup, /\(storeQuery\.isError && !storeQuery\.isFetching\) \|\| storeQuery\.isPaused[\s\S]*?Retry store[\s\S]*?Create Store/);
});

test("merchant store setup waits for the current result before choosing create or edit", () => {
  assert.match(storeSetup, /getMyStore\.useQuery\(\s*\{ viewerId \},\s*\{ refetchOnMount: "always", staleTime: 0, retry: false \}/);
  assert.match(storeSetup, /storeReady = storeQuery\.isSuccess && storeQuery\.isFetchedAfterMount && !storeQuery\.isFetching && !storeQuery\.isPaused/);
  assert.match(storeSetup, /if \(!storeReady \|\| loadedStore\.current === store\) return;\s*loadedStore\.current = store;/);
  assert.match(storeSetup, /if \(!storeReady \|\| saving\) return;[\s\S]*?updateMutation\.mutateAsync[\s\S]*?createMutation\.mutateAsync/);
  assert.match(storeSetup, /if \(!storeReady\)[\s\S]*?Checking store…[\s\S]*?isEditing \? "Edit Store" : "Create Store"/);
  assert.match(storeSetup, /disabled=\{saving \|\| !storeReady\}/);
});

test("recent products use the current account and each product’s stored currency", () => {
  assert.match(merchantDashboard, /trpc\.product\.myProducts\.useQuery\(\s*\{ viewerId, limit: 5 \},\s*\{ enabled: canReadCatalogue, staleTime: 0, retry: false \}/);
  assert.match(merchantDashboard, /\{product.currency\} \{product.price\}/);
  assert.match(merchantDashboard, /Recent Products/);
});

test("merchant product detail separates interrupted reads from confirmed absence", () => {
  const detail = readFileSync("app/merchant/product/[id].tsx", "utf8");
  assert.match(detail, /getOwnedById\.useQuery\(\s*\{ id: productId, viewerId \},\s*\{ enabled: canReadProduct, refetchOnMount: "always", staleTime: 0, retry: false \}/);
  assert.match(detail, /useFocusEffect\(useCallback\(\(\) => \{\s*if \(canReadProduct\) refreshProduct\(\);/);
  assert.match(detail, /useRefreshOnForeground\(canReadProduct, refreshProduct\)/);
  assert.match(detail, /if \(loading \|\| checking\)[\s\S]*?Checking product[\s\S]*?if \(productQuery\.isError \|\| productQuery\.isPaused \|\| product === undefined\)[\s\S]*?Retry product[\s\S]*?if \(product === null\)[\s\S]*?Product Not Found/);
  assert.match(detail, /const editing = parcelEdit && parcelEdit\.status === editableStatus && parcelEdit\.viewerId === viewerId/);
});

test("merchant catalogue pages the current account and filter with a way back after a failed read", () => {
  const screen = readFileSync("app/merchant/products.tsx", "utf8");
  assert.match(screen, /page && page\.viewerId === viewerId \? page\.offset : 0/);
  assert.match(screen, /useEffect\(\(\) => \{\s*setPage\(null\);\s*setSearch\(null\);\s*\}, \[viewerId\]\)/);
  assert.match(screen, /trpc\.product\.myProducts\.useQuery\(\s*\{ viewerId, status: filter === "all" \? undefined : filter, search: appliedSearch \|\| undefined, limit: PAGE_SIZE, offset \}/);
  assert.match(screen, /function selectFilter\(value: FilterStatus\) \{\s*setFilter\(value\);\s*setPage\(null\);/);
  assert.match(screen, /onPress=\{\(\) => selectFilter\(f\.key\)\}/);
  assert.match(screen, /catalogue && !isFetching && nextOffset < catalogue\.total/);
  assert.match(screen, /\(offset > 0 \|\| hasNext\)[\s\S]*?setPage\(\{ viewerId, offset: offset - PAGE_SIZE \}\)[\s\S]*?Previous products[\s\S]*?setPage\(\{ viewerId, offset: nextOffset \}\)[\s\S]*?Next products[\s\S]*?Products unavailable/);
  assert.match(screen, /offset > 0 \? "No products on this page"[\s\S]*?offset === 0 && filter === "all"/);
});

test("merchant catalogue searches the current account and clears both the query and page", () => {
  const screen = readFileSync("app/merchant/products.tsx", "utf8");
  assert.match(screen, /const ownSearch = search\?\.viewerId === viewerId \? search : null/);
  assert.match(screen, /function applySearch\(\) \{[\s\S]*?draftSearch\.trim\(\)[\s\S]*?setSearch\(\{ viewerId, draft: term, applied: term \}\);\s*setPage\(null\)/);
  assert.match(screen, /function clearSearch\(\) \{\s*setSearch\(null\);\s*setPage\(null\)/);
  assert.match(screen, /accessibilityLabel="Search products by name"[\s\S]*?onSubmitEditing=\{applySearch\}[\s\S]*?onPress=\{applySearch\}/);
  assert.match(screen, /accessibilityLabel="Clear product search"[\s\S]*?onPress=\{clearSearch\}/);
  assert.match(screen, /No products match this search[\s\S]*?offset === 0 && filter === "all" && !appliedSearch/);
});

test("merchant catalogue exposes the suspended filter and the saved moderation reason", () => {
  const screen = readFileSync("app/merchant/products.tsx", "utf8");
  assert.match(screen, /\{ key: "suspended", label: "Suspended" \}/);
  assert.match(screen, /className="flex-row flex-wrap mb-4 gap-2"[\s\S]*?accessibilityRole="button"[\s\S]*?accessibilityState=\{\{ selected: filter === f\.key \}\}/);
  assert.match(screen, /filter === "suspended" \? "No suspended products"/);
  assert.match(screen, /\(item\.status === "rejected" \|\| item\.status === "suspended"\) && item\.moderationNote[\s\S]*?Reason: \{item\.moderationNote\}/);
});

test("merchant dashboard rechecks store access before showing current catalogue or setup", () => {
  assert.match(merchantDashboard, /useFocusEffect\(useCallback\(\(\) => \{\s*if \(canReadStore\) refreshStore\(\);/);
  assert.match(merchantDashboard, /useRefreshOnForeground\(canReadStore, refreshStore\)/);
  assert.match(merchantDashboard, /refetchStore\(\{ cancelRefetch: false \}\)/);
  assert.match(merchantDashboard, /checkingStore = canReadStore && !storeQuery.isPaused && \(storeQuery.isFetching \|\| !storeQuery.isFetchedAfterMount\)/);
  assert.match(merchantDashboard, /canReadCatalogue = canReadStore && !checkingStore && storeQuery.isSuccess && !storeQuery.isPaused && store != null/);
  assert.match(merchantDashboard, /if \(loading \|\| checkingStore\)[\s\S]*?Checking store…[\s\S]*?Retry store[\s\S]*?storeQuery\.isSuccess && store === null/);
  assert.match(merchantDashboard, /canReadCatalogue && !checkingProducts[\s\S]*?canReadCatalogue && !checkingPortfolio/);
  assert.match(merchantDashboard, /retryLabel="Retry recent products"[\s\S]*?productsQuery\.refetch\(\{ cancelRefetch: false \}\)/);
});

test("product photo authorization is attached only to a managed image on the DROPi API", () => {
  const api = "https://dropi.example.test";
  const path = `/api/dropi-media/product/01234567-89ab-cdef-0123-456789abcdef/${"a".repeat(64)}`;
  assert.equal(managedProductPhotoSource([`https://outside.example.test${path}`], api, "private"), null);
  assert.deepEqual(managedProductPhotoSource([path], api, "private"), {
    uri: api + path, headers: { Authorization: "Bearer private" },
  });
  assert.deepEqual(publicProductPhotoSource([path], api, "Store zone, A"), {
    uri: api + path + "?zone=Store%20zone%2C%20A",
  });
  assert.deepEqual(publicProductPhotoSource(["https://outside.example.test/product.jpg"], api, "Store zone"), {
    uri: "https://outside.example.test/product.jpg",
  });
});
