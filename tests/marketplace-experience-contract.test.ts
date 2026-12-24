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
  assert.match(storeSetup, /storeQuery\.isError \|\| storeQuery\.isPaused[\s\S]*?Retry store[\s\S]*?Create Store/);
});

test("recent products use the current account and each product’s stored currency", () => {
  assert.match(merchantDashboard, /trpc\.product\.myProducts\.useQuery\(\{ viewerId, limit: 5 \}, \{ enabled: canReadCatalogue \}\)/);
  assert.match(merchantDashboard, /\{product.currency\} \{product.price\}/);
  assert.match(merchantDashboard, /Recent Products/);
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

test("Marketplace rechecks the current product page on focus and foreground", () => {
  const catalogue = readFileSync("app/(tabs)/marketplace.tsx", "utf8");
  assert.match(catalogue, /product\.listActive\.useQuery\(\s*\{ zone, category: selectedCategory \|\| undefined, limit: PRODUCT_PAGE_SIZE, offset: productOffset \}/);
  const [focus, foreground] = catalogue.split("useFocusEffect(useCallback(() => {").slice(1);
  assert.match(focus, /if \(!zone \|\| viewerId == null\) return;[\s\S]*?void refetchProducts\(\{ cancelRefetch: false \}\);[\s\S]*?void refetchCommunityOffers/);
  assert.match(foreground, /if \(state !== "active"\) return;\s*void refetchProducts\(\{ cancelRefetch: false \}\);/);
  assert.doesNotMatch(focus, /setProductPage\(/);
  assert.doesNotMatch(foreground.split("function closeOfferDetails")[0], /setProductPage\(/);
});

test("Marketplace distinguishes a product read in flight from an empty or failed page", () => {
  const catalogue = readFileSync("app/(tabs)/marketplace.tsx", "utf8");
  assert.match(catalogue, /const productsUnavailable = productsQuery\.isError \|\| productsQuery\.isPaused/);
  assert.match(catalogue, /catalogue && !productsQuery\.isFetching && \(/);
  assert.match(catalogue, /ListEmptyComponent=\{productsUnavailable \? \([\s\S]*?Retry products[\s\S]*?\) : productsQuery\.isPending \|\| productsQuery\.isFetching \? \([\s\S]*?Loading products[\s\S]*?\) : \([\s\S]*?No products on this page/);
});
