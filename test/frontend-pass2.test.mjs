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

test("catalog combines redundant mobile dual badges, keeps ALT neutral, and aligns stacked rows", async () => {
  const catalogPage = await repoFile("frontend/src/catalog-page.ts");
  const styles = await repoFile("frontend/src/styles.css");

  assert.match(catalogPage, /class="dual-tag"/u);
  assert.match(catalogPage, /catalog-mobile-item__dual/u);
  assert.match(catalogPage, /catalog-mobile-item__groups--stacked/u);
  assert.match(catalogPage, /catalog-mobile-item__groups--inline/u);
  assert.match(catalogPage, /catalog-mobile-item__groups--single/u);
  assert.match(styles, /\.catalog-mobile-item__group-label--alt \{\n\s+color: var\(--muted\);/u);
  assert.match(styles, /\.catalog-mobile-item__groups--stacked \{\n\s+display: grid;/u);
  assert.match(styles, /body\.is-index-page \.header-search \{\n\s+display: none;/u);
});

test("audio filter uses the same control-select pattern as other catalog filters and entry page omits empty notes", async () => {
  const mainTs = await repoFile("frontend/src/main.ts");
  const entryPage = await repoFile("frontend/src/entry-page.ts");
  const styles = await repoFile("frontend/src/styles.css");

  assert.match(mainTs, /<select id="catalog-audio">/u);
  assert.doesNotMatch(mainTs, /catalog-dual-toggle/u);
  assert.doesNotMatch(styles, /\.dual-toggle/u);
  assert.match(entryPage, /class="entry-hero__facts"/u);
  assert.match(entryPage, /class="entry-util-bar"/u);
  assert.match(entryPage, /class="genre-chip"/u);
  assert.match(entryPage, /class="comparison-list"/u);
  assert.match(entryPage, /release-badge--best/u);
  assert.match(entryPage, /release-badge--alt/u);
  assert.match(entryPage, /pill--neutral/u);
  assert.match(styles, /\.torrent-card__actions > :only-child \{\n\s+grid-column: 1 \/ -1;/u);
  assert.doesNotMatch(entryPage, /No notes were included/u);
});
