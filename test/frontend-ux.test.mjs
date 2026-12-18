import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const normalizeNewlines = (value) => value.replace(/\r\n?/gu, "\n");

test("private tracker actions use tracker-aware source resolution and stay clickable when resolvable", async () => {
  const source = normalizeNewlines(await readFile(new URL("../frontend/src/entry-page.ts", import.meta.url), "utf8"));

  assert.match(source, /resolveSeaDexTorrentActionUrl\(torrent, preferGrouped\)/u);
  assert.match(source, /const trackerIsPrivate = isSeaDexPrivateTracker\(torrent\.tracker\);/u);
  assert.match(source, /privateUrl: trackerIsPrivate \? resolvedUrl : null,/u);
  assert.match(source, /if \(links\.privateUrl\) \{[\s\S]*?href: links\.privateUrl,[\s\S]*?isPrivate: true,/u);
  assert.match(source, /const buttonClass = action\.isPrivate \? "torrent-button torrent-button--private-link" : "torrent-button";/u);
  assert.doesNotMatch(source, /isPrivateTrackerUrl/u);
});

test("mobile footer presents a clean two-line layout with brand attribution and mirror statistics", async () => {
  const shell = normalizeNewlines(await readFile(new URL("../frontend/src/app-shell.ts", import.meta.url), "utf8"));
  const styles = normalizeNewlines(await readFile(new URL("../frontend/src/styles.css", import.meta.url), "utf8"));

  assert.match(shell, /<div class="site-footer__left">[\s\S]*?<\/div>[\s\S]*?<div class="site-footer__right">/u);
  assert.match(shell, /<div class="site-footer__stats">/u);
  assert.doesNotMatch(shell, /site-footer__verification/u);
  assert.doesNotMatch(shell, /snapshot-badge/u);
  assert.match(styles, /@media \(max-width: 600px\)[\s\S]*?\.site-footer__inner \{[\s\S]*?flex-direction: column;/u);
  assert.match(styles, /\.site-footer__stats \{[\s\S]*?white-space: nowrap;/u);
});

test("unlocking private tracker links preserves the two-column tracker action layout", async () => {
  const styles = normalizeNewlines(await readFile(new URL("../frontend/src/styles.css", import.meta.url), "utf8"));

  assert.match(
    styles,
    /\.torrent-card:has\(\.torrent-button--private, \.torrent-button--private-link\) \.torrent-card__actions \{\n\s+grid-template-columns: 1fr 1fr;/u,
  );
});

test("cover images fall back to the placeholder surface when the AniList CDN fails", async () => {
  const [html, main, catalog, entry] = await Promise.all(
    ["html.ts", "main.ts", "catalog-page.ts", "entry-page.ts"].map((name) =>
      readFile(new URL(`../frontend/src/${name}`, import.meta.url), "utf8").then(normalizeNewlines),
    ),
  );

  assert.match(html, /export function installCoverImageFallback\(\)/u);
  assert.match(html, /document\.addEventListener\(\s*"error",[\s\S]*?true,\s*\)/u);
  assert.match(html, /dataset\.coverFallback/u);
  assert.match(main, /installCoverImageFallback\(\);/u);
  assert.match(catalog, /data-cover-fallback="catalog-title__poster catalog-title__poster--fallback"/u);
  assert.match(catalog, /data-cover-fallback="catalog-mobile-item__poster-fallback"/u);
  assert.match(entry, /data-cover-fallback="poster-fallback" data-cover-fallback-text="Cover art failed to load\."/u);
  assert.match(entry, /data-cover-fallback="poster-fallback poster-fallback--small" data-cover-fallback-text="No art"/u);
  assert.match(main, /data-cover-fallback="poster-fallback poster-fallback--tiny" data-cover-fallback-text="No art"/u);
});
