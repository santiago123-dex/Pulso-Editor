/** Acciones rápidas de IA sobre código seleccionado en Monaco (clic derecho → Explicar, Refactorizar, Pruebas, Corregir). */
import * as monaco from "monaco-editor";
import { t } from "./i18n";
import { rel } from "./workspace";

export type SelectionAiActionKind = "explain" | "refactor" | "tests" | "fix";

/** Construye un prompt estructurado con el fragmento de código, ruta y líneas exactas. */
export function buildSelectionAiPrompt(
  kind: SelectionAiActionKind,
  fileLabel: string,
  startLine: number,
  endLine: number,
  code: string,
  languageId = "",
): string {
  const header =
    kind === "explain"
      ? t("Explica claramente qué hace este fragmento de código:")
      : kind === "refactor"
        ? t("Refactoriza este fragmento para mejorar su claridad y mantenibilidad sin cambiar su comportamiento:")
        : kind === "tests"
          ? t("Escribe pruebas unitarias completas para este fragmento de código:")
          : t("Analiza este fragmento, detecta posibles errores o casos borde y propón la corrección:");
  const loc = fileLabel ? `${fileLabel} (L${startLine}-L${endLine})` : `L${startLine}-L${endLine}`;
  const lang = languageId && languageId !== "plaintext" ? languageId : "";
  return `${header}\n\n\`${loc}\`\n\`\`\`${lang}\n${code.trimEnd()}\n\`\`\``;
}

let initialized = false;

/** Registra las acciones contextuales de IA en todos los editores Monaco. */
export function initAiSelectionActions(onPrompt: (prompt: string) => void): void {
  if (initialized || typeof monaco?.editor?.addEditorAction !== "function") return;
  initialized = true;

  const specs: Array<{ id: string; kind: SelectionAiActionKind; label: string; order: number }> = [
    { id: "pulso.ai.explainSelection", kind: "explain", label: t("Pulso IA: Explicar selección"), order: 1 },
    { id: "pulso.ai.refactorSelection", kind: "refactor", label: t("Pulso IA: Refactorizar selección"), order: 2 },
    { id: "pulso.ai.testsSelection", kind: "tests", label: t("Pulso IA: Generar pruebas"), order: 3 },
    { id: "pulso.ai.fixSelection", kind: "fix", label: t("Pulso IA: Corregir errores"), order: 4 },
  ];

  for (const spec of specs) {
    monaco.editor.addEditorAction({
      id: spec.id,
      label: spec.label,
      precondition: "editorHasSelection",
      contextMenuGroupId: "9_cutcopypaste",
      contextMenuOrder: 10 + spec.order,
      run(editor: monaco.editor.ICodeEditor) {
        const model = editor.getModel();
        const sel = editor.getSelection();
        if (!model || !sel || sel.isEmpty()) return;
        const selected = model.getValueInRange(sel);
        if (!selected.trim()) return;
        const path = model.uri?.scheme === "file" ? rel(model.uri.fsPath || model.uri.path) : "";
        const prompt = buildSelectionAiPrompt(spec.kind, path, sel.startLineNumber, sel.endLineNumber, selected, model.getLanguageId());
        onPrompt(prompt);
      },
    });
  }
}
