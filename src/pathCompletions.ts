/**
 * Autocompletado de rutas y archivos del proyecto en Monaco:
 * - En `.gitignore`, `.dockerignore`, `.prettierignore`, `.eslintignore`, `.npmignore`:
 *   sugiere archivos y carpetas reales del proyecto (incluidos dotfiles como `.env` o `node_modules/`).
 * - En código (imports / cadenas `"./..."` o `"../..."`):
 *   sugiere archivos y carpetas relativos al archivo actual.
 */
import * as monaco from "monaco-editor";
import { invoke } from "@tauri-apps/api/core";
import { baseName, dirName, norm } from "./util";
import { rel, ws } from "./workspace";

const IGNORE_FILES = new Set([".gitignore", ".dockerignore", ".prettierignore", ".eslintignore", ".npmignore"]);

export interface PathCandidate {
  label: string;
  insertText: string;
  isDir: boolean;
}

export function isIgnoreFile(pathOrName: string): boolean {
  return IGNORE_FILES.has(baseName(pathOrName).toLowerCase());
}

/** Extrae el prefijo de ruta relativo dentro de una cadena (`"./foo/ba"` → `{ prefix: "./foo/ba", startCol }`). */
export function extractRelativeStringPath(lineBeforeCursor: string): { prefix: string; startCol: number } | null {
  const m = lineBeforeCursor.match(/["'`](\.\.?\/[^"'`\s]*)$/);
  if (!m) return null;
  const prefix = m[1];
  return { prefix, startCol: lineBeforeCursor.length - prefix.length + 1 };
}

/** Calcula sugerencias para archivos `.gitignore` / `*ignore` a partir de entradas del proyecto. */
export function suggestIgnoreEntries(
  lineBeforeCursor: string,
  allRelativePaths: readonly string[],
  rootEntries: ReadonlyArray<{ name: string; is_dir: boolean }> = [],
): { startCol: number; items: PathCandidate[] } | null {
  const trimmed = lineBeforeCursor.trimStart();
  if (trimmed.startsWith("#")) return null;
  const leadSpaces = lineBeforeCursor.length - trimmed.length;
  const clean = trimmed.replace(/^!+/, "");
  const bangOffset = trimmed.length - clean.length;
  const startCol = leadSpaces + bangOffset + 1;
  const q = clean.toLowerCase();

  const seen = new Map<string, PathCandidate>();
  const add = (label: string, isDir: boolean) => {
    const text = isDir && !label.endsWith("/") ? `${label}/` : label;
    if (!seen.has(text)) seen.set(text, { label: text, insertText: text, isDir });
  };

  for (const entry of rootEntries) {
    if (entry.name === ".git") continue;
    add(entry.name, entry.is_dir);
  }
  for (const p of allRelativePaths) {
    const cleanP = norm(p).replace(/^\/+/, "");
    if (!cleanP) continue;
    const parts = cleanP.split("/");
    let acc = "";
    for (let i = 0; i < parts.length - 1; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i];
      add(acc, true);
    }
    add(cleanP, false);
  }

  const items = Array.from(seen.values())
    .filter((c) => !q || c.label.toLowerCase().includes(q))
    .sort((a, b) => {
      const aStarts = a.label.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.label.toLowerCase().startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.label.localeCompare(b.label);
    })
    .slice(0, 60);

  return { startCol, items };
}

/** Calcula sugerencias para rutas relativas (`./` o `../`) en imports y strings. */
export function suggestRelativePaths(currentFileRel: string, prefix: string, allRelativePaths: readonly string[]): PathCandidate[] {
  const baseParts = dirName(norm(currentFileRel)).split("/").filter(Boolean);
  const segs = prefix.split("/");
  const typedLeaf = segs.pop() ?? "";
  const dirParts = [...baseParts];
  for (const s of segs) {
    if (s === "." || s === "") continue;
    if (s === "..") dirParts.pop();
    else dirParts.push(s);
  }
  const targetDir = dirParts.join("/");
  const dirPrefix = targetDir ? `${targetDir}/` : "";
  const q = typedLeaf.toLowerCase();

  const seen = new Map<string, PathCandidate>();
  for (const raw of allRelativePaths) {
    const cleanP = norm(raw).replace(/^\/+/, "");
    if (!cleanP.startsWith(dirPrefix) || cleanP === norm(currentFileRel)) continue;
    const rest = cleanP.slice(dirPrefix.length);
    if (!rest) continue;
    const slash = rest.indexOf("/");
    const isDir = slash >= 0;
    const name = isDir ? rest.slice(0, slash) : rest;
    if (q && !name.toLowerCase().includes(q)) continue;
    const key = isDir ? `${name}/` : name;
    if (!seen.has(key)) {
      const baseInsert = `${segs.join("/")}/${name}${isDir ? "/" : ""}`;
      seen.set(key, { label: key, insertText: baseInsert, isDir });
    }
  }

  return Array.from(seen.values())
    .sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.label.localeCompare(b.label)))
    .slice(0, 60);
}

let cachedRoot = "";
let cachedAt = 0;
let cachedFiles: string[] = [];
let cachedRootEntries: Array<{ name: string; is_dir: boolean }> = [];
let registered = false;

export function invalidatePathCompletionCache(): void {
  cachedAt = 0;
}

async function loadWorkspacePaths(): Promise<{ files: string[]; rootEntries: Array<{ name: string; is_dir: boolean }> }> {
  if (!ws.root) return { files: [], rootEntries: [] };
  const now = Date.now();
  if (cachedRoot === ws.root && now - cachedAt < 4000) {
    return { files: cachedFiles, rootEntries: cachedRootEntries };
  }
  const [rawFiles, rawRoot] = await Promise.all([
    invoke<string[]>("list_files", { path: ws.root }).catch(() => [] as string[]),
    invoke<Array<{ name: string; is_dir: boolean }>>("read_dir", { path: ws.root }).catch(
      () => [] as Array<{ name: string; is_dir: boolean }>,
    ),
  ]);
  cachedRoot = ws.root;
  cachedAt = now;
  cachedFiles = rawFiles.map((p) => rel(p));
  cachedRootEntries = rawRoot;
  return { files: cachedFiles, rootEntries: cachedRootEntries };
}

/** Registra el proveedor global de autocompletado de archivos y rutas del proyecto en Monaco. */
export function initPathCompletions(): void {
  if (registered || typeof monaco?.languages?.registerCompletionItemProvider !== "function") return;
  registered = true;

  monaco.languages.registerCompletionItemProvider("*", {
    triggerCharacters: ["/", ".", '"', "'"],
    async provideCompletionItems(model, position) {
      if (!ws.root || !("__TAURI_INTERNALS__" in window)) return { suggestions: [] };
      const lineBefore = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      const filePath = model.uri?.scheme === "file" ? model.uri.fsPath || model.uri.path : "";

      if (isIgnoreFile(filePath)) {
        const { files, rootEntries } = await loadWorkspacePaths();
        const res = suggestIgnoreEntries(lineBefore, files, rootEntries);
        if (!res || !res.items.length) return { suggestions: [] };
        const range = new monaco.Range(position.lineNumber, res.startCol, position.lineNumber, position.column);
        return {
          suggestions: res.items.map((item) => ({
            label: item.label,
            kind: item.isDir ? monaco.languages.CompletionItemKind.Folder : monaco.languages.CompletionItemKind.File,
            insertText: item.insertText,
            range,
          })),
        };
      }

      const relMatch = extractRelativeStringPath(lineBefore);
      if (!relMatch) return { suggestions: [] };
      const { files } = await loadWorkspacePaths();
      const items = suggestRelativePaths(rel(filePath), relMatch.prefix, files);
      if (!items.length) return { suggestions: [] };
      const range = new monaco.Range(position.lineNumber, relMatch.startCol, position.lineNumber, position.column);
      return {
        suggestions: items.map((item) => ({
          label: item.label,
          kind: item.isDir ? monaco.languages.CompletionItemKind.Folder : monaco.languages.CompletionItemKind.File,
          insertText: item.insertText,
          range,
        })),
      };
    },
  });
}
