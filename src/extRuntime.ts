/** Runtime en vivo para extensiones integradas (snippets, temas, resaltador TODO/FIXME y vista previa de colores). */
import * as monaco from "monaco-editor";
import { BUILTIN_EXTENSIONS, loadBuiltinState, type BuiltinExtension } from "./extBuiltins";
import { THEMES } from "./themes";

export interface TodoMatch {
  tag: "TODO" | "FIXME" | "BUG" | "HACK" | "NOTE";
  line: number;
  startCol: number;
  endCol: number;
}

export interface ParsedColorMatch {
  line: number;
  startCol: number;
  endCol: number;
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

const TODO_RE = /\b(TODO|FIXME|BUG|HACK|NOTE)\b(?=:|\s|\(|$)/g;
const COLOR_RE =
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)/g;

/** Función pura para detectar etiquetas TODO/FIXME/BUG/HACK/NOTE en líneas de código. */
export function findTodoMatches(text: string): TodoMatch[] {
  const out: TodoMatch[] = [];
  const lines = text.split(/\r?\n/);
  // Limitar a 8.000 líneas para mantener el editor instantáneo en archivos gigantes.
  const limit = Math.min(lines.length, 8000);
  for (let i = 0; i < limit; i++) {
    const line = lines[i];
    if (!/(?:TODO|FIXME|BUG|HACK|NOTE)/.test(line)) continue;
    TODO_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TODO_RE.exec(line)) !== null) {
      out.push({
        tag: m[1] as TodoMatch["tag"],
        line: i + 1,
        startCol: m.index + 1,
        endCol: m.index + m[1].length + 1,
      });
    }
  }
  return out;
}

/** Función pura para detectar colores #hex y rgb()/rgba() en texto. */
export function findColorMatches(text: string): ParsedColorMatch[] {
  const out: ParsedColorMatch[] = [];
  const lines = text.split(/\r?\n/);
  const limit = Math.min(lines.length, 6000);
  for (let i = 0; i < limit; i++) {
    const line = lines[i];
    if (!line.includes("#") && !line.includes("rgb")) continue;
    COLOR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = COLOR_RE.exec(line)) !== null) {
      const raw = m[0];
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 1;
      if (raw.startsWith("#")) {
        const hex = raw.slice(1);
        if (hex.length === 3) {
          r = parseInt(hex[0] + hex[0], 16) / 255;
          g = parseInt(hex[1] + hex[1], 16) / 255;
          b = parseInt(hex[2] + hex[2], 16) / 255;
        } else if (hex.length === 6 || hex.length === 8) {
          r = parseInt(hex.slice(0, 2), 16) / 255;
          g = parseInt(hex.slice(2, 4), 16) / 255;
          b = parseInt(hex.slice(4, 6), 16) / 255;
          if (hex.length === 8) a = parseInt(hex.slice(6, 8), 16) / 255;
        }
      } else {
        r = Math.min(255, Number(m[1])) / 255;
        g = Math.min(255, Number(m[2])) / 255;
        b = Math.min(255, Number(m[3])) / 255;
        a = m[4] !== undefined ? Math.min(1, Math.max(0, Number(m[4]))) : 1;
      }
      out.push({
        line: i + 1,
        startCol: m.index + 1,
        endCol: m.index + raw.length + 1,
        red: r,
        green: g,
        blue: b,
        alpha: a,
      });
    }
  }
  return out;
}

function toHex2(n: number): string {
  return Math.round(Math.min(1, Math.max(0, n)) * 255)
    .toString(16)
    .padStart(2, "0");
}

const activeDisposables = new Map<string, monaco.IDisposable[]>();
const todoDecorations = new WeakMap<monaco.editor.ICodeEditor, monaco.editor.IEditorDecorationsCollection>();
const trackedEditors = new Set<monaco.editor.ICodeEditor>();
let todoEnabled = false;
let editorWatcherBound = false;

function refreshEditorTodos(ed: monaco.editor.ICodeEditor) {
  const model = ed.getModel();
  let col = todoDecorations.get(ed);
  if (!col) {
    col = ed.createDecorationsCollection();
    todoDecorations.set(ed, col);
  }
  if (!todoEnabled || !model) {
    col.clear();
    return;
  }
  const matches = findTodoMatches(model.getValue());
  col.set(
    matches.map((m) => ({
      range: new monaco.Range(m.line, m.startCol, m.line, m.endCol),
      options: {
        inlineClassName: `pulso-todo-tag pulso-todo-${m.tag.toLowerCase()}`,
      },
    })),
  );
}

function bindEditor(ed: monaco.editor.ICodeEditor) {
  if (trackedEditors.has(ed)) return;
  trackedEditors.add(ed);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => refreshEditorTodos(ed), 180);
  };
  const d1 = ed.onDidChangeModelContent(schedule);
  const d2 = ed.onDidChangeModel(() => refreshEditorTodos(ed));
  const d3 = ed.onDidDispose(() => {
    if (timer) clearTimeout(timer);
    d1.dispose();
    d2.dispose();
    d3.dispose();
    trackedEditors.delete(ed);
  });
  refreshEditorTodos(ed);
}

function ensureEditorWatcher() {
  if (editorWatcherBound) return;
  editorWatcherBound = true;
  if (typeof monaco?.editor?.getEditors === "function") {
    for (const ed of monaco.editor.getEditors()) bindEditor(ed);
  }
  if (typeof monaco?.editor?.onDidCreateEditor === "function") {
    monaco.editor.onDidCreateEditor((ed) => bindEditor(ed));
  }
}

function deactivateBuiltin(ext: BuiltinExtension) {
  const list = activeDisposables.get(ext.id);
  if (list) {
    for (const d of list) d.dispose();
    activeDisposables.delete(ext.id);
  }
  if (ext.kind === "themes" && ext.themes) {
    for (const id of Object.keys(ext.themes)) {
      delete THEMES[id];
    }
  }
  if (ext.kind === "todo-highlighter") {
    todoEnabled = false;
    for (const ed of trackedEditors) refreshEditorTodos(ed);
  }
}

function activateBuiltin(ext: BuiltinExtension) {
  deactivateBuiltin(ext);
  const disposables: monaco.IDisposable[] = [];

  if (ext.kind === "themes" && ext.themes) {
    for (const [id, theme] of Object.entries(ext.themes)) {
      THEMES[id] = theme;
    }
  } else if (
    ext.kind === "snippets" &&
    ext.languages &&
    ext.snippets &&
    typeof monaco?.languages?.registerCompletionItemProvider === "function"
  ) {
    const snippets = ext.snippets;
    for (const lang of ext.languages) {
      disposables.push(
        monaco.languages.registerCompletionItemProvider(lang, {
          provideCompletionItems(model, position) {
            const word = model.getWordUntilPosition(position);
            const range = {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: word.startColumn,
              endColumn: word.endColumn,
            };
            return {
              suggestions: snippets.map((s) => ({
                label: s.prefix,
                kind: monaco.languages.CompletionItemKind.Snippet,
                detail: `${s.label} (Pulso)`,
                documentation: s.description,
                insertText: s.body,
                insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                range,
              })),
            };
          },
        }),
      );
    }
  } else if (ext.kind === "todo-highlighter") {
    todoEnabled = true;
    ensureEditorWatcher();
    for (const ed of trackedEditors) refreshEditorTodos(ed);
  } else if (ext.kind === "color-preview" && typeof monaco?.languages?.registerColorProvider === "function") {
    const colorLangs = ["css", "scss", "less", "html", "typescript", "javascript", "json"];
    for (const lang of colorLangs) {
      disposables.push(
        monaco.languages.registerColorProvider(lang, {
          provideDocumentColors(model) {
            return findColorMatches(model.getValue()).map((c) => ({
              color: { red: c.red, green: c.green, blue: c.blue, alpha: c.alpha },
              range: new monaco.Range(c.line, c.startCol, c.line, c.endCol),
            }));
          },
          provideColorPresentations(_model, colorInfo) {
            const { red, green, blue, alpha } = colorInfo.color;
            const hex =
              alpha < 0.999
                ? `#${toHex2(red)}${toHex2(green)}${toHex2(blue)}${toHex2(alpha)}`
                : `#${toHex2(red)}${toHex2(green)}${toHex2(blue)}`;
            const rgb =
              alpha < 0.999
                ? `rgba(${Math.round(red * 255)}, ${Math.round(green * 255)}, ${Math.round(blue * 255)}, ${Number(alpha.toFixed(2))})`
                : `rgb(${Math.round(red * 255)}, ${Math.round(green * 255)}, ${Math.round(blue * 255)})`;
            return [{ label: hex }, { label: rgb }];
          },
        }),
      );
    }
  }

  activeDisposables.set(ext.id, disposables);
}

/** Sincroniza todas las extensiones integradas con el estado guardado (activar/desactivar en vivo). */
export function syncBuiltinExtensionsRuntime() {
  const state = loadBuiltinState();
  for (const ext of BUILTIN_EXTENSIONS) {
    if (state[ext.id]) {
      activateBuiltin(ext);
    } else {
      deactivateBuiltin(ext);
    }
  }
}
