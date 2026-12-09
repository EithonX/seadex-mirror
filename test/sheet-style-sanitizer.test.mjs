import assert from "node:assert/strict";
import test from "node:test";
import {
  adaptSheetFillForTheme,
  adaptSheetTextForDark,
  isChromaticHexColor,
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

test("dark-mode fill adaptation preserves distinct chromatic status hues and ignores white fills", () => {
  assert.equal(adaptSheetFillForTheme("#ffffff", true), null);
  assert.equal(adaptSheetFillForTheme("#ffffff", false), null);

  const yellowDark = adaptSheetFillForTheme("#ffe89a", true);
  const redDark = adaptSheetFillForTheme("#ff9494", true);
  const purpleDark = adaptSheetFillForTheme("#d37abc", true);
  assert.ok(yellowDark?.chromatic && /^#[0-9a-f]{6}$/u.test(yellowDark.background));
  assert.ok(redDark?.chromatic && /^#[0-9a-f]{6}$/u.test(redDark.background));
  assert.ok(purpleDark?.chromatic && /^#[0-9a-f]{6}$/u.test(purpleDark.background));
  assert.notEqual(yellowDark.background, redDark.background);
  assert.notEqual(redDark.background, purpleDark.background);

  const purpleLight = adaptSheetFillForTheme("#d37abc", false);
  assert.equal(purpleLight?.background, "#d37abc");
  assert.equal(purpleLight?.text, "#18181b");
});

test("dark-mode text adaptation avoids black-on-dark while preserving semantic colors", () => {
  assert.equal(adaptSheetTextForDark("#000000"), null);
  assert.equal(adaptSheetTextForDark("#181818"), null);

  const darkRed = adaptSheetTextForDark("#990000");
  const darkPurple = adaptSheetTextForDark("#674ea7");
  assert.ok(darkRed && /^#[0-9a-f]{6}$/u.test(darkRed) && darkRed !== "#990000");
  assert.ok(darkPurple && /^#[0-9a-f]{6}$/u.test(darkPurple) && darkPurple !== "#674ea7");

  assert.equal(isChromaticHexColor("#cc0000"), true);
  assert.equal(isChromaticHexColor("#000000"), false);
  assert.equal(isChromaticHexColor("#ffffff"), false);
});
