export type AdaptedSheetFill = {
  background: string;
  text: string;
  chromatic: boolean;
};

export function sanitizeHexColor(value: unknown): string | null;
export function normalizeWorkbookArgbColor(value: unknown): string | null;
export function sanitizeHorizontalAlign(value: unknown): string | null;
export function sanitizeVerticalAlign(value: unknown): string | null;
export function sanitizeFontWeight(value: unknown): number | null;
export function sanitizeFontSizePt(value: unknown): number | null;
export function sanitizeSheetFontFamily(name: unknown): string | null;
export function adaptSheetFillForTheme(value: unknown, isDark: boolean): AdaptedSheetFill | null;
export function adaptSheetTextForDark(value: unknown): string | null;
export function isChromaticHexColor(value: unknown): boolean;
