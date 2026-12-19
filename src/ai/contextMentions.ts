/** Menciones inteligentes de contexto para el chat de IA (`@diff`, `@problems`, `@terminal`, `@codebase`) y prompt de corrección de problemas. */
import { invoke } from "@tauri-apps/api/core";
import type { ContextNote } from "../aiContext";
import { t } from "../i18n";
import type { Problem } from "../problemsModel";
import { collectProblems } from "../problems";
import { getRecentTerminalOutput } from "../terminal";
import { rel, ws } from "../workspace";
import { formatWorkspaceSymbolsSummary, loadWorkspaceSymbols } from "../workspaceSymbols";

export type SmartMentionId = "diff" | "problems" | "terminal" | "codebase";

export interface SmartMentionSpec {
  id: SmartMentionId;
  token: string;
  description: () => string;
}

export const SMART_MENTIONS: readonly SmartMentionSpec[] = [
  { id: "diff", token: "diff", description: () => t("Cambios actuales de Git") },
  { id: "problems", token: "problems", description: () => t("Errores y avisos del panel de Problemas") },
  { id: "terminal", token: "terminal", description: () => t("Salida reciente de la terminal") },
  { id: "codebase", token: "codebase", description: () => t("Índice rápido de símbolos del proyecto") },
];

const SMART_SET = new Set<string>(SMART_MENTIONS.map((m) => m.id));

/** Filtra las menciones inteligentes que coinciden con lo escrito tras `@`. */
export function filterContextMentions(query: string): SmartMentionSpec[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...SMART_MENTIONS];
  return SMART_MENTIONS.filter((m) => m.token.startsWith(q) || m.token.includes(q));
}

/** Detecta menciones inteligentes (`@diff`, `@problems`, `@terminal`, `@codebase`) presentes en un texto. */
export function extractContextMentionIds(text: string): SmartMentionId[] {
  const found = new Set<SmartMentionId>();
  const re = /(?:^|\s)@(diff|problems|terminal|codebase)(?=\s|$|[.,;:!?])/gi;
  for (const m of text.matchAll(re)) {
    const id = m[1].toLowerCase();
    if (SMART_SET.has(id)) found.add(id as SmartMentionId);
  }
  return Array.from(found);
}

/** Formatea una lista de diagnósticos en texto compacto para adjuntar al agente de IA. */
export function formatProblemsForAi(problems: readonly Problem[], toRel: (p: string) => string = (p) => p): string {
  if (!problems.length) return "";
  return problems
    .slice(0, 60)
    .map((p) => {
      const src = p.source ? ` [${p.source}${p.code ? ` ${p.code}` : ""}]` : "";
      return `- (${p.severity}) ${toRel(p.path)}:${p.line}:${p.col}${src}: ${p.message.split("\n")[0]}`;
    })
    .join("\n");
}

/** Construye un prompt estructurado para el botón «Arreglar con IA» del panel de Problemas. */
export function buildProblemFixAiPrompt(problem: Problem, relPath: string): string {
  const src = problem.source ? ` (${problem.source}${problem.code ? ` ${problem.code}` : ""})` : "";
  return [
    `Corrige el siguiente problema de tipo \`${problem.severity}\`${src} en \`${relPath}\` (línea ${problem.line}, columna ${problem.col}):`,
    "",
    `> ${problem.message}`,
    "",
    "Analiza el archivo, aplica la corrección mínima necesaria y verifica que no queden errores relacionados.",
  ].join("\n");
}

/** Resuelve una mención inteligente en una `ContextNote` lista para `buildPrompt`. */
export async function resolveSmartMentionNote(id: SmartMentionId): Promise<ContextNote | null> {
  if (id === "problems") {
    const body = formatProblemsForAi(collectProblems(), rel);
    if (!body) return null;
    return {
      id: "mention:problems",
      label: "@problems",
      title: t("Problemas actuales del editor (@problems)"),
      body,
    };
  }

  if (id === "terminal") {
    const body = getRecentTerminalOutput();
    if (!body) return null;
    return {
      id: "mention:terminal",
      label: "@terminal",
      title: t("Salida reciente de la terminal (@terminal)"),
      body,
    };
  }

  if (id === "codebase") {
    const symbols = await loadWorkspaceSymbols();
    const body = formatWorkspaceSymbolsSummary(symbols);
    if (!body) return null;
    return {
      id: "mention:codebase",
      label: "@codebase",
      title: t("Índice de símbolos del proyecto (@codebase)"),
      body,
    };
  }

  if (id === "diff" && ws.root) {
    try {
      const changes = await invoke<{
        branch?: string;
        staged?: Array<{ path: string; status: string }>;
        unstaged?: Array<{ path: string; status: string }>;
      }>("git_changes", { root: ws.root });
      const lines: string[] = [];
      if (changes.branch) lines.push(`Rama actual: ${changes.branch}`);
      const staged = changes.staged ?? [];
      const unstaged = changes.unstaged ?? [];
      if (staged.length) {
        lines.push("Preparados (staged):");
        for (const f of staged.slice(0, 40)) lines.push(`  [${f.status}] ${rel(f.path)}`);
      }
      if (unstaged.length) {
        lines.push("Sin preparar (unstaged):");
        for (const f of unstaged.slice(0, 40)) lines.push(`  [${f.status}] ${rel(f.path)}`);
      }
      const body = lines.join("\n").trim();
      if (!body) return null;
      return {
        id: "mention:diff",
        label: "@diff",
        title: t("Cambios actuales de Git (@diff)"),
        body,
      };
    } catch {
      return null;
    }
  }

  return null;
}
