import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readResponseBuffer } from "./lib/http.mjs";
import { sha256Buffer, validateSnapshotManifest } from "./lib/snapshot-integrity.mjs";
import { validateSiteBuildDescriptor } from "./lib/site-build.mjs";

const MAX_ATTEMPTS = positiveInt(process.env.DEPLOY_VERIFY_ATTEMPTS, 6);
const RETRY_DELAY_MS = positiveInt(process.env.DEPLOY_VERIFY_DELAY_MS, 2_000);
const REQUEST_TIMEOUT_MS = positiveInt(process.env.DEPLOY_VERIFY_TIMEOUT_MS, 15_000);
const EXPECTED_SNAPSHOT_ID = (process.env.EXPECTED_SNAPSHOT_ID ?? "").trim();
const EXPECTED_MANIFEST_SHA256 = (process.env.EXPECTED_MANIFEST_SHA256 ?? "").trim();
const EXPECTED_SITE_FINGERPRINT = (process.env.EXPECTED_SITE_FINGERPRINT ?? "").trim();
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_JSON_BYTES = 64 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;
const MAX_SITE_BUILD_BYTES = 512 * 1024;
const REQUIRED_MANIFEST_PATHS = ["status.json", "catalog.json", "sheet-workbook.json", "anilist-cache.json"];
const ALLOWED_EDGE_SCRIPT_HOSTS = new Set(["static.cloudflareinsights.com"]);

async function main() {
  validateExpectedIdentity();
  const baseUrl = getBaseUrl();

  console.log("=== Deployed Site Verification ===");
  console.log(`INFO: Base URL: ${baseUrl}`);
  if (EXPECTED_SNAPSHOT_ID) {
    console.log(`INFO: Expected snapshot: ${EXPECTED_SNAPSHOT_ID.slice(0, 12)}`);
  }

  for (const path of ["/", "/about", "/sheet"]) {
    await retryCheck(path, async () => {
      const response = await fetchResponse(`${baseUrl}${path}`);
      assert(response.status === 200, `expected HTTP 200, got ${response.status}`);
      assert((response.headers.get("content-type") ?? "").includes("text/html"), "expected text/html");
      const text = (await readResponseBuffer(response, { maxBytes: MAX_HTML_BYTES, label: path })).toString("utf8");
      assert(text.includes("SeaDex") || text.includes('id="app"'), "app shell marker missing");
    });
    console.log(`OK: ${path} serves the app shell.`);
  }

  const manifestResult = await retryCheck("/mirror-data/manifest.json", async () => {
    const response = await fetchResponse(`${baseUrl}/mirror-data/manifest.json`);
    assert(response.status === 200, `expected HTTP 200, got ${response.status}`);
    const bytes = await readResponseBuffer(response, {
      maxBytes: MAX_MANIFEST_BYTES,
      label: "deployed manifest.json",
    });
    const manifest = parseJson(bytes.toString("utf8"), "manifest.json");
    validateManifest(manifest);

    const digest = sha256Buffer(bytes);
    if (EXPECTED_MANIFEST_SHA256) {
      assert(digest === EXPECTED_MANIFEST_SHA256, "remote manifest SHA-256 differs from the built artifact");
    }
    if (EXPECTED_SNAPSHOT_ID) {
      assert(
        manifest.snapshotId === EXPECTED_SNAPSHOT_ID,
        `manifest snapshot ${manifest.snapshotId} != expected ${EXPECTED_SNAPSHOT_ID}`,
      );
    }

    return {
      manifest,
      digest,
      hasCacheControl: Boolean(response.headers.get("cache-control")),
    };
  });
  console.log(`OK: manifest.json identifies snapshot ${manifestResult.manifest.snapshotId.slice(0, 12)}.`);

  const siteBuild = await retryCheck("/site-build.json", async () => {
    const response = await fetchResponse(`${baseUrl}/site-build.json`);
    assert(response.status === 200, `expected HTTP 200, got ${response.status}`);
    const bytes = await readResponseBuffer(response, {
      maxBytes: MAX_SITE_BUILD_BYTES,
      label: "deployed site-build.json",
    });
    const descriptor = validateSiteBuildDescriptor(parseJson(bytes.toString("utf8"), "site-build.json"));
    assert(
      descriptor.snapshotId === manifestResult.manifest.snapshotId,
      "site-build.json snapshot ID differs from mirror manifest",
    );
    assert(
      descriptor.mirrorManifestSha256 === manifestResult.digest,
      "site-build.json mirror manifest digest differs from deployed manifest",
    );
    if (EXPECTED_SITE_FINGERPRINT) {
      assert(
        descriptor.fingerprint === EXPECTED_SITE_FINGERPRINT,
        "site-build.json fingerprint differs from the built artifact",
      );
    }
    return descriptor;
  });
  console.log(`OK: site-build.json identifies site ${siteBuild.fingerprint.slice(0, 12)}.`);

  const siteFilesToVerify = selectSiteFilesToVerify(siteBuild.files);
  for (const file of siteFilesToVerify) {
    if (file.path === "index.html") {
      const htmlResult = await retryCheck(`/${file.path}`, async () => {
        const response = await fetchResponse(`${baseUrl}/${encodePath(file.path)}`);
        assert(response.status === 200, `expected HTTP 200, got ${response.status}`);
        assert((response.headers.get("content-type") ?? "").includes("text/html"), "expected text/html");
        const bytes = await readResponseBuffer(response, {
          maxBytes: MAX_HTML_BYTES,
          label: `deployed ${file.path}`,
        });
        return verifyDeployedIndexHtml(bytes, file, siteBuild.files);
      });
      console.log(
        htmlResult.exact
          ? `OK: /${file.path} matches site-build.json.`
          : `OK: /${file.path} references exact site-build.json assets (edge-modified HTML).`,
      );
      continue;
    }

    await retryCheck(`/${file.path}`, async () => {
      const response = await fetchResponse(`${baseUrl}/${encodePath(file.path)}`);
      assert(response.status === 200, `expected HTTP 200, got ${response.status}`);
      const bytes = await readResponseBuffer(response, {
        maxBytes: Math.min(MAX_JSON_BYTES, file.bytes + 1),
        label: `deployed ${file.path}`,
      });
      assert(bytes.length === file.bytes, `size ${bytes.length} != site-build ${file.bytes}`);
      assert(sha256Buffer(bytes) === file.sha256, "SHA-256 differs from site-build.json");
    });
    console.log(`OK: /${file.path} matches site-build.json.`);
  }

  const manifestByPath = new Map(manifestResult.manifest.files.map((file) => [file.path, file]));
  const samplePaths = selectVerificationSample(manifestResult.manifest.files);
  let responsesWithCacheControl = manifestResult.hasCacheControl ? 1 : 0;
  let checkedCacheHeaders = 1;

  for (const path of samplePaths) {
    const expected = manifestByPath.get(path);
    assert(expected, `manifest sample path disappeared: ${path}`);

    const result = await retryCheck(`/mirror-data/${path}`, async () => {
      const response = await fetchResponse(`${baseUrl}/mirror-data/${encodePath(path)}`);
      assert(response.status === 200, `expected HTTP 200, got ${response.status}`);
      const bytes = await readResponseBuffer(response, {
        maxBytes: Math.min(MAX_JSON_BYTES, expected.bytes + 1),
        label: `deployed ${path}`,
      });
      assert(bytes.length === expected.bytes, `size ${bytes.length} != manifest ${expected.bytes}`);
      assert(sha256Buffer(bytes) === expected.sha256, "SHA-256 differs from manifest");
      return { hasCacheControl: Boolean(response.headers.get("cache-control")) };
    });

    checkedCacheHeaders += 1;
    if (result.hasCacheControl) responsesWithCacheControl += 1;
    console.log(`OK: ${path} matches the manifest.`);
  }

  const status = await fetchJsonWithRetry(`${baseUrl}/mirror-data/status.json`, "status.json", 2 * 1024 * 1024);
  if (EXPECTED_SNAPSHOT_ID) {
    assert(status?.snapshot?.id === EXPECTED_SNAPSHOT_ID, "status.json snapshot ID differs from expected snapshot");
  }
  assert(status?.snapshot?.id === manifestResult.manifest.snapshotId, "status.json snapshot ID differs from manifest");
  assert(
    status?.snapshot?.sourceFingerprint === manifestResult.manifest.sourceFingerprint,
    "status.json source fingerprint differs from manifest",
  );

  if (responsesWithCacheControl === 0 && checkedCacheHeaders > 0) {
    throw new Error("Cache-Control is missing from every checked mirror-data response.");
  }

  console.log(
    `OK: deployed snapshot ${manifestResult.manifest.snapshotId.slice(0, 12)} passed exact-manifest smoke verification.`,
  );
}

export function verifyDeployedIndexHtml(bytes, indexFile, siteFiles) {
  if (bytes.length === indexFile.bytes && sha256Buffer(bytes) === indexFile.sha256) {
    return { exact: true };
  }

  // Edge hosts such as Cloudflare Pages can inject analytics beacons into HTML responses
  // while leaving immutable hashed assets untouched. Verify that the served HTML still
  // references the exact hashed JS/CSS assets from site-build.json with no unexpected scripts.
  const html = bytes.toString("utf8");
  assert(html.includes('id="app"') || html.includes("id='app'"), "app shell root is missing from index.html");

  const siteFileSet = new Set(siteFiles.map((file) => file.path));

  for (const match of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/giu)) {
    const rawRef = match[1];
    if (!rawRef.startsWith("/assets/")) {
      continue;
    }
    const normalized = normalizeSiteAssetPath(rawRef);
    assert(siteFileSet.has(normalized), `index.html references asset not in site-build.json: /${normalized}`);
  }

  let hasModuleEntryScript = false;
  for (const [tag] of html.matchAll(/<script\b[^>]*>/giu)) {
    const src = readHtmlAttribute(tag, "src");
    assert(src, "index.html contains an unexpected inline script");

    if (src.startsWith("/")) {
      const normalized = normalizeSiteAssetPath(src);
      assert(siteFileSet.has(normalized), `index.html references script not in site-build.json: /${normalized}`);
      const type = readHtmlAttribute(tag, "type")?.toLowerCase();
      if (type === "module" && normalized.startsWith("assets/") && normalized.endsWith(".js")) {
        hasModuleEntryScript = true;
      }
      continue;
    }

    let parsed;
    try {
      parsed = new URL(src);
    } catch {
      throw new Error(`index.html contains an invalid script URL: ${src}`);
    }
    assert(
      parsed.protocol === "https:" && ALLOWED_EDGE_SCRIPT_HOSTS.has(parsed.hostname),
      `index.html references unexpected external script: ${src}`,
    );
  }
  assert(hasModuleEntryScript, "index.html is missing the module entry script from site-build.json");

  const expectedCssAssets = siteFiles
    .map((file) => file.path)
    .filter((path) => path.startsWith("assets/") && path.endsWith(".css"));
  const referencedStylesheets = new Set();
  for (const [tag] of html.matchAll(/<link\b[^>]*>/giu)) {
    const rel = readHtmlAttribute(tag, "rel")?.toLowerCase() ?? "";
    if (!rel.split(/\s+/u).includes("stylesheet")) {
      continue;
    }
    const href = readHtmlAttribute(tag, "href");
    if (href && href.startsWith("/assets/")) {
      referencedStylesheets.add(normalizeSiteAssetPath(href));
    }
  }
  for (const cssPath of expectedCssAssets) {
    assert(
      referencedStylesheets.has(cssPath),
      `index.html is missing stylesheet from site-build.json: /${cssPath}`,
    );
  }

  return { exact: false };
}

function readHtmlAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "iu"));
  return match?.[1] ?? match?.[2] ?? null;
}

function normalizeSiteAssetPath(ref) {
  return ref.split(/[?#]/u, 1)[0].replace(/^\/+/u, "");
}

function getBaseUrl() {
  const explicit = (process.env.DEPLOYED_SITE_URL ?? "").trim();
  const candidate = explicit || `https://${(process.env.CLOUDFLARE_PAGES_PROJECT_NAME ?? "").trim() || "seadex"}.pages.dev`;
  let url;
  try {
    url = new URL(candidate);
  } catch (error) {
    throw new Error(`Invalid deployed site URL: ${message(error)}`, { cause: error });
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`Unsupported deployed site protocol: ${url.protocol}`);
  }
  url.hash = "";
  url.search = "";
  return url.toString().replace(/\/+$/u, "");
}

export function selectSiteFilesToVerify(files) {
  return files.filter(
    (file) =>
      file.path === "index.html" ||
      (file.path.startsWith("assets/") && (file.path.endsWith(".js") || file.path.endsWith(".css"))),
  );
}

function selectVerificationSample(files) {
  const required = [...REQUIRED_MANIFEST_PATHS];
  const entryFiles = files
    .filter((file) => /^entries\/\d+\.json$/u.test(file.path))
    .sort((left, right) => Number(left.path.match(/\d+/u)?.[0]) - Number(right.path.match(/\d+/u)?.[0]));

  assert(entryFiles.length > 0, "manifest contains no entry JSON files");
  required.push(entryFiles[0].path, entryFiles[Math.floor(entryFiles.length / 2)].path, entryFiles.at(-1).path);
  return [...new Set(required)];
}

async function fetchJsonWithRetry(url, label, maxBytes) {
  return retryCheck(label, async () => {
    const response = await fetchResponse(url);
    assert(response.status === 200, `expected HTTP 200, got ${response.status}`);
    const bytes = await readResponseBuffer(response, { maxBytes, label });
    return parseJson(bytes.toString("utf8"), label);
  });
}

async function fetchResponse(url) {
  return fetch(url, {
    redirect: "follow",
    headers: { "cache-control": "no-cache" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

async function retryCheck(label, work) {
  let lastError = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) {
        console.warn(`WARN: ${label} attempt ${attempt}/${MAX_ATTEMPTS} failed: ${message(error)}. Retrying...`);
        await sleep(RETRY_DELAY_MS);
      }
    }
  }
  throw new Error(`${label} failed after ${MAX_ATTEMPTS} attempts: ${message(lastError)}`);
}

function validateExpectedIdentity() {
  if (EXPECTED_SNAPSHOT_ID && !isSha256(EXPECTED_SNAPSHOT_ID)) {
    throw new Error("EXPECTED_SNAPSHOT_ID must be a lowercase SHA-256 hex digest.");
  }
  if (EXPECTED_MANIFEST_SHA256 && !isSha256(EXPECTED_MANIFEST_SHA256)) {
    throw new Error("EXPECTED_MANIFEST_SHA256 must be a lowercase SHA-256 hex digest.");
  }
  if (EXPECTED_SITE_FINGERPRINT && !isSha256(EXPECTED_SITE_FINGERPRINT)) {
    throw new Error("EXPECTED_SITE_FINGERPRINT must be a lowercase SHA-256 hex digest.");
  }
}

function validateManifest(manifest) {
  try {
    validateSnapshotManifest(manifest);
  } catch (error) {
    throw new Error(`deployed manifest is invalid: ${message(error)}`, { cause: error });
  }

  const seen = new Set(manifest.files.map((file) => file.path));
  for (const file of manifest.files) {
    assert(file.bytes <= MAX_JSON_BYTES, `manifest size exceeds verifier safety limit for ${file.path}`);
  }
  for (const path of REQUIRED_MANIFEST_PATHS) {
    assert(seen.has(path), `manifest is missing required file ${path}`);
  }
}

function encodePath(path) { return path.split("/").map(encodeURIComponent).join("/"); }
function parseJson(text, label) { try { return JSON.parse(text); } catch { throw new Error(`${label} is not valid JSON`); } }
function isSha256(value) { return /^[a-f0-9]{64}$/u.test(String(value ?? "")); }
function assert(condition, messageText) { if (!condition) throw new Error(messageText); }
function positiveInt(value, fallback) { const parsed = Number.parseInt(String(value ?? ""), 10); return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback; }
function sleep(ms) { return new Promise((resolvePromise) => setTimeout(resolvePromise, ms)); }
function message(error) { return error instanceof Error ? error.message : String(error); }

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`ERROR: ${message(error)}`);
    process.exitCode = 1;
  });
}
