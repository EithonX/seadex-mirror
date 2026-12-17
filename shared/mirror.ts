import { compileCatalogSearchQuery, scoreCatalogSearchItem } from "./catalog-search.mjs";

type SourceCollectionRevision = {
  count: number;
  latest: {
    id: string;
    updated: string;
  } | null;
};

export type MirrorStatus = {
  snapshot: {
    schemaVersion: number;
    id: string;
    sourceFingerprint: string;
    sourceRevision: {
      schemaVersion: number;
      sourceBaseUrl: string;
      seaDex: {
        fingerprint: string;
        listIdsSha256: string;
        listIdCount: number;
        entries: SourceCollectionRevision;
        torrents: SourceCollectionRevision;
      };
      workbookContentSha256: string;
    };
    createdAt: string;
    manifest: string;
  };
  mirror: {
    sourceBaseUrl: string;
    originalSite: string;
    attribution: string;
    disclaimer: string;
  };
  counts: {
    entries: number;
    torrents: number;
    anilistMedia: number;
  };
  integrity: {
    entriesWithoutTorrents: number;
    entriesWithoutAniList: number;
    sourceListIdCount: number;
    sourceEntryCount: number;
    sourceTorrentCount: number;
    listIdParity: string | null;
    expandedTorrentParity: string | null;
  };
  sync: {
    lastRebuildStartedAt: string | null;
    lastRebuildFinishedAt: string | null;
    lastRebuildMode: string | null;
    lastError: string | null;
    summary: Record<string, unknown> | null;
  };
};

export type CatalogReleaseSummary = {
  group: string;
  dualAudio: boolean;
};

export type CatalogItem = {
  alId: number;
  recordId: string;
  comparisonLinks: string[];
  excerpt: string | null;
  incomplete: boolean;
  sourceUpdatedAt: string;
  bestGroups: string[];
  altGroups: string[];
  bestReleases?: CatalogReleaseSummary[];
  altReleases?: CatalogReleaseSummary[];
  hasDualAudio?: boolean;
  titles: {
    userPreferred: string | null;
    romaji?: string | null;
    english: string | null;
    native?: string | null;
    display: string;
  };
  coverImage: {
    extraLarge: string | null;
    color: string | null;
  };
  season: string | null;
  seasonYear: number | null;
  startYear: number | null;
  format: string | null;
  status: string | null;
  episodes: number | null;
  averageScore: number | null;
  torrentCount: number;
  bestTorrentCount: number;
};

export type CatalogIndexItem = CatalogItem & {
  searchText: string;
};

export type CatalogIndexPayload = {
  generatedAt: string;
  items: CatalogIndexItem[];
};

export type CatalogPayload = {
  filters: {
    search: string;
    format: string | null;
    dualAudio: boolean;
    sort: CatalogSort;
    order: CatalogSortOrder;
    limit: number;
    offset: number;
  };
  pagination: {
    count: number;
    total: number;
    nextOffset: number | null;
  };
  items: CatalogItem[];
};


export type SheetWorkbookRichTextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string | null;
  fontName?: string | null;
  fontSize?: number | null;
  hyperlink?: string | null;
};

export type SheetWorkbookBorderStyle = {
  style: string;
  color?: string | null;
};

export type SheetWorkbookCellStyle = {
  fontName?: string | null;
  fontSize?: number | null;
  fontWeight?: number | null;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  textColor?: string | null;
  backgroundColor?: string | null;
  horizontalAlign?: string | null;
  verticalAlign?: string | null;
  wrap?: boolean;
  borderTop?: SheetWorkbookBorderStyle | null;
  borderRight?: SheetWorkbookBorderStyle | null;
  borderBottom?: SheetWorkbookBorderStyle | null;
  borderLeft?: SheetWorkbookBorderStyle | null;
};

export type SheetWorkbookCell = {
  col: number;
  address: string;
  display: string;
  styleId: number;
  richText?: SheetWorkbookRichTextRun[];
  hyperlink?: string | null;
};

export type SheetWorkbookRow = {
  index: number;
  height?: number | null;
  hidden?: boolean;
  outlineLevel?: number;
  cells: SheetWorkbookCell[];
};

export type SheetWorkbookColumn = {
  index: number;
  letter: string;
  width?: number | null;
  hidden?: boolean;
  outlineLevel?: number;
};

export type SheetWorkbookMerge = {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
};

export type SheetWorkbookImage = {
  mediaId: string;
  col: number;
  row: number;
  offsetX?: number;
  offsetY?: number;
  width: number;
  height: number;
};

export type SheetWorkbookMedia = {
  id: string;
  mimeType: string;
  dataUrl: string;
};

export type SheetWorkbookSheet = {
  id: number;
  name: string;
  slug: string;
  tabColor?: string | null;
  rowCount: number;
  columnCount: number;
  defaultRowHeight?: number | null;
  defaultColumnWidth?: number | null;
  frozenRows?: number;
  frozenColumns?: number;
  columns: SheetWorkbookColumn[];
  rows: SheetWorkbookRow[];
  merges: SheetWorkbookMerge[];
  images: SheetWorkbookImage[];
};

export type SheetWorkbookPayload = {
  generatedAt: string;
  credit: {
    label: string;
    url?: string | null;
  } | null;
  styles: SheetWorkbookCellStyle[];
  media: SheetWorkbookMedia[];
  sheets: SheetWorkbookSheet[];
};

export type EntryPayload = {
  source: {
    originalSite: string;
    originalEntryUrl: string;
  };
  entry: {
    alId: number;
    recordId: string;
    comparisonLinks: string[];
    notes: string;
    theoreticalBest: string | null;
    incomplete: boolean;
    sourceCreatedAt: string;
    sourceUpdatedAt: string;
    torrentCount: number;
    bestTorrentCount: number;
    titles: {
      userPreferred: string | null;
      romaji?: string | null;
      english: string | null;
      native?: string | null;
      display: string;
    };
    coverImage: {
      extraLarge: string | null;
      color: string | null;
    };
    season: string | null;
    seasonYear: number | null;
    startYear: number | null;
    format: string | null;
    status: string | null;
    episodes: number | null;
    duration: number | null;
    averageScore: number | null;
    genres: string[];
    relations: Array<{
      relationType?: string | null;
      node?: {
        id?: number;
        title?: { userPreferred?: string | null; romaji?: string | null; english?: string | null; native?: string | null };
        coverImage?: { extraLarge?: string | null; color?: string | null };
        seasonYear?: number | null;
        startDate?: { year?: number | null };
        format?: string | null;
        status?: string | null;
        type?: string | null;
        episodes?: number | null;
      };
    }>;
  };
  torrents: Array<{
    id: string;
    releaseGroup: string;
    tracker: string;
    sourceUrl: string | null;
    url: string | null;
    sourceGroupedUrl: string | null;
    groupedUrl: string | null;
    infoHash: string | null;
    dualAudio: boolean;
    isBest: boolean;
    tags: string[];
    files: Array<{ length: number; name: string }>;
    sourceUpdatedAt: string;
  }>;
};

export type CatalogSort = "updated" | "title" | "format" | "year" | "episodes" | "score";

export type CatalogSortOrder = "asc" | "desc";

export function itemHasDualAudio(item: CatalogItem): boolean {
  if (typeof item.hasDualAudio === "boolean") {
    return item.hasDualAudio;
  }
  return Boolean(
    item.bestReleases?.some((release) => release.dualAudio) ||
      item.altReleases?.some((release) => release.dualAudio),
  );
}

export function filterCatalogItems(
  items: CatalogIndexItem[],
  input: {
    search?: string | null;
    format?: string | null;
    dualAudio?: boolean | null;
    sort?: string | null;
    order?: string | null;
    limit?: number | null;
    offset?: number | null;
  },
): CatalogPayload {
  const search = (input.search ?? "").trim();
  const format = normalizeFormat(input.format ?? "");
  const dualAudio = input.dualAudio === true;
  const sort = normalizeCatalogSort(input.sort ?? "updated");
  const order = normalizeCatalogSortOrder(input.order, sort);
  const limit = clampInt(input.limit, 24, 1, 100);
  const offset = clampInt(input.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  const compiledSearch = compileCatalogSearchQuery(search);
  let candidates = format ? items.filter((item) => (item.format ?? "").toUpperCase() === format) : items;
  if (dualAudio) {
    candidates = candidates.filter(itemHasDualAudio);
  }

  let sorted: CatalogIndexItem[];
  if (compiledSearch) {
    const ranked: Array<{ item: CatalogIndexItem; score: number }> = [];
    for (const item of candidates) {
      const score = scoreCatalogSearchItem(item, compiledSearch);
      if (score !== null) {
        ranked.push({ item, score });
      }
    }
    // Relevance bands keep exact/strong title matches ahead of incidental
    // matches, while the user's selected view still orders comparable hits.
    ranked.sort(
      (left, right) =>
        Math.floor(right.score / 500) - Math.floor(left.score / 500) ||
        compareCatalogItems(left.item, right.item, sort, order) ||
        right.score - left.score,
    );
    sorted = ranked.map(({ item }) => item);
  } else {
    sorted = [...candidates].sort((left, right) => compareCatalogItems(left, right, sort, order));
  }
  const maxOffset = sorted.length === 0 ? 0 : Math.floor((sorted.length - 1) / limit) * limit;
  const effectiveOffset = Math.min(offset, maxOffset);
  const sliced = sorted.slice(effectiveOffset, effectiveOffset + limit);
  const pageItems = sliced.map(stripSearchText);
  const nextOffset = effectiveOffset + limit < sorted.length ? effectiveOffset + limit : null;

  return {
    filters: {
      search,
      format,
      dualAudio,
      sort,
      order,
      limit,
      offset: effectiveOffset,
    },
    pagination: {
      count: pageItems.length,
      total: sorted.length,
      nextOffset,
    },
    items: pageItems,
  };
}

export function clampInt(
  value: number | string | null | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed =
    typeof value === "number"
      ? value
      : value === null || value === undefined
        ? Number.NaN
        : Number.parseInt(value, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, parsed));
}

function stripSearchText(item: CatalogIndexItem): CatalogItem {
  const { searchText: _searchText, ...catalogItem } = item;
  return catalogItem;
}

function normalizeFormat(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return normalized || null;
}

export function normalizeCatalogSort(value: string | null | undefined): CatalogSort {
  switch (value) {
    case "title":
    case "format":
    case "year":
    case "episodes":
    case "score":
      return value;
    default:
      return "updated";
  }
}

export function defaultSortOrder(sort: CatalogSort): CatalogSortOrder {
  switch (sort) {
    case "title":
    case "format":
      return "asc";
    default:
      // updated, year, episodes, score
      return "desc";
  }
}

export function normalizeCatalogSortOrder(
  value: string | null | undefined,
  sort: CatalogSort,
): CatalogSortOrder {
  if (value === "asc" || value === "desc") {
    return value;
  }
  return defaultSortOrder(sort);
}

function compareCatalogItems(
  left: CatalogIndexItem,
  right: CatalogIndexItem,
  sort: CatalogSort,
  order: CatalogSortOrder,
): number {
  const direction = order === "asc" ? 1 : -1;

  switch (sort) {
    case "title": {
      const primary = compareStrings(catalogTitle(left), catalogTitle(right));
      // Stable tie-breaker: alId ascending.
      return direction * primary || compareNumbers(left.alId, right.alId);
    }
    case "format": {
      const primary = compareStrings(catalogFormat(left), catalogFormat(right));
      return direction * primary || compareUpdatedThenAlIdDesc(left, right);
    }
    case "year": {
      const primary = compareNullableNumbers(resolveCatalogYear(left), resolveCatalogYear(right), direction);
      return primary || compareUpdatedThenAlIdDesc(left, right);
    }
    case "episodes": {
      const primary = compareNullableNumbers(left.episodes, right.episodes, direction);
      return primary || compareUpdatedThenAlIdDesc(left, right);
    }
    case "score": {
      const primary = compareNullableNumbers(left.averageScore, right.averageScore, direction);
      return primary || compareUpdatedThenAlIdDesc(left, right);
    }
    default: {
      const primary = compareNumbers(Date.parse(left.sourceUpdatedAt), Date.parse(right.sourceUpdatedAt));
      // Stable tie-breaker: alId descending.
      return direction * primary || compareNumbers(right.alId, left.alId);
    }
  }
}

// Shared tie-breaker for non-updated / non-title sorts: newest update first, then newest alId.
function compareUpdatedThenAlIdDesc(left: CatalogIndexItem, right: CatalogIndexItem): number {
  return (
    compareNumbers(Date.parse(right.sourceUpdatedAt), Date.parse(left.sourceUpdatedAt)) ||
    compareNumbers(right.alId, left.alId)
  );
}

function catalogTitle(item: CatalogItem): string {
  return (item.titles.english ?? item.titles.romaji ?? item.titles.userPreferred ?? String(item.alId)).toLowerCase();
}

function catalogFormat(item: CatalogItem): string {
  return (item.format ?? "").toUpperCase();
}

export function resolveCatalogYear(item: {
  startYear?: number | null;
  seasonYear?: number | null;
}): number | null {
  return item.startYear ?? item.seasonYear ?? null;
}

function compareNullableNumbers(
  left: number | null | undefined,
  right: number | null | undefined,
  direction: number,
): number {
  const leftMissing = left === null || left === undefined || !Number.isFinite(left);
  const rightMissing = right === null || right === undefined || !Number.isFinite(right);
  if (leftMissing && rightMissing) {
    return 0;
  }
  if (leftMissing) {
    return 1;
  }
  if (rightMissing) {
    return -1;
  }
  return direction * (left - right);
}

function compareNumbers(left: number, right: number): number {
  return left - right;
}

function compareStrings(left: string, right: string): number {
  return left.localeCompare(right);
}
