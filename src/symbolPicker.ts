/** Paleta «Ir a símbolo en el archivo actual» (Ctrl+Shift+O) con extracción rápida multi-lenguaje. */
import { activePath, focusedEditor } from "./groups";
import { t } from "./i18n";
import { setStatus } from "./ui";
import { baseName, h } from "./util";

export type SymbolKindTag = "fn" | "class" | "type" | "iface" | "mod" | "heading" | "const";

export interface ExtractedSymbol {
  name: string;
  kind: SymbolKindTag;
  line: number;
}

const MAX_LINES = 10_000;

/** Extrae símbolos principales (funciones, clases, tipos, structs, encabezados Markdown) de forma pura y rápida. */
export function extractSymbolsFromText(text: string, languageId = ""): ExtractedSymbol[] {
  const lines = text.split(/\r?\n/);
  const limit = Math.min(lines.length, MAX_LINES);
  const lang = languageId.toLowerCase();
  const out: ExtractedSymbol[] = [];

  for (let i = 0; i < limit; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    if (lang === "markdown") {
      const m = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
      if (m) out.push({ name: `${"#".repeat(m[1].length)} ${m[2].trim()}`, kind: "heading", line: lineNo });
      continue;
    }

    if (lang === "rust") {
      let m = /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)/.exec(line);
      if (m) {
        out.push({ name: m[1], kind: "fn", line: lineNo });
        continue;
      }
      m = /^\s*(?:pub(?:\([^)]*\))?\s+)?(struct|enum|trait|mod|type)\s+([A-Za-z_]\w*)/.exec(line);
      if (m) {
        const k = m[1] === "trait" ? "iface" : m[1] === "mod" ? "mod" : m[1] === "type" ? "type" : "class";
        out.push({ name: m[2], kind: k, line: lineNo });
        continue;
      }
      m = /^\s*impl(?:<[^>]*>)?\s+([A-Za-z_][\w:<>,\s]*?)\s*\{/.exec(line);
      if (m) {
        out.push({ name: `impl ${m[1].trim()}`, kind: "mod", line: lineNo });
        continue;
      }
      continue;
    }

    if (lang === "python") {
      let m = /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(line);
      if (m) {
        out.push({ name: m[1], kind: "fn", line: lineNo });
        continue;
      }
      m = /^\s*class\s+([A-Za-z_]\w*)/.exec(line);
      if (m) {
        out.push({ name: m[1], kind: "class", line: lineNo });
        continue;
      }
      continue;
    }

    if (lang === "go") {
      let m = /^\s*func\s+(?:\([^)]+\)\s+)?([A-Za-z_]\w*)\s*\(/.exec(line);
      if (m) {
        out.push({ name: m[1], kind: "fn", line: lineNo });
        continue;
      }
      m = /^\s*type\s+([A-Za-z_]\w*)\s+(struct|interface)\b/.exec(line);
      if (m) {
        out.push({ name: m[1], kind: m[2] === "interface" ? "iface" : "class", line: lineNo });
        continue;
      }
      continue;
    }

    // TypeScript / JavaScript / Java / C# / PHP / Kotlin / Dart / Zig / genérico
    let m = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (m) {
      out.push({ name: m[1], kind: "fn", line: lineNo });
      continue;
    }
    m = /^\s*(?:export\s+)?(?:abstract\s+)?(?:public\s+|private\s+|protected\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (m) {
      out.push({ name: m[1], kind: "class", line: lineNo });
      continue;
    }
    m = /^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (m) {
      out.push({ name: m[1], kind: "iface", line: lineNo });
      continue;
    }
    m = /^\s*(?:export\s+)?(?:type|enum)\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (m) {
      out.push({ name: m[1], kind: "type", line: lineNo });
      continue;
    }
    m = /^\s*export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(line);
    if (m) {
      out.push({ name: m[1], kind: "fn", line: lineNo });
      continue;
    }
    m = /^\s*(?:pub\s+)?fn\s+([A-Za-z_]\w*)\s*\(/.exec(line);
    if (m) {
      out.push({ name: m[1], kind: "fn", line: lineNo });
    }
  }
  return out;
}

/** Abre la paleta interactiva de símbolos para saltar a cualquier definición del archivo activo. */
export function openSymbolPicker(): void {
  const ed = focusedEditor();
  const model = ed?.getModel();
  if (!ed || !model) {
    setStatus(t("Abre un archivo para buscar símbolos"), 3000);
    return;
  }
  const symbols = extractSymbolsFromText(model.getValue(), model.getLanguageId());
  if (!symbols.length) {
    setStatus(t("No se encontraron símbolos en {file}", { file: baseName(activePath() ?? "") || t("el editor") }), 3000);
    return;
  }

  document.querySelector(".sym-modal-back")?.remove();
  const back = h("div", "modal-back sym-modal-back");
  const box = h("div", "modal sym-modal");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.style.width = "min(520px, 92vw)";
  box.style.padding = "12px";

  const inp = document.createElement("input");
  inp.type = "text";
  inp.className = "sp-search";
  inp.style.width = "100%";
  inp.style.maxWidth = "none";
  inp.placeholder = t("Ir a símbolo en {file}…", { file: baseName(activePath() ?? "") || t("este archivo") });
  inp.spellcheck = false;

  const list = h("div", "sym-list");
  list.style.maxHeight = "320px";
  list.style.overflowY = "auto";
  list.style.marginTop = "8px";
  list.style.display = "flex";
  list.style.flexDirection = "column";
  list.style.gap = "2px";

  let filtered = symbols;
  let activeIdx = 0;

  const close = () => {
    window.removeEventListener("keydown", onKey, true);
    back.remove();
    ed.focus();
  };

  const jumpTo = (sym: ExtractedSymbol) => {
    close();
    ed.setPosition({ lineNumber: sym.line, column: 1 });
    ed.revealLineInCenter(sym.line);
    ed.focus();
  };

  const render = () => {
    const q = inp.value.trim().toLowerCase();
    filtered = q ? symbols.filter((s) => s.name.toLowerCase().includes(q) || s.kind.includes(q)) : symbols;
    if (activeIdx >= filtered.length) activeIdx = Math.max(0, filtered.length - 1);
    list.replaceChildren();
    if (!filtered.length) {
      list.append(h("div", "notif-empty", t("Ningún símbolo coincide.")));
      return;
    }
    filtered.slice(0, 120).forEach((sym, idx) => {
      const btn = h("button", `sym-row${idx === activeIdx ? " active" : ""}`);
      btn.type = "button";
      btn.style.display = "flex";
      btn.style.alignItems = "center";
      btn.style.gap = "8px";
      btn.style.padding = "6px 8px";
      btn.style.borderRadius = "6px";
      btn.style.border = "0";
      btn.style.cursor = "pointer";
      btn.style.textAlign = "left";
      btn.style.background = idx === activeIdx ? "var(--selected)" : "transparent";
      btn.style.color = "var(--fg)";

      const badge = h("span", "", sym.kind);
      badge.style.font = "600 10px var(--mono)";
      badge.style.padding = "1px 5px";
      badge.style.borderRadius = "4px";
      badge.style.background = "var(--hover)";
      badge.style.color = "var(--accent)";

      const name = h("span", "", sym.name);
      name.style.flex = "1";
      name.style.overflow = "hidden";
      name.style.textOverflow = "ellipsis";
      name.style.whiteSpace = "nowrap";

      const ln = h("span", "", `:${sym.line}`);
      ln.style.font = "11px var(--mono)";
      ln.style.color = "var(--muted)";

      btn.append(badge, name, ln);
      btn.onclick = () => jumpTo(sym);
      btn.onmouseenter = () => {
        activeIdx = idx;
      };
      list.append(btn);
    });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length) {
        activeIdx = (activeIdx + 1) % Math.min(filtered.length, 120);
        render();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length) {
        const cap = Math.min(filtered.length, 120);
        activeIdx = (activeIdx - 1 + cap) % cap;
        render();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[activeIdx]) jumpTo(filtered[activeIdx]);
    }
  };

  inp.oninput = () => {
    activeIdx = 0;
    render();
  };
  back.onclick = (e) => {
    if (e.target === back) close();
  };
  window.addEventListener("keydown", onKey, true);

  box.append(inp, list);
  back.append(box);
  document.body.append(back);
  render();
  inp.focus();
}
