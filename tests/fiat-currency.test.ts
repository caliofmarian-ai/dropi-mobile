import test from "node:test";
import assert from "node:assert/strict";
import { suggestsPhilippinePeso } from "../shared/fiat-currency";

test("suggests PHP only when the device locale has an explicit Philippines region", () => {
  for (const locale of ["en-PH", "fil-PH", "zh-Hant-PH", "en-PH-u-nu-latn"]) {
    assert.equal(suggestsPhilippinePeso(locale), true, locale);
  }
  for (const locale of ["en", "fil", "en-IE", "ro-RO", "en-US-x-PH"]) {
    assert.equal(suggestsPhilippinePeso(locale), false, locale);
  }
});
