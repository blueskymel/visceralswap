import assert from "node:assert/strict";
import test from "node:test";

import { hasValidCheckDigit, normaliseProductCode, upcEToUpcA } from "./gtin.ts";

test("validates GS1 check digits", () => {
  assert.equal(hasValidCheckDigit("5449000000996"), true);
  assert.equal(hasValidCheckDigit("5449000000997"), false);
  assert.equal(hasValidCheckDigit("049000028911"), true);
});

test("expands UPC-E to UPC-A for database lookup", () => {
  assert.equal(upcEToUpcA("04252614"), "042100005264");
  assert.equal(normaliseProductCode("04252614", "upc_e"), "042100005264");
  assert.equal(normaliseProductCode("04252614", "ean_8"), "04252614");
});
