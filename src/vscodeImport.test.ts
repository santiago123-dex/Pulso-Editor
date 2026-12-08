import { describe, expect, it } from "vitest";
import { mapVsCodeSettings } from "./vscodeImport";

describe("vscodeImport", () => {
  it("maps JSONC VS Code settings with clamping and booleans", () => {
    const raw = `{
      // Comentario estilo VS Code
      "editor.fontSize": 16,
      "editor.tabSize": 4,
      "editor.insertSpaces": false,
      "editor.wordWrap": "on",
      "editor.minimap.enabled": false,
      "editor.fontLigatures": true,
      "editor.formatOnSave": true,
      "editor.stickyScroll.enabled": true,
      "editor.bracketPairColorization.enabled": true,
      "editor.cursorSmoothCaretAnimation": "on",
      "files.trimTrailingWhitespace": true,
      "files.insertFinalNewline": true,
      "files.autoSave": "afterDelay",
      "terminal.integrated.fontSize": 40,
    }`;
    expect(mapVsCodeSettings(raw)).toEqual({
      fontSize: 16,
      tabSize: 4,
      insertSpaces: false,
      wordWrap: true,
      minimap: false,
      ligatures: true,
      formatOnSave: true,
      stickyScroll: true,
      bracketPairColorization: true,
      smoothCaret: true,
      trimTrailingWhitespace: true,
      insertFinalNewline: true,
      autoSave: true,
      terminalFontSize: 28,
    });
  });

  it("returns empty patch on invalid or empty JSONC", () => {
    expect(mapVsCodeSettings("")).toEqual({});
    expect(mapVsCodeSettings("not valid json")).toEqual({});
  });
});
