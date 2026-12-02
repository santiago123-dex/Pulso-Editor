/** Configuración por proyecto (.pulso/settings.json + .editorconfig) y exportación/importación segura. */
import type { Settings } from "./settings";

const PROJECT_BOOL_KEYS = [
  "wordWrap",
  "formatOnSave",
  "autoSave",
  "insertSpaces",
  "trimTrailingWhitespace",
  "insertFinalNewline",
  "stickyScroll",
  "lineNumbers",
  "minimap",
  "bracketPairColorization",
  "renderIndentGuides",
  "scrollBeyondLastLine",
] as const;

const EXPORTABLE_STR_KEYS = [
  "language",
  "theme",
  "accent",
  "fontFamily",
  "syntaxTheme",
  "cursorStyle",
  "cursorBlinking",
  "terminalShell",
  "terminalFont",
  "terminalScheme",
  "terminalCursor",
  "boardProgressLabel",
] as const;

const EXPORTABLE_BOOL_KEYS = [...PROJECT_BOOL_KEYS, "ligatures", "whitespace", "smoothCaret", "inlineAiEnabled", "aiHandoff"] as const;

/** Extrae ajustes comunes de la sección `[*]` de un archivo `.editorconfig`. */
export function parseEditorConfig(raw: string): Partial<Settings> {
  const out: Partial<Settings> = {};
  let inGlobal = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(";")) continue;
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      const sec = trimmed.slice(1, -1).trim();
      inGlobal = sec === "*";
      continue;
    }
    if (!inGlobal) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim().toLowerCase();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .toLowerCase();
    if (key === "indent_size" || key === "tab_width") {
      const n = Number.parseInt(val, 10);
      if (Number.isFinite(n) && n >= 1 && n <= 8) out.tabSize = n;
    } else if (key === "indent_style") {
      if (val === "space") out.insertSpaces = true;
      else if (val === "tab") out.insertSpaces = false;
    } else if (key === "trim_trailing_whitespace") {
      if (val === "true") out.trimTrailingWhitespace = true;
      else if (val === "false") out.trimTrailingWhitespace = false;
    } else if (key === "insert_final_newline") {
      if (val === "true") out.insertFinalNewline = true;
      else if (val === "false") out.insertFinalNewline = false;
    }
  }
  return out;
}

/** Valida y filtra únicamente ajustes seguros de `.pulso/settings.json`. */
export function parseProjectSettings(raw: string): Partial<Settings> {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const src = obj as Record<string, unknown>;
  const out: Partial<Settings> = {};

  for (const key of PROJECT_BOOL_KEYS) {
    if (typeof src[key] === "boolean") {
      (out as Record<string, unknown>)[key] = src[key];
    }
  }
  if (typeof src.tabSize === "number" && Number.isInteger(src.tabSize) && src.tabSize >= 1 && src.tabSize <= 8) {
    out.tabSize = src.tabSize;
  }
  if (typeof src.fontSize === "number" && Number.isInteger(src.fontSize) && src.fontSize >= 9 && src.fontSize <= 32) {
    out.fontSize = src.fontSize;
  }
  if (src.cursorStyle === "line" || src.cursorStyle === "block" || src.cursorStyle === "underline") {
    out.cursorStyle = src.cursorStyle;
  }
  if (
    src.cursorBlinking === "blink" ||
    src.cursorBlinking === "smooth" ||
    src.cursorBlinking === "phase" ||
    src.cursorBlinking === "solid"
  ) {
    out.cursorBlinking = src.cursorBlinking;
  }
  return out;
}

/** Combina configuración global + .editorconfig + .pulso/settings.json con prioridad creciente. */
export function mergeEffectiveSettings(global: Settings, editorConfig?: Partial<Settings>, project?: Partial<Settings>): Settings {
  return {
    ...global,
    ...(editorConfig ?? {}),
    ...(project ?? {}),
  };
}

/** Serializa la configuración del usuario en JSON portable limpio. */
export function serializeSettingsForExport(s: Settings): string {
  const payload: Record<string, unknown> = {
    v: s.v,
    fontSize: s.fontSize,
    tabSize: s.tabSize,
    terminalFontSize: s.terminalFontSize,
    keybindings: s.keybindings,
  };
  for (const k of EXPORTABLE_STR_KEYS) payload[k] = s[k];
  for (const k of EXPORTABLE_BOOL_KEYS) payload[k] = s[k];
  return JSON.stringify(payload, null, 2);
}

/** Valida un JSON importado de configuración antes de fusionarlo con `state.settings`. */
export function parseImportedSettings(raw: string): Partial<Settings> {
  const obj = JSON.parse(raw) as unknown;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error("JSON de configuración no válido");
  }
  const src = obj as Record<string, unknown>;
  const out: Partial<Settings> = parseProjectSettings(raw);

  for (const k of EXPORTABLE_BOOL_KEYS) {
    if (typeof src[k] === "boolean") (out as Record<string, unknown>)[k] = src[k];
  }
  for (const k of EXPORTABLE_STR_KEYS) {
    if (typeof src[k] === "string") {
      if (k === "language" && !["auto", "es", "en"].includes(src[k])) continue;
      if (k === "cursorStyle" && !["line", "block", "underline"].includes(src[k])) continue;
      if (k === "cursorBlinking" && !["blink", "smooth", "phase", "solid"].includes(src[k])) continue;
      if (k === "terminalCursor" && !["block", "bar", "underline"].includes(src[k])) continue;
      (out as Record<string, unknown>)[k] = src[k];
    }
  }
  if (
    typeof src.terminalFontSize === "number" &&
    Number.isInteger(src.terminalFontSize) &&
    src.terminalFontSize >= 0 &&
    src.terminalFontSize <= 32
  ) {
    out.terminalFontSize = src.terminalFontSize;
  }
  return out;
}

export type QuickProfileId = "dev" | "presentation" | "minimal";

export const QUICK_PROFILES: Record<QuickProfileId, Partial<Settings>> = {
  dev: {
    fontSize: 14,
    minimap: true,
    wordWrap: false,
    lineNumbers: true,
    stickyScroll: true,
    renderIndentGuides: true,
    bracketPairColorization: true,
  },
  presentation: {
    fontSize: 18,
    minimap: false,
    wordWrap: true,
    lineNumbers: true,
    stickyScroll: true,
    renderIndentGuides: true,
  },
  minimal: {
    fontSize: 13,
    minimap: false,
    wordWrap: true,
    lineNumbers: false,
    whitespace: false,
    stickyScroll: false,
    renderIndentGuides: false,
  },
};
