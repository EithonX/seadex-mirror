import { resolveCatalogYear, type EntryPayload } from "../../shared/mirror";
import { isSeaDexPrivateTracker, resolveSeaDexTorrentActionUrl } from "../../shared/tracker-links.mjs";
import {
  capitalize,
  formatBytes,
  formatCatalogFormat,
  formatDate,
  formatRelationType,
  formatSeriesLabel,
} from "./format";
import { escapeHtml, safeExternalUrl } from "./html";
import {
  renderActivityIcon,
  renderArrowLeftIcon,
  renderCalendarIcon,
  renderCalendarPlusIcon,
  renderCalendarUpIcon,
  renderChevronDownIcon,
  renderCircleAlertIcon,
  renderExternalIcon,
  renderFormatIcon,
  renderPrivateTrackerIcon,
  renderRefreshCwIcon,
  renderSearchXIcon,
  renderStarIcon,
  renderTrackerIcon,
  renderTriangleAlertIcon,
} from "./icons";

const TORRENT_LINK_PROTOCOLS = new Set(["https:", "http:", "magnet:"]);

const UPSTREAM_TRACKER_ORDER = [
  "Nyaa",
  "AB",
  "AniDex",
  "RuTracker",
  "AnimeTosho",
  "BeyondHD",
  "Aither",
  "Blutopia",
  "HDBits",
  "BroadcastTheNet",
  "PassThePopcorn",
  "Other",
  "OtherPrivate",
] as const;

type TorrentAction = {
  buttonLabel: string;
  menuLabel: string;
  href: string | null;
  tracker: string;
  isPrivate: boolean;
};

export function renderEntryContent(payload: EntryPayload): string {
  const entry = payload.entry;
  const posterUrl = safeExternalUrl(entry.coverImage.extraLarge);
  const primaryTitle = entry.titles.english ?? entry.titles.display;
  const secondaryTitle = resolveSecondaryTitle(entry.titles, primaryTitle);

  return `
      ${
        entry.incomplete
          ? `
          <div class="alert alert--danger">
            ${renderTriangleAlertIcon()}
            <div class="alert__content">This entry is marked as incomplete.</div>
          </div>
        `
          : ""
      }
      <div class="entry-layout">
        <aside class="entry-sidebar">
          <section class="entry-hero">
            <div class="entry-hero__poster">
              ${
                posterUrl
                  ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(entry.titles.display)} cover" decoding="async" data-cover-fallback="poster-fallback" data-cover-fallback-text="Cover art failed to load." />`
                  : `<div class="poster-fallback">No poster art was included in the snapshot.</div>`
              }
            </div>
            <div class="entry-hero__body">
              <h1>${escapeHtml(primaryTitle)}</h1>
              ${secondaryTitle ? `<h2>${escapeHtml(secondaryTitle)}</h2>` : ""}
              ${
                entry.genres && entry.genres.length > 0
                  ? `
                  <div class="entry-genres">
                    ${entry.genres.slice(0, 4).map((g) => `<span class="pill pill--tag">${escapeHtml(g)}</span>`).join("")}
                  </div>
                `
                  : ""
              }
            </div>
          </section>

          <div class="entry-meta-wrap">
            <div class="entry-meta-row">
              <span>${renderCalendarIcon()} ${entry.season ? escapeHtml(capitalize(entry.season.toLowerCase())) + " " : ""}${resolveCatalogYear(entry) ?? "Unknown"}</span>
              <span>${escapeHtml(formatSeriesLabel(entry))} ${renderFormatIcon()}</span>
            </div>
            <div class="entry-meta-row">
              <span title="Average Score">${renderStarIcon()} ${entry.averageScore ? `${entry.averageScore}%` : "No score"}</span>
              <span title="Status">${entry.status ? escapeHtml(capitalize(entry.status.toLowerCase().replaceAll("_", " "))) : "Unknown"} ${renderActivityIcon()}</span>
            </div>
            <div class="entry-meta-row">
              <span title="Created on">${renderCalendarPlusIcon()} ${formatDate(entry.sourceCreatedAt)}</span>
              <span title="Updated on">${formatDate(entry.sourceUpdatedAt)} ${renderCalendarUpIcon()}</span>
            </div>
          </div>

          ${entry.comparisonLinks.length ? renderComparisonsSection(entry.comparisonLinks) : ""}

          <hr class="section-rule" />

          <section class="sidebar-section">
            <h3>Links</h3>
            <div class="sidebar-stack sidebar-stack--links">
              ${renderExternalSiteLink(payload.source.originalEntryUrl, "/favicon.png", "SeaDex")}
              <a class="comparison-link comparison-link--secondary" href="https://anilist.co/anime/${entry.alId}" target="_blank" rel="noreferrer">
                <img src="/anilist.svg" alt="AniList" />
                <span>AniList</span>
              </a>
            </div>
          </section>
        </aside>

        <section class="entry-main">
          <section class="content-section">
            <h2>Torrents</h2>
            ${
              entry.theoreticalBest || payload.torrents.length > 0
                ? `
                  <div class="torrent-grid">
                    ${
                      entry.theoreticalBest
                        ? `
                          <article class="torrent-card torrent-card--theoretical">
                            <div class="torrent-card__header">
                              <h3>${escapeHtml(entry.theoreticalBest)}</h3>
                            </div>
                            <div class="torrent-card__badges">
                              <span class="pill pill--warn">Unmuxed</span>
                              <span class="pill pill--best">Best</span>
                            </div>
                          </article>
                        `
                        : ""
                    }
                    ${renderTorrentCards(payload.torrents)}
                  </div>
                `
                : `<div class="entry-notes">No torrents are currently listed for this entry.</div>`
            }
          </section>

          <hr class="section-divider" />

          <section class="content-section">
            <h2>Notes</h2>
            <div class="entry-notes">${escapeHtml(entry.notes || "No notes were included for this entry.")}</div>
          </section>

          ${renderRelationsSection(entry.relations)}
        </section>
      </div>
  `;
}

export function renderEntryLoading(): string {
  const skeletonBlock = (extraClass: string) => `<div class="skeleton-block ${extraClass}"></div>`;
  const metaRows = [0, 1, 2]
    .map(
      () => `
        <div class="entry-skeleton__meta-row">
          ${skeletonBlock("skeleton-line skeleton-line--meta")}
          ${skeletonBlock("skeleton-line skeleton-line--meta")}
        </div>
      `,
    )
    .join("");
  const chips = [0, 1, 2]
    .map(() => skeletonBlock("skeleton-chip"))
    .join("");
  const links = [0, 1]
    .map(() => skeletonBlock("skeleton-link"))
    .join("");
  const torrentCards = [0, 1, 2, 3]
    .map(
      () => `
        <div class="skeleton-torrent-card">
          ${skeletonBlock("skeleton-line skeleton-line--card-title")}
          <div class="skeleton-torrent-card__badges">
            ${skeletonBlock("skeleton-chip skeleton-chip--sm")}
            ${skeletonBlock("skeleton-chip skeleton-chip--sm")}
          </div>
          ${skeletonBlock("skeleton-torrent-card__action")}
        </div>
      `,
    )
    .join("");

  return `
    <div class="entry-skeleton" aria-busy="true">
      <span class="skeleton-sr">Loading mirrored entry...</span>
      <div class="entry-layout" aria-hidden="true">
        <aside class="entry-sidebar entry-skeleton__sidebar">
          <section class="entry-hero">
            ${skeletonBlock("skeleton-poster")}
            <div class="entry-hero__body entry-skeleton__hero-body">
              <div class="entry-skeleton__title">
                ${skeletonBlock("skeleton-line skeleton-line--title")}
                ${skeletonBlock("skeleton-line skeleton-line--subtitle")}
              </div>
              <div class="entry-skeleton__chips">${chips}</div>
            </div>
          </section>
          <div class="entry-skeleton__meta">${metaRows}</div>
          <hr class="section-rule" />
          <div class="entry-skeleton__links">${links}</div>
        </aside>
        <section class="entry-main entry-skeleton__main">
          ${skeletonBlock("skeleton-line skeleton-heading")}
          <div class="skeleton-torrent-grid">${torrentCards}</div>
          ${skeletonBlock("skeleton-line skeleton-heading")}
          ${skeletonBlock("skeleton-notes")}
        </section>
      </div>
    </div>
  `;
}

function renderComparisonsSection(links: string[]) {
  const validLinks = links
    .map((link) => safeExternalUrl(link))
    .filter((link): link is string => Boolean(link));

  if (validLinks.length === 0) {
    return "";
  }

  return `
    <hr class="section-rule" />
    <section class="sidebar-section">
      <h3>Comparisons</h3>
      <div class="comparison-list">
        ${validLinks
          .map((link) => {
            const parts = formatComparisonDisplay(link);
            return `
              <a class="comparison-row" href="${escapeHtml(link)}" target="_blank" rel="noreferrer" title="${escapeHtml(link)}">
                <span class="comparison-row__text">
                  <span class="comparison-row__host">${escapeHtml(parts.host)}</span>
                  ${parts.path ? `<span class="comparison-row__path">${escapeHtml(parts.path)}</span>` : ""}
                </span>
                <span class="comparison-row__icon" aria-hidden="true">${renderExternalIcon()}</span>
              </a>
            `;
          })
          .join("")}
      </div>
    </section>
  `;
}

function renderTorrentCards(torrents: EntryPayload["torrents"]): string {
  if (!torrents || torrents.length === 0) {
    return "";
  }

  const groups = groupTorrentsLikeUpstream(torrents);
  const bestCards = groups
    .filter((group) => group.best.length > 0)
    .map((group) => renderTorrentCard(group.releaseGroupLabel, group.best))
    .join("");
  const altCards = groups
    .filter((group) => group.alt.length > 0)
    .map((group) => renderTorrentCard(group.releaseGroupLabel, group.alt))
    .join("");

  return bestCards + altCards;
}

function renderTorrentCard(groupName: string, torrents: EntryPayload["torrents"]): string {
  const summary = summarizeTorrentCard(torrents);
  const sizesHtml = summary.sizes.length
    ? `<p class="torrent-card-sizes">${summary.sizes.map((size) => `<span>${escapeHtml(size)}</span>`).join("")}</p>`
    : "";

  return `
    <article class="torrent-card">
      <div class="torrent-card__header">
        <h3>${escapeHtml(groupName)}</h3>
        ${sizesHtml}
      </div>

      <div class="torrent-card__badges">
        <span class="pill ${summary.isBest ? "pill--best" : "pill--alt"}">${summary.isBest ? "Best" : "Alt"}</span>
        ${summary.dualAudio ? `<span class="pill pill--audio">Dual Audio</span>` : ""}
        ${summary.tags.map((tag) => `<span class="pill pill--tag">${escapeHtml(tag)}</span>`).join("")}
      </div>

      <div class="torrent-card__actions">
        ${renderTorrentActionGroups(torrents)}
      </div>
    </article>
  `;
}

function renderTorrentActionGroups(torrents: EntryPayload["torrents"]): string {
  const groupedByTracker = new Map<string, EntryPayload["torrents"]>();

  for (const torrent of torrents) {
    const tracker = torrent.tracker || "Other";
    const trackerGroup = groupedByTracker.get(tracker);
    if (trackerGroup) {
      trackerGroup.push(torrent);
      continue;
    }

    groupedByTracker.set(tracker, [torrent]);
  }

  return [...groupedByTracker.entries()]
    .map(([tracker, trackerTorrents]) => renderTrackerTorrentActions(tracker, trackerTorrents))
    .join("");
}

function renderTrackerTorrentActions(tracker: string, torrents: EntryPayload["torrents"]): string {
  const actions = collectTrackerActions(tracker, torrents);
  if (actions.length === 0) {
    return "";
  }

  if (actions.length === 1) {
    return renderTrackerAction(actions[0]);
  }

  return renderTrackerActionMenu(tracker, actions);
}

function collectTrackerActions(tracker: string, torrents: EntryPayload["torrents"]) {
  const actions = new Map<string, TorrentAction>();
  let hasPrivateWithoutUrl = false;

  for (const [index, torrent] of torrents.entries()) {
    const links = classifyTorrentLinks(torrent, true);
    if (links.publicUrl) {
      actions.set(links.publicUrl, {
        buttonLabel: tracker || "Other",
        menuLabel: describeTorrentAction(torrent, index),
        href: links.publicUrl,
        tracker,
        isPrivate: false,
      });
    }

    if (links.privateUrl) {
      actions.set(links.privateUrl, {
        buttonLabel: "Private Tracker",
        menuLabel: describeTorrentAction(torrent, index),
        href: links.privateUrl,
        tracker,
        isPrivate: true,
      });
    } else if (links.hasPrivate) {
      hasPrivateWithoutUrl = true;
    }
  }

  if (actions.size > 0) {
    return [...actions.values()];
  }

  if (hasPrivateWithoutUrl) {
    return [
      {
        buttonLabel: "Private Tracker",
        menuLabel: "Private Tracker",
        href: null,
        tracker,
        isPrivate: true,
      },
    ];
  }

  return [
    {
      buttonLabel: tracker || "Other",
      menuLabel: tracker || "Other",
      href: null,
      tracker,
      isPrivate: false,
    },
  ];
}

function renderTrackerAction(action: TorrentAction): string {
  const label = escapeHtml(action.buttonLabel);

  const safeHref = safeExternalUrl(action.href, TORRENT_LINK_PROTOCOLS);
  if (safeHref) {
    const buttonClass = action.isPrivate ? "torrent-button torrent-button--private-link" : "torrent-button";
    const icon = action.isPrivate
      ? renderPrivateTrackerIcon()
      : renderTrackerIcon(action.tracker || action.buttonLabel);
    return `<a class="${buttonClass}" href="${escapeHtml(safeHref)}" target="_blank" rel="noreferrer">${icon} ${label}</a>`;
  }

  if (action.isPrivate) {
    return `<span class="torrent-button torrent-button--private" aria-disabled="true">${renderPrivateTrackerIcon()} ${label}</span>`;
  }

  return `<span class="torrent-button torrent-button--muted">${label}</span>`;
}

function renderTrackerActionMenu(tracker: string, actions: TorrentAction[]): string {
  const firstAction = actions[0];
  if (!firstAction) {
    return "";
  }

  const summaryLabel = firstAction.isPrivate ? "Private Tracker" : tracker || "Other";
  const summaryIcon = firstAction.isPrivate
    ? renderPrivateTrackerIcon()
    : renderTrackerIcon(firstAction.tracker || summaryLabel);
  const summaryClass = firstAction.isPrivate
    ? "torrent-button torrent-button--private-link torrent-menu__summary"
    : "torrent-button torrent-menu__summary";

  return `
    <details class="torrent-menu">
      <summary class="${summaryClass}">${summaryIcon} <span>${escapeHtml(summaryLabel)}</span><span class="torrent-menu__caret">${renderChevronDownIcon()}</span></summary>
      <div class="torrent-menu__panel">
        ${actions.map((action) => renderTrackerActionMenuItem(action)).join("")}
      </div>
    </details>
  `;
}

function renderTrackerActionMenuItem(action: TorrentAction) {
  const label = escapeHtml(action.menuLabel);

  const safeHref = safeExternalUrl(action.href, TORRENT_LINK_PROTOCOLS);
  if (safeHref) {
    return `<a class="torrent-menu__item" href="${escapeHtml(safeHref)}" target="_blank" rel="noreferrer">${label}</a>`;
  }

  if (action.isPrivate) {
    return `<span class="torrent-menu__item torrent-menu__item--private">${label}</span>`;
  }

  return `<span class="torrent-menu__item torrent-menu__item--muted">${label}</span>`;
}

function describeTorrentAction(torrent: EntryPayload["torrents"][number], index: number) {
  const totalSize = torrent.files.reduce((sum, file) => sum + (Number.isFinite(file.length) ? file.length : 0), 0);
  const fileCount = torrent.files.length;

  if (fileCount === 0 && totalSize <= 0) {
    return `Torrent ${index + 1}`;
  }

  const sizeLabel = totalSize > 0 ? formatBytes(totalSize) : "Unknown size";
  const fileLabel = fileCount === 1 ? "1 file" : `${fileCount} files`;
  return `${fileLabel} - ${sizeLabel}`;
}

function summarizeTorrentCard(torrents: EntryPayload["torrents"]) {
  let isBest = false;
  let dualAudio = false;
  const tags = new Set<string>();
  const trackerSizes = new Map<string, number>();

  for (const torrent of torrents) {
    if (torrent.isBest) {
      isBest = true;
    }
    if (torrent.dualAudio) {
      dualAudio = true;
    }
    for (const tag of torrent.tags) {
      tags.add(tag);
    }

    const size = torrent.files.reduce(
      (total, file) => total + (Number.isFinite(file.length) ? file.length : 0),
      0,
    );
    if (size > 0) {
      trackerSizes.set(torrent.tracker, (trackerSizes.get(torrent.tracker) ?? 0) + size);
    }
  }

  return {
    isBest,
    dualAudio,
    tags: [...tags].slice(0, 4),
    sizes: [...new Set([...trackerSizes.values()].map((size) => formatBytes(size)))],
  };
}

function groupTorrentsLikeUpstream(torrents: EntryPayload["torrents"]) {
  const groups = new Map<
    string,
    {
      releaseGroupLabel: string;
      best: EntryPayload["torrents"];
      alt: EntryPayload["torrents"];
    }
  >();

  for (const torrent of sortTorrentsLikeUpstream(torrents)) {
    const releaseGroupKey = (torrent.releaseGroup || "").trim();
    const group = groups.get(releaseGroupKey);
    if (group) {
      (torrent.isBest ? group.best : group.alt).push(torrent);
      continue;
    }

    groups.set(releaseGroupKey, {
      releaseGroupLabel: releaseGroupKey || "Unknown group",
      best: torrent.isBest ? [torrent] : [],
      alt: torrent.isBest ? [] : [torrent],
    });
  }

  return [...groups.values()];
}

function renderRelationsSection(relations: EntryPayload["entry"]["relations"]) {
  const relationCards = relations
    .filter((relation) => relation.node?.id && relation.node.title)
    .slice(0, 12)
    .map((relation) => {
      const node = relation.node!;
      const title = node.title?.english ?? node.title?.romaji ?? node.title?.userPreferred ?? String(node.id);
      const posterUrl = safeExternalUrl(node.coverImage?.extraLarge);
      return `
        <a href="/${node.id}" class="relation-card">
          <div class="relation-card__poster">
            ${
              posterUrl
                ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(title)} cover" loading="lazy" decoding="async" data-cover-fallback="poster-fallback poster-fallback--small" data-cover-fallback-text="No art" />`
                : `<div class="poster-fallback poster-fallback--small">No art</div>`
            }
          </div>
          <div class="relation-card__body">
            <div class="relation-card__title">${escapeHtml(title)}</div>
            <div class="relation-card__chips">
              ${renderRelationChip(formatCatalogFormat(node.format))}
              ${renderRelationChip(String(node.startDate?.year ?? node.seasonYear ?? "Unknown"))}
              ${renderRelationChip(node.episodes ? `${node.episodes} Episodes` : "Unknown")}
              ${renderRelationChip((node.status ?? "unknown").toLowerCase())}
              ${renderRelationChip(formatRelationType(relation.relationType))}
            </div>
          </div>
        </a>
      `;
    })
    .join("");

  if (!relationCards) {
    return "";
  }

  return `
    <hr class="section-divider" />
    <section class="content-section">
      <h2>Relations</h2>
      <div class="relation-list">
        ${relationCards}
      </div>
    </section>
  `;
}

function renderExternalSiteLink(urlValue: string, iconSrc: string, label: string) {
  const url = safeExternalUrl(urlValue);
  if (!url) {
    return "";
  }
  return `
    <a class="comparison-link comparison-link--secondary" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">
      <img src="${escapeHtml(iconSrc)}" alt="${escapeHtml(label)}" />
      <span>${escapeHtml(label)}</span>
    </a>
  `;
}

function renderRelationChip(label: string) {
  return `<span class="relation-chip">${escapeHtml(label)}</span>`;
}

function classifyTorrentLinks(torrent: EntryPayload["torrents"][number], preferGrouped = false) {
  const trackerIsPrivate = isSeaDexPrivateTracker(torrent.tracker);
  const resolvedUrl = resolveSeaDexTorrentActionUrl(torrent, preferGrouped);

  return {
    publicUrl: trackerIsPrivate ? null : resolvedUrl,
    privateUrl: trackerIsPrivate ? resolvedUrl : null,
    publicLabel: !trackerIsPrivate && resolvedUrl ? renderTrackerLabel(resolvedUrl) : "Public",
    hasPrivate: trackerIsPrivate,
  };
}

function sortTorrentsLikeUpstream(torrents: EntryPayload["torrents"]) {
  return torrents.slice().sort(compareTorrentsLikeUpstream);
}

function compareTorrentsLikeUpstream(
  left: EntryPayload["torrents"][number],
  right: EntryPayload["torrents"][number],
) {
  return (
    compareNumbers(right.isBest ? 1 : 0, left.isBest ? 1 : 0) ||
    compareNumbers(left.dualAudio ? 1 : 0, right.dualAudio ? 1 : 0) ||
    compareNumbers(trackerPriorityIndex(left.tracker), trackerPriorityIndex(right.tracker)) ||
    compareStrings((left.releaseGroup ?? "").toLowerCase(), (right.releaseGroup ?? "").toLowerCase()) ||
    compareStrings(left.id ?? "", right.id ?? "")
  );
}

function trackerPriorityIndex(tracker: string) {
  const index = UPSTREAM_TRACKER_ORDER.indexOf(tracker as (typeof UPSTREAM_TRACKER_ORDER)[number]);
  return index === -1 ? UPSTREAM_TRACKER_ORDER.length : index;
}

function compareNumbers(left: number, right: number) {
  return left - right;
}

function compareStrings(left: string, right: string) {
  return left.localeCompare(right);
}

function resolveSecondaryTitle(
  titles: EntryPayload["entry"]["titles"],
  primaryTitle: string,
): string | null {
  for (const candidate of [titles.romaji, titles.userPreferred, titles.native]) {
    const trimmed = candidate?.trim();
    if (trimmed && trimmed !== primaryTitle) {
      return trimmed;
    }
  }
  return null;
}

function renderTrackerLabel(url: string) {
  if (url.includes("nyaa.si")) {
    return "Nyaa";
  }
  if (url.includes("anidex.info")) {
    return "Anidex";
  }
  return "Public";
}

function formatComparisonDisplay(rawUrl: string): { host: string; path: string } {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = `${parsed.pathname}${parsed.search}`.replace(/^\/+/, "").replace(/\/+$/, "");
    return { host, path };
  } catch {
    return { host: rawUrl.replace(/^https?:\/\//, ""), path: "" };
  }
}

export function renderEntryNotFound(alId: number) {
  return `
    <div class="error-panel">
      <div class="error-panel__badge">404</div>
      <div class="error-panel__icon">
        ${renderSearchXIcon()}
      </div>
      <h1>Entry Not Found</h1>
      <p>We couldn't find a mirrored entry for ID <strong>${alId}</strong> in our catalog database. It may not be tracked yet or was removed.</p>
      <div class="error-panel__actions">
        <a class="comparison-link" href="/">
          ${renderArrowLeftIcon()}
          <span>Return to Catalog</span>
        </a>
      </div>
    </div>
  `;
}

export function renderRouteNotFound(pathname: string) {
  return `
    <div class="error-panel">
      <div class="error-panel__badge">404</div>
      <div class="error-panel__icon">
        ${renderSearchXIcon()}
      </div>
      <h1>Page Not Found</h1>
      <p>No mirror page exists at <strong>${escapeHtml(pathname)}</strong>.</p>
      <div class="error-panel__actions">
        <a class="comparison-link" href="/">
          ${renderArrowLeftIcon()}
          <span>Return to Catalog</span>
        </a>
      </div>
    </div>
  `;
}

export function renderEntryError(message: string) {
  return `
    <div class="error-panel">
      <div class="error-panel__badge error-panel__badge--error">ERROR</div>
      <div class="error-panel__icon">
        ${renderCircleAlertIcon()}
      </div>
      <h1>Failed to Load Entry</h1>
      <p>${escapeHtml(message)}</p>
      <div class="error-panel__actions">
        <button class="comparison-link" type="button" data-entry-retry>
          ${renderRefreshCwIcon()}
          <span>Retry Loading</span>
        </button>
        <a class="comparison-link comparison-link--secondary" href="/">
          <span>Return to Catalog</span>
        </a>
      </div>
    </div>
  `;
}
