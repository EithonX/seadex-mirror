# Operations

## Recovery

The verified site is published independently to Cloudflare Pages and Surge. Both hosts serve the same `snapshotId`, mirror manifest, and `site-build.json` fingerprint.

If upstream is unavailable but Cloudflare is healthy:

```bash
npm run data:sync-live
npm run verify:mirror-data
```

Scheduled checks also compare Surge with the primary deployment and repair the secondary mirror when it falls behind.

## Deployment

Deployment uses one verified `dist/` tree for both Cloudflare Pages and Surge. Provider publication is skipped independently when that host already serves the same site fingerprint.

## Required GitHub secrets

| Secret | Purpose |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier |
| `CLOUDFLARE_API_TOKEN` | Token with Pages deployment access |
| `SURGE_TOKEN` | Surge automation token; preferably scoped to the mirror domain |

## Optional

| Name | Purpose |
|---|---|
| `CLOUDFLARE_PAGES_PROJECT_NAME` | Pages project name; defaults to `seadex` |
| `ANILIST_ACCESS_TOKEN` | Optional AniList bearer token |
| `SURGE_DOMAIN` | Surge hostname; defaults to `seadex.surge.sh` |

[`rebuild-mirror.yml`](.github/workflows/rebuild-mirror.yml) checks upstream every 12 hours, publishes changed snapshots to both hosts, and verifies/repairs the Surge mirror when the source is unchanged.

[`deploy-site.yml`](.github/workflows/deploy-site.yml) handles code-driven deployments from `main`. It restores the currently verified production snapshot before rebuilding the frontend, so code-only deploys do not need to refetch SeaDex or AniList.

For a new or intentionally reset Pages deployment, generate and verify a snapshot locally, authenticate Wrangler with `npx wrangler login`, then run `npm run deploy:bootstrap`.

To claim or reset the Surge mirror, authenticate once with the pinned Surge CLI and deploy the same local snapshot:

```bash
npm exec --yes --package=surge@0.41.2 -- surge login
npm exec --yes --package=surge@0.41.2 -- surge verify
npm run deploy:surge-bootstrap
```

After the domain exists, create a domain-scoped automation token with `npm exec --yes --package=surge@0.41.2 -- surge tokens add --domain seadex.surge.sh -m "GitHub Actions"` and store the returned token as the `SURGE_TOKEN` GitHub secret. CI does not include compatibility code for older snapshot schemas.

GitHub Actions are pinned to immutable commit SHAs. Cloudflare, Surge, and AniList credentials are exposed only to the steps that require them.

## Caching

Hashed frontend assets are cached immutably. Mirror JSON uses revalidation, allowing browsers to reuse unchanged responses while avoiding long-lived mixtures of data from different deployments.

## Upstream domains

The canonical SeaDex website and API now use `https://seadex.moe`. The published workbook and optional sheet embed still use the separate, working `sheet.releases.moe` endpoint until SeaDex announces a replacement. The mirror does not rewrite the workbook's Google-hosted source.
