import { describe, expect, it } from "vitest";
import { DEFAULTS } from "./settings";
import {
  mergeEffectiveSettings,
  parseEditorConfig,
  parseImportedSettings,
  parseProjectSettings,
  QUICK_PROFILES,
  serializeSettingsForExport,
} from "./projectSettings";

describe("projectSettings", () => {
  it("interpreta ajustes globales [*] de .editorconfig", () => {
    const raw = `
root = true

[*]
indent_style = tab
indent_size = 4
trim_trailing_whitespace = true
insert_final_newline = true

[*.md]
trim_trailing_whitespace = false
`;
    expect(parseEditorConfig(raw)).toEqual({
      insertSpaces: false,
      tabSize: 4,
      trimTrailingWhitespace: true,
      insertFinalNewline: true,
    });
  });

  it("valida .pulso/settings.json y descarta claves fuera de rango o desconocidas", () => {
    const parsed = parseProjectSettings(
      JSON.stringify({
        tabSize: 4,
        wordWrap: true,
        stickyScroll: false,
        fontSize: 999,
        cursorStyle: "block",
        arbitraryEvilKey: "nope",
      }),
    );
    expect(parsed).toEqual({
      tabSize: 4,
      wordWrap: true,
      stickyScroll: false,
      cursorStyle: "block",
    });
  });

  it("fusiona global < .editorconfig < .pulso/settings.json en orden de prioridad", () => {
    const eff = mergeEffectiveSettings(
      DEFAULTS,
      { tabSize: 4, trimTrailingWhitespace: true },
      { tabSize: 2, wordWrap: true },
    );
    expect(eff.tabSize).toBe(2);
    expect(eff.trimTrailingWhitespace).toBe(true);
    expect(eff.wordWrap).toBe(true);
  });

  it("exporta e importa configuraciones portables validando tipos", () => {
    const custom = { ...DEFAULTS, ...QUICK_PROFILES.presentation, cursorStyle: "underline" as const };
    const json = serializeSettingsForExport(custom);
    const back = parseImportedSettings(json);
    expect(back.fontSize).toBe(18);
    expect(back.minimap).toBe(false);
    expect(back.wordWrap).toBe(true);
    expect(back.cursorStyle).toBe("underline");
  });
});
