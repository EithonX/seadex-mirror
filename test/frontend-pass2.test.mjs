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

test("audio filter uses control-select and entry page preserves original layout with clean comparison rows", async () => {
  const mainTs = await repoFile("frontend/src/main.ts");
  const entryPage = await repoFile("frontend/src/entry-page.ts");
  const styles = await repoFile("frontend/src/styles.css");

  assert.match(mainTs, /<select id="catalog-audio">/u);
  assert.doesNotMatch(mainTs, /catalog-dual-toggle/u);
  assert.doesNotMatch(styles, /\.dual-toggle/u);
  assert.match(entryPage, /class="entry-meta-wrap"/u);
  assert.match(entryPage, /class="comparison-list"/u);
  assert.match(entryPage, /No notes were included for this entry\./u);
});

test("Cloudflare _headers detaches Cache-Control before setting immutable caching on /assets/*", async () => {
  const headers = await repoFile("frontend/public/_headers");
  assert.ok(headers.indexOf("/*") < headers.indexOf("/assets/*"), "/* rule must precede /assets/*");
  assert.match(headers, /\/assets\/\*\n\s+! Cache-Control\n\s+Cache-Control: public, max-age=31536000, immutable/u);
});

test("build-static-data parseArgs preserves '=' inside values and htmlview link parser respects rowspan", async () => {
  const { parseArgs, parsePublishedSheetCellLinks } = await import("../scripts/build-static-data.mjs");

  const parsed = parseArgs([
    "--sheetWorkbookUrl=https://docs.google.com/spreadsheets/d/abc/export?format=xlsx&gid=0",
    "--force=true",
  ]);
  assert.equal(
    parsed.sheetWorkbookUrl,
    "https://docs.google.com/spreadsheets/d/abc/export?format=xlsx&gid=0",
  );
  assert.equal(parsed.force, "true");

  const html = `
    <table>
      <tr>
        <th class="row-headers-background"><div>10</div></th>
        <td rowspan="2">Merged Title</td>
        <td>Best 1</td>
        <td><a href="https://slow.pics/c/row10">Comp 1</a></td>
      </tr>
      <tr>
        <th class="row-headers-background"><div>11</div></th>
        <td>Best 2</td>
        <td><a href="https://slow.pics/c/row11">Comp 2</a></td>
      </tr>
    </table>
  `;
  const links = parsePublishedSheetCellLinks(html);
  assert.deepEqual(links.get("C10"), [{ text: "Comp 1", href: "https://slow.pics/c/row10" }]);
  assert.deepEqual(links.get("C11"), [{ text: "Comp 2", href: "https://slow.pics/c/row11" }]);
  assert.equal(links.has("B11"), false);
});

test("skeletons, notes padding specificity, fixed row menus, and dead CSS cleanup stay intact", async () => {
  const [styles, appShell, entryPage, sheetWorkbook, mainTs] = await Promise.all([
    repoFile("frontend/src/styles.css"),
    repoFile("frontend/src/app-shell.ts"),
    repoFile("frontend/src/entry-page.ts"),
    repoFile("frontend/src/sheet-workbook.ts"),
    repoFile("frontend/src/main.ts"),
  ]);

  assert.match(styles, /\.catalog-table td\.catalog-empty,/u);
  assert.match(styles, /\.poster-fallback--tiny \{/u);
  assert.match(styles, /\.row-menu \{\n\s+position: fixed;/u);
  assert.match(styles, /\.torrent-card:has\(\.torrent-menu\[open\]\) \{\n\s+z-index: 25;/u);
  assert.doesNotMatch(styles, /\.sheet-notes-table th,\n\.sheet-notes-table td,\n\.sheet-legend-table th,\n\.sheet-legend-table td \{\n\s+padding: 0;/u);
  assert.doesNotMatch(styles, /\.sheet-skeleton__title|\.entry-skeleton__footer|\.sheet-pill-select|\.mirror-inline|\.about-pill-row/u);
  assert.match(appShell, /class="sheet-col--comparisons"/u);
  assert.match(appShell, /class="sheet-statusbar sheet-skeleton__statusbar"/u);
  assert.match(entryPage, /<section class="entry-hero">[\s\S]*?skeleton-poster/u);
  assert.match(sheetWorkbook, /splitTrailingUrlPunctuation/u);
  assert.match(mainTs, /debouncedRender\.cancel\(\)/u);
  assert.match(mainTs, /filtersContainer\.inert = isCollapsedMobile/u);
});
