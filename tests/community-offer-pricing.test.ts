import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { COMMUNITY_OFFER_CURRENCIES, parseCommunityOfferPrice } from "../lib/community-offer-pricing";
import { normalizeP2pCommunityOffer } from "../server/p2p-policy";

test("fixed-price entry accepts either decimal separator without changing the amount", () => {
  assert.equal(parseCommunityOfferPrice("250.75"), 250.75);
  assert.equal(parseCommunityOfferPrice(" 250,75 "), 250.75);
  assert.equal(parseCommunityOfferPrice(",50"), 0.5);
  assert.equal(parseCommunityOfferPrice("99999999.99"), 99999999.99);
  for (const invalid of ["", "0", "0,00", "-2", "1e3", "12.345", "1,200.00", "1 200", "100000000"]) {
    assert.equal(parseCommunityOfferPrice(invalid), undefined, invalid);
  }
});

test("the P2P server preserves the original amount and each offered currency choice", () => {
  assert.deepEqual(COMMUNITY_OFFER_CURRENCIES.map(({ code }) => code), ["PHP", "EUR", "USD", "RON"]);
  for (const { code } of COMMUNITY_OFFER_CURRENCIES) {
    const pricing = normalizeP2pCommunityOffer({
      offerType: "fixed_price",
      fixedPrice: parseCommunityOfferPrice("125,50"),
      currency: code,
      now: new Date("2026-11-30T00:00:00Z"),
      expiresAt: new Date("2026-12-01T00:00:00Z"),
    });
    assert.equal(pricing.currency, code);
    assert.equal(pricing.fixedPrice, "125.50");
  }
});

test("fixed-price offers cannot acquire an implicit currency or rounded amount", () => {
  const offer = {
    offerType: "fixed_price" as const,
    fixedPrice: 125.5,
    now: new Date("2026-11-30T00:00:00Z"),
    expiresAt: new Date("2026-12-01T00:00:00Z"),
  };
  for (const currency of [undefined, "", "   "]) {
    assert.throws(() => normalizeP2pCommunityOffer({ ...offer, currency }), /select a currency/i);
  }
  for (const fixedPrice of [0.001, 12.345, 100_000_000]) {
    assert.throws(() => normalizeP2pCommunityOffer({ ...offer, currency: "PHP", fixedPrice }), /two decimal places/i);
  }
  assert.equal(normalizeP2pCommunityOffer({ ...offer, currency: "ron", fixedPrice: 99_999_999.99 }).fixedPrice, "99999999.99");
  const donation = normalizeP2pCommunityOffer({ ...offer, offerType: "donation", fixedPrice: undefined });
  assert.equal(donation.fixedPrice, null);
});

test("the seller selects currency before submission and sees the persisted price", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  const submit = screen.slice(screen.indexOf("async function submitOffer()"), screen.indexOf("async function submitParcel()"));
  assert.match(screen, /useState<CommunityOfferCurrency>\(\)/);
  assert.match(screen, /onPress=\{\(\) => setPriceCurrency\(code\)\}/);
  assert.match(screen, /const currency = offerType === "fixed_price" \? priceCurrency : undefined/);
  assert.match(submit, /if \(!currency\) return Alert.alert\("Currency required"[\s\S]*?createOffer\.mutateAsync\(\{[\s\S]*?currency,[\s\S]*?fixedPrice: price/);
  assert.match(screen, /offer\.offerType === "fixed_price" && offer\.fixedPrice != null[\s\S]*?\{offer.currency\} \{offer.fixedPrice\}/);
});

test("the price preview and submission gate use the same validated amount and currency", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  assert.match(screen, /const price = offerType === "fixed_price" \? parseCommunityOfferPrice\(fixedPrice\) : undefined/);
  assert.match(screen, /priceIncomplete = offerType === "fixed_price" && \(price === undefined \|\| !currency\)/);
  assert.match(screen, /const offerSubmitDisabled = [\s\S]*?\|\| priceIncomplete;/);
  assert.match(screen, /disabled=\{offerSubmitDisabled\}/);
  assert.match(screen, /\x60Offer price \$\{currency\} \$\{price\.toFixed\(2\)\}\x60/);
  assert.match(screen, /currency,\s*fixedPrice: price,/);
});
