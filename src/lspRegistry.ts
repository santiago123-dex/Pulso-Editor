/** Registro puro de servidores de lenguaje (LSP) soportados por Pulso (18 integrados + personalizados por proyecto). */
export type BuiltinLspServerId =
  | "typescript"
  | "python"
  | "rust"
  | "go"
  | "cpp"
  | "java"
  | "csharp"
  | "php"
  | "ruby"
  | "kotlin"
  | "dart"
  | "vue"
  | "svelte"
  | "bash"
  | "yaml"
  | "toml"
  | "lua"
  | "zig";

export type LspServerId = BuiltinLspServerId | (string & {});

export interface LspTarget {
  server: LspServerId;
  /** Identificador LSP `textDocument.languageId`. */
  languageId: string;
}

export interface CustomLspEntry {
  languageId: string;
  extensions: string[];
}

export const LSP_MONACO_LANGUAGES: readonly string[] = [
  "typescript",
  "javascript",
  "python",
  "rust",
  "go",
  "c",
  "cpp",
  "java",
  "csharp",
  "php",
  "ruby",
  "kotlin",
  "dart",
  "vue",
  "svelte",
  "shell",
  "yaml",
  "toml",
  "lua",
  "zig",
];

export const LSP_SERVER_SHORT: Record<string, string> = {
  typescript: "TS",
  python: "Python",
  rust: "Rust",
  go: "Go",
  cpp: "C/C++",
  java: "Java",
  csharp: "C#",
  php: "PHP",
  ruby: "Ruby",
  kotlin: "Kotlin",
  dart: "Dart",
  vue: "Vue",
  svelte: "Svelte",
  bash: "Bash",
  yaml: "YAML",
  toml: "TOML",
  lua: "Lua",
  zig: "Zig",
};

export const LSP_SERVER_LABEL: Record<string, string> = {
  typescript: "TypeScript / JavaScript",
  python: "Python",
  rust: "Rust",
  go: "Go",
  cpp: "C / C++",
  java: "Java (jdtls)",
  csharp: "C# (.NET)",
  php: "PHP",
  ruby: "Ruby",
  kotlin: "Kotlin",
  dart: "Dart / Flutter",
  vue: "Vue (Volar)",
  svelte: "Svelte",
  bash: "Bash / Shell",
  yaml: "YAML",
  toml: "TOML (Taplo)",
  lua: "Lua",
  zig: "Zig (zls)",
};

let customServers: Record<string, CustomLspEntry> = {};

/** Registra servidores LSP personalizados cargados desde `.pulso/settings.json`. */
export function setCustomLspServers(entries: Record<string, CustomLspEntry>): void {
  customServers = { ...entries };
}

/** Resuelve qué servidor LSP y `languageId` corresponden a una ruta de archivo, o `null` si no tiene LSP. */
export function lspTargetForPath(rawPath: string): LspTarget | null {
  const p = rawPath.toLowerCase();
  for (const [server, cfg] of Object.entries(customServers)) {
    if (cfg.extensions.some((ext) => p.endsWith(ext.toLowerCase()))) {
      return { server, languageId: cfg.languageId || server };
    }
  }
  if (/\.tsx$/.test(p)) return { server: "typescript", languageId: "typescriptreact" };
  if (/\.(ts|mts|cts)$/.test(p)) return { server: "typescript", languageId: "typescript" };
  if (/\.jsx$/.test(p)) return { server: "typescript", languageId: "javascriptreact" };
  if (/\.(js|mjs|cjs)$/.test(p)) return { server: "typescript", languageId: "javascript" };
  if (/\.pyi?$/.test(p)) return { server: "python", languageId: "python" };
  if (/\.rs$/.test(p)) return { server: "rust", languageId: "rust" };
  if (/\.go$/.test(p)) return { server: "go", languageId: "go" };
  if (/\.(c|h)$/.test(p)) return { server: "cpp", languageId: "c" };
  if (/\.(cpp|cc|cxx|hpp|hh|hxx)$/.test(p)) return { server: "cpp", languageId: "cpp" };
  if (/\.java$/.test(p)) return { server: "java", languageId: "java" };
  if (/\.cs$/.test(p)) return { server: "csharp", languageId: "csharp" };
  if (/\.php$/.test(p)) return { server: "php", languageId: "php" };
  if (/\.rb$/.test(p)) return { server: "ruby", languageId: "ruby" };
  if (/\.kts?$/.test(p)) return { server: "kotlin", languageId: "kotlin" };
  if (/\.dart$/.test(p)) return { server: "dart", languageId: "dart" };
  if (/\.vue$/.test(p)) return { server: "vue", languageId: "vue" };
  if (/\.svelte$/.test(p)) return { server: "svelte", languageId: "svelte" };
  if (/\.(sh|bash|zsh)$/.test(p)) return { server: "bash", languageId: "shellscript" };
  if (/\.ya?ml$/.test(p)) return { server: "yaml", languageId: "yaml" };
  if (/\.toml$/.test(p)) return { server: "toml", languageId: "toml" };
  if (/\.lua$/.test(p)) return { server: "lua", languageId: "lua" };
  if (/\.zig$/.test(p)) return { server: "zig", languageId: "zig" };
  return null;
}

/** Propietario de marcadores de Monaco para un servidor (conserva `pulso-lsp` para TypeScript). */
export const lspMarkerOwner = (server: LspServerId) => (server === "typescript" ? "pulso-lsp" : `pulso-lsp-${server}`);
