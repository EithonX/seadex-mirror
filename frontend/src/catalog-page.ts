import { resolveCatalogYear, type CatalogIndexItem, type CatalogItem, type CatalogReleaseSummary } from "../../shared/mirror";
import { capitalize, formatCatalogFormat, formatCompactDate, formatDate } from "./format";
import { escapeHtml, safeExternalUrl } from "./html";
import { renderDotsIcon, renderSearchXIcon } from "./icons";

const MOBILE_INLINE_CHAR_BUDGET = 26;
const DUAL_TAG_CHAR_EQUIVALENT = 6;

export function renderCatalogSkeleton(): string {
  const desktopRows = Array.from({ length: 10 })
    .map(
      () => `
        <div class="catalog-skeleton__row" aria-hidden="true">
          <div class="catalog-skeleton__cell catalog-skeleton__cell--title">
            <div class="skeleton-block catalog-skeleton__poster"></div>
            <div class="skeleton-block catalog-skeleton__line catalog-skeleton__line--title"></div>
          </div>
          <div class="skeleton-block catalog-skeleton__line"></div>
          <div class="skeleton-block catalog-skeleton__line catalog-skeleton__line--short"></div>
          <div class="skeleton-block catalog-skeleton__line catalog-skeleton__line--short"></div>
          <div class="skeleton-block catalog-skeleton__line"></div>
          <div class="skeleton-block catalog-skeleton__line"></div>
          <div class="skeleton-block catalog-skeleton__line catalog-skeleton__line--short"></div>
          <div class="skeleton-block catalog-skeleton__action-dot"></div>
        </div>
      `,
    )
    .join("");

  const mobileCards = Array.from({ length: 7 })
    .map(
      () => `
        <div class="catalog-skeleton__card" aria-hidden="true">
          <div class="skeleton-block catalog-skeleton__card-poster"></div>
          <div class="catalog-skeleton__card-body">
            <div class="skeleton-block catalog-skeleton__line catalog-skeleton__line--title"></div>
            <div class="catalog-skeleton__card-meta">
              <div class="skeleton-block catalog-skeleton__line catalog-skeleton__line--short"></div>
              <div class="skeleton-block catalog-skeleton__line catalog-skeleton__line--date"></div>
            </div>
            <div class="skeleton-block catalog-skeleton__line"></div>
          </div>
          <div class="skeleton-block catalog-skeleton__action-dot"></div>
        </div>
      `,
    )
    .join("");

  return `
    <section class="catalog-page catalog-page--skeleton" aria-busy="true">
      <span class="skeleton-sr">Loading mirrored catalog...</span>
      <div class="catalog-toolbar catalog-skeleton__toolbar" aria-hidden="true">
        <div class="catalog-toolbar__group catalog-toolbar__group--search">
          <div class="skeleton-block catalog-skeleton__toolbar-search"></div>
          <div class="skeleton-block catalog-skeleton__mobile-filter-btn"></div>
        </div>
        <div class="catalog-toolbar__filters catalog-skeleton__toolbar-filters">
          <div class="catalog-toolbar__filters-inner">
            <div class="catalog-toolbar__group catalog-toolbar__group--grow">
              <div class="skeleton-block catalog-skeleton__toolbar-filter"></div>
              <div class="skeleton-block catalog-skeleton__toolbar-filter"></div>
              <div class="skeleton-block catalog-skeleton__toolbar-filter"></div>
              <div class="skeleton-block catalog-skeleton__toolbar-filter"></div>
            </div>
            <div class="catalog-toolbar__group">
              <div class="skeleton-block catalog-skeleton__toolbar-filter"></div>
            </div>
          </div>
        </div>
      </div>

      <section class="catalog-table-shell">
        <div class="catalog-table-shell__scroll">
          <div class="catalog-skeleton__head" aria-hidden="true">
            <div class="skeleton-block catalog-skeleton__head-cell" style="width: 3.5rem;"></div>
            <div class="skeleton-block catalog-skeleton__head-cell" style="width: 3.75rem;"></div>
            <div class="skeleton-block catalog-skeleton__head-cell" style="width: 2.5rem;"></div>
            <div class="skeleton-block catalog-skeleton__head-cell" style="width: 4.25rem;"></div>
            <div class="skeleton-block catalog-skeleton__head-cell" style="width: 2.5rem;"></div>
            <div class="skeleton-block catalog-skeleton__head-cell" style="width: 2rem;"></div>
            <div class="skeleton-block catalog-skeleton__head-cell" style="width: 4rem;"></div>
            <div></div>
          </div>
          <div class="catalog-skeleton__rows">${desktopRows}</div>
        </div>
        <div class="catalog-mobile catalog-skeleton__mobile">${mobileCards}</div>
      </section>

      <div class="catalog-footer catalog-skeleton__footer" aria-hidden="true">
        <div class="skeleton-block catalog-skeleton__footer-summary"></div>
        <div class="skeleton-block catalog-skeleton__footer-controls"></div>
      </div>
    </section>
  `;
}

export function renderCatalogEmptyState(hasActiveFilters: boolean): string {
  const suggestion = hasActiveFilters
    ? "Try a different title, or loosen the format, season, year, or dual audio filters."
    : "There are no mirrored entries to show right now. Check back after the next snapshot.";

  return `
    <div class="catalog-empty__panel" role="status">
      <div class="catalog-empty__icon" aria-hidden="true">
        ${renderSearchXIcon(40)}
      </div>
      <h3 class="catalog-empty__title">No matching entries</h3>
      <p class="catalog-empty__text">${suggestion}</p>
      ${
        hasActiveFilters
          ? `<button class="catalog-empty__clear" type="button" data-empty-clear>Clear filters &amp; search</button>`
          : ""
      }
    </div>
  `;
}

export function renderFormatOptions(activeFormat: string) {
  return [
    ["TV", "TV Series"],
    ["TV_SHORT", "TV Short"],
    ["MOVIE", "Movie"],
    ["OVA", "OVA"],
    ["ONA", "ONA"],
    ["SPECIAL", "Special"],
    ["MUSIC", "Music"],
  ]
    .map(
      ([value, label]) =>
        `<option value="${value}"${activeFormat === value ? " selected" : ""}>${label}</option>`,
    )
    .join("");
}

export function renderCatalogRow(item: CatalogItem) {
  const releases = readReleaseSummaries(item);
  const year = resolveCatalogYear(item) ?? "-";
  const posterSrc = safeExternalUrl(item.coverImage?.extraLarge) ?? "";
  const menuId = `row-menu-${item.alId}`;

  return `
    <tr class="catalog-row" data-entry-link="/${item.alId}" data-entry-id="${item.alId}">
      <td>
        <div class="catalog-title">
          ${posterSrc ? `<img src="${escapeHtml(posterSrc)}" class="catalog-title__poster" alt="" loading="lazy" decoding="async" data-cover-fallback="catalog-title__poster catalog-title__poster--fallback" />` : `<div class="catalog-title__poster catalog-title__poster--fallback"></div>`}
          <div class="catalog-title__text-group">
            <a href="/${item.alId}" class="catalog-title__text catalog-title__link">${escapeHtml(item.titles.display)}</a>
            ${item.incomplete ? `<span class="micro-tag micro-tag--warn">Incomplete</span>` : ""}
          </div>
        </div>
      </td>
      <td class="catalog-cell--muted">${escapeHtml(formatCatalogFormat(item.format))}</td>
      <td class="catalog-cell--num">${year}</td>
      <td class="catalog-cell--num">${item.episodes ?? "-"}</td>
      <td class="catalog-cell--releases">${renderDesktopReleaseCell(releases.best)}</td>
      <td class="catalog-cell--releases">${renderDesktopReleaseCell(releases.alt)}</td>
      <td class="catalog-cell--date">${formatDate(item.sourceUpdatedAt)}</td>
      <td class="catalog-row__actions">
        <div class="row-menu-shell">
          <button class="row-menu-toggle" type="button" aria-label="Entry links" aria-expanded="false" aria-controls="${menuId}" data-menu-toggle data-menu-id="${menuId}">
            ${renderDotsIcon()}
          </button>
          <div id="${menuId}" class="row-menu" role="menu" hidden>
            <a href="/${item.alId}" target="_blank" rel="noreferrer" role="menuitem">Open in new tab</a>
            <a href="https://anilist.co/anime/${item.alId}" target="_blank" rel="noreferrer" role="menuitem">AniList</a>
            ${renderFirstComparisonLink(item.comparisonLinks[0])}
          </div>
        </div>
      </td>
    </tr>
  `;
}

export function renderCatalogMobileCard(item: CatalogItem) {
  const releases = readReleaseSummaries(item);
  const year = resolveCatalogYear(item) ?? "Unknown";
  const posterSrc = safeExternalUrl(item.coverImage?.extraLarge) ?? "";
  const menuId = `mobile-row-menu-${item.alId}`;
  const updatedLabel = formatCompactDate(item.sourceUpdatedAt);
  const layout = planMobileReleaseLayout(releases.best, releases.alt);

  const groupsClasses = [
    "catalog-mobile-item__groups",
    layout.mode === "stacked"
      ? "catalog-mobile-item__groups--stacked"
      : layout.mode === "single"
        ? "catalog-mobile-item__groups--single"
        : "catalog-mobile-item__groups--inline",
  ].join(" ");

  return `
    <article class="catalog-mobile-item" data-entry-link="/${item.alId}" data-entry-id="${item.alId}">
      <div class="catalog-mobile-item__poster">
        ${posterSrc ? `<img src="${escapeHtml(posterSrc)}" alt="" loading="lazy" decoding="async" data-cover-fallback="catalog-mobile-item__poster-fallback" />` : `<div class="catalog-mobile-item__poster-fallback"></div>`}
      </div>

      <div class="catalog-mobile-item__title">
        <a href="/${item.alId}" class="catalog-mobile-item__link">${escapeHtml(item.titles.display)}</a>
        ${item.incomplete ? `<span class="micro-tag micro-tag--warn">Incomplete</span>` : ""}
      </div>

      <div class="catalog-mobile-item__action">
        <div class="row-menu-shell">
          <button class="row-menu-toggle" type="button" aria-label="Entry links" aria-expanded="false" aria-controls="${menuId}" data-menu-toggle data-menu-id="${menuId}">
            ${renderDotsIcon()}
          </button>
          <div id="${menuId}" class="row-menu row-menu--mobile" role="menu" hidden>
            <a href="/${item.alId}" target="_blank" rel="noreferrer" role="menuitem">Open in new tab</a>
            <a href="https://anilist.co/anime/${item.alId}" target="_blank" rel="noreferrer" role="menuitem">AniList</a>
            ${renderFirstComparisonLink(item.comparisonLinks[0])}
          </div>
        </div>
      </div>

      <div class="catalog-mobile-item__meta-row">
        <div class="catalog-mobile-item__meta">
          <span>${escapeHtml(formatCatalogFormat(item.format))}</span>
          <span>${year}</span>
          <span>${item.episodes ?? "?"} ep</span>
          ${layout.combineDual ? `<span class="catalog-mobile-item__dual" title="All listed releases are Dual Audio">Dual</span>` : ""}
        </div>
        ${updatedLabel ? `<time class="catalog-mobile-item__date" datetime="${escapeHtml(item.sourceUpdatedAt)}">${escapeHtml(updatedLabel)}</time>` : ""}
      </div>

      ${
        releases.best.length > 0 || releases.alt.length > 0
          ? `
            <div class="${groupsClasses}">
              ${
                releases.best.length > 0
                  ? `
                    <div class="catalog-mobile-item__group">
                      <span class="catalog-mobile-item__group-label catalog-mobile-item__group-label--best">Best</span>
                      <span class="catalog-mobile-item__group-list">${renderMobileReleaseList(releases.best, false, !layout.combineDual)}</span>
                    </div>
                  `
                  : ""
              }
              ${
                releases.alt.length > 0
                  ? `
                    <div class="catalog-mobile-item__group">
                      <span class="catalog-mobile-item__group-label catalog-mobile-item__group-label--alt">Alt</span>
                      <span class="catalog-mobile-item__group-list">${renderMobileReleaseList(releases.alt, true, !layout.combineDual)}</span>
                    </div>
                  `
                  : ""
              }
            </div>
          `
          : ""
      }
    </article>
  `;
}

export function buildSeasonOptions(items: CatalogIndexItem[]) {
  const unique = new Set<string>();
  for (const item of items) {
    if (item.season) {
      unique.add(item.season.toUpperCase());
    }
  }

  const order = ["WINTER", "SPRING", "SUMMER", "FALL"];
  return [...unique]
    .sort((left, right) => order.indexOf(left) - order.indexOf(right))
    .map((season) => ({
      value: season,
      label: capitalize(season.toLowerCase()),
    }));
}

export function buildYearOptions(items: CatalogIndexItem[]) {
  const unique = new Set<number>();
  for (const item of items) {
    const year = resolveCatalogYear(item);
    if (year) {
      unique.add(year);
    }
  }

  return [...unique]
    .sort((left, right) => right - left)
    .map((year) => ({
      value: String(year),
      label: String(year),
    }));
}

function readReleaseSummaries(item: CatalogItem): {
  best: CatalogReleaseSummary[];
  alt: CatalogReleaseSummary[];
} {
  const best = normalizeReleaseBucket(item.bestReleases, item.bestGroups, item.bestTorrentCount);
  const alt = normalizeReleaseBucket(
    item.altReleases,
    item.altGroups,
    Math.max(0, item.torrentCount - item.bestTorrentCount),
  );
  return { best, alt };
}

function normalizeReleaseBucket(
  releases: CatalogReleaseSummary[] | undefined,
  fallbackGroups: string[] | undefined,
  fallbackCount: number,
): CatalogReleaseSummary[] {
  if (Array.isArray(releases) && releases.length > 0) {
    return releases.slice(0, 2);
  }
  if (Array.isArray(fallbackGroups) && fallbackGroups.length > 0) {
    return fallbackGroups.slice(0, 2).map((group) => ({ group, dualAudio: false }));
  }
  if (fallbackCount > 0) {
    return [{ group: `${fallbackCount} release${fallbackCount === 1 ? "" : "s"}`, dualAudio: false }];
  }
  return [];
}

function planMobileReleaseLayout(
  best: CatalogReleaseSummary[],
  alt: CatalogReleaseSummary[],
): { mode: "single" | "inline" | "stacked"; combineDual: boolean } {
  const displayed = [...best, ...alt];
  // Hoist a single Dual marker to the meta row only when multiple displayed releases
  // are all Dual Audio, avoiding duplicate DUAL badges without losing per-release accuracy.
  const combineDual = displayed.length >= 2 && displayed.every((release) => release.dualAudio);

  if (best.length === 0 || alt.length === 0) {
    return { mode: "single", combineDual };
  }

  if (best.length > 1 || alt.length > 1) {
    return { mode: "stacked", combineDual };
  }

  const estimatedChars =
    estimateBucketChars(best, !combineDual) + estimateBucketChars(alt, !combineDual);
  return {
    mode: estimatedChars > MOBILE_INLINE_CHAR_BUDGET ? "stacked" : "inline",
    combineDual,
  };
}

function estimateBucketChars(releases: CatalogReleaseSummary[], showDualTag: boolean): number {
  return releases.reduce(
    (sum, release, index) =>
      sum +
      (index > 0 ? 3 : 0) +
      release.group.length +
      (showDualTag && release.dualAudio ? DUAL_TAG_CHAR_EQUIVALENT : 0),
    0,
  );
}

function renderDesktopReleaseCell(releases: CatalogReleaseSummary[]) {
  if (releases.length === 0) {
    return `<span class="catalog-cell--empty">-</span>`;
  }

  return `<div class="release-stack">${releases
    .map(
      (release) =>
        `<span class="release-item"><span class="release-item__name">${escapeHtml(release.group)}</span>${
          release.dualAudio ? `<span class="dual-tag" title="Dual Audio">Dual</span>` : ""
        }</span>`,
    )
    .join("")}</div>`;
}

function renderMobileReleaseList(
  releases: CatalogReleaseSummary[],
  muted: boolean,
  showDualTag: boolean,
) {
  return releases
    .map(
      (release) =>
        `<span class="release-item${muted ? " release-item--alt" : ""}"><span class="release-item__name">${escapeHtml(release.group)}</span>${
          showDualTag && release.dualAudio ? `<span class="dual-tag" title="Dual Audio">Dual</span>` : ""
        }</span>`,
    )
    .join(`<span class="release-sep" aria-hidden="true">/</span>`);
}

function renderFirstComparisonLink(value: string | undefined) {
  const url = safeExternalUrl(value);
  return url
    ? `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer" role="menuitem">Comparison</a>`
    : "";
}
