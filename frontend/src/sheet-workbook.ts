import {
  type SheetWorkbookCell,
  type SheetWorkbookCellStyle,
  type SheetWorkbookColumn,
  type SheetWorkbookPayload,
  type SheetWorkbookRichTextRun,
  type SheetWorkbookRow,
  type SheetWorkbookSheet,
} from "../../shared/mirror";
import {
  adaptSheetFillForTheme,
  adaptSheetTextForDark,
  isChromaticHexColor,
  sanitizeFontWeight,
  sanitizeHexColor,
  sanitizeHorizontalAlign,
  sanitizeVerticalAlign,
} from "../../shared/sheet-style-sanitizer.mjs";
import { escapeHtml, safeExternalUrl } from "./html";
import { renderCloseIcon } from "./icons";

const URL_PATTERN = /(https?:\/\/[^\s<]+)/g;

const HYPERLINK_COLORS = new Set([
  "#0000ff",
  "#1155cc",
  "#0563c1",
  "#0000ee",
  "#0066cc",
]);

const MAX_FROZEN_DATA_COLUMNS = 1;

const KNOWN_COLUMN_KEYS = new Set([
  "title",
  "alternate-title",
  "best-release",
  "alternate-release",
  "dual-audio",
  "notes",
  "comparisons",
  "updated",
]);

type VisibleColumn = {
  index: number;
  letter: string;
  key: string;
  label: string;
  widthPx: number | null;
  colClass: string;
  frozen: boolean;
};

type MergeLookups = {
  ownerByCoveredCell: Map<string, string>;
  mergeByStartCell: Map<string, { startRow: number; endRow: number; startCol: number; endCol: number }>;
};

type TableCell = {
  rowIndex: number;
  column: VisibleColumn;
  sourceCell: SheetWorkbookCell;
  address: string;
  ownerAddress: string;
  display: string;
};

type TableRow = {
  index: number;
  cells: TableCell[];
  searchText: string;
};

type NotesBlock = {
  numberCell: SheetWorkbookCell | null;
  bodyCell: SheetWorkbookCell | null;
};

type LegendBlock = {
  labelCell: SheetWorkbookCell | null;
  bodyCell: SheetWorkbookCell | null;
};

type TableGroup = {
  number: number;
  ownerAddress: string;
  rows: TableRow[];
};

type CatalogSheetModel = {
  headerRow: SheetWorkbookRow;
  visibleColumns: VisibleColumn[];
  rows: TableRow[];
  groups: TableGroup[];
  groupedColumnIndexes: Set<number>;
  headerHtml: string;
  colgroupHtml: string;
};

type NotesSheetModel = {
  title: string;
  titleCell: SheetWorkbookCell | null;
  legendTitle: string;
  legendTitleCell: SheetWorkbookCell | null;
  notes: NotesBlock[];
  legend: LegendBlock[];
};

export type SheetLegendItem = {
  label: string;
  description: string;
  labelCell: SheetWorkbookCell;
  bodyCell: SheetWorkbookCell | null;
};

export type RenderSheetWorkbookGridResult = {
  html: string;
  matchCount: number;
  totalCount: number;
  firstMatchAddress: string | null;
};

const catalogSheetModelCache = new WeakMap<SheetWorkbookSheet, CatalogSheetModel>();
const notesSheetModelCache = new WeakMap<SheetWorkbookSheet, NotesSheetModel>();

export { sanitizeHexColor as sanitizeSheetColor };

export function resolveSheetWorkbookSheet(
  workbook: SheetWorkbookPayload,
  slug: string | null | undefined,
): SheetWorkbookSheet {
  const normalized = String(slug ?? "").trim().toLowerCase();
  return (
    workbook.sheets.find((sheet) => sheet.slug === normalized) ??
    workbook.sheets[0] ?? {
      id: 0,
      name: "Sheet",
      slug: "sheet",
      rowCount: 0,
      columnCount: 0,
      columns: [],
      rows: [],
      merges: [],
      images: [],
    }
  );
}

export function extractSheetWorkbookLegend(workbook: SheetWorkbookPayload): SheetLegendItem[] {
  const notesSheet = workbook.sheets.find((sheet) => sheet.slug === "notes");
  if (!notesSheet) {
    return [];
  }

  const { legend } = getNotesSheetModel(notesSheet);
  const items: SheetLegendItem[] = [];
  for (const entry of legend) {
    if (!entry.labelCell || !entry.labelCell.display.trim()) {
      continue;
    }
    items.push({
      label: entry.labelCell.display.trim(),
      description: entry.bodyCell?.display.trim() ?? "",
      labelCell: entry.labelCell,
      bodyCell: entry.bodyCell,
    });
  }
  return items;
}

export function renderSheetLegendPopover(
  items: SheetLegendItem[],
  creditLabel: string,
  creditUrl: string | null,
  upstreamUrl: string,
): string {
  if (items.length === 0) {
    return "";
  }

  const rowsHtml = items
    .map(
      (item) => compactHtml(`
        <tr>
          <td class="sheet-legend-pop__swatch sheet-style-${item.labelCell.styleId}">
            ${renderPlainCellMarkup(item.labelCell)}
          </td>
          <td class="sheet-legend-pop__meaning">
            ${item.bodyCell ? renderCellText(item.bodyCell) : escapeHtml(item.description || "-")}
          </td>
        </tr>
      `),
    )
    .join("");

  return compactHtml(`
    <div id="sheet-legend-popover" class="sheet-legend-pop" role="dialog" aria-label="Sheet color and formatting legend" hidden>
      <div class="sheet-legend-pop__head">
        <span>Legend</span>
        <button type="button" class="sheet-legend-pop__close" data-sheet-legend-close aria-label="Close legend">
          ${renderCloseIcon()}
        </button>
      </div>
      <div class="sheet-legend-pop__body">
        <table class="sheet-legend-pop__table">
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="sheet-legend-pop__foot">
        <span>${creditUrl ? `<a href="${escapeHtml(creditUrl)}" target="_blank" rel="noreferrer">${escapeHtml(creditLabel)}</a>` : escapeHtml(creditLabel)}</span>
        <a href="${escapeHtml(upstreamUrl)}" target="_blank" rel="noreferrer">Open upstream &nearr;</a>
      </div>
    </div>
  `);
}

export function renderSheetWorkbookStyleRules(styles: SheetWorkbookCellStyle[]) {
  return styles
    .map((style, index) => {
      const light = renderSheetWorkbookStyleDeclaration(style, false);
      const dark = renderSheetWorkbookStyleDeclaration(style, true);
      return `
        :root[data-theme="light"] .sheet-style-${index} { ${light} }
        :root:not([data-theme="light"]) .sheet-style-${index} { ${dark} }
      `;
    })
    .join("");
}

export function renderSheetWorkbookGrid(
  _workbook: SheetWorkbookPayload,
  sheet: SheetWorkbookSheet,
  searchQuery: string,
): RenderSheetWorkbookGridResult {
  if (sheet.slug === "notes") {
    return renderNotesSheet(sheet, searchQuery);
  }

  return renderCatalogLikeSheet(sheet, searchQuery);
}

function renderCatalogLikeSheet(sheet: SheetWorkbookSheet, searchQuery: string): RenderSheetWorkbookGridResult {
  const { visibleColumns, rows, groups, groupedColumnIndexes, headerHtml, colgroupHtml } =
    getCatalogSheetModel(sheet);
  const query = searchQuery.trim().toLowerCase();
  const filteredGroups = query
    ? groups.filter((group) => group.rows.some((row) => row.searchText.includes(query)))
    : groups;

  const rowsHtml = filteredGroups.length
    ? filteredGroups
        .map((group) =>
          group.rows
            .map((row, rowOffset) => {
              const isGroupEnd = rowOffset === group.rows.length - 1;
              const numberCellHtml =
                rowOffset === 0
                  ? compactHtml(`
                      <td
                        class="sheet-table__cell sheet-table__cell--number sheet-col--num"
                        rowspan="${group.rows.length}"
                      >
                        <div class="sheet-cell-body"><div class="sheet-cell-text">${group.number}</div></div>
                      </td>
                    `)
                  : "";
              const cellsHtml = row.cells
                .map((cell) => {
                  const shouldGroupCell =
                    groupedColumnIndexes.has(cell.column.index) &&
                    group.rows.length > 1 &&
                    group.rows.every(
                      (candidate) =>
                        candidate.cells.find((candidateCell) => candidateCell.column.index === cell.column.index)?.ownerAddress ===
                        cell.ownerAddress,
                    );

                  if (shouldGroupCell && rowOffset > 0) {
                    return "";
                  }

                  const classes = [
                    "sheet-table__cell",
                    cell.column.colClass,
                    `sheet-style-${cell.sourceCell.styleId}`,
                    cell.column.frozen ? "sheet-table__cell--frozen" : "",
                    shouldGroupCell ? "sheet-table__cell--grouped" : "",
                  ].filter(Boolean);

                  const inlineWidth =
                    cell.column.widthPx !== null
                      ? ` style="width:${cell.column.widthPx}px; min-width:${cell.column.widthPx}px; max-width:${cell.column.widthPx}px;"`
                      : "";

                  return compactHtml(`
                    <td
                      class="${classes.join(" ")}"
                      data-sheet-cell="${escapeHtml(cell.address)}"${inlineWidth}
                      ${shouldGroupCell ? `rowspan="${group.rows.length}"` : ""}
                    >
                      ${renderTableCellBody(cell)}
                    </td>
                  `);
                })
                .join("");

              return `<tr class="sheet-table__row${isGroupEnd ? " sheet-table__row--group-end" : ""}">${numberCellHtml}${cellsHtml}</tr>`;
            })
            .join(""),
        )
        .join("")
    : "";

  const emptyHtml = filteredGroups.length === 0 ? `<div class="sheet-table__empty">No rows matched that filter.</div>` : "";

  return {
    html: compactHtml(`
      <div class="sheet-table-shell">
        ${
          filteredGroups.length > 0
            ? `
              <div class="sheet-table-scroll">
                <table class="sheet-table" aria-label="${escapeHtml(sheet.name)} sheet">
                  <colgroup>${colgroupHtml}</colgroup>
                  <thead><tr>${headerHtml}</tr></thead>
                  <tbody>${rowsHtml}</tbody>
                </table>
              </div>
            `
            : emptyHtml
        }
      </div>
    `),
    matchCount: filteredGroups.reduce((sum, group) => sum + group.rows.length, 0),
    totalCount: rows.length,
    firstMatchAddress: filteredGroups[0]?.rows[0]?.cells[0]?.address ?? null,
  };
}

function renderNotesSheet(sheet: SheetWorkbookSheet, searchQuery: string): RenderSheetWorkbookGridResult {
  const query = searchQuery.trim().toLowerCase();
  const { title, titleCell, legendTitle, legendTitleCell, notes, legend } = getNotesSheetModel(sheet);

  let matchCount = 0;
  let firstMatchAddress: string | null = null;

  const matchesQuery = (cell: SheetWorkbookCell | null) => {
    if (!query || !cell) {
      return !query;
    }
    return cell.display.toLowerCase().includes(query);
  };

  const filteredNotes = query
    ? notes.filter((note) => matchesQuery(note.numberCell) || matchesQuery(note.bodyCell))
    : notes;
  const filteredLegend = query
    ? legend.filter((item) => matchesQuery(item.labelCell) || matchesQuery(item.bodyCell))
    : legend;

  const notesHtml = filteredNotes
    .map((note) => {
      matchCount += 1;
      firstMatchAddress ||= note.bodyCell?.address ?? note.numberCell?.address ?? null;

      return compactHtml(`
        <tr class="sheet-notes-table__row">
          <td class="sheet-notes-table__number${note.numberCell ? ` sheet-style-${note.numberCell.styleId}` : ""}">
            ${note.numberCell ? renderPlainCellMarkup(note.numberCell) : ""}
          </td>
          <td class="sheet-notes-table__body${note.bodyCell ? ` sheet-style-${note.bodyCell.styleId}` : ""}"${
            note.bodyCell ? ` data-sheet-cell="${escapeHtml(note.bodyCell.address)}"` : ""
          }>
            ${note.bodyCell ? renderCellBody(note.bodyCell) : ""}
          </td>
        </tr>
      `);
    })
    .join("");

  const legendHtml = filteredLegend
    .map((item) => {
      matchCount += 1;
      firstMatchAddress ||= item.bodyCell?.address ?? item.labelCell?.address ?? null;

      return compactHtml(`
        <tr class="sheet-legend-table__row">
          <td class="sheet-legend-table__label${item.labelCell ? ` sheet-style-${item.labelCell.styleId}` : ""}">
            ${item.labelCell ? renderPlainCellMarkup(item.labelCell) : ""}
          </td>
          <td class="sheet-legend-table__body${item.bodyCell ? ` sheet-style-${item.bodyCell.styleId}` : ""}"${
            item.bodyCell ? ` data-sheet-cell="${escapeHtml(item.bodyCell.address)}"` : ""
          }>
            ${item.bodyCell ? renderCellBody(item.bodyCell) : ""}
          </td>
        </tr>
      `);
    })
    .join("");

  const emptyState =
    !filteredNotes.length && !filteredLegend.length
      ? `<div class="sheet-notes__empty">No notes matched that filter.</div>`
      : "";

  return {
    html: compactHtml(`
      <div class="sheet-notes-sheet">
        <div class="sheet-notes-sheet__inner">
          ${
            filteredLegend.length
              ? `
                <section class="sheet-notes-section">
                  <table class="sheet-legend-table" aria-label="${escapeHtml(legendTitle)}">
                    <colgroup>
                      <col class="sheet-legend-table__label-col" />
                      <col class="sheet-legend-table__body-col" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th class="sheet-legend-table__title" colspan="2">${escapeHtml(legendTitle)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${legendHtml}
                    </tbody>
                  </table>
                </section>
              `
              : ""
          }

          ${
            filteredNotes.length
              ? `
                <section class="sheet-notes-section">
                  <table class="sheet-notes-table" aria-label="${escapeHtml(title)}">
                    <colgroup>
                      <col class="sheet-notes-table__number-col" />
                      <col class="sheet-notes-table__body-col" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th class="sheet-notes-table__title" colspan="2">${escapeHtml(title)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${notesHtml}
                    </tbody>
                  </table>
                </section>
              `
              : ""
          }
          ${emptyState}
        </div>
      </div>
    `),
    matchCount,
    totalCount: notes.length + legend.length,
    firstMatchAddress,
  };
}

function getCatalogSheetModel(sheet: SheetWorkbookSheet): CatalogSheetModel {
  const cached = catalogSheetModelCache.get(sheet);
  if (cached) {
    return cached;
  }

  const headerRow = findSheetHeaderRow(sheet);
  const visibleColumns = buildVisibleColumns(sheet, headerRow);
  const lookups = buildMergeLookups(sheet);
  const sourceCells = buildSourceCellMap(sheet);
  const rows = buildTableRows(sheet, headerRow, visibleColumns, lookups, sourceCells);
  const groups = buildTableGroups(rows);
  const groupedColumnIndexes = new Set(visibleColumns.slice(0, 2).map((column) => column.index));
  const headerHtml = renderCatalogHeaderHtml(headerRow, visibleColumns);
  const colgroupHtml = renderCatalogColgroupHtml(visibleColumns);

  const model: CatalogSheetModel = {
    headerRow,
    visibleColumns,
    rows,
    groups,
    groupedColumnIndexes,
    headerHtml,
    colgroupHtml,
  };
  catalogSheetModelCache.set(sheet, model);
  return model;
}

function getNotesSheetModel(sheet: SheetWorkbookSheet): NotesSheetModel {
  const cached = notesSheetModelCache.get(sheet);
  if (cached) {
    return cached;
  }

  const model = buildNotesCollections(sheet);
  notesSheetModelCache.set(sheet, model);
  return model;
}

function renderCatalogHeaderHtml(headerRow: SheetWorkbookRow, visibleColumns: VisibleColumn[]) {
  return [
    compactHtml(`
      <th class="sheet-table__head sheet-table__head--number sheet-col--num" scope="col">
        <div class="sheet-cell-body"><div class="sheet-cell-text">#</div></div>
      </th>
    `),
    ...visibleColumns.map((column) => {
      const headerCell = headerRow.cells.find((cell) => cell.col === column.index);
      if (!headerCell) {
        return "";
      }

      const inlineWidth =
        column.widthPx !== null
          ? ` style="width:${column.widthPx}px; min-width:${column.widthPx}px; max-width:${column.widthPx}px;"`
          : "";

      return compactHtml(`
        <th
          class="sheet-table__head ${column.colClass}${column.frozen ? " sheet-table__head--frozen" : ""}"
          scope="col"${inlineWidth}
        >
          <div class="sheet-cell-body"><div class="sheet-cell-text">${escapeHtml(column.label)}</div></div>
        </th>
      `);
    }),
  ].join("");
}

function renderCatalogColgroupHtml(visibleColumns: VisibleColumn[]) {
  return [
    `<col class="sheet-col--num" data-sheet-column="number" />`,
    ...visibleColumns.map((column) => {
      const styleAttr = column.widthPx !== null ? ` style="width:${column.widthPx}px"` : "";
      return `<col class="${column.colClass}"${styleAttr} data-sheet-column="${escapeHtml(column.letter)}" />`;
    }),
  ].join("");
}

function buildSourceCellMap(sheet: SheetWorkbookSheet) {
  const sourceCells = new Map<string, SheetWorkbookCell>();
  for (const row of sheet.rows) {
    for (const cell of row.cells) {
      sourceCells.set(`${row.index}:${cell.col}`, cell);
    }
  }
  return sourceCells;
}

function buildTableRows(
  sheet: SheetWorkbookSheet,
  headerRow: SheetWorkbookRow,
  visibleColumns: VisibleColumn[],
  lookups: MergeLookups,
  sourceCells: Map<string, SheetWorkbookCell>,
): TableRow[] {
  return sheet.rows
    .filter((row) => row.index > headerRow.index && !row.hidden && row.cells.some((cell) => cell.display.trim()))
    .map((row) => {
      const cells = visibleColumns.map((column) => resolveTableCell(row.index, column, sourceCells, lookups, sheet));
      const searchText = cells.map((cell) => cell.display.toLowerCase()).join(" ");
      return {
        index: row.index,
        cells,
        searchText,
      };
    });
}

function resolveTableCell(
  rowIndex: number,
  column: VisibleColumn,
  sourceCells: Map<string, SheetWorkbookCell>,
  lookups: MergeLookups,
  sheet: SheetWorkbookSheet,
): TableCell {
  const directKey = `${rowIndex}:${column.index}`;
  const directCell = sourceCells.get(directKey);
  const ownerKey = lookups.ownerByCoveredCell.get(directKey);
  const ownerCell = ownerKey ? sourceCells.get(ownerKey) : null;

  if (ownerKey && ownerCell) {
    return {
      rowIndex,
      column,
      sourceCell: ownerCell,
      address: directCell?.address ?? `${column.letter}${rowIndex}`,
      ownerAddress: ownerCell.address,
      display: ownerCell.display,
    };
  }

  if (directCell) {
    return {
      rowIndex,
      column,
      sourceCell: directCell,
      address: directCell.address,
      ownerAddress: directCell.address,
      display: directCell.display,
    };
  }

  const fallbackCell = createBlankCell(rowIndex, column, sheet);
  return {
    rowIndex,
    column,
    sourceCell: fallbackCell,
    address: fallbackCell.address,
    ownerAddress: fallbackCell.address,
    display: "",
  };
}

function buildTableGroups(rows: TableRow[]): TableGroup[] {
  const groups: TableGroup[] = [];
  for (const row of rows) {
    const titleCell = row.cells[0];
    const ownerAddress = titleCell?.ownerAddress ?? titleCell?.address ?? `${row.index}`;
    const previousGroup = groups[groups.length - 1];
    if (previousGroup && previousGroup.ownerAddress === ownerAddress) {
      previousGroup.rows.push(row);
      continue;
    }

    groups.push({
      number: groups.length + 1,
      ownerAddress,
      rows: [row],
    });
  }
  return groups;
}

function buildVisibleColumns(sheet: SheetWorkbookSheet, headerRow: SheetWorkbookRow): VisibleColumn[] {
  const columnMap = new Map(sheet.columns.map((column) => [column.index, column]));
  const headerCells = [...headerRow.cells].filter((cell) => cell.display.trim()).sort((left, right) => left.col - right.col);
  const stickyCount = Math.min(MAX_FROZEN_DATA_COLUMNS, Math.max(0, sheet.frozenColumns ?? 1));

  return headerCells.map((headerCell, visibleIndex) => {
    const label = headerCell.display.trim();
    const key = normalizeKey(label);
    const sheetColumn = columnMap.get(headerCell.col) ?? makeFallbackColumn(headerCell.col);
    const isKnown = KNOWN_COLUMN_KEYS.has(key);

    return {
      index: sheetColumn.index,
      letter: sheetColumn.letter,
      key,
      label,
      widthPx: isKnown ? null : Math.max(72, Math.min(340, toSheetColumnPixels(sheetColumn.width))),
      colClass: isKnown ? `sheet-col--${key}` : "sheet-col--default",
      frozen: visibleIndex < stickyCount,
    };
  });
}

function buildMergeLookups(sheet: SheetWorkbookSheet): MergeLookups {
  const ownerByCoveredCell = new Map<string, string>();
  const mergeByStartCell = new Map<string, { startRow: number; endRow: number; startCol: number; endCol: number }>();

  for (const merge of sheet.merges) {
    const startKey = `${merge.startRow}:${merge.startCol}`;
    mergeByStartCell.set(startKey, merge);

    for (let row = merge.startRow; row <= merge.endRow; row += 1) {
      for (let col = merge.startCol; col <= merge.endCol; col += 1) {
        if (row === merge.startRow && col === merge.startCol) {
          continue;
        }
        ownerByCoveredCell.set(`${row}:${col}`, startKey);
      }
    }
  }

  return {
    ownerByCoveredCell,
    mergeByStartCell,
  };
}

function buildNotesCollections(sheet: SheetWorkbookSheet) {
  const legendHeaderRow =
    sheet.rows.find((row) => normalizeCellText(getCellForColumn(row, 2)?.display) === "legend") ?? null;

  const titleCell = firstNonEmptyCell(sheet.rows.find((row) => row.index === 1) ?? null, [2, 3, 4]);
  const legendTitleCell = firstNonEmptyCell(legendHeaderRow, [2, 3, 4]);
  const title = titleCell?.display.trim() || "Notes";
  const legendTitle = legendTitleCell?.display.trim() || "Legend";

  const notes = sheet.rows
    .filter(
      (row) =>
        row.index > 1 &&
        (!legendHeaderRow || row.index < legendHeaderRow.index) &&
        !!getCellForColumn(row, 2)?.display.trim(),
    )
    .map(
      (row): NotesBlock => ({
        numberCell: getCellForColumn(row, 2),
        bodyCell: firstNonEmptyCell(row, [3, 4]),
      }),
    );

  const legend = legendHeaderRow
    ? sheet.rows
        .filter((row) => row.index > legendHeaderRow.index && !!getCellForColumn(row, 2)?.display.trim())
        .map(
          (row): LegendBlock => ({
            labelCell: getCellForColumn(row, 2),
            bodyCell: firstNonEmptyCell(row, [4, 3]),
          }),
        )
    : [];

  return {
    title,
    titleCell,
    legendTitle,
    legendTitleCell,
    notes,
    legend,
  };
}

function findSheetHeaderRow(sheet: SheetWorkbookSheet): SheetWorkbookRow {
  return (
    sheet.rows.find((row) => {
      const labels = row.cells.map((cell) => normalizeCellText(cell.display));
      return labels.includes("title") && labels.includes("best release");
    }) ??
    sheet.rows.find((row) => row.cells.filter((cell) => cell.display.trim()).length >= Math.min(4, sheet.columnCount)) ??
    sheet.rows[0] ?? {
      index: 1,
      cells: [],
    }
  );
}

function renderTableCellBody(cell: TableCell) {
  if (cell.column.key === "dual-audio") {
    return renderDualAudioCell(cell);
  }
  if (cell.column.key === "comparisons") {
    return renderComparisonCell(cell);
  }
  if (cell.column.key === "updated") {
    return renderUpdatedCell(cell);
  }
  return renderCellBody(cell.sourceCell);
}

function renderDualAudioCell(cell: TableCell) {
  const values = cell.display
    .split(/[|/]/g)
    .map((value) => value.trim())
    .filter(Boolean);

  if (values.length === 0) {
    return `<div class="sheet-cell-body"><span class="sheet-cell-muted">-</span></div>`;
  }

  return `<div class="sheet-cell-body"><div class="sheet-cell-text">${values.map((value) => escapeHtml(value)).join(" / ")}</div></div>`;
}

function renderComparisonCell(cell: TableCell) {
  const urls = extractUrls(cell.display);
  if (urls.length === 0) {
    const hasExplicitLinks = Boolean(
      safeExternalUrl(cell.sourceCell.hyperlink) ||
        cell.sourceCell.richText?.some((run) => Boolean(safeExternalUrl(run.hyperlink))),
    );
    if (hasExplicitLinks || cell.display.trim()) {
      return renderCellBody(cell.sourceCell);
    }
    return `<div class="sheet-cell-body"><span class="sheet-cell-muted">-</span></div>`;
  }

  const safeUrls = urls.map((url) => safeExternalUrl(url)).filter((url): url is string => Boolean(url));
  if (safeUrls.length === 0) {
    return renderCellBody(cell.sourceCell);
  }

  return compactHtml(`
    <div class="sheet-cell-body">
      <div class="sheet-links">
        ${safeUrls
          .map(
            (url) =>
              `<a class="sheet-links__item" href="${escapeHtml(url)}" target="_blank" rel="noreferrer" title="${escapeHtml(url)}">${escapeHtml(url)}</a>`,
          )
          .join("")}
      </div>
    </div>
  `);
}

function renderUpdatedCell(cell: TableCell) {
  if (!cell.display.trim()) {
    return `<div class="sheet-cell-body"><span class="sheet-cell-muted">-</span></div>`;
  }
  return renderCellBody(cell.sourceCell);
}

function renderCellBody(cell: SheetWorkbookCell) {
  const html = renderCellText(cell);
  if (!html) {
    return `<div class="sheet-cell-body"><span class="sheet-cell-muted">-</span></div>`;
  }

  return `<div class="sheet-cell-body" data-sheet-cell="${escapeHtml(cell.address)}"><div class="sheet-cell-text">${html}</div></div>`;
}

function renderPlainCellMarkup(cell: SheetWorkbookCell) {
  const html = renderCellText(cell);
  if (!html) {
    return `<span class="sheet-cell-muted">-</span>`;
  }
  return `<div class="sheet-cell-text" data-sheet-cell="${escapeHtml(cell.address)}">${html}</div>`;
}

function renderCellText(cell: SheetWorkbookCell) {
  const richTextHtml = cell.richText ? renderRichText(cell.richText, cell.hyperlink ?? null) : "";
  return richTextHtml || renderPlainText(cell.display, cell.hyperlink ?? null);
}

function renderRichText(richText: SheetWorkbookRichTextRun[], hyperlink: string | null) {
  const fullText = richText.map((run) => run.text).join("");
  const hasRunLevelHyperlinks = richText.some((run) => Boolean(run.hyperlink));
  const rendered = richText
    .map((run) => {
      const { style, className } = renderInlineRichTextAttrs(run);
      const runHref = safeExternalUrl(run.hyperlink);
      if (runHref) {
        const linkClasses = className ? `sheet-link ${className}` : "sheet-link";
        return `<a class="${linkClasses}" href="${escapeHtml(runHref)}" target="_blank" rel="noreferrer"${style ? ` style="${escapeHtml(style)}"` : ""}>${escapeHtml(run.text).replace(/\n/g, "<br />")}</a>`;
      }

      const linked = renderAutoLinkedText(run.text, style, className);
      if (linked) {
        return linked;
      }
      if (!style && !className) {
        return escapeHtml(run.text).replace(/\n/g, "<br />");
      }
      return `<span${className ? ` class="${className}"` : ""}${style ? ` style="${escapeHtml(style)}"` : ""}>${escapeHtml(run.text).replace(/\n/g, "<br />")}</span>`;
    })
    .join("");

  const safeHyperlink = safeExternalUrl(hyperlink);
  if (safeHyperlink && !hasRunLevelHyperlinks && !URL_PATTERN.test(fullText)) {
    URL_PATTERN.lastIndex = 0;
    return `<a class="sheet-link" href="${escapeHtml(safeHyperlink)}" target="_blank" rel="noreferrer">${rendered}</a>`;
  }

  URL_PATTERN.lastIndex = 0;
  return rendered;
}

function renderPlainText(text: string, hyperlink: string | null) {
  if (!text) {
    return "";
  }

  const linked = renderAutoLinkedText(text, "", "");
  if (linked) {
    return linked;
  }

  const safeHyperlink = safeExternalUrl(hyperlink);
  if (safeHyperlink) {
    return `<a class="sheet-link" href="${escapeHtml(safeHyperlink)}" target="_blank" rel="noreferrer">${escapeHtml(text).replace(/\n/g, "<br />")}</a>`;
  }

  return escapeHtml(text).replace(/\n/g, "<br />");
}

function renderAutoLinkedText(text: string, inlineStyle: string, className: string) {
  if (!URL_PATTERN.test(text)) {
    URL_PATTERN.lastIndex = 0;
    return "";
  }

  URL_PATTERN.lastIndex = 0;
  const escapedStyle = inlineStyle ? ` style="${escapeHtml(inlineStyle)}"` : "";
  const spanClass = className ? ` class="${className}"` : "";
  const linkClass = className ? `sheet-link ${className}` : "sheet-link";
  let html = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = URL_PATTERN.exec(text))) {
    const [rawUrl] = match;
    const { url, suffix } = splitTrailingUrlPunctuation(rawUrl);
    const safeUrl = safeExternalUrl(url);
    const before = text.slice(lastIndex, match.index);
    if (before) {
      html += `<span${spanClass}${escapedStyle}>${escapeHtml(before).replace(/\n/g, "<br />")}</span>`;
    }
    html += safeUrl
      ? `<a class="${linkClass}" href="${escapeHtml(safeUrl)}" target="_blank" rel="noreferrer"${escapedStyle}>${escapeHtml(url)}</a>`
      : escapeHtml(url);
    if (suffix) {
      html += `<span${spanClass}${escapedStyle}>${escapeHtml(suffix).replace(/\n/g, "<br />")}</span>`;
    }
    lastIndex = match.index + rawUrl.length;
  }

  const trailing = text.slice(lastIndex);
  if (trailing) {
    html += `<span${spanClass}${escapedStyle}>${escapeHtml(trailing).replace(/\n/g, "<br />")}</span>`;
  }

  URL_PATTERN.lastIndex = 0;
  return html;
}

function renderInlineRichTextAttrs(run: SheetWorkbookRichTextRun): { style: string; className: string } {
  const declarations: string[] = [];
  const classes: string[] = [];

  if (run.bold) {
    declarations.push("font-weight:700");
    classes.push("sheet-run--bold");
  }
  if (run.italic) {
    declarations.push("font-style:italic");
  }

  const safeColor = sanitizeHexColor(run.color);
  const isLinkColor = Boolean(safeColor && HYPERLINK_COLORS.has(safeColor));

  if (run.underline || run.strike) {
    const lines: string[] = [];
    if (run.underline && !isLinkColor) {
      lines.push("underline");
    }
    if (run.strike) {
      lines.push("line-through");
    }
    if (lines.length > 0) {
      declarations.push(`text-decoration-line:${lines.join(" ")}`);
    }
  }

  if (safeColor && !isLinkColor) {
    const darkColor = adaptSheetTextForDark(safeColor);
    if (darkColor) {
      declarations.push(`--sheet-run-light:${safeColor}`);
      declarations.push(`--sheet-run-dark:${darkColor}`);
      classes.push("sheet-run--colored");
    }
  }

  return {
    style: declarations.join(";"),
    className: classes.join(" "),
  };
}

function renderSheetWorkbookStyleDeclaration(style: SheetWorkbookCellStyle, isDark: boolean) {
  const declarations: string[] = [];
  const safeWeight = sanitizeFontWeight(style.fontWeight);
  const isBold = safeWeight !== null && safeWeight >= 600;
  if (safeWeight !== null) {
    declarations.push(`font-weight:${safeWeight}`);
  }
  if (style.italic) {
    declarations.push("font-style:italic");
  }

  const safeTextColor = sanitizeHexColor(style.textColor);
  const isLinkColor = Boolean(safeTextColor && HYPERLINK_COLORS.has(safeTextColor));

  if (style.underline || style.strike) {
    const lines: string[] = [];
    if (style.underline && !isLinkColor) {
      lines.push("underline");
    }
    if (style.strike) {
      lines.push("line-through");
    }
    if (lines.length > 0) {
      declarations.push(`text-decoration-line:${lines.join(" ")}`);
    }
  }

  const adaptedFill = adaptSheetFillForTheme(style.backgroundColor, isDark);

  if (isDark) {
    if (adaptedFill) {
      declarations.push(`background-color:${adaptedFill.background} !important`);
      if (safeTextColor && !isLinkColor && isChromaticHexColor(safeTextColor)) {
        const adaptedText = adaptSheetTextForDark(safeTextColor);
        declarations.push(`color:${adaptedText ?? adaptedFill.text} !important`);
      } else {
        declarations.push(`color:${isBold ? "#ffffff" : adaptedFill.text} !important`);
      }
    } else if (safeTextColor && !isLinkColor) {
      const adaptedText = adaptSheetTextForDark(safeTextColor);
      if (adaptedText) {
        declarations.push(`color:${adaptedText} !important`);
      } else if (isBold) {
        declarations.push(`color:var(--sheet-text-bold) !important`);
      }
    } else if (isBold) {
      declarations.push(`color:var(--sheet-text-bold) !important`);
    }
  } else {
    if (adaptedFill) {
      declarations.push(`background-color:${adaptedFill.background} !important`);
      if (safeTextColor && !isLinkColor && isChromaticHexColor(safeTextColor)) {
        declarations.push(`color:${safeTextColor} !important`);
      } else {
        declarations.push(`color:${adaptedFill.text} !important`);
      }
    } else if (safeTextColor && !isLinkColor) {
      declarations.push(`color:${safeTextColor} !important`);
    } else if (isBold) {
      declarations.push(`color:var(--sheet-text-bold) !important`);
    }
  }

  const safeHAlign = sanitizeHorizontalAlign(style.horizontalAlign);
  if (safeHAlign) {
    declarations.push(`text-align:${safeHAlign}`);
  }
  const safeVAlign = sanitizeVerticalAlign(style.verticalAlign);
  if (safeVAlign) {
    declarations.push(`vertical-align:${safeVAlign}`);
  }
  if (style.wrap) {
    declarations.push("white-space:pre-wrap");
  }
  return declarations.join(";");
}

function createBlankCell(rowIndex: number, column: VisibleColumn, sheet: SheetWorkbookSheet): SheetWorkbookCell {
  return {
    col: column.index,
    address: `${column.letter}${rowIndex}`,
    display: "",
    styleId: inferBlankStyleId(sheet),
  };
}

function inferBlankStyleId(sheet: SheetWorkbookSheet) {
  return sheet.rows[0]?.cells[0]?.styleId ?? 0;
}

function getCellForColumn(row: SheetWorkbookRow | null, columnIndex: number) {
  return row?.cells.find((cell) => cell.col === columnIndex) ?? null;
}

function firstNonEmptyCell(row: SheetWorkbookRow | null, columns: number[]) {
  for (const column of columns) {
    const cell = getCellForColumn(row, column);
    if (cell?.display.trim()) {
      return cell;
    }
  }
  return null;
}

function makeFallbackColumn(index: number): SheetWorkbookColumn {
  return {
    index,
    letter: toSheetColumnLetter(index),
    width: null,
  };
}

function toSheetColumnLetter(index: number) {
  let current = index;
  let result = "";
  while (current > 0) {
    const offset = (current - 1) % 26;
    result = String.fromCharCode(65 + offset) + result;
    current = Math.floor((current - 1) / 26);
  }
  return result || "A";
}

function normalizeKey(value: string) {
  return value.toLowerCase().replace(/[^\w]+/g, "-").replace(/^-+|-+$/g, "");
}

function normalizeCellText(value: string | null | undefined) {
  return String(value ?? "").trim().toLowerCase();
}

function extractUrls(value: string) {
  const matches = value.match(URL_PATTERN);
  return matches ? [...new Set(matches.map((raw) => splitTrailingUrlPunctuation(raw).url))] : [];
}

function splitTrailingUrlPunctuation(rawUrl: string): { url: string; suffix: string } {
  let url = rawUrl;
  let suffix = "";

  while (url.length > 0) {
    const last = url[url.length - 1];
    if (last === "." || last === "," || last === ";" || last === ":" || last === "!" || last === "?") {
      suffix = last + suffix;
      url = url.slice(0, -1);
      continue;
    }
    if (last === ")" && countChar(url, ")") > countChar(url, "(")) {
      suffix = last + suffix;
      url = url.slice(0, -1);
      continue;
    }
    if (last === "]" && countChar(url, "]") > countChar(url, "[")) {
      suffix = last + suffix;
      url = url.slice(0, -1);
      continue;
    }
    if (last === "}" && countChar(url, "}") > countChar(url, "{")) {
      suffix = last + suffix;
      url = url.slice(0, -1);
      continue;
    }
    break;
  }

  return { url, suffix };
}

function countChar(text: string, target: string): number {
  let total = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === target) {
      total += 1;
    }
  }
  return total;
}

function toSheetColumnPixels(width: number | null | undefined) {
  const source = typeof width === "number" && Number.isFinite(width) ? width : 12.63;
  return Math.max(44, Math.round(source * 7 + 5));
}

function compactHtml(value: string) {
  return value.replace(/>\s+</g, "><").trim();
}
