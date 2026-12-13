import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { managedProductPhotoSource, publicProductPhotoSource } from "../lib/marketplace-product-photo-source";

const marketplaceRouter = readFileSync("server/marketplace-router.ts", "utf8");
const trustEngine = readFileSync("server/trust-engine.ts", "utf8");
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
