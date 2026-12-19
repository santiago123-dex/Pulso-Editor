/**
 * Ejecutor de pruebas directo desde el editor (CodeLens inline `▶ Ejecutar pruebas`).
 * Detecta bloques de prueba en JS/TS (Vitest/Jest), Rust (`#[test]`), Python (`def test_`) y Go (`func Test`).
 */
import * as monaco from "monaco-editor";
import { t } from "./i18n";
import { baseName } from "./util";

export interface InlineTestBlock {
  line: number;
  title: string;
}

/** Determina si una ruta corresponde a un archivo de pruebas soportado. */
export function isTestFilePath(path: string): boolean {
  const name = baseName(path).toLowerCase();
  return (
    /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(name) ||
    /^test_.*\.py$/.test(name) ||
    /_test\.py$/.test(name) ||
    /_test\.go$/.test(name) ||
    name === "tests.rs" ||
    /_tests?\.rs$/.test(name)
  );
}

/** Extrae las líneas donde comienzan suites o pruebas individuales para mostrar CodeLens inline. */
export function findInlineTestBlocks(text: string, path: string): InlineTestBlock[] {
  const lines = text.split(/\r?\n/);
  const limit = Math.min(lines.length, 4000);
  const low = path.toLowerCase();
  const out: InlineTestBlock[] = [];

  for (let i = 0; i < limit; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    if (low.endsWith(".rs")) {
      if (/^\s*#\[(?:tokio::)?test\]/.test(line)) {
        const next = lines[i + 1] ?? "";
        const fnMatch = /fn\s+([A-Za-z_]\w*)/.exec(next);
        out.push({ line: lineNo, title: fnMatch ? fnMatch[1] : "test" });
      }
      continue;
    }

    if (low.endsWith(".py")) {
      const m = /^\s*(?:async\s+)?def\s+(test_[A-Za-z0-9_]*)\s*\(/.exec(line);
      if (m) out.push({ line: lineNo, title: m[1] });
      continue;
    }

    if (low.endsWith(".go")) {
      const m = /^\s*func\s+(Test[A-Za-z0-9_]*)\s*\(/.exec(line);
      if (m) out.push({ line: lineNo, title: m[1] });
      continue;
    }

    // JS / TS (Vitest / Jest / Node test runner)
    const m = /^\s*(?:describe|it|test)(?:\.(?:only|skip|concurrent))?\(\s*["'`]([^"'`]+)["'`]/.exec(line);
    if (m) out.push({ line: lineNo, title: m[1] });
  }

  return out;
}

let registered = false;

/** Registra CodeLens `▶ Ejecutar pruebas` en archivos de prueba dentro de Monaco. */
export function initInlineTestLens(onRunFile: (filePath: string) => void): void {
  if (
    registered ||
    typeof monaco?.languages?.registerCodeLensProvider !== "function" ||
    typeof monaco?.editor?.registerCommand !== "function"
  ) {
    return;
  }
  registered = true;

  const cmdId = "pulso.tests.runInlineFile";
  monaco.editor.registerCommand(cmdId, (_accessor, filePath: string) => {
    if (filePath) onRunFile(filePath);
  });

  monaco.languages.registerCodeLensProvider("*", {
    provideCodeLenses(model) {
      if (model.uri.scheme !== "file") return { lenses: [], dispose() {} };
      const filePath = model.uri.fsPath || model.uri.path;
      const text = model.getValue();
      const blocks = findInlineTestBlocks(text, filePath);
      if (!isTestFilePath(filePath) && !blocks.length) return { lenses: [], dispose() {} };

      const lenses: monaco.languages.CodeLens[] = [];
      const targets = blocks.length ? blocks : [{ line: 1, title: baseName(filePath) }];
      for (let i = 0; i < targets.length; i++) {
        const blk = targets[i];
        lenses.push({
          range: new monaco.Range(blk.line, 1, blk.line, 1),
          command: {
            id: cmdId,
            title: i === 0 ? `▶ ${t("Ejecutar pruebas del archivo")}` : `▶ ${t("Ejecutar")}`,
            arguments: [filePath],
          },
        });
      }
      return { lenses, dispose() {} };
    },
  });
}
