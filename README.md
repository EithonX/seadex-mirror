# SeaDex Mirror

[![License: GPL v3](https://img.shields.io/github/license/EithonX/seadex-mirror)](LICENSE)
[![Mirror Rebuild](https://img.shields.io/github/actions/workflow/status/EithonX/seadex-mirror/rebuild-mirror.yml?branch=main&label=mirror%20rebuild)](https://github.com/EithonX/seadex-mirror/actions/workflows/rebuild-mirror.yml)
[![Deploy](https://img.shields.io/github/actions/workflow/status/EithonX/seadex-mirror/deploy-site.yml?branch=main&label=deploy)](https://github.com/EithonX/seadex-mirror/actions/workflows/deploy-site.yml)

An unofficial static mirror of [SeaDex](https://seadex.moe) ([source](https://github.com/seadex-moe/seadex)), the anime release recommendation index. Built so the data stays accessible even when the original is unavailable.

**Primary:** [seadex.pages.dev](https://seadex.pages.dev) · **Backup:** [seadex.surge.sh](https://seadex.surge.sh)

<details>
<summary><b>How it works</b></summary>

```mermaid
flowchart LR
    A[SeaDex] --> B[Snapshot Builder]
    C[AniList] --> B
    D[Published Workbook] --> B
    B --> E[Verified Static JSON]
    E --> F[Vite]
    F --> G[Cloudflare Pages]
    F --> H[Surge]
```

The builder pulls SeaDex entries and torrent data, mirrors the published workbook, enriches entries with AniList metadata, verifies the resulting snapshot, and writes static JSON for the frontend.

There is no database or server-side application runtime. Browsing the mirror requires no API keys.

Builds fail closed: incomplete or inconsistent upstream data does not replace the previous known-good snapshot.

</details>

## Getting started

**Prerequisite:** Node.js 24 or 26. CI uses Node.js 24.

```bash
git clone https://github.com/EithonX/seadex-mirror.git
cd seadex-mirror
npm ci
```

Build a fresh snapshot and start the development server:

```bash
npm run data:build
npm run dev
```

AniList authentication is optional. Without a token, the builder uses the public GraphQL API.

<details>
<summary><b>Commands</b></summary>

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run dev:pages` | Serve the production build with Wrangler Pages locally |
| `npm run build` | Build a complete deployable snapshot |
| `npm run build:frontend` | Build only the frontend |
| `npm run data:build` | Fetch upstream data and build a verified snapshot |
| `npm run data:sync-live` | Restore the current live snapshot locally |
| `npm run verify` | Run typechecking and regression tests |
| `npm run verify:mirror-data` | Verify generated mirror data and its manifest |
| `npm run verify:frontend-build` | Verify the production frontend output |
| `npm run verify:pages-limits` | Check the build against Cloudflare Pages limits |
| `npm run verify:surge-limits` | Check the build against Surge limits and SPA files |
| `npm run deploy` | Build and deploy with Wrangler |
| `npm run deploy:bootstrap` | Bootstrap Cloudflare from the existing verified local snapshot |
| `npm run deploy:surge-bootstrap` | Bootstrap Surge from the same verified local snapshot |

</details>

<details>
<summary><b>Data pipeline</b></summary>

The builder:

1. Reads SeaDex's ID list and lightweight entry/torrent revision guards.
2. Fetches the complete entry collection with expanded torrents and accepts it only if the guards remain unchanged.
3. Mirrors the published workbook.
4. Enriches entries with AniList metadata, using a TTL cache and stale fallback.
5. Builds the snapshot in staging and verifies entry/torrent invariants.
6. Generates a SHA-256 manifest covering every mirrored data file.
7. Replaces the previous local snapshot only after verification succeeds.

Generated data lives under `frontend/public/mirror-data/` and is intentionally gitignored.

</details>

Deployment, recovery, and caching notes: [docs/operations.md](docs/operations.md).

[GPL-3.0](LICENSE) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Credits: [SeaDex](https://seadex.moe) ([source](https://github.com/seadex-moe/seadex)) for the upstream project and data, [AniList](https://anilist.co) for anime metadata.
