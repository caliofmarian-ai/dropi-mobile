import assert from "node:assert/strict";
import test from "node:test";
import { formatMarketplaceOrderTotal } from "../lib/marketplace-data";
import {
  MARKETPLACE_CATEGORY_POLICIES,
  evaluateMarketplaceListingVisibility,
  getMarketplaceCategoryPolicy,
  getMarketplaceDroneParcelFit,
  isStorableMarketplaceWeight,
  normalizeMarketplaceCategory,
  normalizeMarketplaceZone,
  parseMarketplaceParcelInputs,
  parseMarketplaceProductStock,
  readMarketplaceOrderCurrency,
  sameMarketplaceZone,
} from "../shared/marketplace-policy";

test("stock text distinguishes an omitted count, explicit zero and invalid text", () => {
  assert.equal(parseMarketplaceProductStock(""), undefined);
  assert.equal(parseMarketplaceProductStock("   "), undefined);
  assert.equal(parseMarketplaceProductStock(" 0 "), 0);
  assert.equal(parseMarketplaceProductStock("007"), 7);
  assert.equal(parseMarketplaceProductStock("2147483647"), 2_147_483_647);
  for (const text of ["-1", "1.5", "1,5", "12 boxes", "1 000", "1e2", "0x12", "2147483648"]) {
    assert.equal(parseMarketplaceProductStock(text), null);
  }
});

test("the drone catalogue check requires a complete package and includes the size and weight boundaries", () => {
  const box = { l: 30, w: 30, h: 30 };
  assert.equal(getMarketplaceDroneParcelFit(2000, box), "within_limits");
  assert.equal(getMarketplaceDroneParcelFit(2000.01, box), "outside_limits");
  assert.equal(getMarketplaceDroneParcelFit(2000, { ...box, l: 30.01 }), "outside_limits");
  for (const dimensions of [null, { l: 10, w: 10 }, { ...box, h: 0 }, { ...box, h: -1 }, { ...box, h: "30" }]) {
    assert.equal(getMarketplaceDroneParcelFit(2000, dimensions), "unavailable");
  }
  assert.equal(getMarketplaceDroneParcelFit(NaN, box), "unavailable");
  assert.equal(isStorableMarketplaceWeight(0.001), false);
  assert.equal(isStorableMarketplaceWeight(0.01), true);
  assert.equal(isStorableMarketplaceWeight(999999.99), true);
  assert.equal(isStorableMarketplaceWeight(1_000_000), false);
});

test("parcel forms accept decimal comma and distinguish cleared from incomplete dimensions", () => {
  const box = { weight: "2000,005", l: "30", w: "29,5", h: "30.0" };
  const full = parseMarketplaceParcelInputs(box);
  assert.deepEqual(full.dimensions, { l: 30, w: 29.5, h: 30 });
  assert.equal(full.invalidDimensions, false);
  assert.equal(full.storedWeight, Number((2000.005).toFixed(2)));
  const cleared = parseMarketplaceParcelInputs({ ...box, l: "", w: " ", h: "" });
  assert.equal(cleared.dimensions, null);
  assert.equal(cleared.invalidDimensions, false);
  for (const h of ["", "0", "-1", "1e2"]) {
    assert.equal(parseMarketplaceParcelInputs({ ...box, h }).invalidDimensions, true);
  }
  assert.ok(Number.isNaN(parseMarketplaceParcelInputs({ ...box, weight: ".001" }).storedWeight));
});

test("order totals use a recorded currency only when every saved line agrees", () => {
  assert.equal(readMarketplaceOrderCurrency([{ currency: "EUR" }, { currency: "EUR" }]), "EUR");
  assert.equal(readMarketplaceOrderCurrency([{ currency: "EUR" }, { currency: "PHP" }]), null);
  assert.equal(readMarketplaceOrderCurrency([{ currency: "EUR" }, { quantity: 1 }]), null);
  assert.equal(readMarketplaceOrderCurrency([{ currency: "12X" }]), null);
  assert.equal(readMarketplaceOrderCurrency([]), null);
  assert.match(formatMarketplaceOrderTotal({ totalAmount: 12.5, totalCurrency: "EUR" }), /^EUR /);
  assert.equal(formatMarketplaceOrderTotal({ totalAmount: 12.5 }), "Total unavailable");
});

test("controlled Marketplace exposes one non-empty category policy set", () => {
  assert.ok(MARKETPLACE_CATEGORY_POLICIES.length > 0);
  assert.equal(new Set(MARKETPLACE_CATEGORY_POLICIES.map((item) => item.id)).size, MARKETPLACE_CATEGORY_POLICIES.length);
  assert.equal(new Set(MARKETPLACE_CATEGORY_POLICIES.map((item) => item.label)).size, MARKETPLACE_CATEGORY_POLICIES.length);
});

test("category labels and stable ids normalize to the same governed category", () => {
  assert.equal(normalizeMarketplaceCategory("electronics"), "Electronics");
  assert.equal(normalizeMarketplaceCategory(" Electronics "), "Electronics");
  assert.equal(normalizeMarketplaceCategory("food-groceries"), "Food & Groceries");
  assert.equal(normalizeMarketplaceCategory("Food & Groceries"), "Food & Groceries");
});

test("unknown categories cannot enter the controlled Marketplace", () => {
  assert.equal(getMarketplaceCategoryPolicy("anything-goes"), null);
  assert.throws(() => normalizeMarketplaceCategory("anything-goes"), /not eligible/i);
});

test("category financial limits come from the same policy object", () => {
  const electronics = getMarketplaceCategoryPolicy("Electronics");
  assert.ok(electronics);
  assert.equal(electronics.minPrice, 5);
  assert.equal(electronics.maxPrice, 50000);
});

test("zones are normalized without inventing a geographic registry", () => {
  assert.equal(normalizeMarketplaceZone("  Manila   Central  "), "Manila Central");
  assert.equal(sameMarketplaceZone("Manila Central", " manila   central "), true);
  assert.equal(sameMarketplaceZone("Manila Central", "Makati"), false);
  assert.throws(() => normalizeMarketplaceZone("   "), /required/i);
});

test("approved listing is visible only when category, stock and all zone scopes agree", () => {
  const result = evaluateMarketplaceListingVisibility({
    status: "approved",
    isActive: true,
    stock: 4,
    category: "Electronics",
    productZone: "Manila Central",
    storeZone: "Manila Central",
    requestedZone: "manila central",
  });
  assert.deepEqual(result, { visible: true, purchasable: true, reasons: [] });
});

test("out-of-stock and cross-zone listings are suppressed", () => {
  const result = evaluateMarketplaceListingVisibility({
    status: "approved",
    isActive: true,
    stock: 0,
    category: "Electronics",
    productZone: "Makati",
    storeZone: "Makati",
    requestedZone: "Manila Central",
  });
  assert.equal(result.visible, false);
  assert.deepEqual(result.reasons.sort(), ["OUTSIDE_REQUESTED_ZONE", "OUT_OF_STOCK"].sort());
});

test("store/product zone mismatch is never considered purchasable", () => {
  const result = evaluateMarketplaceListingVisibility({
    status: "approved",
    isActive: true,
    stock: null,
    category: "Electronics",
    productZone: "Makati",
    storeZone: "Manila Central",
    requestedZone: "Makati",
  });
  assert.equal(result.purchasable, false);
  assert.ok(result.reasons.includes("STORE_PRODUCT_ZONE_MISMATCH"));
});
