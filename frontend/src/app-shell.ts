import type { MirrorStatus } from "../../shared/mirror";
import { DEVELOPER_GITHUB_URL, DEVELOPER_GITHUB_USERNAME, REPO_GITHUB_URL } from "./constants";
import { formatDate } from "./format";
import { escapeHtml } from "./html";
import { renderCloseIcon, renderMoonIcon, renderSearchIcon, renderSunIcon } from "./icons";

export type PageContext = "index" | "entry" | "about" | "sheet" | "not-found";

export function renderAppShell(context: PageContext, status?: MirrorStatus | null) {
  return `
    ${renderHeader(context)}
    <main id="route-main" class="page"></main>
    ${renderSiteFooter(status)}
    ${renderSearchDialog()}
  `;
}

export function updateHeaderNavState(context: PageContext) {
  document.querySelectorAll<HTMLAnchorElement>(".site-nav a[data-nav-route]").forEach((link) => {
    if (link.dataset.navRoute === context) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

function renderHeader(context: PageContext) {
  return `
    <header class="site-header">
      <div class="site-header__inner">
        <div class="site-header__brand">
          <a href="/" class="brand-link" aria-label="SeaDex mirror home">
            <span class="brand-mark"><img src="/favicon.png" alt="SeaDex logo" /></span>
            <span class="brand-label">SeaDex</span>
          </a>
          <nav class="site-nav" aria-label="Primary navigation">
            <a href="/about" data-nav-route="about"${context === "about" ? ` aria-current="page"` : ""}>About</a>
            <a href="${escapeHtml(REPO_GITHUB_URL)}" target="_blank" rel="noreferrer">GitHub</a>
            <a href="/sheet" data-nav-route="sheet"${context === "sheet" ? ` aria-current="page"` : ""}>Sheet</a>
          </nav>
        </div>

        <button id="global-search-trigger" class="header-search" type="button" data-shortcut="Ctrl K" aria-haspopup="dialog" aria-controls="search-dialog" aria-expanded="false">
          ${renderSearchIcon()}
          <span>Search anime...</span>
        </button>

        <div class="site-header__actions">
          <button id="theme-toggle" class="ghost-icon-button" type="button" aria-label="Toggle theme">
            <span class="theme-sun">${renderSunIcon()}</span>
            <span class="theme-moon">${renderMoonIcon()}</span>
          </button>
        </div>
      </div>
    </header>
  `;
}

export function renderSiteFooterInner(status?: MirrorStatus | null) {
  const updatedDate = status?.sync.lastRebuildFinishedAt ? formatDate(status.sync.lastRebuildFinishedAt) : null;

  return `
    <div class="site-footer__inner">
      <div class="site-footer__left">
        <span class="site-footer__brand">SeaDex Mirror</span>
        <span class="site-footer__by">by <a href="${escapeHtml(DEVELOPER_GITHUB_URL)}" target="_blank" rel="noreferrer">${escapeHtml(DEVELOPER_GITHUB_USERNAME)}</a></span>
      </div>
      <div class="site-footer__right">
        ${
          status
            ? `
              <div class="site-footer__stats">
                <span class="stat-group"><strong class="stat-num">${status.counts.entries.toLocaleString()}</strong> entries</span>
                <span class="stat-sep">&bull;</span>
                <span class="stat-group"><strong class="stat-num">${status.counts.torrents.toLocaleString()}</strong> torrents</span>
                ${updatedDate ? `<span class="stat-sep stat-sep--time">&bull;</span><span class="stat-group stat-group--time">Updated ${escapeHtml(updatedDate)}</span>` : ""}
              </div>
            `
            : ""
        }
      </div>
    </div>
  `;
}

export function renderSiteFooter(status?: MirrorStatus | null) {
  return `
    <footer id="site-footer" class="site-footer">
      ${renderSiteFooterInner(status)}
    </footer>
  `;
}

export function renderSheetSkeleton() {
  const tabs = [
    `<div class="skeleton-block sheet-skeleton__tab" style="width: 3rem;"></div>`,
    `<div class="skeleton-block sheet-skeleton__tab" style="width: 4.5rem;"></div>`,
    `<div class="skeleton-block sheet-skeleton__tab" style="width: 4rem;"></div>`,
  ].join("");

  const rowSpecs = [
    { title: "65%", altTitle: "45%", best: "38%", altRel: "30%", dual: "36%", notes: "70%", comp: "62%", upd: "58%" },
    { title: "85%", altTitle: "60%", best: "46%", altRel: "35%", dual: "36%", notes: "85%", comp: "50%", upd: "58%" },
    { title: "50%", altTitle: "40%", best: "32%", altRel: "24%", dual: "36%", notes: "42%", comp: "70%", upd: "58%" },
    { title: "75%", altTitle: "55%", best: "42%", altRel: "45%", dual: "36%", notes: "88%", comp: "55%", upd: "58%" },
    { title: "44%", altTitle: "32%", best: "28%", altRel: "25%", dual: "36%", notes: "50%", comp: "45%", upd: "58%" },
    { title: "70%", altTitle: "50%", best: "36%", altRel: "40%", dual: "36%", notes: "75%", comp: "65%", upd: "58%" },
    { title: "58%", altTitle: "38%", best: "34%", altRel: "22%", dual: "36%", notes: "60%", comp: "52%", upd: "58%" },
    { title: "82%", altTitle: "64%", best: "48%", altRel: "32%", dual: "36%", notes: "80%", comp: "60%", upd: "58%" },
    { title: "62%", altTitle: "42%", best: "32%", altRel: "28%", dual: "36%", notes: "66%", comp: "48%", upd: "58%" },
    { title: "88%", altTitle: "68%", best: "52%", altRel: "40%", dual: "36%", notes: "84%", comp: "72%", upd: "58%" },
    { title: "48%", altTitle: "36%", best: "28%", altRel: "22%", dual: "36%", notes: "46%", comp: "54%", upd: "58%" },
    { title: "72%", altTitle: "52%", best: "38%", altRel: "30%", dual: "36%", notes: "72%", comp: "58%", upd: "58%" },
    { title: "60%", altTitle: "46%", best: "34%", altRel: "26%", dual: "36%", notes: "56%", comp: "66%", upd: "58%" },
    { title: "76%", altTitle: "56%", best: "40%", altRel: "36%", dual: "36%", notes: "78%", comp: "50%", upd: "58%" },
  ];

  const rows = rowSpecs
    .map(
      (spec) => `
        <tr class="sheet-table__row sheet-skeleton__row">
          <td class="sheet-table__cell sheet-table__cell--number sheet-col--num"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line sheet-skeleton__cell-line--num"></div></div></td>
          <td class="sheet-table__cell sheet-col--title sheet-table__cell--frozen"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.title};"></div></div></td>
          <td class="sheet-table__cell sheet-col--alternate-title"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.altTitle};"></div></div></td>
          <td class="sheet-table__cell sheet-col--best-release"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.best};"></div></div></td>
          <td class="sheet-table__cell sheet-col--alternate-release"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.altRel};"></div></div></td>
          <td class="sheet-table__cell sheet-col--dual-audio"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.dual};"></div></div></td>
          <td class="sheet-table__cell sheet-col--notes"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.notes};"></div></div></td>
          <td class="sheet-table__cell sheet-col--comparisons"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.comp};"></div></div></td>
          <td class="sheet-table__cell sheet-col--updated"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__cell-line" style="width: ${spec.upd};"></div></div></td>
        </tr>
      `,
    )
    .join("");

  return `
    <section class="sheet-workbook sheet-skeleton" aria-busy="true">
      <span class="skeleton-sr">Loading sheet workbook...</span>
      <div class="sheet-bar sheet-skeleton__toolbar" aria-hidden="true">
        <div class="sheet-bar__top">
          <div class="sheet-bar__tabs sheet-skeleton__tabs">${tabs}</div>
          <div class="sheet-bar__actions">
            <div class="skeleton-block sheet-skeleton__btn"></div>
          </div>
        </div>
        <div class="sheet-bar__tools">
          <div class="skeleton-block sheet-skeleton__search"></div>
        </div>
      </div>
      <section class="sheet-workbook__grid sheet-skeleton__grid" aria-hidden="true">
        <div class="sheet-table-shell">
          <div class="sheet-table-scroll">
            <table class="sheet-table sheet-skeleton__table">
              <colgroup>
                <col class="sheet-col--num" />
                <col class="sheet-col--title" />
                <col class="sheet-col--alternate-title" />
                <col class="sheet-col--best-release" />
                <col class="sheet-col--alternate-release" />
                <col class="sheet-col--dual-audio" />
                <col class="sheet-col--notes" />
                <col class="sheet-col--comparisons" />
                <col class="sheet-col--updated" />
              </colgroup>
              <thead>
                <tr class="sheet-skeleton__head-row">
                  <th class="sheet-table__head sheet-table__head--number sheet-col--num"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line sheet-skeleton__head-line--num"></div></div></th>
                  <th class="sheet-table__head sheet-col--title sheet-table__head--frozen"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 40px;"></div></div></th>
                  <th class="sheet-table__head sheet-col--alternate-title"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 90px;"></div></div></th>
                  <th class="sheet-table__head sheet-col--best-release"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 78px;"></div></div></th>
                  <th class="sheet-table__head sheet-col--alternate-release"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 96px;"></div></div></th>
                  <th class="sheet-table__head sheet-col--dual-audio"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 56px;"></div></div></th>
                  <th class="sheet-table__head sheet-col--notes"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 44px;"></div></div></th>
                  <th class="sheet-table__head sheet-col--comparisons"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 82px;"></div></div></th>
                  <th class="sheet-table__head sheet-col--updated"><div class="sheet-cell-body"><div class="skeleton-block sheet-skeleton__head-line" style="width: 56px;"></div></div></th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </section>
      <div class="sheet-statusbar sheet-skeleton__statusbar" aria-hidden="true">
        <div class="skeleton-block sheet-skeleton__status-line"></div>
        <div class="skeleton-block sheet-skeleton__status-line sheet-skeleton__status-line--right"></div>
      </div>
    </section>
  `;
}

export function renderSearchDialog() {
  return `
    <div id="search-dialog" class="search-dialog" hidden aria-hidden="true">
      <div class="search-dialog__backdrop" data-search-close></div>
      <div class="search-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="search-dialog-title">
        <div class="search-dialog__header">
          <h2 id="search-dialog-title">Search anime</h2>
          <button type="button" class="ghost-icon-button" data-search-close aria-label="Close search">${renderCloseIcon()}</button>
        </div>
        <label class="control-shell control-shell--search control-shell--dialog" for="dialog-search-input">
          ${renderSearchIcon()}
          <input id="dialog-search-input" class="control-input" type="search" placeholder="Type a title, year, or note fragment..." autocomplete="off" />
        </label>
        <div class="search-dialog__meta" id="dialog-search-meta">Start typing to search the mirrored catalog.</div>
        <div id="dialog-search-results" class="search-results"></div>
      </div>
    </div>
  `;
}
