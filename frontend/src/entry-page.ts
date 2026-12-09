import type { EntryPayload } from "../../shared/mirror";
import { sanitizeHexColor } from "../../shared/sheet-style-sanitizer.mjs";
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
  renderArrowLeftIcon,
  renderCircleAlertIcon,
  renderExternalIcon,
  renderPrivateTrackerIcon,
  renderRefreshCwIcon,
  renderSearchXIcon,
  renderStarIcon,
  renderTrackerIcon,
  renderTriangleAlertIcon,
} from "./icons";

const TORRENT_LINK_PROTOCOLS = new Set(["https:", "http:", "magnet:"]);

const WARN_TORRENT_TAG_PATTERN = /\b(broken|incomplete|unmuxed|desync|glitch|issue|bloat)\b/i;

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
  const tintColor = sanitizeHexColor(entry.coverImage.color);
  const notesText = entry.notes?.trim() ?? "";
  const renderedTorrents = buildTorrentCards(payload.torrents);
  const releaseCardCount = renderedTorrents.count + (entry.theoreticalBest ? 1 : 0);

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
          <section class="entry-hero"${tintColor ? ` style="--entry-tint:${tintColor}"` : ""}>
            <div class="entry-hero__poster">
              ${
                posterUrl
                  ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(entry.titles.display)} cover" />`
                  : `<div class="poster-fallback">No poster art was included in the snapshot.</div>`
              }
            </div>
            <div class="entry-hero__body">
              <h1>${escapeHtml(entry.titles.english ?? entry.titles.display)}</h1>
              ${
                entry.titles.userPreferred && entry.titles.userPreferred !== entry.titles.english
                  ? `<h2>${escapeHtml(entry.titles.userPreferred)}</h2>`
                  : ""
              }
              ${renderHeroFacts(entry)}
              ${
                entry.genres && entry.genres.length > 0
                  ? `
                  <div class="entry-genres">
                    ${entry.genres.slice(0, 4).map((g) => `<span class="genre-chip">${escapeHtml(g)}</span>`).join("")}
                  </div>
                `
                  : ""
              }
            </div>
          </section>

          ${renderEntryUtilityBar(entry, payload.source.originalEntryUrl)}

          ${entry.comparisonLinks.length ? renderComparisonsSection(entry.comparisonLinks) : ""}
        </aside>

        <section class="entry-main">
          <section class="content-section">
            <div class="section-head">
              <h2>Torrents</h2>
              ${
                releaseCardCount > 0
                  ? `<span class="section-head__count">${releaseCardCount} ${releaseCardCount === 1 ? "release" : "releases"}</span>`
                  : ""
              }
            </div>
            <div class="torrent-grid">
              ${
                entry.theoreticalBest
                  ? `
                    <article class="torrent-card torrent-card--theoretical">
                      <div class="torrent-card__header">
                        <div class="torrent-card__title-group">
                          <h3>${escapeHtml(entry.theoreticalBest)}</h3>
                          <span class="release-badge release-badge--best">Best</span>
                        </div>
                      </div>
                      <div class="torrent-card__tags">
                        <span class="pill pill--warn">Unmuxed</span>
                      </div>
                    </article>
                  `
                  : ""
              }
              ${renderedTorrents.html}
            </div>
          </section>

          ${
            notesText
              ? `
                <section class="content-section">
                  <div class="section-head">
                    <h2>Notes</h2>
                  </div>
                  <div class="entry-notes">${escapeHtml(notesText)}</div>
                </section>
              `
              : ""
          }

          ${renderRelationsSection(entry.relations)}
        </section>
      </div>
  `;
}

function renderHeroFacts(entry: EntryPayload["entry"]): string {
  const facts: string[] = [];

  const year = entry.seasonYear ?? entry.startYear;
  if (entry.season && year) {
    facts.push(`<span>${escapeHtml(`${capitalize(entry.season.toLowerCase())} ${year}`)}</span>`);
  } else if (year) {
    facts.push(`<span>${year}</span>`);
  }

  facts.push(`<span>${escapeHtml(formatSeriesLabel(entry))}</span>`);

  if (entry.status) {
    facts.push(`<span>${escapeHtml(capitalize(entry.status.toLowerCase().replaceAll("_", " ")))}</span>`);
  }

  if (entry.averageScore) {
    facts.push(`<span class="entry-hero__score">${renderStarIcon()}<span>${entry.averageScore}%</span></span>`);
  }

  return `<div class="entry-hero__facts">${facts.join("")}</div>`;
}

function renderEntryUtilityBar(entry: EntryPayload["entry"], originalEntryUrl: string): string {
  const upstreamUrl = safeExternalUrl(originalEntryUrl);
  const links: string[] = [];
  if (upstreamUrl) {
    links.push(`
      <a class="entry-util-bar__link" href="${escapeHtml(upstreamUrl)}" target="_blank" rel="noreferrer">
        <img src="/favicon.png" alt="" />
        <span>SeaDex</span>
      </a>
    `);
  }
  links.push(`
    <a class="entry-util-bar__link" href="https://anilist.co/anime/${entry.alId}" target="_blank" rel="noreferrer">
      <img src="/anilist.svg" alt="" />
      <span>AniList</span>
    </a>
  `);

  const updatedLabel = entry.sourceUpdatedAt ? formatDate(entry.sourceUpdatedAt) : null;
  const createdLabel = entry.sourceCreatedAt ? formatDate(entry.sourceCreatedAt) : null;
  const dateTitle =
    createdLabel && createdLabel !== "Unknown" && createdLabel !== updatedLabel
      ? ` title="Added ${escapeHtml(createdLabel)}"`
      : "";
  const dateHtml =
    updatedLabel && updatedLabel !== "Unknown"
      ? `<span class="entry-util-bar__date"${dateTitle}>Updated ${escapeHtml(updatedLabel)}</span>`
      : "";

  return `
    <div class="entry-util-bar">
      <nav class="entry-util-bar__links" aria-label="External links">${links.join("")}</nav>
      ${dateHtml}
    </div>
  `;
}

export function renderEntryLoading(): string {
  const skeletonBlock = (extraClass: string) => `<div class="skeleton-block ${extraClass}"></div>`;
  const chips = [0, 1, 2]
    .map(() => skeletonBlock("skeleton-chip"))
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
          ${skeletonBlock("skeleton-poster")}
          <div class="entry-skeleton__title">
            ${skeletonBlock("skeleton-line skeleton-line--title")}
            ${skeletonBlock("skeleton-line skeleton-line--subtitle")}
          </div>
          <div class="entry-skeleton__chips">${chips}</div>
          <div class="entry-skeleton__meta">
            ${skeletonBlock("skeleton-line skeleton-line--meta")}
          </div>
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
    <section class="sidebar-section">
      <div class="section-head">
        <h3>Comparisons</h3>
        ${validLinks.length > 1 ? `<span class="section-head__count">${validLinks.length}</span>` : ""}
      </div>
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

function buildTorrentCards(torrents: EntryPayload["torrents"]): { html: string; count: number } {
  if (!torrents || torrents.length === 0) {
    return { html: "", count: 0 };
  }

  const groups = groupTorrentsLikeUpstream(torrents);
  const bestGroups = groups.filter((group) => group.best.length > 0);
  const altGroups = groups.filter((group) => group.alt.length > 0);

  const html =
    bestGroups.map((group) => renderTorrentCard(group.releaseGroupLabel, group.best)).join("") +
    altGroups.map((group) => renderTorrentCard(group.releaseGroupLabel, group.alt)).join("");

  return {
    html,
    count: bestGroups.length + altGroups.length,
  };
}

function renderTorrentCard(groupName: string, torrents: EntryPayload["torrents"]): string {
  const summary = summarizeTorrentCard(torrents);
  const sizesHtml = summary.sizes.length
    ? `<p class="torrent-card-sizes">${summary.sizes.map((size) => `<span>${escapeHtml(size)}</span>`).join("")}</p>`
    : "";

  const extraTagsHtml = [
    summary.dualAudio ? `<span class="pill pill--audio">Dual Audio</span>` : "",
    ...summary.tags.map((tag) => `<span class="pill ${torrentTagPillClass(tag)}">${escapeHtml(tag)}</span>`),
  ]
    .filter(Boolean)
    .join("");

  return `
    <article class="torrent-card">
      <div class="torrent-card__header">
        <div class="torrent-card__title-group">
          <h3>${escapeHtml(groupName)}</h3>
          <span class="release-badge ${summary.isBest ? "release-badge--best" : "release-badge--alt"}">${summary.isBest ? "Best" : "Alt"}</span>
        </div>
        ${sizesHtml}
      </div>

      ${extraTagsHtml ? `<div class="torrent-card__tags">${extraTagsHtml}</div>` : ""}

      <div class="torrent-card__actions">
        ${renderTorrentActionGroups(torrents)}
      </div>
    </article>
  `;
}

function torrentTagPillClass(tag: string): string {
  return WARN_TORRENT_TAG_PATTERN.test(tag) ? "pill--warn" : "pill--neutral";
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

  return `
    <details class="torrent-menu">
      <summary class="torrent-button torrent-menu__summary">${summaryIcon} ${escapeHtml(summaryLabel)}</summary>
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

  const uniqueSizes = [...new Set([...trackerSizes.values()].map((size) => formatBytes(size)))];

  return {
    isBest,
    dualAudio,
    tags: [...tags].slice(0, 4),
    sizes: uniqueSizes,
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
  const validRelations = relations.filter((relation) => relation.node?.id && relation.node.title).slice(0, 12);
  const relationCards = validRelations
    .map((relation) => {
      const node = relation.node!;
      const title = node.title?.english ?? node.title?.userPreferred ?? String(node.id);
      const posterUrl = safeExternalUrl(node.coverImage?.extraLarge);
      return `
        <a href="/${node.id}" class="relation-card">
          <div class="relation-card__poster">
            ${
              posterUrl
                ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(title)} cover" />`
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
    <section class="content-section content-section--relations">
      <div class="section-head">
        <h2>Relations</h2>
        <span class="section-head__count">${validRelations.length}</span>
      </div>
      <div class="relation-list">
        ${relationCards}
      </div>
    </section>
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
