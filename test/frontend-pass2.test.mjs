import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function repoFile(relativePath) {
  return (await readFile(new URL(`../${relativePath}`, import.meta.url), "utf8")).replace(/\r\n?/gu, "\n");
}

test("catalog rows and mobile cards expose real title anchor links without duplicate row tabindex", async () => {
  const catalogPage = await repoFile("frontend/src/catalog-page.ts");

  assert.match(
    catalogPage,
    /<tr class="catalog-row" data-entry-link="\/\$\{item\.alId\}" data-entry-id="\$\{item\.alId\}">/u,
  );
  assert.match(
    catalogPage,
    /<a href="\/\$\{item\.alId\}" class="catalog-title__text catalog-title__link">/u,
  );
  assert.match(
    catalogPage,
    /<article class="catalog-mobile-item" data-entry-link="\/\$\{item\.alId\}" data-entry-id="\$\{item\.alId\}">/u,
  );
  assert.match(
    catalogPage,
    /<a href="\/\$\{item\.alId\}" class="catalog-mobile-item__link">/u,
  );
});

test("styles.css defines every referenced custom property and keeps braces balanced", async () => {
  const css = await repoFile("frontend/src/styles.css");

  let depth = 0;
  for (const ch of css) {
    if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    assert.ok(depth >= 0, "unexpected closing brace in styles.css");
  }
  assert.equal(depth, 0, "unclosed brace in styles.css");

  const declared = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/giu)].map((m) => m[1]));
  const referenced = [...css.matchAll(/var\((--[a-z0-9-]+)/giu)].map((m) => m[1]);
  const undefinedVars = [...new Set(referenced.filter((name) => !declared.has(name)))];
  assert.deepEqual(undefinedVars, [], `undefined CSS variables: ${undefinedVars.join(", ")}`);
});

test("icons.ts consolidates entry/catalog SVGs and drops unused exports", async () => {
  const icons = await repoFile("frontend/src/icons.ts");
  for (const fn of [
    "renderSmallCloseIcon",
    "renderStarIcon",
    "renderActivityIcon",
    "renderTriangleAlertIcon",
    "renderSearchXIcon",
    "renderArrowLeftIcon",
    "renderCircleAlertIcon",
    "renderRefreshCwIcon",
  ]) {
    assert.match(icons, new RegExp(`export function ${fn}\\b`, "u"));
  }
  assert.doesNotMatch(icons, /renderPlusCircledIcon|renderLogInIcon/u);
});
