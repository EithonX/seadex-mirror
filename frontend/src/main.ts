import "./styles.css";
import {
  renderAppShell,
  renderSheetSkeleton,
  renderSiteFooterInner,
  updateHeaderNavState,
  type PageContext,
} from "./app-shell";
import {
  buildSeasonOptions,
  buildYearOptions,
  renderCatalogEmptyState,
  renderCatalogMobileCard,
  renderCatalogRow,
  renderCatalogSkeleton,
  renderFormatOptions,
} from "./catalog-page";
import {
  COMPACT_LAYOUT_MEDIA_QUERY,
  DATA_ROOT,
  DEVELOPER_GITHUB_AVATAR_URL,
  DEVELOPER_GITHUB_URL,
  DEVELOPER_GITHUB_USERNAME,
  SEARCH_RESULTS_LIMIT,
  THEME_KEY,
  UPSTREAM_ABOUT_URL,
  UPSTREAM_SHEET_URL,
  UPSTREAM_SITE_URL,
} from "./constants";
import {
  renderEntryContent,
  renderEntryError,
  renderEntryLoading,
  renderEntryNotFound,
  renderRouteNotFound,
} from "./entry-page";
import { formatCatalogFormat, formatDate } from "./format";
import {
  debounce,
  escapeHtml,
  installCoverImageFallback,
  isTypingTarget,
  query,
  safeExternalUrl,
  type CancelableFn,
} from "./html";
import {
  renderChevronLeftIcon,
  renderChevronRightIcon,
  renderDoubleChevronLeftIcon,
  renderDoubleChevronRightIcon,
  renderExternalIcon,
  renderGithubIcon,
  renderMixerIcon,
  renderSearchIcon,
  renderSmallCloseIcon,
} from "./icons";
import {
  defaultSortOrder,
  filterCatalogItems,
  normalizeCatalogSort,
  normalizeCatalogSortOrder,
  resolveCatalogYear,
  type CatalogIndexItem,
  type CatalogIndexPayload,
  type CatalogPayload,
  type CatalogSort,
  type CatalogSortOrder,
  type EntryPayload,
  type MirrorStatus,
  type SheetWorkbookPayload,
  type SheetWorkbookSheet,
} from "../../shared/mirror";

const DEFAULT_PAGE_SIZE = 30;
const FETCH_JSON_TIMEOUT_MS = 20_000;
const FETCH_JSON_RETRY_DELAYS_MS = [800, 1_600];
const SHEET_SEARCH_DEBOUNCE_MS = 180;
const SHEET_STYLE_ELEMENT_ID = "sheet-workbook-inline-styles";

type RouteContext =
  | { kind: "index" }
  | { kind: "about" }
  | { kind: "sheet" }
  | { kind: "entry"; alId: number }
  | { kind: "not-found"; pathname: string };

type CatalogState = {
  search: string;
  format: string;
  season: string;
  year: string;
  dualAudio: boolean;
  sort: CatalogSort;
  order: CatalogSortOrder;
  limit: number;
  offset: number;
};

type SortableColumn = {
  field: CatalogSort;
  label: string;
};

const SORTABLE_COLUMNS: SortableColumn[] = [
  { field: "title", label: "Title" },
  { field: "format", label: "Format" },
  { field: "year", label: "Year" },
  { field: "episodes", label: "Episodes" },
  { field: "updated", label: "Updated" },
];

const CATALOG_SORT_LABELS: Record<CatalogSort, string> = {
  updated: "Latest updates",
  title: "Alphabetical",
  format: "Format",
  year: "Year",
  episodes: "Episodes",
  score: "Score",
};

type SheetWorkbookState = {
  tab: string;
  query: string;
};

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App root not found.");
}
const appRoot = app;

let routeMain: HTMLElement | null = null;
let siteFooter: HTMLElement | null = null;
let latestStatus: MirrorStatus | null = null;
let currentRouteKind: PageContext = "index";
let activeNavId = 0;
let routeCleanup: (() => void) | null = null;
let closeSearchDialogRef: (() => void) | null = null;

let cachedCatalogPromise: Promise<CatalogIndexPayload> | null = null;
let resolvedCatalog: CatalogIndexPayload | null = null;
let cachedSheetWorkbookPromise: Promise<SheetWorkbookPayload> | null = null;
let resolvedSheetWorkbook: SheetWorkbookPayload | null = null;
let cachedSheetRendererPromise: Promise<typeof import("./sheet-workbook")> | null = null;
let resolvedSheetRenderer: typeof import("./sheet-workbook") | null = null;
const entryPayloadCache = new Map<number, Promise<EntryPayload>>();
const resolvedEntryPayloads = new Map<number, EntryPayload>();
const entryPrefetchAttempts = new Set<number>();
const wiredCatalogActionRoots = new WeakSet<HTMLElement>();

applySavedTheme();

boot().catch((error) => {
  renderFatalIntoView(error);
});

class FetchJsonError extends Error {
  constructor(
    message: string,
    readonly url: string,
  ) {
    super(message);
  }
}

class HttpStatusError extends FetchJsonError {
  constructor(
    url: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(`Request failed with ${status} while loading ${url}.`, url);
  }
}

class MirrorDataMissingError extends FetchJsonError {
  constructor(url: string) {
    super(`Mirror data is missing at ${url}. Run \`npm run data:build\` before previewing the site.`, url);
  }
}

class TimeoutError extends FetchJsonError {
  constructor(url: string) {
    super(`Timed out loading ${url}`, url);
  }
}

class NetworkFetchError extends FetchJsonError {
  constructor(url: string, message: string) {
    super(`Failed loading ${url}: ${message}`, url);
  }
}

class InvalidJsonError extends FetchJsonError {
  constructor(url: string, message: string) {
    super(message, url);
  }
}

async function boot() {
  const initialRoute = parseRoute(window.location.pathname);
  currentRouteKind = initialRoute.kind;

  appRoot.innerHTML = renderAppShell(initialRoute.kind, latestStatus);
  routeMain = query<HTMLElement>("#route-main");
  siteFooter = query<HTMLElement>("#site-footer");

  wireShellOnce();
  void hydrateStatusInBackground();
  await renderCurrentRoute();
}

async function hydrateStatusInBackground() {
  const status = await loadStatusSafe();
  if (!status) {
    return;
  }
  latestStatus = status;
  if (siteFooter) {
    siteFooter.innerHTML = renderSiteFooterInner(status);
  }
  if (currentRouteKind === "about") {
    hydrateAboutStats(status);
  }
}

function hydrateAboutStats(status: MirrorStatus) {
  const entriesEl = document.querySelector<HTMLElement>("[data-about-entries]");
  const torrentsEl = document.querySelector<HTMLElement>("[data-about-torrents]");
  const updatedEl = document.querySelector<HTMLElement>("[data-about-updated]");
  if (entriesEl) {
    entriesEl.textContent = status.counts.entries.toLocaleString();
  }
  if (torrentsEl) {
    torrentsEl.textContent = status.counts.torrents.toLocaleString();
  }
  if (updatedEl) {
    updatedEl.textContent = status.sync.lastRebuildFinishedAt
      ? formatDate(status.sync.lastRebuildFinishedAt)
      : "Unavailable";
  }
}

function wireShellOnce() {
  installCoverImageFallback();
  wireThemeToggle();
  syncSearchShortcutHint();
  closeSearchDialogRef = wireSearchDialog();

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }

    if (!target.closest(".custom-select")) {
      closeAllCustomDropdowns();
    }
    if (!target.closest(".row-menu-shell")) {
      closeCatalogRowMenus();
    }

    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const anchor = target.closest<HTMLAnchorElement>("a[href]");
    if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) {
      return;
    }

    const rawHref = anchor.getAttribute("href");
    if (!rawHref || rawHref.startsWith("#")) {
      return;
    }

    let url: URL;
    try {
      url = new URL(anchor.href, window.location.origin);
    } catch {
      return;
    }

    if (url.origin !== window.location.origin) {
      return;
    }
    if (/^\/(?:mirror-data|assets)\//.test(url.pathname) || /\.[a-z0-9]+$/i.test(url.pathname)) {
      return;
    }

    event.preventDefault();
    navigateTo(`${url.pathname}${url.search}${url.hash}`);
  });

  window.addEventListener("popstate", () => {
    closeSearchDialogRef?.();
    closeAllCustomDropdowns();
    closeCatalogRowMenus();
    void renderCurrentRoute();
  });

  window.addEventListener("scroll", closeCatalogRowMenus, { passive: true, capture: true });
  window.addEventListener("resize", closeCatalogRowMenus, { passive: true });
}

function navigateTo(targetUrl: string) {
  closeSearchDialogRef?.();
  closeAllCustomDropdowns();
  closeCatalogRowMenus();

  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (targetUrl === currentUrl) {
    window.scrollTo(0, 0);
    return;
  }

  window.history.pushState(null, "", targetUrl);
  window.scrollTo(0, 0);
  void renderCurrentRoute();
}

async function renderCurrentRoute() {
  const navId = ++activeNavId;
  routeCleanup?.();
  routeCleanup = null;

  const route = parseRoute(window.location.pathname);
  currentRouteKind = route.kind;
  document.body.classList.toggle("is-index-page", route.kind === "index");
  updateHeaderNavState(route.kind);

  try {
    switch (route.kind) {
      case "index":
        setDocumentMeta("SeaDex Mirror");
        await renderCatalog(navId);
        return;
      case "entry":
        setDocumentMeta("SeaDex Mirror");
        await renderEntry(route.alId, navId);
        return;
      case "sheet":
        setDocumentMeta("Sheet | SeaDex Mirror");
        await renderSheet(navId);
        return;
      case "about":
        setDocumentMeta("About | SeaDex Mirror");
        renderAbout();
        return;
      case "not-found":
        setDocumentMeta("Page Not Found | SeaDex Mirror");
        setMainView("page page--error", renderRouteNotFound(route.pathname));
        return;
    }
  } catch (error) {
    if (navId !== activeNavId) {
      return;
    }
    renderFatalIntoView(error);
  }
}

function setMainView(className: string, html: string) {
  if (!routeMain) {
    throw new Error("Route outlet not initialized.");
  }
  routeMain.className = className;
  routeMain.innerHTML = html;
}

function renderFatalIntoView(error: unknown) {
  cleanupSheetRoute();
  const html = renderFatal(error);
  if (routeMain) {
    routeMain.className = "fatal";
    routeMain.innerHTML = html;
  } else {
    appRoot.innerHTML = `<main class="fatal">${html}</main>`;
  }

  document.querySelector<HTMLButtonElement>("[data-fatal-retry]")?.addEventListener("click", () => {
    if (routeMain) {
      void renderCurrentRoute();
    } else {
      window.location.reload();
    }
  });
}

function loadCachedEntryPayload(alId: number) {
  const cached = entryPayloadCache.get(alId);
  if (cached) {
    return cached;
  }

  const promise = fetchJson<EntryPayload>(getEntryDataUrl(alId))
    .then((payload) => {
      resolvedEntryPayloads.set(alId, payload);
      return payload;
    })
    .catch((error: unknown) => {
      entryPayloadCache.delete(alId);
      throw error;
    });
  entryPayloadCache.set(alId, promise);
  return promise;
}

function prefetchEntryPayload(alId: number) {
  if (entryPrefetchAttempts.has(alId) || resolvedEntryPayloads.has(alId)) {
    return;
  }

  entryPrefetchAttempts.add(alId);
  loadCachedEntryPayload(alId).catch((error: unknown) => {
    entryPrefetchAttempts.delete(alId);
    console.debug("Entry prefetch failed.", { alId, error });
  });
}

function getEntryDataUrl(alId: number) {
  return `${DATA_ROOT}/entries/${alId}.json`;
}

function parseRoute(pathname: string): RouteContext {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/") {
    return { kind: "index" };
  }
  if (normalized === "/about") {
    return { kind: "about" };
  }
  if (normalized === "/sheet") {
    return { kind: "sheet" };
  }

  const match = normalized.match(/^\/(\d+)$/);
  if (match) {
    return { kind: "entry", alId: Number(match[1]) };
  }

  return { kind: "not-found", pathname: normalized };
}

async function renderCatalog(navId: number) {
  if (!resolvedCatalog) {
    setMainView("page page--catalog", renderCatalogSkeleton());
  }

  const catalog = resolvedCatalog ?? (await getCatalog());
  if (navId !== activeNavId) {
    return;
  }

  const state = readCatalogStateFromUrl();
  const seasonOptions = buildSeasonOptions(catalog.items);
  const yearOptions = buildYearOptions(catalog.items);

  setMainView(
    "page page--catalog",
    `
      <section class="catalog-page">
        <div class="catalog-toolbar">
          <div class="catalog-toolbar__group catalog-toolbar__group--search">
            <label class="control-shell control-shell--search" for="catalog-search">
              ${renderSearchIcon()}
              <input id="catalog-search" class="control-input" type="search" placeholder="Filter anime..." value="${escapeHtml(state.search)}" autocomplete="off" />
            </label>
            <button id="mobile-filter-trigger" class="mobile-filter-button" type="button" aria-expanded="false">
              ${renderMixerIcon()}
              <span>Filters</span>
              <span id="mobile-filter-badge" class="mobile-filter-badge" hidden></span>
            </button>
          </div>
          <div class="catalog-toolbar__filters" id="catalog-toolbar-filters">
            <div class="catalog-toolbar__filters-inner">
              <div class="catalog-toolbar__group catalog-toolbar__group--grow">
                <label class="control-select control-select--dashed">
                  <span>Format</span>
                  <select id="catalog-format">
                    <option value="">All formats</option>
                    ${renderFormatOptions(state.format)}
                  </select>
                </label>
                <label class="control-select">
                  <span>Season</span>
                  <select id="catalog-season">
                    <option value="">All seasons</option>
                    ${seasonOptions
                      .map(
                        (option) =>
                          `<option value="${escapeHtml(option.value)}"${option.value === state.season ? " selected" : ""}>${escapeHtml(option.label)}</option>`,
                      )
                      .join("")}
                  </select>
                </label>
                <label class="control-select">
                  <span>Year</span>
                  <select id="catalog-year">
                    <option value="">All years</option>
                    ${yearOptions
                      .map(
                        (option) =>
                          `<option value="${escapeHtml(option.value)}"${option.value === state.year ? " selected" : ""}>${escapeHtml(option.label)}</option>`,
                      )
                      .join("")}
                  </select>
                </label>
                <label class="control-select">
                  <span>Audio</span>
                  <select id="catalog-audio">
                    <option value="">All audio</option>
                    <option value="dual"${state.dualAudio ? " selected" : ""}>Dual Audio</option>
                  </select>
                </label>
              </div>
              <div class="catalog-toolbar__group">
                <label class="control-select">
                  <span>View</span>
                  <select id="catalog-sort">
                    <option value="updated"${state.sort === "updated" ? " selected" : ""}>Latest updates</option>
                    <option value="title"${state.sort === "title" ? " selected" : ""}>Alphabetical</option>
                    <option value="format"${state.sort === "format" ? " selected" : ""}>Format</option>
                    <option value="year"${state.sort === "year" ? " selected" : ""}>Newest year</option>
                    <option value="episodes"${state.sort === "episodes" ? " selected" : ""}>Most episodes</option>
                    <option value="score"${state.sort === "score" ? " selected" : ""}>Highest score</option>
                  </select>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div class="catalog-active-filters" id="catalog-active-filters" hidden></div>

        <section class="catalog-table-shell">
          <div class="catalog-table-shell__scroll">
            <table class="catalog-table" aria-label="SeaDex mirror catalog">
              <thead>
                <tr>
                  ${renderSortableHeader("title", "Title", state)}
                  ${renderSortableHeader("format", "Format", state)}
                  ${renderSortableHeader("year", "Year", state)}
                  ${renderSortableHeader("episodes", "Episodes", state)}
                  <th>Best</th>
                  <th>Alt</th>
                  ${renderSortableHeader("updated", "Updated", state)}
                  <th></th>
                </tr>
              </thead>
              <tbody id="catalog-body"></tbody>
            </table>
          </div>
          <div id="catalog-mobile" class="catalog-mobile"></div>
        </section>

        <div class="catalog-footer">
          <div class="catalog-footer__summary" id="catalog-summary">Loading rows...</div>
          <div class="catalog-footer__controls">
            <label class="rows-control">
              <span>Rows per page</span>
              <select id="catalog-limit">
                <option value="15"${state.limit === 15 ? " selected" : ""}>15</option>
                <option value="30"${state.limit === 30 ? " selected" : ""}>30</option>
                <option value="60"${state.limit === 60 ? " selected" : ""}>60</option>
                <option value="90"${state.limit === 90 ? " selected" : ""}>90</option>
              </select>
            </label>
            <div class="page-indicator" id="catalog-indicator">Page 1 of 1</div>
            <div class="pager">
              <button id="catalog-first" class="ghost-icon-button ghost-icon-button--desktop" type="button" aria-label="Go to first page">${renderDoubleChevronLeftIcon()}</button>
              <button id="catalog-prev" class="ghost-icon-button" type="button" aria-label="Go to previous page">${renderChevronLeftIcon()}</button>
              <button id="catalog-next" class="ghost-icon-button" type="button" aria-label="Go to next page">${renderChevronRightIcon()}</button>
              <button id="catalog-last" class="ghost-icon-button ghost-icon-button--desktop" type="button" aria-label="Go to last page">${renderDoubleChevronRightIcon()}</button>
            </div>
          </div>
        </div>
      </section>
    `,
  );

  initializeCustomDropdowns();
  const compactLayoutMedia = window.matchMedia(COMPACT_LAYOUT_MEDIA_QUERY);
  const unbindFilterDrawer = wireFilterDrawer(compactLayoutMedia);

  const searchInput = query<HTMLInputElement>("#catalog-search");
  const formatSelect = query<HTMLSelectElement>("#catalog-format");
  const seasonSelect = query<HTMLSelectElement>("#catalog-season");
  const yearSelect = query<HTMLSelectElement>("#catalog-year");
  const audioSelect = query<HTMLSelectElement>("#catalog-audio");
  const sortSelect = query<HTMLSelectElement>("#catalog-sort");
  const limitSelect = query<HTMLSelectElement>("#catalog-limit");
  const body = query<HTMLTableSectionElement>("#catalog-body");
  const mobileList = query<HTMLDivElement>("#catalog-mobile");
  const summary = query<HTMLDivElement>("#catalog-summary");
  const indicator = query<HTMLDivElement>("#catalog-indicator");
  const firstButton = query<HTMLButtonElement>("#catalog-first");
  const prevButton = query<HTMLButtonElement>("#catalog-prev");
  const nextButton = query<HTMLButtonElement>("#catalog-next");
  const lastButton = query<HTMLButtonElement>("#catalog-last");

  let currentPayload: CatalogPayload | null = null;

  const renderPage = () => {
    if (navId !== activeNavId) {
      return;
    }

    state.search = searchInput.value.trim();
    state.format = formatSelect.value;
    state.season = seasonSelect.value;
    state.year = yearSelect.value;
    state.dualAudio = audioSelect.value === "dual";
    state.limit = Number.parseInt(limitSelect.value, 10) || DEFAULT_PAGE_SIZE;

    const drawerFilterCount =
      (state.format ? 1 : 0) + (state.season ? 1 : 0) + (state.year ? 1 : 0) + (state.dualAudio ? 1 : 0);
    const badge = document.getElementById("mobile-filter-badge");
    if (badge) {
      if (drawerFilterCount > 0) {
        badge.textContent = String(drawerFilterCount);
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    }

    const filteredItems = filterSeasonAndYear(catalog.items, state.season, state.year);
    currentPayload = filterCatalogItems(filteredItems, {
      search: state.search,
      format: state.format,
      dualAudio: state.dualAudio,
      sort: state.sort,
      order: state.order,
      limit: state.limit,
      offset: state.offset,
    });

    state.offset = currentPayload.filters.offset;
    syncCatalogStateToUrl(state);
    updateSortHeaders(state);
    updateActiveFilterChips(state);

    const total = currentPayload.pagination.total;
    const totalPages = Math.max(1, Math.ceil(total / state.limit));
    const currentPage = total === 0 ? 0 : Math.floor(state.offset / state.limit) + 1;
    const useMobileLayout = compactLayoutMedia.matches;

    if (currentPayload.items.length === 0) {
      const hasActiveFilters = Boolean(state.search || state.format || state.season || state.year || state.dualAudio);
      const emptyStateHtml = renderCatalogEmptyState(hasActiveFilters);
      if (useMobileLayout) {
        body.innerHTML = "";
        mobileList.innerHTML = `<div class="catalog-empty catalog-empty--mobile">${emptyStateHtml}</div>`;
      } else {
        body.innerHTML = `
          <tr>
            <td class="catalog-empty" colspan="8">${emptyStateHtml}</td>
          </tr>
        `;
        mobileList.innerHTML = "";
      }
      wireCatalogEmptyClear();
      summary.textContent = "0 entries";
      indicator.textContent = "Page 0 of 0";
      firstButton.disabled = true;
      prevButton.disabled = true;
      nextButton.disabled = true;
      lastButton.disabled = true;
      return;
    }

    if (useMobileLayout) {
      body.innerHTML = "";
      mobileList.innerHTML = currentPayload.items.map(renderCatalogMobileCard).join("");
    } else {
      body.innerHTML = currentPayload.items.map(renderCatalogRow).join("");
      mobileList.innerHTML = "";
    }
    const rangeStart = state.offset + 1;
    const rangeEnd = state.offset + currentPayload.items.length;
    summary.textContent = `${rangeStart.toLocaleString()}–${rangeEnd.toLocaleString()} of ${total.toLocaleString()}`;
    indicator.textContent = `Page ${currentPage} of ${totalPages}`;

    firstButton.disabled = currentPage <= 1;
    prevButton.disabled = currentPage <= 1;
    nextButton.disabled = currentPage >= totalPages;
    lastButton.disabled = currentPage >= totalPages;

    wireCatalogActions(body, mobileList);
  };

  const scheduleRender = createRenderScheduler(renderPage);

  function wireCatalogEmptyClear() {
    const clearButton = document.querySelector<HTMLButtonElement>("[data-empty-clear]");
    clearButton?.addEventListener("click", () => {
      searchInput.value = "";
      formatSelect.value = "";
      seasonSelect.value = "";
      yearSelect.value = "";
      audioSelect.value = "";
      searchInput.dispatchEvent(new Event("input"));
      formatSelect.dispatchEvent(new Event("change"));
      seasonSelect.dispatchEvent(new Event("change"));
      yearSelect.dispatchEvent(new Event("change"));
      audioSelect.dispatchEvent(new Event("change"));
      applySort("updated", "desc");
    });
  }

  const resetAndRender = () => {
    state.offset = 0;
    scheduleRender();
  };

  const debouncedRender = debounce(resetAndRender, 120);

  let syncingSortSelect = false;

  const applySort = (field: CatalogSort, order: CatalogSortOrder) => {
    state.sort = field;
    state.order = order;
    if (sortSelect.value !== field) {
      sortSelect.value = field;
      syncingSortSelect = true;
      sortSelect.dispatchEvent(new Event("change"));
      syncingSortSelect = false;
    }
    resetAndRender();
  };

  searchInput.addEventListener("input", debouncedRender);
  formatSelect.addEventListener("change", resetAndRender);
  seasonSelect.addEventListener("change", resetAndRender);
  yearSelect.addEventListener("change", resetAndRender);
  audioSelect.addEventListener("change", resetAndRender);
  sortSelect.addEventListener("change", () => {
    if (syncingSortSelect) {
      return;
    }
    const nextSort = normalizeCatalogSort(sortSelect.value);
    state.sort = nextSort;
    state.order = defaultSortOrder(nextSort);
    resetAndRender();
  });
  limitSelect.addEventListener("change", resetAndRender);
  const unbindMedia = bindMediaQueryChange(compactLayoutMedia, scheduleRender);

  routeCleanup = () => {
    debouncedRender.cancel();
    scheduleRender.cancel();
    unbindMedia();
    unbindFilterDrawer();
    closeAllCustomDropdowns();
    closeCatalogRowMenus();
  };

  wireSortableHeaders(applySort, () => state);
  wireActiveFilterChips({
    searchInput,
    formatSelect,
    seasonSelect,
    yearSelect,
    audioSelect,
    resetSort: () => applySort("updated", "desc"),
  });

  firstButton.addEventListener("click", () => {
    state.offset = 0;
    scheduleRender();
  });

  prevButton.addEventListener("click", () => {
    state.offset = Math.max(0, state.offset - state.limit);
    scheduleRender();
  });

  nextButton.addEventListener("click", () => {
    if (!currentPayload?.pagination.nextOffset && currentPayload?.pagination.nextOffset !== 0) {
      return;
    }
    state.offset = currentPayload.pagination.nextOffset ?? state.offset;
    scheduleRender();
  });

  lastButton.addEventListener("click", () => {
    if (!currentPayload) {
      return;
    }
    const totalPages = Math.max(1, Math.ceil(currentPayload.pagination.total / state.limit));
    state.offset = (totalPages - 1) * state.limit;
    scheduleRender();
  });

  renderPage();
}

async function renderSheet(navId: number) {
  document.body.classList.add("is-sheet-page");
  routeCleanup = cleanupSheetRoute;

  if (!resolvedSheetRenderer || !resolvedSheetWorkbook) {
    setMainView("page page--sheet", renderSheetSkeleton());
  }

  const [sheetRenderer, workbook] = await Promise.all([
    resolvedSheetRenderer ?? loadSheetRenderer(),
    resolvedSheetWorkbook ?? loadSheetWorkbookPayload(),
  ]);
  if (navId !== activeNavId) {
    return;
  }

  mountSheetStyleElement(sheetRenderer.renderSheetWorkbookStyleRules(workbook.styles));

  const state = readSheetWorkbookStateFromUrl(workbook, sheetRenderer.resolveSheetWorkbookSheet);
  let activeSheet = sheetRenderer.resolveSheetWorkbookSheet(workbook, state.tab);
  const creditLabel = workbook.credit?.label ?? "Original sheet by SeaSmoke#0002";
  const creditUrl = safeExternalUrl(workbook.credit?.url ?? null);
  const legendItems = sheetRenderer.extractSheetWorkbookLegend(workbook);

  setMainView(
    "page page--sheet",
    `
      <section class="sheet-workbook">
        <div class="sheet-bar">
          <div class="sheet-bar__top">
            <div class="sheet-bar__tabs" role="tablist" aria-label="Workbook tabs">
              ${workbook.sheets
                .map((sheet) => {
                  const safeTabColor = sheetRenderer.sanitizeSheetColor(sheet.tabColor);
                  return `
                    <button
                      class="sheet-bar__tab${sheet.slug === activeSheet.slug ? " is-active" : ""}"
                      type="button"
                      role="tab"
                      aria-selected="${sheet.slug === activeSheet.slug ? "true" : "false"}"
                      data-sheet-tab="${escapeHtml(sheet.slug)}"
                      ${safeTabColor ? `style="--sheet-tab-accent:${safeTabColor}"` : ""}
                    >
                      ${escapeHtml(sheet.name)}
                    </button>
                  `;
                })
                .join("")}
            </div>

            <div class="sheet-bar__actions">
              ${
                legendItems.length > 0
                  ? `
                    <button
                      type="button"
                      id="sheet-legend-trigger"
                      class="sheet-bar__btn"
                      aria-expanded="false"
                      aria-controls="sheet-legend-popover"
                    >
                      Legend
                    </button>
                  `
                  : ""
              }
              <a
                class="sheet-bar__btn sheet-bar__btn--upstream"
                href="${escapeHtml(UPSTREAM_SHEET_URL)}"
                target="_blank"
                rel="noreferrer"
                title="Open upstream sheet"
                aria-label="Open upstream sheet"
              >
                ${renderExternalIcon()}
                <span>Upstream</span>
              </a>
            </div>
          </div>

          <div class="sheet-bar__tools">
            <label class="sheet-bar__search" for="sheet-workbook-query">
              ${renderSearchIcon()}
              <input
                id="sheet-workbook-query"
                type="search"
                value="${escapeHtml(state.query)}"
                placeholder="Find in tab..."
                autocomplete="off"
              />
              <span id="sheet-workbook-count" class="sheet-bar__count" aria-live="polite"></span>
            </label>
          </div>

          ${sheetRenderer.renderSheetLegendPopover(legendItems, creditLabel, creditUrl, UPSTREAM_SHEET_URL)}
        </div>

        <section id="sheet-workbook-grid" class="sheet-workbook__grid" aria-live="polite"></section>

        <div class="sheet-statusbar">
          <span id="sheet-statusbar-info" class="sheet-statusbar__info"></span>
          <div class="sheet-statusbar__right">
            <span>
              ${
                creditUrl
                  ? `<a href="${escapeHtml(creditUrl)}" target="_blank" rel="noreferrer">${escapeHtml(creditLabel)}</a>`
                  : escapeHtml(creditLabel)
              }
            </span>
            <span class="sheet-statusbar__sep">&bull;</span>
            <a href="${escapeHtml(UPSTREAM_SHEET_URL)}" target="_blank" rel="noreferrer">Open upstream &nearr;</a>
          </div>
        </div>
      </section>
    `,
  );

  const grid = query<HTMLElement>("#sheet-workbook-grid");
  const queryInput = query<HTMLInputElement>("#sheet-workbook-query");
  const countEl = document.getElementById("sheet-workbook-count");
  const statusInfoEl = document.getElementById("sheet-statusbar-info");
  const legendTrigger = document.getElementById("sheet-legend-trigger") as HTMLButtonElement | null;
  const legendPopover = document.getElementById("sheet-legend-popover");
  const tabButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-sheet-tab]")];

  const closeLegendPopover = () => {
    if (!legendPopover || legendPopover.hidden) {
      return;
    }
    legendPopover.hidden = true;
    legendTrigger?.setAttribute("aria-expanded", "false");
  };

  const onDocumentClick = (event: MouseEvent) => {
    if (!legendPopover || legendPopover.hidden) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target && (legendPopover.contains(target) || legendTrigger?.contains(target))) {
      return;
    }
    closeLegendPopover();
  };

  const onDocumentKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      closeLegendPopover();
    }
  };

  if (legendTrigger && legendPopover) {
    legendTrigger.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = legendPopover.hidden;
      legendPopover.hidden = !willOpen;
      legendTrigger.setAttribute("aria-expanded", String(willOpen));
    });
    legendPopover.querySelector("[data-sheet-legend-close]")?.addEventListener("click", closeLegendPopover);
    document.addEventListener("click", onDocumentClick);
    document.addEventListener("keydown", onDocumentKeydown);
  }

  const renderWorkbook = () => {
    if (navId !== activeNavId) {
      return;
    }

    activeSheet = sheetRenderer.resolveSheetWorkbookSheet(workbook, state.tab);
    const rendered = sheetRenderer.renderSheetWorkbookGrid(workbook, activeSheet, state.query);

    grid.innerHTML = rendered.html;

    if (legendTrigger) {
      legendTrigger.hidden = activeSheet.slug === "notes";
      if (activeSheet.slug === "notes") {
        closeLegendPopover();
      }
    }

    const compactCount = state.query
      ? `${rendered.matchCount.toLocaleString()}/${rendered.totalCount.toLocaleString()}`
      : `${rendered.totalCount.toLocaleString()}`;
    if (countEl) {
      countEl.textContent = compactCount;
    }
    if (statusInfoEl) {
      statusInfoEl.textContent = state.query
        ? `${activeSheet.name} · ${rendered.matchCount.toLocaleString()} of ${rendered.totalCount.toLocaleString()} rows`
        : `${activeSheet.name} · ${rendered.totalCount.toLocaleString()} rows`;
    }

    for (const button of tabButtons) {
      const isActive = button.dataset.sheetTab === activeSheet.slug;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-selected", isActive ? "true" : "false");
    }

    syncSheetWorkbookStateToUrl(state);
  };

  for (const button of tabButtons) {
    button.addEventListener("click", () => {
      const nextTab = button.dataset.sheetTab;
      if (!nextTab || nextTab === state.tab) {
        return;
      }
      state.tab = nextTab;
      renderWorkbook();
    });
  }

  const debouncedWorkbookRender = debounce(() => {
    state.query = queryInput.value.trim();
    renderWorkbook();
  }, SHEET_SEARCH_DEBOUNCE_MS);

  queryInput.addEventListener("input", debouncedWorkbookRender);

  routeCleanup = () => {
    debouncedWorkbookRender.cancel();
    document.removeEventListener("click", onDocumentClick);
    document.removeEventListener("keydown", onDocumentKeydown);
    cleanupSheetRoute();
  };

  renderWorkbook();
}

function mountSheetStyleElement(cssText: string) {
  let styleEl = document.getElementById(SHEET_STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = SHEET_STYLE_ELEMENT_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = cssText;
}

function cleanupSheetRoute() {
  document.body.classList.remove("is-sheet-page");
  document.getElementById(SHEET_STYLE_ELEMENT_ID)?.remove();
}

function renderAbout() {
  const status = latestStatus;
  const rebuiltLabel = status?.sync.lastRebuildFinishedAt ? formatDate(status.sync.lastRebuildFinishedAt) : "—";

  setMainView(
    "page page--about",
    `
      <section class="about-page">
        <article class="about-essay">
          <div class="about-hero">
            <p class="sheet-kicker">About</p>
            <h1>SeaDex Mirror</h1>
            <p class="about-lead">
              This is a backup mirror of seadex.moe in case the original site is down, slow, or temporarily unavailable. The goal is to keep the public data readable and easy to access, not to replace the upstream project.
            </p>
          </div>

          <div class="about-stats">
            <div class="about-stat">
              <span class="about-stat__label">
                <span class="stat-label-full">Mirrored entries</span>
                <span class="stat-label-short">Entries</span>
              </span>
              <strong data-about-entries>${status ? status.counts.entries.toLocaleString() : "—"}</strong>
            </div>
            <div class="about-stat">
              <span class="about-stat__label">
                <span class="stat-label-full">Torrent rows</span>
                <span class="stat-label-short">Torrents</span>
              </span>
              <strong data-about-torrents>${status ? status.counts.torrents.toLocaleString() : "—"}</strong>
            </div>
            <div class="about-stat">
              <span class="about-stat__label">
                <span class="stat-label-full">Last rebuild</span>
                <span class="stat-label-short">Updated</span>
              </span>
              <strong data-about-updated>${escapeHtml(rebuiltLabel)}</strong>
            </div>
          </div>

          <hr class="section-divider" />

          <div class="about-list">
            <div class="about-block">
              <h2>The Story Behind This Mirror</h2>
              <p>Recently I faced issues with the SeaDex website because the AniList API was down. So I made this mirror website. This mirror is here as a backup in case the original site is unavailable. It is meant to give you another way to read the same public SeaDex information when you need it.</p>
            </div>
            <div class="about-block">
              <h2>Who to credit</h2>
              <p>SeaDex (seadex.moe) is the original source. The recommendations, notes, and torrent information come from them. This mirror only republishes public-facing data with proper credits. Again, kudos to them.</p>
            </div>
            <div class="about-block">
              <h2>Maintainer</h2>
              <div id="github-maintainer-shell">
                ${renderMaintainerProfileCard({
                  avatarUrl: DEVELOPER_GITHUB_AVATAR_URL,
                  username: DEVELOPER_GITHUB_USERNAME,
                  bio: "Keeps this mirror online and updated.",
                  profileUrl: DEVELOPER_GITHUB_URL,
                })}
              </div>
            </div>
            <div class="about-block">
              <h2>Upstream pages</h2>
              <p>If you want the original site or its own About page, use the links below.</p>
              <div class="upstream-links-row">
                <a href="${escapeHtml(UPSTREAM_SITE_URL)}" target="_blank" rel="noreferrer" class="upstream-text-link">
                  <span>seadex.moe</span>
                  <span class="upstream-text-link__arrow">&nearr;</span>
                </a>
                <span class="upstream-links-sep">&bull;</span>
                <a href="${escapeHtml(UPSTREAM_ABOUT_URL)}" target="_blank" rel="noreferrer" class="upstream-text-link">
                  <span>SeaDex About</span>
                  <span class="upstream-text-link__arrow">&nearr;</span>
                </a>
              </div>
            </div>
          </div>
        </article>
      </section>
    `,
  );
}

function renderMaintainerProfileCard(input: {
  avatarUrl: string;
  username: string;
  bio: string;
  profileUrl: string;
}) {
  const avatarUrl = safeExternalUrl(input.avatarUrl) ?? DEVELOPER_GITHUB_AVATAR_URL;
  const profileUrl = safeExternalUrl(input.profileUrl) ?? DEVELOPER_GITHUB_URL;

  return `
    <div class="github-profile-card">
      <div class="github-profile-card__main">
        <img class="github-profile-card__avatar" src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(input.username)} avatar" />
        <div class="github-profile-card__info">
          <strong>@${escapeHtml(input.username)}</strong>
          <p>${escapeHtml(input.bio)}</p>
        </div>
      </div>
      <a class="github-profile-card__footer" href="${escapeHtml(profileUrl)}" target="_blank" rel="noreferrer">
        <span class="github-profile-card__footer-icon">${renderGithubIcon()}</span>
        <span class="github-profile-card__footer-text">github.com/${escapeHtml(input.username)}</span>
      </a>
    </div>
  `;
}

async function renderEntry(alId: number, navId: number) {
  const entryUrl = getEntryDataUrl(alId);
  const cachedPayload = resolvedEntryPayloads.get(alId);
  if (!cachedPayload) {
    setMainView("page page--entry", renderEntryLoading());
  }

  try {
    const payload = cachedPayload ?? (await loadCachedEntryPayload(alId));
    if (navId !== activeNavId) {
      return;
    }

    setDocumentMeta(`${payload.entry.titles.display} | SeaDex Mirror`);
    setMainView("page page--entry", renderEntryContent(payload));
  } catch (error) {
    if (navId !== activeNavId) {
      return;
    }

    if (await isMissingEntryInSnapshot(error, entryUrl, alId)) {
      if (navId !== activeNavId) {
        return;
      }
      setDocumentMeta("Entry Not Found | SeaDex Mirror");
      setMainView("page page--error", renderEntryNotFound(alId));
      return;
    }

    console.error("Failed to load entry:", error);
    const displayMessage = isMirrorDataMissingError(error)
      ? "The detail for this anime entry could not be loaded because it is currently undergoing maintenance. Please check back shortly."
      : "A temporary network issue occurred. Please refresh or try again later.";

    setDocumentMeta("Error | SeaDex Mirror");
    setMainView("page page--error", renderEntryError(displayMessage));
    document.querySelector<HTMLButtonElement>("[data-entry-retry]")?.addEventListener("click", () => {
      entryPayloadCache.delete(alId);
      resolvedEntryPayloads.delete(alId);
      void renderCurrentRoute();
    });
  }
}

function renderFatal(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const displayMessage = isMirrorDataMissingError(error)
    ? "The mirror database is currently undergoing maintenance. Please check back shortly."
    : message;

  return `
    <div class="fatal__panel">
      <h1>Something slipped.</h1>
      <p>${escapeHtml(displayMessage)}</p>
      <div class="fatal__actions">
        <button class="comparison-link comparison-link--secondary fatal__retry" type="button" data-fatal-retry>Try again</button>
        <a class="comparison-link comparison-link--secondary" href="/">Return home</a>
      </div>
    </div>
  `;
}

function wireThemeToggle() {
  const toggle = document.querySelector<HTMLButtonElement>("#theme-toggle");
  toggle?.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    saveTheme(next);
  });
}

function wireSearchDialog(): () => void {
  const dialog = document.querySelector<HTMLDivElement>("#search-dialog");
  const trigger = document.querySelector<HTMLButtonElement>("#global-search-trigger");
  const input = document.querySelector<HTMLInputElement>("#dialog-search-input");
  const results = document.querySelector<HTMLDivElement>("#dialog-search-results");
  const meta = document.querySelector<HTMLDivElement>("#dialog-search-meta");

  if (!dialog || !trigger || !input || !results || !meta) {
    return () => {};
  }

  let isOpen = false;

  const closeDialog = (restoreFocus = false) => {
    if (!isOpen) {
      return;
    }
    const focusInsideDialog = dialog.contains(document.activeElement);
    dialog.hidden = true;
    dialog.setAttribute("aria-hidden", "true");
    trigger.setAttribute("aria-expanded", "false");
    document.body.classList.remove("is-modal-open");
    isOpen = false;
    if (restoreFocus && focusInsideDialog) {
      trigger.focus();
    }
  };

  const updateResults = async () => {
    const term = input.value.trim();
    if (!term) {
      meta.textContent = "Start typing to search the mirrored catalog.";
      results.innerHTML = "";
      return;
    }

    let catalog = resolvedCatalog;
    if (!catalog) {
      meta.textContent = "Loading mirrored catalog...";
      try {
        catalog = await getCatalog();
      } catch (error) {
        console.warn("Failed loading catalog for search dialog.", error);
        if (isOpen && input.value.trim() === term) {
          meta.textContent = "Could not load the mirrored catalog right now.";
          results.innerHTML = `<div class="search-empty">Unable to load catalog data. Try again in a moment.</div>`;
        }
        return;
      }
    }

    if (!isOpen || input.value.trim() !== term) {
      return;
    }

    const payload = filterCatalogItems(catalog.items, {
      search: term,
      limit: SEARCH_RESULTS_LIMIT,
      offset: 0,
      sort: "updated",
    });

    meta.textContent = `${payload.pagination.total} match${payload.pagination.total === 1 ? "" : "es"} in the snapshot`;

    results.innerHTML = payload.items.length
      ? payload.items
          .map((item) => {
            const posterUrl = safeExternalUrl(item.coverImage.extraLarge);
            return `
              <a class="search-result" href="/${item.alId}">
                <div class="search-result__poster">
                  ${
                    posterUrl
                      ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(item.titles.display)} cover" loading="lazy" decoding="async" data-cover-fallback="poster-fallback poster-fallback--tiny" data-cover-fallback-text="No art" />`
                      : `<div class="poster-fallback poster-fallback--tiny">No art</div>`
                  }
                </div>
                <div class="search-result__body">
                  <div class="search-result__title">${escapeHtml(item.titles.display)}</div>
                  <div class="search-result__meta">${escapeHtml(formatCatalogFormat(item.format))} · ${resolveCatalogYear(item) ?? "Unknown"} · ${item.episodes ?? "?"} ep</div>
                </div>
              </a>
            `;
          })
          .join("")
      : `
          <div class="search-empty">
            No results matched "${escapeHtml(term)}".
          </div>
        `;

    if (currentRouteKind !== "index" && term && payload.pagination.total > 0) {
      results.insertAdjacentHTML(
        "beforeend",
        `
          <a class="search-result search-result--browse" href="/?q=${encodeURIComponent(term)}">
            <div class="search-result__body">
              <div class="search-result__title">Browse all results on the catalog page</div>
              <div class="search-result__meta">Open the full table with this search pre-filled</div>
            </div>
          </a>
        `,
      );
    }
  };

  const openDialog = async () => {
    closeAllCustomDropdowns();
    dialog.hidden = false;
    dialog.setAttribute("aria-hidden", "false");
    trigger.setAttribute("aria-expanded", "true");
    document.body.classList.add("is-modal-open");
    isOpen = true;

    if (currentRouteKind === "index") {
      input.value = document.querySelector<HTMLInputElement>("#catalog-search")?.value ?? "";
    }

    await updateResults();
    window.setTimeout(() => input.focus(), 0);
  };

  trigger.addEventListener("click", () => {
    if (isOpen) {
      closeDialog(true);
      return;
    }
    void openDialog();
  });

  dialog.querySelectorAll<HTMLElement>("[data-search-close]").forEach((element) => {
    element.addEventListener("click", () => closeDialog(true));
  });

  input.addEventListener("input", debounce(() => void updateResults(), 80));

  window.addEventListener("keydown", (event: KeyboardEvent) => {
    const isModifierSearch = (event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey);
    const isSlashSearch = event.key === "/" && !isTypingTarget(event.target);

    if (isModifierSearch) {
      event.preventDefault();
      if (isOpen) {
        closeDialog(true);
      } else {
        void openDialog();
      }
      return;
    }

    if (isSlashSearch && !isOpen) {
      event.preventDefault();
      void openDialog();
      return;
    }

    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      closeDialog(true);
    }
  });

  return () => closeDialog(false);
}

function wireCatalogActions(body: HTMLElement, mobileList: HTMLElement) {
  attachCatalogActionRoot(body);
  if (mobileList !== body) {
    attachCatalogActionRoot(mobileList);
  }
}

function attachCatalogActionRoot(root: HTMLElement) {
  if (wiredCatalogActionRoots.has(root)) {
    return;
  }

  root.addEventListener("click", handleCatalogRootClick);
  root.addEventListener("auxclick", handleCatalogRootAuxClick);
  root.addEventListener("pointerenter", handleCatalogEntryIntent, true);
  root.addEventListener("focusin", handleCatalogEntryIntent);
  root.addEventListener("pointerdown", handleCatalogEntryPointerDown);
  wiredCatalogActionRoots.add(root);
}

function handleCatalogRootClick(event: MouseEvent) {
  const target = getCatalogEventTarget(event);
  if (!target) {
    return;
  }

  const menuToggle = getCatalogMenuToggle(target);
  if (menuToggle) {
    event.preventDefault();
    toggleCatalogRowMenu(menuToggle);
    return;
  }

  const entry = getCatalogEntryFromTarget(target);
  if (!entry || shouldIgnoreCatalogEntryTarget(target, entry) || event.defaultPrevented || event.button !== 0) {
    return;
  }
  if (window.getSelection()?.toString().trim()) {
    return;
  }

  const href = entry.dataset.entryLink;
  if (!href) {
    return;
  }

  event.preventDefault();
  openCatalogEntry(href, event);
}

function handleCatalogRootAuxClick(event: MouseEvent) {
  if (event.button !== 1) {
    return;
  }

  const target = getCatalogEventTarget(event);
  if (!target) {
    return;
  }

  const entry = getCatalogEntryFromTarget(target);
  if (!entry || shouldIgnoreCatalogEntryTarget(target, entry) || event.defaultPrevented) {
    return;
  }

  const href = entry.dataset.entryLink;
  if (!href) {
    return;
  }

  event.preventDefault();
  openCatalogEntry(href, event);
}

function handleCatalogEntryIntent(event: Event) {
  const target = getCatalogEventTarget(event);
  if (!target) {
    return;
  }

  prefetchCatalogEntryFromTarget(target);
}

function handleCatalogEntryPointerDown(event: PointerEvent) {
  if (event.pointerType !== "touch") {
    return;
  }

  handleCatalogEntryIntent(event);
}

function prefetchCatalogEntryFromTarget(target: Element) {
  const entry = getCatalogEntryFromTarget(target);
  if (!entry) {
    return;
  }

  const alId = Number(entry.dataset.entryId);
  if (Number.isFinite(alId)) {
    prefetchEntryPayload(alId);
  }
}

function getCatalogEventTarget(event: Event) {
  return event.target instanceof Element ? event.target : null;
}

function getCatalogEntryFromTarget(target: Element) {
  return target.closest<HTMLElement>("[data-entry-link]");
}

function getCatalogMenuToggle(target: Element) {
  return target.closest<HTMLButtonElement>("[data-menu-toggle]");
}

function shouldIgnoreCatalogEntryTarget(target: Element, entry: HTMLElement) {
  const interactive = target.closest<HTMLElement>(
    "a, button, input, select, textarea, [data-menu-toggle], .row-menu, .row-menu-shell",
  );
  return Boolean(interactive && entry.contains(interactive));
}

function openCatalogEntry(href: string, event: MouseEvent | KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || ("button" in event && event.button === 1)) {
    window.open(href, "_blank", "noopener");
    return;
  }

  navigateTo(href);
}

function toggleCatalogRowMenu(button: HTMLElement) {
  const menuId = button.dataset.menuId;
  if (!menuId) {
    return;
  }

  const menu = document.getElementById(menuId);
  if (!menu) {
    return;
  }

  const willOpen = menu.hidden;
  closeCatalogRowMenus();
  if (!willOpen) {
    return;
  }

  menu.hidden = false;
  button.setAttribute("aria-expanded", "true");
  positionCatalogRowMenu(button, menu);
}

function positionCatalogRowMenu(button: HTMLElement, menu: HTMLElement) {
  const gap = 6;
  const margin = 8;
  const buttonRect = button.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const menuWidth = menuRect.width || 176;
  const menuHeight = menuRect.height || 110;

  let left = buttonRect.right - menuWidth;
  if (left < margin) {
    left = margin;
  }
  if (left + menuWidth > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - margin - menuWidth);
  }

  const spaceBelow = window.innerHeight - buttonRect.bottom - gap - margin;
  const spaceAbove = buttonRect.top - gap - margin;
  const openUpward = spaceBelow < menuHeight && spaceAbove > spaceBelow;
  const top = openUpward
    ? Math.max(margin, buttonRect.top - gap - menuHeight)
    : Math.min(window.innerHeight - margin - menuHeight, buttonRect.bottom + gap);

  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

function closeCatalogRowMenus() {
  document.querySelectorAll<HTMLElement>(".row-menu:not([hidden])").forEach((menu) => {
    menu.hidden = true;
    menu.style.left = "";
    menu.style.top = "";
  });
  document.querySelectorAll<HTMLElement>('[data-menu-toggle][aria-expanded="true"]').forEach((button) => {
    button.setAttribute("aria-expanded", "false");
  });
}

function readCatalogStateFromUrl(): CatalogState {
  const params = new URLSearchParams(window.location.search);
  const limit = clampLimit(params.get("limit"));
  const page = clampPage(params.get("page"));
  const sort = normalizeCatalogSort(params.get("sort"));
  const order = normalizeCatalogSortOrder(params.get("order"), sort);

  const dualParam = params.get("dual")?.trim().toLowerCase() ?? "";
  return {
    search: params.get("q")?.trim() ?? "",
    format: params.get("format")?.trim().toUpperCase() ?? "",
    season: params.get("season")?.trim().toUpperCase() ?? "",
    year: params.get("year")?.trim() ?? "",
    dualAudio: dualParam === "1" || dualParam === "true",
    sort,
    order,
    limit,
    offset: (page - 1) * limit,
  };
}

function syncCatalogStateToUrl(state: CatalogState) {
  const params = new URLSearchParams();
  if (state.search) {
    params.set("q", state.search);
  }
  if (state.format) {
    params.set("format", state.format);
  }
  if (state.season) {
    params.set("season", state.season);
  }
  if (state.year) {
    params.set("year", state.year);
  }
  if (state.dualAudio) {
    params.set("dual", "1");
  }
  if (state.sort !== "updated") {
    params.set("sort", state.sort);
  }
  if (state.order !== defaultSortOrder(state.sort)) {
    params.set("order", state.order);
  }
  if (state.limit !== DEFAULT_PAGE_SIZE) {
    params.set("limit", String(state.limit));
  }
  if (state.offset > 0) {
    params.set("page", String(Math.floor(state.offset / state.limit) + 1));
  }

  const queryText = params.toString();
  const nextUrl = queryText ? `/?${queryText}` : "/";
  window.history.replaceState(null, "", nextUrl);
}

function readSheetWorkbookStateFromUrl(
  workbook: SheetWorkbookPayload,
  resolveSheet: (workbook: SheetWorkbookPayload, slug: string | null | undefined) => SheetWorkbookSheet,
): SheetWorkbookState {
  const params = new URLSearchParams(window.location.search);
  const activeSheet = resolveSheet(workbook, params.get("tab"));
  return {
    tab: activeSheet.slug,
    query: params.get("find")?.trim() ?? "",
  };
}

function syncSheetWorkbookStateToUrl(state: SheetWorkbookState) {
  const params = new URLSearchParams();
  if (state.tab) {
    params.set("tab", state.tab);
  }
  if (state.query) {
    params.set("find", state.query);
  }

  const queryText = params.toString();
  const nextUrl = queryText ? `/sheet?${queryText}` : "/sheet";
  window.history.replaceState(null, "", nextUrl);
}

function filterSeasonAndYear(items: CatalogIndexItem[], seasonFilter: string, yearFilter: string) {
  let result = items;
  if (seasonFilter) {
    result = result.filter((item) => (item.season ?? "").toUpperCase() === seasonFilter.toUpperCase());
  }
  if (yearFilter) {
    result = result.filter((item) => {
      const year = resolveCatalogYear(item);
      return year !== null && String(year) === yearFilter;
    });
  }
  return result;
}

function orderWord(order: CatalogSortOrder) {
  return order === "asc" ? "ascending" : "descending";
}

function nextHeaderOrder(field: CatalogSort, state: CatalogState): CatalogSortOrder {
  if (state.sort === field) {
    return state.order === "asc" ? "desc" : "asc";
  }
  return defaultSortOrder(field);
}

function renderSortableHeader(field: CatalogSort, label: string, state: CatalogState) {
  const isActive = state.sort === field;
  const ariaSort = isActive ? (state.order === "asc" ? "ascending" : "descending") : "none";
  const arrow = isActive ? (state.order === "asc" ? "↑" : "↓") : "↕";
  const actionOrder = nextHeaderOrder(field, state);
  const ariaLabel = `Sort by ${label.toLowerCase()} ${orderWord(actionOrder)}`;

  return `
    <th class="catalog-th catalog-th--sortable" data-sort-col="${field}" aria-sort="${ariaSort}">
      <button type="button" class="catalog-sort-btn${isActive ? " is-active" : ""}" data-sort-field="${field}" aria-label="${escapeHtml(ariaLabel)}">
        <span class="catalog-sort-btn__label">${escapeHtml(label)}</span>
        <span class="catalog-sort-btn__arrow" aria-hidden="true">${arrow}</span>
      </button>
    </th>
  `;
}

function updateSortHeaders(state: CatalogState) {
  for (const column of SORTABLE_COLUMNS) {
    const th = document.querySelector<HTMLTableCellElement>(`.catalog-th[data-sort-col="${column.field}"]`);
    const button = document.querySelector<HTMLButtonElement>(`.catalog-sort-btn[data-sort-field="${column.field}"]`);
    if (!th || !button) {
      continue;
    }

    const isActive = state.sort === column.field;
    const ariaSort = isActive ? (state.order === "asc" ? "ascending" : "descending") : "none";
    const arrow = isActive ? (state.order === "asc" ? "↑" : "↓") : "↕";
    const actionOrder = nextHeaderOrder(column.field, state);

    th.setAttribute("aria-sort", ariaSort);
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-label", `Sort by ${column.label.toLowerCase()} ${orderWord(actionOrder)}`);

    const arrowEl = button.querySelector<HTMLElement>(".catalog-sort-btn__arrow");
    if (arrowEl) {
      arrowEl.textContent = arrow;
    }
  }
}

function wireSortableHeaders(
  applySort: (field: CatalogSort, order: CatalogSortOrder) => void,
  getState: () => CatalogState,
) {
  document.querySelectorAll<HTMLButtonElement>(".catalog-table thead [data-sort-field]").forEach((button) => {
    button.addEventListener("click", () => {
      const field = normalizeCatalogSort(button.dataset.sortField);
      applySort(field, nextHeaderOrder(field, getState()));
    });
  });
}

type CatalogFilterControls = {
  searchInput: HTMLInputElement;
  formatSelect: HTMLSelectElement;
  seasonSelect: HTMLSelectElement;
  yearSelect: HTMLSelectElement;
  audioSelect: HTMLSelectElement;
  resetSort: () => void;
};

function readSelectLabel(select: HTMLSelectElement, fallback: string) {
  const option = select.selectedOptions[0];
  const text = option?.text?.trim();
  return text || fallback;
}

function renderFilterChip(kind: string, prefix: string, value: string, removeLabel: string) {
  return `
    <span class="catalog-chip" data-chip="${escapeHtml(kind)}">
      <span class="catalog-chip__text"><span class="catalog-chip__prefix">${escapeHtml(prefix)}:</span> ${escapeHtml(value)}</span>
      <button type="button" class="catalog-chip__remove" data-chip-remove="${escapeHtml(kind)}" aria-label="${escapeHtml(removeLabel)}">
        ${renderSmallCloseIcon()}
      </button>
    </span>
  `;
}

function catalogSortChipLabel(state: CatalogState) {
  const label = CATALOG_SORT_LABELS[state.sort] ?? state.sort;
  const arrow = state.order === "asc" ? "↑" : "↓";
  return `${label} ${arrow}`;
}

function catalogActiveSummary(state: CatalogState) {
  const filterCount =
    (state.search ? 1 : 0) +
    (state.format ? 1 : 0) +
    (state.season ? 1 : 0) +
    (state.year ? 1 : 0) +
    (state.dualAudio ? 1 : 0);
  const hasOnlySearchFilter = filterCount === 1 && Boolean(state.search);
  const hasViewState = state.sort !== "updated" || state.order !== "desc";
  const summary: string[] = [];

  if (hasOnlySearchFilter) {
    summary.push("Search active");
  } else if (filterCount > 0) {
    summary.push(`${filterCount} ${filterCount === 1 ? "filter" : "filters"} active`);
  }
  if (hasViewState) {
    summary.push(`View: ${catalogSortChipLabel(state)}`);
  }

  return summary.join(" · ");
}

function updateActiveFilterChips(state: CatalogState) {
  const container = document.getElementById("catalog-active-filters");
  if (!container) {
    return;
  }

  const formatSelect = document.getElementById("catalog-format") as HTMLSelectElement | null;
  const seasonSelect = document.getElementById("catalog-season") as HTMLSelectElement | null;
  const yearSelect = document.getElementById("catalog-year") as HTMLSelectElement | null;

  const chips: string[] = [];

  if (state.search) {
    chips.push(renderFilterChip("search", "Search", state.search, `Remove search filter: ${state.search}`));
  }
  if (state.format) {
    const label = formatSelect ? readSelectLabel(formatSelect, state.format) : state.format;
    chips.push(renderFilterChip("format", "Format", label, `Remove format filter: ${label}`));
  }
  if (state.season) {
    const label = seasonSelect ? readSelectLabel(seasonSelect, state.season) : state.season;
    chips.push(renderFilterChip("season", "Season", label, `Remove season filter: ${label}`));
  }
  if (state.year) {
    const label = yearSelect ? readSelectLabel(yearSelect, state.year) : state.year;
    chips.push(renderFilterChip("year", "Year", label, `Remove year filter: ${label}`));
  }
  if (state.dualAudio) {
    chips.push(renderFilterChip("dual", "Audio", "Dual Audio", "Remove dual audio filter"));
  }
  if (state.sort !== "updated" || state.order !== "desc") {
    const label = catalogSortChipLabel(state);
    chips.push(renderFilterChip("view", "View", label, "Reset view to latest updates descending"));
  }

  if (chips.length === 0) {
    container.hidden = true;
    container.innerHTML = "";
    return;
  }

  container.hidden = false;
  container.innerHTML = `
    <span class="catalog-active-filters__label">Active</span>
    <span class="catalog-active-filters__summary">${escapeHtml(catalogActiveSummary(state))}</span>
    <div class="catalog-active-filters__chips">${chips.join("")}</div>
    <button type="button" class="catalog-active-filters__clear" data-chip-clear-all aria-label="Clear all active filters and view state">
      <span class="catalog-active-filters__clear-desktop">Clear all</span>
      <span class="catalog-active-filters__clear-mobile" aria-hidden="true">Clear</span>
    </button>
  `;
}

function wireActiveFilterChips(controls: CatalogFilterControls) {
  const container = document.getElementById("catalog-active-filters");
  if (!container) {
    return;
  }

  const clearSearch = () => {
    if (controls.searchInput.value) {
      controls.searchInput.value = "";
      controls.searchInput.dispatchEvent(new Event("input"));
    }
  };

  const clearSelect = (select: HTMLSelectElement) => {
    if (select.value) {
      select.value = "";
      select.dispatchEvent(new Event("change"));
    }
  };

  container.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }

    if (target.closest("[data-chip-clear-all]")) {
      clearSearch();
      clearSelect(controls.formatSelect);
      clearSelect(controls.seasonSelect);
      clearSelect(controls.yearSelect);
      clearSelect(controls.audioSelect);
      controls.resetSort();
      return;
    }

    const removeButton = target.closest<HTMLButtonElement>("[data-chip-remove]");
    if (!removeButton) {
      return;
    }

    switch (removeButton.dataset.chipRemove) {
      case "search":
        clearSearch();
        break;
      case "format":
        clearSelect(controls.formatSelect);
        break;
      case "season":
        clearSelect(controls.seasonSelect);
        break;
      case "year":
        clearSelect(controls.yearSelect);
        break;
      case "dual":
        clearSelect(controls.audioSelect);
        break;
      case "view":
        controls.resetSort();
        break;
    }
  });
}

async function loadStatusSafe(): Promise<MirrorStatus | null> {
  try {
    return await fetchJsonOnce<MirrorStatus>(`${DATA_ROOT}/status.json`, 4_000);
  } catch (error) {
    console.warn("Snapshot status metadata could not be loaded; continuing with core mirror data.", error);
    return null;
  }
}

async function getCatalog() {
  if (!cachedCatalogPromise) {
    cachedCatalogPromise = fetchJson<CatalogIndexPayload>(`${DATA_ROOT}/catalog.json`)
      .then((payload) => {
        resolvedCatalog = payload;
        return payload;
      })
      .catch((error: unknown) => {
        cachedCatalogPromise = null;
        throw error;
      });
  }
  return cachedCatalogPromise;
}

async function loadSheetWorkbookPayload(): Promise<SheetWorkbookPayload> {
  if (!cachedSheetWorkbookPromise) {
    cachedSheetWorkbookPromise = fetchJson<SheetWorkbookPayload>(`${DATA_ROOT}/sheet-workbook.json`)
      .then((payload) => {
        resolvedSheetWorkbook = payload;
        return payload;
      })
      .catch((error: unknown) => {
        cachedSheetWorkbookPromise = null;
        throw error;
      });
  }
  return cachedSheetWorkbookPromise;
}

function loadSheetRenderer() {
  cachedSheetRendererPromise ??= import("./sheet-workbook")
    .then((mod) => {
      resolvedSheetRenderer = mod;
      return mod;
    })
    .catch((error: unknown) => {
      cachedSheetRendererPromise = null;
      throw error;
    });
  return cachedSheetRendererPromise;
}

async function fetchJson<T>(url: string): Promise<T> {
  const maxAttempts = FETCH_JSON_RETRY_DELAYS_MS.length + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fetchJsonOnce<T>(url);
    } catch (error) {
      if (attempt >= maxAttempts || !shouldRetryFetchJson(error, url)) {
        throw error;
      }

      console.warn(`Retrying mirror data request (${attempt + 1}/${maxAttempts}).`, {
        url,
        attempt: attempt + 1,
        cause: getErrorMessage(error),
      });

      await delay(FETCH_JSON_RETRY_DELAYS_MS[attempt - 1] ?? 0);
    }
  }

  throw new Error(`Failed loading ${url}.`);
}

async function fetchJsonOnce<T>(url: string, timeoutMs = FETCH_JSON_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  let didTimeout = false;
  const timeout = window.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
  } catch (error) {
    if (didTimeout || isAbortError(error)) {
      throw new TimeoutError(url);
    }

    throw new NetworkFetchError(url, getErrorMessage(error));
  } finally {
    window.clearTimeout(timeout);
  }

  if (!response.ok) {
    const message = await response.text();
    throw new HttpStatusError(url, response.status, message);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();

  if (url.startsWith(DATA_ROOT) && contentType.includes("text/html")) {
    throw new MirrorDataMissingError(url);
  }

  try {
    return JSON.parse(body) as T;
  } catch (error) {
    if (url.startsWith(DATA_ROOT) && /^\s*<!doctype html/i.test(body)) {
      throw new MirrorDataMissingError(url);
    }

    throw new InvalidJsonError(
      url,
      error instanceof Error ? `Invalid JSON returned from ${url}: ${error.message}` : `Invalid JSON returned from ${url}.`,
    );
  }
}

function shouldRetryFetchJson(error: unknown, url: string) {
  if (!url.startsWith(DATA_ROOT)) {
    return false;
  }

  if (error instanceof MirrorDataMissingError) {
    return !url.startsWith(`${DATA_ROOT}/entries/`);
  }

  if (error instanceof TimeoutError || error instanceof NetworkFetchError) {
    return true;
  }

  if (error instanceof HttpStatusError) {
    return error.status >= 500 && error.status <= 599;
  }

  if (error instanceof InvalidJsonError) {
    return true;
  }

  return false;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function isMirrorDataMissingError(error: unknown) {
  return (
    error instanceof MirrorDataMissingError ||
    (error instanceof HttpStatusError && error.status === 404 && error.url.startsWith(DATA_ROOT))
  );
}

async function isMissingEntryInSnapshot(error: unknown, expectedUrl: string, alId: number): Promise<boolean> {
  if (error instanceof HttpStatusError && error.status === 404 && error.url === expectedUrl) {
    return true;
  }

  // Static hosts rewrite unknown paths to index.html (HTTP 200 text/html), which
  // surfaces here as MirrorDataMissingError. Cross-check catalog.json so bogus IDs
  // render 404 instead of a false maintenance banner.
  if (error instanceof MirrorDataMissingError && error.url === expectedUrl) {
    try {
      const catalog = resolvedCatalog ?? (await getCatalog());
      return !catalog.items.some((item) => item.alId === alId);
    } catch {
      return false;
    }
  }

  return false;
}

function applySavedTheme() {
  const saved = readSavedTheme();
  applyTheme(saved === "light" ? "light" : "dark");
}

function readSavedTheme() {
  try {
    return window.localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

function saveTheme(theme: "dark" | "light") {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {}
}

function applyTheme(theme: "dark" | "light") {
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = theme === "light" ? "#f8f9fa" : "#070709";
  }
}

function createRenderScheduler(callback: () => void | Promise<void>): CancelableFn {
  let frameId: number | null = null;

  const schedule = (() => {
    if (frameId !== null) {
      return;
    }

    frameId = window.requestAnimationFrame(() => {
      frameId = null;
      void callback();
    });
  }) as CancelableFn;

  schedule.cancel = () => {
    if (frameId !== null) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    }
  };

  return schedule;
}

function bindMediaQueryChange(mediaQuery: MediaQueryList, callback: () => void): () => void {
  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", callback);
    return () => mediaQuery.removeEventListener("change", callback);
  }

  mediaQuery.addListener(callback);
  return () => mediaQuery.removeListener(callback);
}

function clampLimit(value: string | null) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (![15, 30, 60, 90].includes(parsed)) {
    return DEFAULT_PAGE_SIZE;
  }
  return parsed;
}

function clampPage(value: string | null) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function setDocumentMeta(title: string) {
  document.title = title;
}

function syncSearchShortcutHint() {
  const trigger = document.querySelector<HTMLButtonElement>("#global-search-trigger");
  if (!trigger) {
    return;
  }
  const platform = navigator.platform || navigator.userAgent || "";
  trigger.dataset.shortcut = /Mac|iPhone|iPad|iPod/i.test(platform) ? "⌘K" : "Ctrl K";
}

function initializeCustomDropdowns() {
  const selects = document.querySelectorAll<HTMLSelectElement>(
    ".catalog-toolbar select:not(.custom-select-initialized)",
  );

  selects.forEach((select) => {
    select.classList.add("custom-select-initialized");

    const parent = select.parentElement;
    if (!parent) return;

    const baseId = select.id || `custom-select-${Math.random().toString(36).slice(2, 8)}`;
    const isDashed = parent.classList.contains("control-select--dashed");
    const labelSpan = parent.querySelector("span");
    const labelText = labelSpan ? labelSpan.textContent || "" : "";

    const iconSvg = parent.querySelector("svg");
    const iconHtml = iconSvg ? iconSvg.outerHTML : "";

    const wrapper = document.createElement("div");
    wrapper.className = parent.className;
    wrapper.classList.add("custom-select");
    if (isDashed) {
      wrapper.classList.add("custom-select--dashed");
    }
    wrapper.setAttribute("data-for", baseId);

    parent.parentNode?.insertBefore(wrapper, parent);
    wrapper.appendChild(select);
    select.style.display = "none";

    const labelId = `${baseId}-label`;
    if (labelText) {
      const label = document.createElement("span");
      label.id = labelId;
      label.className = "custom-select__label";
      label.textContent = labelText;
      wrapper.appendChild(label);
    }

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "custom-select__trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");

    const triggerTextId = `${baseId}-value`;
    let triggerContentHtml = "";
    if (iconHtml) {
      triggerContentHtml += iconHtml;
      wrapper.classList.add("custom-select--has-icon");
    }

    triggerContentHtml += `<span id="${escapeHtml(triggerTextId)}" class="custom-select__trigger-text"></span>`;
    triggerContentHtml += `<span class="custom-select__arrow"></span>`;
    trigger.innerHTML = triggerContentHtml;
    if (labelText) {
      trigger.setAttribute("aria-labelledby", `${labelId} ${triggerTextId}`);
    }
    wrapper.appendChild(trigger);

    const dropdown = document.createElement("div");
    dropdown.className = "custom-select__dropdown";
    dropdown.setAttribute("role", "listbox");
    if (labelText) {
      dropdown.setAttribute("aria-labelledby", labelId);
    }
    dropdown.setAttribute("hidden", "");
    wrapper.appendChild(dropdown);

    const setFocusedOption = (optionsArray: HTMLDivElement[], target: HTMLDivElement | undefined) => {
      optionsArray.forEach((o) => o.classList.remove("is-focused"));
      if (target) {
        target.classList.add("is-focused");
        target.scrollIntoView({ block: "nearest" });
        trigger.setAttribute("aria-activedescendant", target.id);
      } else {
        trigger.removeAttribute("aria-activedescendant");
      }
    };

    const syncOptions = () => {
      dropdown.innerHTML = "";

      const scrollWrapper = document.createElement("div");
      scrollWrapper.className = "custom-select__dropdown-scroll";
      dropdown.appendChild(scrollWrapper);

      const options = select.options;
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const optionEl = document.createElement("div");
        optionEl.id = `${baseId}-opt-${i}`;
        optionEl.className = "custom-select__option";
        optionEl.setAttribute("data-value", opt.value);
        optionEl.setAttribute("role", "option");

        if (opt.selected) {
          optionEl.classList.add("is-selected");
          optionEl.setAttribute("aria-selected", "true");
        } else {
          optionEl.setAttribute("aria-selected", "false");
        }

        optionEl.innerHTML = `
          <span>${escapeHtml(opt.text)}</span>
          <svg class="custom-select__check" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="10 3 4.5 8.5 2 6"></polyline>
          </svg>
        `;

        optionEl.addEventListener("click", (e) => {
          e.stopPropagation();
          select.value = opt.value;
          select.dispatchEvent(new Event("change"));
          closeDropdown();
          trigger.focus();
        });

        scrollWrapper.appendChild(optionEl);
      }

      const selectedOpt = select.options[select.selectedIndex] || select.options[0];
      const triggerTextEl = trigger.querySelector(".custom-select__trigger-text");
      if (triggerTextEl) {
        triggerTextEl.textContent = selectedOpt ? selectedOpt.text : "";
      }
    };

    syncOptions();

    const openDropdown = () => {
      closeAllCustomDropdowns(wrapper);

      const rect = wrapper.getBoundingClientRect();
      const estimatedMenuWidth = Math.max(rect.width, 180);
      if (rect.left + estimatedMenuWidth > window.innerWidth - 12 && rect.right - estimatedMenuWidth >= 12) {
        dropdown.dataset.align = "end";
      } else {
        delete dropdown.dataset.align;
      }

      wrapper.setAttribute("data-open", "");
      dropdown.removeAttribute("hidden");
      trigger.setAttribute("aria-expanded", "true");

      const optionsArray = Array.from(dropdown.querySelectorAll<HTMLDivElement>(".custom-select__option"));
      const selectedEl = optionsArray.find((o) => o.classList.contains("is-selected")) ?? optionsArray[0];
      setFocusedOption(optionsArray, selectedEl);
    };

    const closeDropdown = () => {
      wrapper.removeAttribute("data-open");
      dropdown.setAttribute("hidden", "");
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-activedescendant");
    };

    trigger.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      if (wrapper.hasAttribute("data-open")) {
        closeDropdown();
      } else {
        openDropdown();
      }
    });

    select.addEventListener("change", () => {
      syncOptions();
    });

    trigger.addEventListener("keydown", (e: KeyboardEvent) => {
      const isOpen = wrapper.hasAttribute("data-open");
      const optionsArray = Array.from(dropdown.querySelectorAll<HTMLDivElement>(".custom-select__option"));
      let focusedIndex = optionsArray.findIndex((o) => o.classList.contains("is-focused"));
      const hasOptions = optionsArray.length > 0;

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!isOpen) {
          openDropdown();
          return;
        }
        if (!hasOptions) {
          return;
        }

        focusedIndex =
          e.key === "ArrowDown"
            ? (focusedIndex + 1) % optionsArray.length
            : (focusedIndex - 1 + optionsArray.length) % optionsArray.length;

        setFocusedOption(optionsArray, optionsArray[focusedIndex]);
      } else if (e.key === "Home" || e.key === "End") {
        if (isOpen && hasOptions) {
          e.preventDefault();
          focusedIndex = e.key === "Home" ? 0 : optionsArray.length - 1;
          setFocusedOption(optionsArray, optionsArray[focusedIndex]);
        }
      } else if (e.key === "PageUp" || e.key === "PageDown") {
        if (isOpen && hasOptions) {
          e.preventDefault();
          const step = 10;
          focusedIndex =
            e.key === "PageDown"
              ? Math.min(optionsArray.length - 1, focusedIndex + step)
              : Math.max(0, focusedIndex - step);
          setFocusedOption(optionsArray, optionsArray[focusedIndex]);
        }
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!isOpen) {
          openDropdown();
        } else if (hasOptions) {
          const newFocused = optionsArray[focusedIndex];
          if (newFocused) {
            select.value = newFocused.getAttribute("data-value") || "";
            select.dispatchEvent(new Event("change"));
            closeDropdown();
          }
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeDropdown();
      } else if (e.key === "Tab") {
        closeDropdown();
      } else if (e.key.length === 1 && e.key !== "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const char = e.key.toLowerCase();
        if (!isOpen) {
          openDropdown();
        }
        if (!hasOptions) {
          return;
        }

        const startIndex = (focusedIndex + 1) % optionsArray.length;
        let matchIndex = -1;
        for (let i = 0; i < optionsArray.length; i++) {
          const checkIndex = (startIndex + i) % optionsArray.length;
          const text = optionsArray[checkIndex]?.querySelector("span")?.textContent?.trim().toLowerCase() || "";
          if (text.startsWith(char)) {
            matchIndex = checkIndex;
            break;
          }
        }

        if (matchIndex !== -1) {
          e.preventDefault();
          setFocusedOption(optionsArray, optionsArray[matchIndex]);
        }
      }
    });

    parent.remove();
  });
}

function closeAllCustomDropdowns(exceptEl?: HTMLElement) {
  document.querySelectorAll(".custom-select[data-open]").forEach((el) => {
    if (el !== exceptEl) {
      el.removeAttribute("data-open");
      el.querySelector(".custom-select__dropdown")?.setAttribute("hidden", "");
      const trg = el.querySelector(".custom-select__trigger");
      trg?.setAttribute("aria-expanded", "false");
      trg?.removeAttribute("aria-activedescendant");
    }
  });
}

function wireFilterDrawer(compactLayoutMedia: MediaQueryList): () => void {
  const trigger = document.querySelector<HTMLButtonElement>("#mobile-filter-trigger");
  const filtersContainer = document.querySelector<HTMLDivElement>("#catalog-toolbar-filters");

  if (!trigger || !filtersContainer) {
    return () => {};
  }

  let isOpen = false;

  const syncDrawerAccessibility = () => {
    const isCollapsedMobile = compactLayoutMedia.matches && !isOpen;
    filtersContainer.inert = isCollapsedMobile;
    filtersContainer.setAttribute("aria-hidden", String(isCollapsedMobile));
  };

  trigger.addEventListener("click", () => {
    isOpen = !isOpen;
    trigger.setAttribute("aria-expanded", String(isOpen));
    filtersContainer.classList.toggle("is-expanded", isOpen);
    syncDrawerAccessibility();
  });

  syncDrawerAccessibility();
  return bindMediaQueryChange(compactLayoutMedia, syncDrawerAccessibility);
}
