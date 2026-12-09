const HEX_COLOR_6 = /^#[0-9a-f]{6}$/i;
const HEX_COLOR_3 = /^#[0-9a-f]{3}$/i;
const ARGB_HEX = /^[0-9a-f]{6}([0-9a-f]{2})?$/i;

const ALLOWED_HORIZONTAL_ALIGNS = new Set(["left", "center", "right", "justify", "start", "end"]);
const ALLOWED_VERTICAL_ALIGNS = new Set(["top", "middle", "bottom", "baseline"]);

export function sanitizeHexColor(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (HEX_COLOR_6.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (HEX_COLOR_3.test(trimmed)) {
    const [, r, g, b] = trimmed.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

export function normalizeWorkbookArgbColor(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!ARGB_HEX.test(trimmed)) {
    return null;
  }
  const hex = trimmed.length === 8 ? trimmed.slice(2) : trimmed;
  return `#${hex.toLowerCase()}`;
}

export function sanitizeHorizontalAlign(value) {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return ALLOWED_HORIZONTAL_ALIGNS.has(normalized) ? normalized : null;
}

export function sanitizeVerticalAlign(value) {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return ALLOWED_VERTICAL_ALIGNS.has(normalized) ? normalized : null;
}

export function sanitizeFontWeight(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 100 || num > 900) {
    return null;
  }
  return num;
}

export function sanitizeFontSizePt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return Math.min(72, Math.max(6, Math.round(num * 100) / 100));
}

export function sanitizeSheetFontFamily(name) {
  if (typeof name !== "string") {
    return null;
  }
  const cleaned = name.replace(/[^A-Za-z0-9 -]/g, "").replace(/\s+/g, " ").trim().slice(0, 64);
  if (!cleaned) {
    return null;
  }
  if (cleaned === "Roboto") {
    return `"Roboto","Helvetica Neue",Arial,sans-serif`;
  }
  if (cleaned === "Lexend Deca") {
    return `"Lexend Deca","Roboto","Helvetica Neue",Arial,sans-serif`;
  }
  if (cleaned === "Arial") {
    return `Arial,"Helvetica Neue",sans-serif`;
  }
  return `"${cleaned}","Roboto","Helvetica Neue",Arial,sans-serif`;
}
