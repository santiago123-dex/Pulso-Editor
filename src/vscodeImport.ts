/** Importación en 1 clic de ajustes del editor desde VS Code (`settings.json`). */
import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";
import { commit, state, type Settings } from "./settings";
import { parseJsonc } from "./themes";
import { setStatus } from "./ui";

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n)));

/** Traduce las claves más usadas de `settings.json` de VS Code a ajustes nativos de Pulso. */
export function mapVsCodeSettings(rawJsonc: string): Partial<Settings> {
  if (!rawJsonc.trim()) return {};
  let parsed: Record<string, unknown>;
  try {
    const val = parseJsonc(rawJsonc);
    if (!val || typeof val !== "object" || Array.isArray(val)) return {};
    parsed = val as Record<string, unknown>;
  } catch {
    return {};
  }

  const out: Partial<Settings> = {};
  if (typeof parsed["editor.fontSize"] === "number" && Number.isFinite(parsed["editor.fontSize"])) {
    out.fontSize = clamp(parsed["editor.fontSize"], 10, 28);
  }
  if (typeof parsed["editor.tabSize"] === "number" && Number.isFinite(parsed["editor.tabSize"])) {
    out.tabSize = clamp(parsed["editor.tabSize"], 1, 8);
  }
  if (typeof parsed["editor.insertSpaces"] === "boolean") {
    out.insertSpaces = parsed["editor.insertSpaces"];
  }
  if (typeof parsed["editor.wordWrap"] === "string") {
    out.wordWrap = parsed["editor.wordWrap"] !== "off";
  }
  if (typeof parsed["editor.minimap.enabled"] === "boolean") {
    out.minimap = parsed["editor.minimap.enabled"];
  }
  if (typeof parsed["editor.fontLigatures"] === "boolean") {
    out.ligatures = parsed["editor.fontLigatures"];
  }
  if (typeof parsed["editor.formatOnSave"] === "boolean") {
    out.formatOnSave = parsed["editor.formatOnSave"];
  }
  if (typeof parsed["editor.stickyScroll.enabled"] === "boolean") {
    out.stickyScroll = parsed["editor.stickyScroll.enabled"];
  }
  if (typeof parsed["editor.bracketPairColorization.enabled"] === "boolean") {
    out.bracketPairColorization = parsed["editor.bracketPairColorization.enabled"];
  }
  if (typeof parsed["editor.cursorSmoothCaretAnimation"] === "string") {
    out.smoothCaret = parsed["editor.cursorSmoothCaretAnimation"] !== "off";
  }
  if (typeof parsed["files.trimTrailingWhitespace"] === "boolean") {
    out.trimTrailingWhitespace = parsed["files.trimTrailingWhitespace"];
  }
  if (typeof parsed["files.insertFinalNewline"] === "boolean") {
    out.insertFinalNewline = parsed["files.insertFinalNewline"];
  }
  if (typeof parsed["files.autoSave"] === "string") {
    out.autoSave = parsed["files.autoSave"] !== "off";
  }
  if (typeof parsed["terminal.integrated.fontSize"] === "number" && Number.isFinite(parsed["terminal.integrated.fontSize"])) {
    out.terminalFontSize = clamp(parsed["terminal.integrated.fontSize"], 10, 28);
  }
  return out;
}

/** Lee `settings.json` de VS Code mediante Rust y aplica los ajustes compatibles en Pulso. */
export async function importVsCodeSettings(): Promise<number> {
  try {
    const raw = await invoke<string | null>("read_vscode_user_settings");
    if (!raw) {
      setStatus(t("No se encontró settings.json de VS Code en este equipo"), 4000);
      return 0;
    }
    const patch = mapVsCodeSettings(raw);
    const keys = Object.keys(patch) as (keyof Settings)[];
    if (!keys.length) {
      setStatus(t("No se encontraron ajustes compatibles en settings.json de VS Code"), 4000);
      return 0;
    }
    Object.assign(state.settings, patch);
    commit();
    setStatus(t("Importados {n} ajuste(s) desde VS Code", { n: keys.length }), 4000);
    return keys.length;
  } catch (err) {
    setStatus(t("No se pudieron importar los ajustes de VS Code: {error}", { error: String(err) }), 5000);
    return 0;
  }
}
