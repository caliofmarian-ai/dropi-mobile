import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FIAT_CURRENCIES, suggestsPhilippinePeso } from "../shared/fiat-currency";
import { DISPLAY_CURRENCY_LABELS, PROFILE_LANGUAGES } from "../shared/profile-language";

test("suggests PHP only when the device locale has an explicit Philippines region", () => {
  for (const locale of ["en-PH", "fil-PH", "zh-Hant-PH", "en-PH-u-nu-latn"]) {
    assert.equal(suggestsPhilippinePeso(locale), true, locale);
  }
  for (const locale of ["en", "fil", "en-IE", "ro-RO", "en-US-x-PH"]) {
    assert.equal(suggestsPhilippinePeso(locale), false, locale);
  }
});

test("the localized display currency panel preserves currency codes and a clear option", () => {
  for (const language of PROFILE_LANGUAGES) {
    const labels = DISPLAY_CURRENCY_LABELS[language];
    assert.match(labels.suggestedPeso, /\bPHP\b/);
    assert.ok(labels.noPreference.trim());
    assert.ok(labels.saved.trim());
    assert.ok(labels.saveFailed.trim());
    if (language !== "en") {
      assert.deepEqual(Object.keys(labels.names ?? {}).sort(), FIAT_CURRENCIES.map(({ code }) => code).sort());
    }
  }
});

test("Profile passes its confirmed language to the currency controls and status feedback", () => {
  const profile = readFileSync("app/(tabs)/profile.tsx", "utf8");
  const account = readFileSync("components/account-display-currency.tsx", "utf8");
  const picker = readFileSync("components/display-currency-picker.tsx", "utf8");
  assert.match(profile, /<AccountDisplayCurrency userId=\{user.id\} language=\{selectedLanguage\}/);
  assert.match(account, /<DisplayCurrencyPicker\s+language=\{language\}/);
  assert.match(account, /\{labels\[status\]\}/);
  assert.match(picker, /language = "en"/);
  assert.match(picker, /onPress=\{\(\) => onChange\(code\)\}/);
});
