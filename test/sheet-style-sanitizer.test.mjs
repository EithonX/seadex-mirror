import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeWorkbookArgbColor,
  sanitizeFontSizePt,
  sanitizeFontWeight,
  sanitizeHexColor,
  sanitizeHorizontalAlign,
  sanitizeSheetFontFamily,
  sanitizeVerticalAlign,
} from "../shared/sheet-style-sanitizer.mjs";

test("hex color sanitization accepts 3- and 6-digit hex and rejects CSS injection payloads", () => {
  assert.equal(sanitizeHexColor("#ABC"), "#aabbcc");
  assert.equal(sanitizeHexColor(" #1155CC "), "#1155cc");
  assert.equal(sanitizeHexColor("#ffffff; background: url(https://evil.test)"), null);
  assert.equal(sanitizeHexColor("red"), null);
  assert.equal(sanitizeHexColor("</style><script>alert(1)</script>"), null);
  assert.equal(sanitizeHexColor(null), null);
});

test("workbook ARGB normalization requires strict 6- or 8-digit hex", () => {
  assert.equal(normalizeWorkbookArgbColor("FF1155CC"), "#1155cc");
  assert.equal(normalizeWorkbookArgbColor("aabbcc"), "#aabbcc");
  assert.equal(normalizeWorkbookArgbColor("FF1155CC;color:red"), null);
  assert.equal(normalizeWorkbookArgbColor("ZZZZZZ"), null);
  assert.equal(normalizeWorkbookArgbColor(""), null);
});

test("alignment, weight, and font size sanitizers enforce allowlists and bounds", () => {
  assert.equal(sanitizeHorizontalAlign("Center"), "center");
  assert.equal(sanitizeHorizontalAlign("left; position:fixed"), null);
  assert.equal(sanitizeVerticalAlign("MIDDLE"), "middle");
  assert.equal(sanitizeVerticalAlign("expression(alert(1))"), null);

  assert.equal(sanitizeFontWeight(700), 700);
  assert.equal(sanitizeFontWeight("700; color:red"), null);
  assert.equal(sanitizeFontWeight(50), null);

  assert.equal(sanitizeFontSizePt(11), 11);
  assert.equal(sanitizeFontSizePt(2), 6);
  assert.equal(sanitizeFontSizePt(500), 72);
  assert.equal(sanitizeFontSizePt("12pt; background:red"), null);
});

test("font family sanitization strips syntax-breaking characters", () => {
  assert.equal(sanitizeSheetFontFamily("Roboto"), `"Roboto","Helvetica Neue",Arial,sans-serif`);
  assert.equal(sanitizeSheetFontFamily("Lexend Deca"), `"Lexend Deca","Roboto","Helvetica Neue",Arial,sans-serif`);
  assert.equal(sanitizeSheetFontFamily("Arial"), `Arial,"Helvetica Neue",sans-serif`);

  const malicious = sanitizeSheetFontFamily(`Foo"</style><script>alert(1)</script>;{}`);
  assert.ok(malicious);
  assert.doesNotMatch(malicious, /[<>;{}]/u);
  assert.equal(sanitizeSheetFontFamily(";;;{}{}"), null);
});
