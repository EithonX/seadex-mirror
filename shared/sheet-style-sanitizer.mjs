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

export function adaptSheetFillForTheme(value, isDark) {
  const hex = sanitizeHexColor(value);
  if (!hex) {
    return null;
  }

  const rgb = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);

  if (isDark) {
    if (l >= 0.94 && s <= 0.12) {
      return null;
    }
    if (s < 0.1) {
      const darkLightness = clamp(0.14, 0.3 - (l - 0.5) * 0.22, 0.24);
      return {
        background: hslToHex(240, 0.06, darkLightness),
        text: "#f4f4f5",
        chromatic: false,
      };
    }

    const bgSaturation = clamp(0.46, s * 0.92, 0.68);
    const bgLightness = h >= 42 && h <= 170 ? 0.22 : 0.26;

    return {
      background: hslToHex(h, bgSaturation, bgLightness),
      text: hslToHex(h, 0.18, 0.96),
      chromatic: true,
    };
  }

  if (l >= 0.96 && s <= 0.1) {
    return null;
  }

  const luminance = relativeLuminance(rgb.r, rgb.g, rgb.b);
  return {
    background: hex,
    text: luminance < 0.18 ? "#ffffff" : "#18181b",
    chromatic: s >= 0.1,
  };
}

export function adaptSheetTextForDark(value) {
  const hex = sanitizeHexColor(value);
  if (!hex) {
    return null;
  }

  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);

  if (l <= 0.18 && s <= 0.15) {
    return null;
  }

  if (s < 0.1) {
    const lifted = l < 0.65 ? 1 - l : l;
    return hslToHex(240, 0.05, clamp(0.68, lifted, 0.88));
  }

  const saturation = clamp(0.68, s, 0.92);
  const minLightness = h >= 205 && h <= 295 ? 0.74 : 0.68;
  const lightness = clamp(minLightness, l, 0.84);
  return hslToHex(h, saturation, lightness);
}

export function isChromaticHexColor(value) {
  const hex = sanitizeHexColor(value);
  if (!hex) {
    return false;
  }
  const { r, g, b } = hexToRgb(hex);
  const { s, l } = rgbToHsl(r, g, b);
  return s >= 0.15 && l > 0.08 && l < 0.94;
}

function hexToRgb(hex) {
  const clean = hex.slice(1);
  return {
    r: Number.parseInt(clean.slice(0, 2), 16) / 255,
    g: Number.parseInt(clean.slice(2, 4), 16) / 255,
    b: Number.parseInt(clean.slice(4, 6), 16) / 255,
  };
}

function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h;
  if (max === r) {
    h = (g - b) / delta + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / delta + 2;
  } else {
    h = (r - g) / delta + 4;
  }
  return { h: (h * 60) % 360, s, l };
}

function hslToHex(h, s, l) {
  if (s === 0) {
    const channel = toHexByte(l);
    return `#${channel}${channel}${channel}`;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = ((h % 360) + 360) % 360 / 360;
  return `#${toHexByte(hueToChannel(p, q, hk + 1 / 3))}${toHexByte(hueToChannel(p, q, hk))}${toHexByte(hueToChannel(p, q, hk - 1 / 3))}`;
}

function hueToChannel(p, q, t) {
  let wrapped = t;
  if (wrapped < 0) wrapped += 1;
  if (wrapped > 1) wrapped -= 1;
  if (wrapped < 1 / 6) return p + (q - p) * 6 * wrapped;
  if (wrapped < 1 / 2) return q;
  if (wrapped < 2 / 3) return p + (q - p) * (2 / 3 - wrapped) * 6;
  return p;
}

function toHexByte(unit) {
  return Math.max(0, Math.min(255, Math.round(unit * 255)))
    .toString(16)
    .padStart(2, "0");
}

function relativeLuminance(r, g, b) {
  const linear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.722 * linear(b);
}

function clamp(min, value, max) {
  return Math.max(min, Math.min(max, value));
}
