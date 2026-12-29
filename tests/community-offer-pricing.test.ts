import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { COMMUNITY_OFFER_CURRENCIES, formatCommunityOfferPrice, formatStoredCommunityOfferPrice, parseCommunityOfferPrice } from "../lib/community-offer-pricing";
import { normalizeP2pCommunityOffer } from "../server/p2p-policy";

test("fixed-price entry accepts either decimal separator without changing the amount", () => {
  assert.equal(parseCommunityOfferPrice("250.75"), 250.75);
  assert.equal(parseCommunityOfferPrice(" 250,75 "), 250.75);
  assert.equal(parseCommunityOfferPrice(",50"), 0.5);
  assert.equal(parseCommunityOfferPrice("99999999.99"), 99999999.99);
  for (const invalid of ["", "0", "0,00", "-2", "1e3", "12.345", "1,200.00", "1 200", "000000001", "100000000"]) {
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
    expiresAt: new Date("2026-12-01T00:00:00Z"),
  };
  for (const currency of [undefined, "", "   "]) {
    assert.throws(() => normalizeP2pCommunityOffer({ ...offer, currency }), /select a currency/i);
  }
  for (const currency of ["GBP", "XYZ"]) {
    assert.throws(() => normalizeP2pCommunityOffer({ ...offer, currency }), /supported currency/i);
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
  assert.match(screen, /onPress=\{\(\) => selectPriceCurrency\(code\)\}/);
  assert.match(screen, /const currency = offerType === "fixed_price" \? priceCurrency : undefined/);
  assert.match(submit, /communityOfferRequirements\(offerDraft, now\)[\s\S]*?createOffer\.mutateAsync\(\{[\s\S]*?currency,[\s\S]*?fixedPrice: price/);
  assert.match(screen, /offer\.offerType === "fixed_price" && \([\s\S]*?formatStoredCommunityOfferPrice\(offer\.fixedPrice, offer\.currency\)/);
});

test("the price preview and submission gate use the same validated amount and currency", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  assert.match(screen, /const price = offerType === "fixed_price" \? parseCommunityOfferPrice\(fixedPrice\) : undefined/);
  assert.match(screen, /const offerDraft = \{[\s\S]*?offerType, price, currency, pendingPriceCurrency/);
  assert.match(screen, /const offerDraftLocked = isSubmittingOffer \|\| isCheckingOfferSubmission;/);
  assert.match(screen, /const photoControlsDisabled = isPickingPhoto \|\| offerDraftLocked;/);
  assert.match(screen, /const offerSubmitDisabled = !offerAttemptKey \|\| photoControlsDisabled \|\| offerRequirements.length > 0;/);
  assert.match(screen, /disabled=\{offerSubmitDisabled\}/);
  assert.match(screen, /\x60Offer price \$\{formatCommunityOfferPrice\(price, currency\)\}\x60/);
  assert.match(screen, /currency,\s*fixedPrice: price,/);
});

test("changing an entered price currency shows both amounts before applying the selection", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  assert.match(screen, /function selectPriceCurrency[\s\S]*?if \(currency && price !== undefined && next !== currency\) \{\s*setPendingPriceCurrency\(next\);\s*return;/);
  assert.match(screen, /Change \{formatCommunityOfferPrice\(price, currency\)\} to \{formatCommunityOfferPrice\(price, pendingPriceCurrency\)\}\? The amount stays the same\./);
  assert.match(screen, /onPress=\{\(\) => editOfferDraft\(\(\) => setPendingPriceCurrency\(undefined\)\)\}[\s\S]*?Keep \{currency\}/);
  assert.match(screen, /onPress=\{\(\) => editOfferDraft\(\(\) => \{\s*setPriceCurrency\(pendingPriceCurrency\);\s*setPendingPriceCurrency\(undefined\);\s*\}\)\}[\s\S]*?Use \{pendingPriceCurrency\}/);
  assert.match(screen, /offerDraft = \{[\s\S]*?pendingPriceCurrency,[\s\S]*?offerRequirements = communityOfferRequirements\(offerDraft, expiryClock\)/);
  assert.match(screen, /async function submitOffer\(\) \{\s*if \(!offerAttemptKey \|\| !offerHistoryInput \|\| !accountScreenActive.current \|\| !isCurrentSession\(token\)\s*\|\| offerSubmission.current \|\| photoPickerInFlight.current\) return;/);
  assert.match(screen, /onChangeText=\{\(value\) => editOfferDraft\(\(\) => \{\s*setFixedPrice\(value\);\s*setPendingPriceCurrency\(undefined\);\s*\}\)\}/);
});

test("owner history and Marketplace present the recorded price or an unavailable state", () => {
  assert.equal(formatStoredCommunityOfferPrice("125.50", "PHP", "en-PH"), "PHP 125.50");
  assert.equal(formatStoredCommunityOfferPrice("99999999.99", "RON", "ro-RO"), "RON 99999999,99");
  assert.equal(formatStoredCommunityOfferPrice("12", "GBP", "en-IE"), "GBP 12.00");
  for (const amount of [null, "", "0", "125,50", "12.345", "1e2", "100000000"]) {
    assert.equal(formatStoredCommunityOfferPrice(amount, "EUR"), undefined, amount ?? "null");
  }
  for (const currency of [null, "", "EU", "123"]) {
    assert.equal(formatStoredCommunityOfferPrice("125.50", currency), undefined, currency ?? "null");
  }
  for (const path of ["app/p2p.tsx", "app/(tabs)/marketplace.tsx"]) {
    const view = readFileSync(path, "utf8");
    assert.match(view, /offer\.offerType === "fixed_price" && \([\s\S]*?formatStoredCommunityOfferPrice\(offer\.fixedPrice, offer\.currency\) \?\? "Offer price unavailable"/);
  }
});

test("moderation displays the original saved amount and currency for fixed-price offers only", () => {
  const view = readFileSync("app/admin/p2p-moderation.tsx", "utf8");
  assert.match(view, /const recordedPrice = listing\.offerType === "fixed_price"\s*\? formatStoredCommunityOfferPrice\(listing\.fixedPrice, listing\.currency\)/);
  assert.match(view, /listing\.offerType === "fixed_price" && \([\s\S]*?recordedPrice \? `Original price: \$\{recordedPrice\}` : "Offer price unavailable"/);
  const workflow = readFileSync(".github/workflows/validate-c1-checkout-p2p-pr.yml", "utf8");
  assert.match(workflow, /^\s*- app\/admin\/p2p-moderation\.tsx$/m);
});

test("public offer details display the confirmed listing price or free offer type", () => {
  const view = readFileSync("app/(tabs)/marketplace.tsx", "utf8");
  const details = view.slice(view.indexOf("function CommunityOfferDetails("), view.indexOf("function ProductCard("));
  assert.match(details, /\) : offer \? \([\s\S]*?offer\.offerType === "fixed_price" \? \([\s\S]*?formatStoredCommunityOfferPrice\(offer\.fixedPrice, offer\.currency\) \?\? "Offer price unavailable"[\s\S]*?\) : \([\s\S]*?offer\.offerType === "donation" \? "Donation" : "Free transfer"/);
  assert.match(view, /<CommunityOfferDetails\s+listingId=\{openOfferId\}\s+offer=\{selectedOffer\}/);
});

test("the price preview and stored price follow the locale while retaining the chosen currency", () => {
  for (const [locale, expected] of [["ro-RO", "PHP 125,50"], ["en-PH", "PHP 125.50"]]) {
    assert.equal(formatCommunityOfferPrice(125.5, "PHP", locale), expected);
    assert.equal(formatStoredCommunityOfferPrice("125.50", "PHP", locale), expected);
  }
});

test("the submission confirmation uses only the price acknowledged by the server", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  const submit = screen.slice(screen.indexOf("async function submitOffer()"), screen.indexOf("async function submitParcel()"));
  assert.match(submit, /const savedOffer = await createOffer\.mutateAsync/);
  assert.match(submit, /if \(!isCurrent\(\)\) return;\s*setCanCheckOfferSubmission\(!cleared\);[\s\S]*?myCommunityOffers\.invalidate\(offerHistoryInput\);[\s\S]*?Alert\.alert\("Submitted/);
  assert.match(submit, /savedOffer\.savedPrice\s*\? formatStoredCommunityOfferPrice\(savedOffer\.savedPrice\.amount, savedOffer\.savedPrice\.currency\)\s*: undefined/);
  assert.match(submit, /Alert\.alert\("Submitted for moderation", [^\n]*savedPrice \?[^\n]*Saved price is \$\{savedPrice\}\.[^\n]*\$\{confirmation\}/);
});
