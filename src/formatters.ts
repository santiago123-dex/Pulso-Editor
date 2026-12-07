/** Detección automática de formateadores externos (Prettier, Biome, rustfmt, Ruff, gofmt). */
import { invoke } from "@tauri-apps/api/core";

export type FormatterKind = "biome" | "prettier" | "rustfmt" | "ruff" | "gofmt";

export interface FormatterSpec {
  kind: FormatterKind;
  name: string;
  program: string;
  args: string[];
}

const WEB_EXTS = new Set(["ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "css", "scss", "html", "md"]);
const PRETTIER_CONFIGS = [
  ".prettierrc",
  ".prettierrc.json",
  ".prettierrc.js",
  ".prettierrc.cjs",
  ".prettierrc.yml",
  ".prettierrc.yaml",
  "prettier.config.js",
  "prettier.config.mjs",
];

function extOf(filePath: string): string {
  const base = filePath.replace(/\\/g, "/").split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** Determina el formateador externo adecuado para un archivo según su extensión y los archivos de configuración del proyecto. */
export function detectFormatterForFile(filePath: string, rootFiles: readonly string[]): FormatterSpec | null {
  const ext = extOf(filePath);
  if (!ext) return null;

  if (ext === "rs") {
    return { kind: "rustfmt", name: "rustfmt", program: "rustfmt", args: [filePath] };
  }
  if (ext === "py") {
    return { kind: "ruff", name: "Ruff", program: "ruff", args: ["format", filePath] };
  }
  if (ext === "go") {
    return { kind: "gofmt", name: "gofmt", program: "gofmt", args: ["-w", filePath] };
  }
  if (WEB_EXTS.has(ext)) {
    const names = new Set(rootFiles.map((f) => f.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? ""));
    if (names.has("biome.json") || names.has("biome.jsonc")) {
      return { kind: "biome", name: "Biome", program: "npx", args: ["biome", "format", "--write", filePath] };
    }
    if (PRETTIER_CONFIGS.some((cfg) => names.has(cfg))) {
      return { kind: "prettier", name: "Prettier", program: "npx", args: ["prettier", "--write", filePath] };
    }
  }
  return null;
}

const rootEntriesCache = new Map<string, { at: number; names: string[] }>();

async function listRootNames(root: string): Promise<string[]> {
  const cached = rootEntriesCache.get(root);
  if (cached && Date.now() - cached.at < 30_000) return cached.names;
  try {
    const entries = await invoke<{ name: string }[]>("list_dir", { path: root });
    const names = entries.map((e) => e.name);
    rootEntriesCache.set(root, { at: Date.now(), names });
    return names;
  } catch {
    return [];
  }
}

/** Formatea texto en memoria usando el formateador externo detectado para el archivo (si existe en el equipo). */
export async function formatWithExternalTool(root: string, filePath: string, content: string): Promise<string | null> {
  if (!root || !filePath) return null;
  const rootFiles = await listRootNames(root);
  const spec = detectFormatterForFile(filePath, rootFiles);
  if (!spec) return null;
  try {
    return await invoke<string | null>("format_with_tool", {
      root,
      path: filePath,
      kind: spec.kind,
      content,
    });
  } catch {
    return null;
  }
}
