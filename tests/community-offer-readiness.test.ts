import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { communityOfferPhotoReadIssue, communityOfferRequirements } from "../lib/community-offer-readiness";
import { MARKETPLACE_MAX_IMAGE_BYTES } from "../shared/marketplace-policy";

test("draft photo failures identify the attachment and keep the server size boundary", () => {
  assert.equal(communityOfferPhotoReadIssue("", 1), "Primary photo could not be read. Remove it and attach a replacement.");
  assert.equal(communityOfferPhotoReadIssue("", 2), "Item photo 2 could not be read. Remove it and attach a replacement.");
  assert.equal(communityOfferPhotoReadIssue(Buffer.alloc(MARKETPLACE_MAX_IMAGE_BYTES).toString("base64"), 1), null);
  const larger = Buffer.alloc(MARKETPLACE_MAX_IMAGE_BYTES + 1).toString("base64");
  assert.equal(communityOfferPhotoReadIssue(larger, 3), "Item photo 3 exceeds 2 MB. Remove it and attach a smaller photo.");
});

const now = new Date("2026-12-10T12:00:00Z");
const complete: Parameters<typeof communityOfferRequirements>[0] = {
  title: "Books",
  description: "",
  zone: "Synthetic",
  category: "Books & Stationery",
  itemCondition: "used",
  photoCount: 1,
  attestation: {
    rulesAccepted: true,
    truthfulListing: true,
    authorizedToOffer: true,
    notProhibitedRestricted: true,
    moderationAcknowledged: true,
  },
  expiresAt: new Date("2026-12-11T12:00:00Z"),
  offerType: "donation",
  ingredients: "",
  allergens: "",
  storageInstructions: "",
  useByDate: "",
};

test("the seller sees outstanding title, zone, category, photo, expiry and declarations", () => {
  assert.deepEqual(communityOfferRequirements(complete, now), []);
  assert.deepEqual(communityOfferRequirements({
    ...complete,
    title: "x",
    zone: "",
    category: "unclassified",
    photoCount: 0,
    expiresAt: now,
    attestation: { ...complete.attestation, authorizedToOffer: false },
  }, now), [
    "Enter an offer title with 2 to 200 characters.",
    "An operating zone is required.",
    "Choose a Marketplace category.",
    "Add at least one item photo.",
    "Choose a future expiry date.",
    "Confirm all Marketplace posting declarations.",
  ]);
});

test("a future draft expiry outside the storage range asks for an earlier calendar date", () => {
  assert.deepEqual(communityOfferRequirements({
    ...complete,
    expiresAt: new Date("2038-01-19T03:14:08Z"),
  }, now), ["Choose an earlier expiry date from the calendar."]);
});

test("food declarations use the existing lengths and prepared food requires use-by information", () => {
  const food = {
    ...complete,
    category: "Food & Groceries",
    itemCondition: "prepared" as const,
    ingredients: " x ",
    allergens: "a".repeat(2001),
    useByDate: " ",
  };
  assert.deepEqual(communityOfferRequirements(food, now), [
    "Provide ingredients (2 to 3000 characters).",
    "Provide allergen information (2 to 2000 characters).",
    "Provide storage instructions (2 to 2000 characters).",
    "Enter a use-by or consumption date for prepared food (up to 40 characters).",
  ]);
  const declared = { ...food, ingredients: "Flour", allergens: "Wheat", storageInstructions: "Keep chilled" };
  assert.deepEqual(communityOfferRequirements({ ...declared, useByDate: "11 Dec 2026" }, now), []);
  assert.equal(communityOfferRequirements({ ...declared, useByDate: "a".repeat(41) }, now).length, 1);
  assert.deepEqual(communityOfferRequirements({ ...declared, itemCondition: "new" }, now), []);
  assert.deepEqual(communityOfferRequirements({ ...food, category: complete.category }, now), []);
});

test("the Community Offer checklist rejects invisible-only titles, zones and required food text", () => {
  const invisible = "\u200b\u2060\ufe0f";
  assert.deepEqual(communityOfferRequirements({ ...complete, title: invisible, zone: invisible }, now), [
    "Enter a readable offer title.",
    "Check that your operating zone contains readable text.",
  ]);
  assert.deepEqual(communityOfferRequirements({ ...complete, title: "\u200bCărți", zone: "Mānila" }, now), []);

  const food = {
    ...complete,
    category: "Food & Groceries",
    itemCondition: "prepared" as const,
    ingredients: invisible,
    allergens: invisible,
    storageInstructions: invisible,
    useByDate: invisible,
  };
  assert.deepEqual(communityOfferRequirements(food, now), [
    "Enter readable ingredients.",
    "Enter readable allergen information.",
    "Enter readable storage instructions.",
    "Enter a readable use-by or consumption date for prepared food.",
  ]);
  assert.deepEqual(communityOfferRequirements({
    ...food,
    ingredients: "Făină",
    allergens: "Grâu",
    storageInstructions: "A se păstra la rece",
    useByDate: "11 Dec 2026",
  }, now), []);
  assert.deepEqual(communityOfferRequirements({ ...food, category: complete.category }, now), []);
});

test("item condition must be chosen and Other remains a valid choice", () => {
  assert.deepEqual(communityOfferRequirements({ ...complete, itemCondition: null }, now), [
    "Choose the item condition.",
  ]);
  assert.deepEqual(communityOfferRequirements({ ...complete, itemCondition: "other" }, now), []);
  const screen = readFileSync("app/p2p.tsx", "utf8");
  assert.match(screen, /useState<MarketplaceItemCondition \| null>\(null\)/);
  assert.match(screen, /setCategory\(""\); setItemCondition\(null\)/);
  assert.match(screen, /if \(category === policy.label\) return;\s*setCategory\(policy.label\);\s*setItemCondition\(null\)/);
  assert.match(screen, /requirements.length > 0 \|\| !itemCondition/);
});

test("a fixed price requires the amount, chosen currency and any pending confirmation", () => {
  const priced = { ...complete, offerType: "fixed_price" as const };
  assert.deepEqual(communityOfferRequirements(priced, now), [
    "Enter a valid positive price.",
    "Choose a currency for the offer.",
  ]);
  const ready = { ...priced, price: 12.5, currency: "EUR" as const };
  assert.deepEqual(communityOfferRequirements({ ...ready, pendingPriceCurrency: "PHP" }, now), [
    "Confirm or keep the current currency.",
  ]);
  assert.deepEqual(communityOfferRequirements(ready, now), []);
});

test("the displayed requirements, button and submit handler use the same draft", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  assert.match(screen, /offerRequirements = communityOfferRequirements\(offerDraft, expiryClock\)/);
  assert.match(screen, /offerSubmitDisabled = !offerAttemptKey \|\| photoControlsDisabled \|\| offerRequirements.length > 0/);
  assert.match(screen, /offerRequirements.map\(\(requirement\)/);
  assert.match(screen, /disabled=\{offerSubmitDisabled\}/);
  assert.match(screen, /async function submitOffer\(\)[\s\S]*?communityOfferRequirements\(offerDraft, now\)[\s\S]*?await imageToBase64\(image\)/);
  assert.match(screen, /useByDate: itemCondition === "prepared" \? useByDate.trim\(\) : undefined/);
  assert.match(screen, /accessibilityRole="checkbox"[\s\S]*?aria-checked=\{attestation\[key\]\}[\s\S]*?accessibilityState=\{\{ checked: attestation\[key\], disabled: offerDraftLocked \}\}/);
});

test("the posting guidance is beside the explicit acknowledgement and does not change it", () => {
  const screen = readFileSync("app/p2p.tsx", "utf8");
  const declarations = screen.slice(
    screen.indexOf("Marketplace posting declarations *"),
    screen.indexOf("Submit complete listing for moderation"),
  );
  assert.match(declarations, /MARKETPLACE_LISTING_POLICY_VERSION[\s\S]*?aria-expanded=\{showPostingRules\}/);
  assert.match(declarations, /onPress=\{\(\) => setShowPostingRules\(\(visible\) => !visible\)\}/);
  assert.match(declarations, /Read Community Offer rules[\s\S]*?COMMUNITY_OFFER_POSTING_GUIDANCE\.map[\s\S]*?ATTESTATIONS\.map/);
  assert.match(declarations, /onPress=\{\(\) => editOfferDraft\(\(\) => setAttestation\(\(current\) => \(\{ \.\.\.current, \[key\]: !current\[key\] \}\)\)\)\}/);
});
