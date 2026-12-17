import { readFile, writeFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listFiles } from "./lib/snapshot-integrity.mjs";
import { DEFAULT_SURGE_DOMAIN, normalizeSurgeDomain } from "./lib/surge.mjs";

const TEXT_FILENAMES = new Set(["_headers", "_redirects", "CNAME"]);
const TEXT_EXTENSIONS = new Set([".html", ".txt", ".webmanifest", ".svg", ".js", ".mjs", ".css", ".json", ".xml"]);

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const distDir = resolve(repoRoot, process.env.SITE_DIST_DIR ?? process.env.PAGES_DIST_DIR ?? "dist");
const indexPath = resolve(distDir, "index.html");
const surgeFallbackPath = resolve(distDir, "200.html");
const surgeCnamePath = resolve(distDir, "CNAME");
const surgeDomain = normalizeSurgeDomain(process.env.SURGE_DOMAIN ?? DEFAULT_SURGE_DOMAIN);

// Normalize line endings across all deployable static text files (excluding mirror-data)
// so site-build.json fingerprints stay byte-identical between Windows and Linux builds.
const distFiles = await listFiles(distDir);
for (const relativePath of distFiles) {
  if (relativePath.startsWith("mirror-data/") || !isTextAsset(relativePath)) {
    continue;
  }
  const path = resolve(distDir, relativePath);
  const text = await readFile(path, "utf8");
  const normalized = normalizeLineEndings(text);
  if (normalized !== text) {
    await writeFile(path, normalized, "utf8");
  }
}

const indexHtml = await readFile(indexPath, "utf8");
await writeFile(surgeFallbackPath, indexHtml, "utf8");
await writeFile(surgeCnamePath, `${surgeDomain}\n`, "utf8");

const fallbackHtml = await readFile(surgeFallbackPath, "utf8");
if (indexHtml !== fallbackHtml) {
  throw new Error("Surge SPA fallback differs from dist/index.html after copy.");
}

console.log(`Static host compatibility prepared: Surge SPA fallback + CNAME for ${surgeDomain}.`);

function isTextAsset(relativePath) {
  const filename = relativePath.split("/").pop() ?? "";
  return TEXT_FILENAMES.has(filename) || TEXT_EXTENSIONS.has(extname(filename).toLowerCase());
}

export function normalizeLineEndings(text) {
  return String(text).replace(/\r\n?/gu, "\n");
}
