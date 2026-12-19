/** Edición rápida en línea con IA (Ctrl+K): genera un diff inline y aplica con soporte nativo de Ctrl+Z. */
import * as monaco from "monaco-editor";
import { invoke } from "@tauri-apps/api/core";
import { focusedEditor } from "./groups";
import { t } from "./i18n";
import { state } from "./settings";
import { setStatus } from "./ui";
import { baseName, h } from "./util";
import { rel } from "./workspace";
import "./inlineEdit.css";

export interface InlineDiffLine {
  kind: "ctx" | "del" | "add";
  text: string;
}

/** Calcula un diff compacto línea a línea (prefijo y sufijo común) para vista previa inline. */
export function computeInlineDiffLines(before: string, after: string): InlineDiffLine[] {
  const a = before ? before.replace(/\r\n/g, "\n").split("\n") : [];
  const b = after ? after.replace(/\r\n/g, "\n").split("\n") : [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }
  const out: InlineDiffLine[] = [];
  for (let i = Math.max(0, start - 1); i < start; i++) out.push({ kind: "ctx", text: a[i] });
  for (let i = start; i <= endA; i++) out.push({ kind: "del", text: a[i] });
  for (let i = start; i <= endB; i++) out.push({ kind: "add", text: b[i] });
  for (let i = endA + 1; i < Math.min(a.length, endA + 2); i++) out.push({ kind: "ctx", text: a[i] });
  return out;
}

/** Construye un prompt estructurado para enviar al chat si el motor inline no está disponible. */
export function buildInlineEditFallbackPrompt(
  instruction: string,
  fileLabel: string,
  startLine: number,
  endLine: number,
  code: string,
  languageId = "",
): string {
  const loc = fileLabel ? `${fileLabel} (L${startLine}-L${endLine})` : `L${startLine}-L${endLine}`;
  const lang = languageId && languageId !== "plaintext" ? languageId : "";
  if (!code.trim()) {
    return `${instruction.trim()}\n\n\`${loc}\``;
  }
  return `${instruction.trim()}\n\n\`${loc}\`\n\`\`\`${lang}\n${code.trimEnd()}\n\`\`\``;
}

let activeOverlay: HTMLElement | null = null;
let actionRegistered = false;

export function closeInlineEdit(): void {
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
}

/** Abre el cuadro flotante de edición inline (Ctrl+K) sobre el editor activo. */
export function openInlineEdit(onFallbackToChat?: (prompt: string) => void): void {
  const editor = focusedEditor();
  const model = editor?.getModel();
  if (!editor || !model) {
    setStatus(t("Abre un archivo para usar la edición rápida (Ctrl+K)"), 3000);
    return;
  }
  closeInlineEdit();

  const sel = editor.getSelection() ?? new monaco.Selection(1, 1, 1, 1);
  const targetRange = sel.isEmpty()
    ? new monaco.Range(sel.startLineNumber, 1, sel.startLineNumber, model.getLineMaxColumn(sel.startLineNumber))
    : new monaco.Range(sel.startLineNumber, sel.startColumn, sel.endLineNumber, sel.endColumn);

  const originalCode = model.getValueInRange(targetRange);
  const fullText = model.getValue();
  const startOffset = model.getOffsetAt(targetRange.getStartPosition());
  const endOffset = model.getOffsetAt(targetRange.getEndPosition());
  const before = fullText.slice(0, startOffset);
  const after = fullText.slice(endOffset);
  const filePath = model.uri?.scheme === "file" ? rel(model.uri.fsPath || model.uri.path) : "";
  const fileName = filePath ? baseName(filePath) : t("este archivo");
  const langId = model.getLanguageId();

  const overlay = h("div", "inline-edit-overlay");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", t("Edición rápida en línea (Ctrl+K)"));

  const head = h("div", "inline-edit-head");
  const rangeLabel = sel.isEmpty()
    ? t("{file} · Línea {line}", { file: fileName, line: targetRange.startLineNumber })
    : t("{file} · L{start}-L{end}", { file: fileName, start: targetRange.startLineNumber, end: targetRange.endLineNumber });
  head.append(h("span", "inline-edit-badge", `Ctrl+K · ${rangeLabel}`), h("span", "", t("Enter generar · Esc cerrar")));

  const row = h("div", "inline-edit-row");
  const input = document.createElement("input");
  input.type = "text";
  input.className = "inline-edit-input";
  input.placeholder = t("Describe el cambio (ej. convierte a async/await, añade validación)…");

  const runBtn = h("button", "inline-edit-btn primary", t("Generar")) as HTMLButtonElement;
  runBtn.type = "button";
  const closeBtn = h("button", "inline-edit-btn", "×") as HTMLButtonElement;
  closeBtn.type = "button";
  closeBtn.title = t("Cerrar (Esc)");
  closeBtn.onclick = () => {
    closeInlineEdit();
    editor.focus();
  };
  row.append(input, runBtn, closeBtn);

  const statusEl = h("div", "inline-edit-status", "");
  const diffWrap = h("div", "");
  const actionsWrap = h("div", "inline-edit-actions");

  overlay.append(head, row, statusEl, diffWrap, actionsWrap);
  document.body.append(overlay);
  activeOverlay = overlay;
  input.focus();

  let proposed: string | null = null;
  let busy = false;

  const applyProposed = () => {
    if (proposed === null) return;
    editor.pushUndoStop();
    editor.executeEdits("pulso-inline-edit", [
      {
        range: targetRange,
        text: proposed,
        forceMoveMarkers: true,
      },
    ]);
    editor.pushUndoStop();
    closeInlineEdit();
    editor.focus();
    setStatus(t("Edición en línea aplicada (Ctrl+Z para deshacer)"), 3500);
  };

  const sendToChat = () => {
    if (!onFallbackToChat) return;
    const prompt = buildInlineEditFallbackPrompt(
      input.value.trim() || t("Mejora este fragmento"),
      filePath || fileName,
      targetRange.startLineNumber,
      targetRange.endLineNumber,
      originalCode,
      langId,
    );
    closeInlineEdit();
    onFallbackToChat(prompt);
  };

  const renderProposal = (nextCode: string) => {
    proposed = nextCode;
    diffWrap.innerHTML = "";
    actionsWrap.innerHTML = "";

    const lines = computeInlineDiffLines(originalCode, nextCode);
    const pre = h("div", "inline-edit-diff");
    for (const line of lines) {
      const prefix = line.kind === "del" ? "- " : line.kind === "add" ? "+ " : "  ";
      pre.append(h("div", `inline-edit-line ${line.kind}`, `${prefix}${line.text}`));
    }
    diffWrap.append(pre);

    const rejectBtn = h("button", "inline-edit-btn", t("Descartar (Esc)")) as HTMLButtonElement;
    rejectBtn.type = "button";
    rejectBtn.onclick = () => {
      closeInlineEdit();
      editor.focus();
    };
    const acceptBtn = h("button", "inline-edit-btn primary", t("Aceptar cambio (Enter)")) as HTMLButtonElement;
    acceptBtn.type = "button";
    acceptBtn.onclick = applyProposed;
    actionsWrap.append(rejectBtn, acceptBtn);
    statusEl.className = "inline-edit-status";
    statusEl.textContent = t("Revisa el cambio y pulsa Enter para aplicarlo.");
  };

  const generate = async () => {
    const instruction = input.value.trim();
    if (!instruction || busy) return;
    busy = true;
    proposed = null;
    runBtn.disabled = true;
    diffWrap.innerHTML = "";
    actionsWrap.innerHTML = "";
    statusEl.className = "inline-edit-status";
    statusEl.textContent = t("Generando edición en línea…");

    try {
      const result = await invoke<string>("ai_inline_edit", {
        instruction,
        code: originalCode,
        before,
        after,
        language: langId,
        model: state.settings.inlineAiModel || "",
        endpoint: state.settings.inlineAiEndpoint || "",
      });
      renderProposal(result);
    } catch (err) {
      statusEl.className = "inline-edit-status err";
      statusEl.textContent = t("No se pudo generar en línea: {err}", { err: String(err) });
      if (onFallbackToChat) {
        const chatBtn = h("button", "inline-edit-btn primary", t("Enviar al chat de IA")) as HTMLButtonElement;
        chatBtn.type = "button";
        chatBtn.onclick = sendToChat;
        actionsWrap.append(chatBtn);
      }
    } finally {
      busy = false;
      runBtn.disabled = false;
    }
  };

  runBtn.onclick = () => void generate();

  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeInlineEdit();
      editor.focus();
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      if (proposed !== null) {
        applyProposed();
      } else {
        void generate();
      }
    }
  });
}

/** Registra la acción Ctrl+K en Monaco para edición rápida en línea. */
export function initInlineEditAction(onFallbackToChat?: (prompt: string) => void): void {
  if (actionRegistered || typeof monaco?.editor?.addEditorAction !== "function") return;
  actionRegistered = true;

  monaco.editor.addEditorAction({
    id: "pulso.ai.inlineEdit",
    label: t("Pulso IA: Edición rápida en línea (Ctrl+K)"),
    keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK],
    contextMenuGroupId: "9_cutcopypaste",
    contextMenuOrder: 9,
    run() {
      openInlineEdit(onFallbackToChat);
    },
  });
}
