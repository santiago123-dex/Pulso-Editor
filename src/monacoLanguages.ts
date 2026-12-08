/** Gramáticas Monarch ligeras para lenguajes modernos no incluidos de fábrica en Monaco (TOML, Vue, Svelte, Astro, Zig, Prisma, .env, .http). */
import * as monaco from "monaco-editor";

export interface ExtraLanguageSpec {
  id: string;
  extensions: string[];
  filenames?: string[];
  filenamePatterns?: string[];
  aliases: string[];
  tokens: monaco.languages.IMonarchLanguage;
}

export const EXTRA_LANGUAGES: readonly ExtraLanguageSpec[] = [
  {
    id: "toml",
    extensions: [".toml"],
    aliases: ["TOML", "toml"],
    tokens: {
      tokenizer: {
        root: [
          [/#.*$/, "comment"],
          [/^\s*\[\[?[^\]]+\]?\]/, "type.identifier"],
          [/^\s*[A-Za-z0-9_.-]+(?=\s*=)/, "key"],
          [/"([^"\\]|\\.)*"/, "string"],
          [/'[^']*'/, "string"],
          [/\b(true|false)\b/, "keyword"],
          [/\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?\b/, "number"],
          [/\b-?(?:0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)\b/, "number"],
        ],
      },
    },
  },
  {
    id: "zig",
    extensions: [".zig", ".zon"],
    aliases: ["Zig", "zig"],
    tokens: {
      keywords: [
        "align",
        "allowzero",
        "and",
        "anyframe",
        "anytype",
        "asm",
        "async",
        "await",
        "break",
        "callconv",
        "catch",
        "comptime",
        "const",
        "continue",
        "defer",
        "else",
        "enum",
        "errdefer",
        "error",
        "export",
        "extern",
        "fn",
        "for",
        "if",
        "inline",
        "linksection",
        "noalias",
        "nosuspend",
        "opaque",
        "or",
        "orelse",
        "packed",
        "pub",
        "resume",
        "return",
        "struct",
        "suspend",
        "switch",
        "test",
        "threadlocal",
        "try",
        "union",
        "unreachable",
        "usingnamespace",
        "var",
        "volatile",
        "while",
        "true",
        "false",
        "null",
        "undefined",
      ],
      tokenizer: {
        root: [
          [/\/\/.*$/, "comment"],
          [/@[A-Za-z_]\w*/, "keyword.control"],
          [/[A-Za-z_]\w*/, { cases: { "@keywords": "keyword", "@default": "identifier" } }],
          [/"([^"\\]|\\.)*"/, "string"],
          [/'([^'\\]|\\.)'/, "string"],
          [/\b(?:0x[0-9a-fA-F_]+|0b[01_]+|0o[0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?)\b/, "number"],
        ],
      },
    },
  },
  {
    id: "prisma",
    extensions: [".prisma"],
    aliases: ["Prisma", "prisma"],
    tokens: {
      keywords: ["datasource", "generator", "model", "enum", "type", "view", "true", "false", "null"],
      typeKeywords: ["String", "Boolean", "Int", "BigInt", "Float", "Decimal", "DateTime", "Json", "Bytes"],
      tokenizer: {
        root: [
          [/\/\/.*$/, "comment"],
          [/@@?[A-Za-z_]\w*/, "annotation"],
          [/[A-Za-z_]\w*/, { cases: { "@keywords": "keyword", "@typeKeywords": "type", "@default": "identifier" } }],
          [/"([^"\\]|\\.)*"/, "string"],
          [/\b\d+\b/, "number"],
        ],
      },
    },
  },
  {
    id: "vue",
    extensions: [".vue"],
    aliases: ["Vue", "vue"],
    tokens: {
      tokenizer: {
        root: [
          [/<!--[\s\S]*?-->/, "comment"],
          [/<\/?(?:template|script|style)\b/, "keyword"],
          [/<\/?[A-Za-z][\w-]*/, "tag"],
          [/(?:v-[\w-]+|[:@#][\w.-]+)/, "attribute.name"],
          [/"([^"\\]|\\.)*"/, "string"],
          [/'([^'\\]|\\.)*'/, "string"],
          [/\{\{[\s\S]*?\}\}/, "variable"],
        ],
      },
    },
  },
  {
    id: "svelte",
    extensions: [".svelte"],
    aliases: ["Svelte", "svelte"],
    tokens: {
      tokenizer: {
        root: [
          [/<!--[\s\S]*?-->/, "comment"],
          [/\{[#:/@](?:if|else|each|await|then|catch|key|html|const|debug|snippet|render)\b[^}]*\}/, "keyword"],
          [/<\/?(?:script|style)\b/, "keyword"],
          [/<\/?[A-Za-z][\w-]*/, "tag"],
          [/[a-zA-Z_:][\w:.-]*(?==)/, "attribute.name"],
          [/"([^"\\]|\\.)*"/, "string"],
          [/'([^'\\]|\\.)*'/, "string"],
        ],
      },
    },
  },
  {
    id: "astro",
    extensions: [".astro"],
    aliases: ["Astro", "astro"],
    tokens: {
      tokenizer: {
        root: [
          [/^---\s*$/, "keyword"],
          [/<!--[\s\S]*?-->/, "comment"],
          [/\/\/.*$/, "comment"],
          [/<\/?[A-Za-z][\w-]*/, "tag"],
          [/"([^"\\]|\\.)*"/, "string"],
          [/'([^'\\]|\\.)*'/, "string"],
          [/\b(?:import|export|from|const|let|var|function|async|await|return|interface|type)\b/, "keyword"],
        ],
      },
    },
  },
  {
    id: "dotenv",
    extensions: [".env"],
    filenamePatterns: [".env", ".env.*"],
    aliases: ["Dotenv", "dotenv", "env"],
    tokens: {
      tokenizer: {
        root: [
          [/#.*$/, "comment"],
          [/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)(?=\s*=)/, "key"],
          [/"([^"\\]|\\.)*"/, "string"],
          [/'[^']*'/, "string"],
          [/=/, "operator"],
        ],
      },
    },
  },
  {
    id: "http",
    extensions: [".http", ".rest"],
    aliases: ["HTTP", "http", "REST"],
    tokens: {
      tokenizer: {
        root: [
          [/^###.*$/, "type.identifier"],
          [/^(?:#|\/\/).*$/, "comment"],
          [/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/, "keyword"],
          [/https?:\/\/\S+/, "string.link"],
          [/^[A-Za-z0-9-]+(?=:)/, "key"],
          [/"([^"\\]|\\.)*"/, "string"],
        ],
      },
    },
  },
];

let registered = false;

/** Detecta el ID de lenguaje extra para una ruta dada, o `null` si corresponde a los lenguajes estándar de Monaco. */
export function detectExtraLanguage(rawPath: string): string | null {
  const base = rawPath.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? "";
  if (!base) return null;
  if (base === ".env" || base.startsWith(".env.")) return "dotenv";
  for (const spec of EXTRA_LANGUAGES) {
    if (spec.extensions.some((ext) => base.endsWith(ext))) return spec.id;
  }
  return null;
}

/** Registra en Monaco las gramáticas Monarch adicionales (idempotente). */
export function registerExtraMonacoLanguages(): void {
  if (registered) return;
  if (typeof monaco?.languages?.register !== "function") return;
  registered = true;
  const existing = new Set(typeof monaco.languages.getLanguages === "function" ? monaco.languages.getLanguages().map((l) => l.id) : []);
  for (const spec of EXTRA_LANGUAGES) {
    if (!existing.has(spec.id)) {
      monaco.languages.register({
        id: spec.id,
        extensions: spec.extensions,
        filenames: spec.filenames,
        filenamePatterns: spec.filenamePatterns,
        aliases: spec.aliases,
      });
    }
    if (typeof monaco.languages.setMonarchTokensProvider === "function") {
      monaco.languages.setMonarchTokensProvider(spec.id, spec.tokens);
    }
  }
}
