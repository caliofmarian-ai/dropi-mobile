import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROFILE_LANGUAGES } from "../shared/profile-language";
import { hasVisibleMarketplaceText } from "../shared/marketplace-visible-text";
import { hasVisibleMarketplaceText as serverVisibility } from "../server/marketplace-visible-text";
import { SAVED_ADDRESS_LABELS } from "../shared/saved-address-language";

test("saved address languages preserve the user-entered address label in accessible actions", () => {
  const addressLabel = "Apartament • QA";
  for (const language of PROFILE_LANGUAGES) {
    const labels = SAVED_ADDRESS_LABELS[language];
    assert.ok(labels.editNamed(addressLabel).includes(addressLabel));
    assert.ok(labels.removeNamed(addressLabel).includes(addressLabel));
    assert.notEqual(labels.editNamed(addressLabel), labels.removeNamed(addressLabel));
    assert.notEqual(labels.permissionDenied, labels.locationUnavailable);
  }
  assert.equal(SAVED_ADDRESS_LABELS.ro.title, "Adrese salvate");
  assert.equal(SAVED_ADDRESS_LABELS.tl.title, "Mga naka-save na address");
});

test("saved addresses render feedback in the confirmed Profile language", () => {
  const profile = readFileSync("app/(tabs)/profile.tsx", "utf8");
  const editor = readFileSync("components/account-saved-addresses.tsx", "utf8");
  assert.match(profile, /<AccountSavedAddresses userId=\{user.id\} language=\{selectedLanguage\}/);
  assert.match(editor, /SAVED_ADDRESS_LABELS\[language\]/);
  assert.match(editor, /\{labels\[feedback\]\}/);
  assert.match(editor, /error instanceof PrivateParcelLocationError \? error.code : "locationUnavailable"/);
  assert.match(editor, /mutateAsync\(\{ \.\.\.scope, \.\.\.input \}\)/);
});

test("saved address client and API use the same readable text predicate", () => {
  assert.equal(hasVisibleMarketplaceText, serverVisibility);
  for (const invisible of ["", " \t\n", "\u200b\u2060\ufe0f", "\u0001\u202f", "\u{E0100}"]) {
    assert.equal(hasVisibleMarketplaceText(invisible), false);
  }
  for (const readable of ["Șoseaua 7", "Maynila", "東京都", "\u200bÎntre blocuri"]) {
    assert.equal(hasVisibleMarketplaceText(readable), true);
  }
});

test("saved address editor shows field feedback before saving or capturing GPS", () => {
  const editor = readFileSync("components/account-saved-addresses.tsx", "utf8");
  assert.match(editor, /hasVisibleMarketplaceText\(draft\?\.label\)/);
  assert.match(editor, /hasVisibleMarketplaceText\(draft\?\.address\)/);
  assert.match(editor, /labelNeedsCorrection && [^\n]+labels\.readableLabel/);
  assert.match(editor, /streetNeedsCorrection && [^\n]+labels\.readableStreet/);
  assert.match(editor, /disabled=\{!canSave\}[\s\S]*?if \(!canSave\) return;[\s\S]*?void update\(\{ action: "save"/);
  assert.match(editor, /if \(Platform\.OS === "web" \|\| !draft \|\| !streetIsReadable/);
  assert.match(editor, /void update\(confirmRemoval\)/);
});
