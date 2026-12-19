/**
 * Índice ligero de símbolos del proyecto y paleta «Ir a símbolo en todo el proyecto» (Ctrl+T).
 * Reutiliza el extractor multi-lenguaje de `symbolPicker.ts` con caché en memoria por workspace.
 */
import { invoke } from "@tauri-apps/api/core";
import { openFile } from "./groups";
import { t } from "./i18n";
import { extractSymbolsFromText, type SymbolKindTag } from "./symbolPicker";
import { quickPick, setStatus, type PickItem } from "./ui";
import { baseName } from "./util";
import { rel, ws } from "./workspace";

export interface WorkspaceSymbolEntry {
  name: string;
  kind: SymbolKindTag;
  path: string;
  relPath: string;
  line: number;
}

const CODE_EXT_LANG: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  rs: "rust",
  py: "python",
  go: "go",
  java: "java",
  kt: "kotlin",
  cs: "csharp",
  php: "php",
  dart: "dart",
  zig: "zig",
  swift: "swift",
  vue: "javascript",
  svelte: "javascript",
  astro: "javascript",
  md: "markdown",
};

const MAX_INDEXED_FILES = 180;
const MAX_FILE_BYTES = 160_000;
const CACHE_TTL_MS = 12_000;

export function languageForSymbolFile(path: string): string | null {
  const dot = path.lastIndexOf(".");
  if (dot < 0) return null;
  const ext = path.slice(dot + 1).toLowerCase();
  return CODE_EXT_LANG[ext] ?? null;
}

/** Construye un índice plano de símbolos a partir de un conjunto de archivos `{ path, relPath, text }`. */
export function indexWorkspaceSymbolsFromContents(
  files: ReadonlyArray<{ path: string; relPath: string; text: string }>,
): WorkspaceSymbolEntry[] {
  const out: WorkspaceSymbolEntry[] = [];
  for (const f of files) {
    const lang = languageForSymbolFile(f.path);
    if (!lang || f.text.length > MAX_FILE_BYTES) continue;
    const syms = extractSymbolsFromText(f.text, lang);
    for (const s of syms) {
      out.push({
        name: s.name,
        kind: s.kind,
        path: f.path,
        relPath: f.relPath,
        line: s.line,
      });
    }
  }
  return out;
}

/** Genera un resumen compacto de símbolos del proyecto (útil para inyectar contexto `@codebase`). */
export function formatWorkspaceSymbolsSummary(entries: readonly WorkspaceSymbolEntry[], maxFiles = 35): string {
  if (!entries.length) return "";
  const byFile = new Map<string, string[]>();
  for (const e of entries) {
    const arr = byFile.get(e.relPath);
    const label = `${e.kind} ${e.name}:${e.line}`;
    if (arr) {
      if (arr.length < 12) arr.push(label);
    } else if (byFile.size < maxFiles) {
      byFile.set(e.relPath, [label]);
    }
  }
  return Array.from(byFile.entries())
    .map(([file, syms]) => `- ${file}: ${syms.join(", ")}`)
    .join("\n");
}

let cachedRoot = "";
let cachedAt = 0;
let cachedSymbols: WorkspaceSymbolEntry[] = [];

export function invalidateWorkspaceSymbolsCache(): void {
  cachedAt = 0;
}

/** Escanea los archivos de código del workspace abierto y devuelve el índice de símbolos (con caché). */
export async function loadWorkspaceSymbols(): Promise<WorkspaceSymbolEntry[]> {
  if (!ws.root || !("__TAURI_INTERNALS__" in window)) return [];
  const now = Date.now();
  if (cachedRoot === ws.root && now - cachedAt < CACHE_TTL_MS && cachedSymbols.length) {
    return cachedSymbols;
  }

  const allFiles = await invoke<string[]>("list_files", { path: ws.root }).catch(() => [] as string[]);
  const codeFiles = allFiles.filter((p) => languageForSymbolFile(p) !== null).slice(0, MAX_INDEXED_FILES);

  const loaded: Array<{ path: string; relPath: string; text: string }> = [];
  const BATCH = 16;
  for (let i = 0; i < codeFiles.length; i += BATCH) {
    const slice = codeFiles.slice(i, i + BATCH);
    const results = await Promise.all(
      slice.map(async (path) => {
        try {
          const text = await invoke<string>("read_file", { path });
          return { path, relPath: rel(path), text };
        } catch {
          return null;
        }
      }),
    );
    for (const r of results) {
      if (r) loaded.push(r);
    }
  }

  cachedRoot = ws.root;
  cachedAt = Date.now();
  cachedSymbols = indexWorkspaceSymbolsFromContents(loaded);
  return cachedSymbols;
}

/** Abre la paleta «Ir a símbolo en todo el proyecto» (`Ctrl+T`). */
export function openWorkspaceSymbolPicker(): void {
  if (!ws.root) {
    setStatus(t("Abre una carpeta para buscar símbolos en el proyecto"), 3000);
    return;
  }
  quickPick({
    placeholder: t("Buscar símbolo en todo el proyecto (Ctrl+T)…"),
    empty: t("No se encontraron símbolos en el proyecto."),
    load: async () => {
      const symbols = await loadWorkspaceSymbols();
      return symbols.map<PickItem>((s) => ({
        label: s.name,
        detail: `${s.kind} · ${s.relPath}:${s.line}`,
        hint: baseName(s.path),
        keywords: `${s.kind} ${s.relPath}`,
        run: () => openFile(s.path, { line: s.line }),
      }));
    },
  });
}
