import { t as tr } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { linkTarget, parseInline, parseMarkdown } from "./aiMarkdown";
import { docs } from "./docs";
import { openExternal } from "./external";
import { base64ToBytes, formatHexDump, isAudioFile, isCsvFile, isPdfFile, isSvgFile, parseCsv } from "./fileViewersModel";
import { setStatus } from "./ui";
import { $, baseName, h } from "./util";
import { rel } from "./workspace";
import "./preview.css";

interface BytesChunk {
  base64: string;
  total_bytes: number;
  offset: number;
  length: number;
  mime: string;
}

let activeBlobUrl: string | null = null;
function releaseBlobUrl() {
  if (activeBlobUrl) {
    URL.revokeObjectURL(activeBlobUrl);
    activeBlobUrl = null;
  }
}

const BINARY_IMAGE_RE = /\.(png|jpe?g|webp|gif|ico|bmp)$/i;
const IMAGE_RE = /\.(png|jpe?g|webp|gif|svg|ico|bmp)$/i;
const MARKDOWN_RE = /\.(md|markdown|mdx)$/i;

export const isBinaryImageFile = (path: string) => BINARY_IMAGE_RE.test(path);
export const isImageFile = (path: string) => IMAGE_RE.test(path);
export const isMarkdownFile = (path: string) => MARKDOWN_RE.test(path);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

let token = 0;

function rootEl(): HTMLElement {
  return $("preview-view");
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape" && !document.querySelector(".modal")) {
    e.preventDefault();
    e.stopPropagation();
    closePreview();
  }
}

export function closePreview() {
  token++;
  releaseBlobUrl();
  const root = document.getElementById("preview-view");
  if (root) {
    root.hidden = true;
    root.replaceChildren();
  }
  window.removeEventListener("keydown", onKey, true);
}

function makeHeader(title: string, sub: string, extra: HTMLElement[] = []): HTMLElement {
  const head = h("div", "prev-head");
  head.append(h("span", "prev-title", title), h("span", "prev-sub", sub), h("span", "grow"), ...extra);
  const close = h("button", "icon-btn prev-close");
  close.type = "button";
  close.title = tr("Cerrar (Esc)");
  close.setAttribute("aria-label", tr("Cerrar"));
  close.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  close.onclick = closePreview;
  head.append(close);
  return head;
}

export async function openImagePreview(path: string) {
  closePreview();
  const mine = ++token;
  const root = rootEl();
  root.hidden = false;
  window.addEventListener("keydown", onKey, true);

  let zoom = 1;
  const info = h("span", "prev-meta", "");
  const zoomOut = h("button", "diff-btn", "−");
  const zoomReset = h("button", "diff-btn", "100%");
  const zoomIn = h("button", "diff-btn", "+");
  zoomOut.type = zoomReset.type = zoomIn.type = "button";

  const extraBtns: HTMLElement[] = [info, zoomOut, zoomReset, zoomIn];
  if (isSvgFile(path)) {
    const codeBtn = h("button", "diff-btn", tr("Ver código"));
    codeBtn.type = "button";
    codeBtn.onclick = closePreview;
    extraBtns.unshift(codeBtn);
  }
  const head = makeHeader(baseName(path), rel(path), extraBtns);
  const body = h("div", "prev-body prev-img-body");
  body.append(h("div", "prev-msg", tr("Cargando imagen…")));
  root.replaceChildren(head, body);

  try {
    const res = await invoke<{ data_url: string; bytes: number; mime: string }>("read_image_file", { path });
    if (mine !== token) return;
    const img = document.createElement("img");
    img.className = "prev-img";
    img.src = res.data_url;
    img.alt = baseName(path);
    img.draggable = false;
    const applyZoom = () => {
      img.style.transform = `scale(${zoom})`;
      zoomReset.textContent = `${Math.round(zoom * 100)}%`;
    };
    zoomOut.onclick = () => {
      zoom = Math.max(0.25, +(zoom - 0.25).toFixed(2));
      applyZoom();
    };
    zoomIn.onclick = () => {
      zoom = Math.min(4, +(zoom + 0.25).toFixed(2));
      applyZoom();
    };
    zoomReset.onclick = () => {
      zoom = 1;
      applyZoom();
    };
    img.onload = () => {
      info.textContent = `${img.naturalWidth}×${img.naturalHeight} · ${formatBytes(res.bytes)}`;
    };
    const stage = h("div", "prev-img-stage");
    stage.append(img);
    body.replaceChildren(stage);
  } catch (e) {
    if (mine !== token) return;
    body.replaceChildren(h("div", "prev-msg", tr("No se pudo cargar la imagen: {error}", { error: String(e) })));
  }
}

function renderInline(parent: HTMLElement, text: string) {
  for (const p of parseInline(text)) {
    if (p.kind === "code") parent.append(h("code", "prev-icode", p.text));
    else if (p.kind === "bold") parent.append(h("strong", "", p.text));
    else if (p.kind === "link") {
      const target = linkTarget(p.href ?? "");
      if (target?.kind === "web") {
        const a = h("a", "prev-link", p.text);
        a.href = target.url;
        a.rel = "noreferrer";
        a.onclick = (e) => {
          e.preventDefault();
          void openExternal(target.url);
        };
        parent.append(a);
      } else {
        parent.append(document.createTextNode(p.text));
      }
    } else {
      parent.append(document.createTextNode(p.text));
    }
  }
}

export async function openMarkdownPreview(path: string) {
  closePreview();
  const mine = ++token;
  const root = rootEl();
  root.hidden = false;
  window.addEventListener("keydown", onKey, true);

  const editBtn = h("button", "diff-btn", tr("Volver al editor"));
  editBtn.type = "button";
  editBtn.onclick = closePreview;
  const head = makeHeader(baseName(path), rel(path), [editBtn]);
  const body = h("div", "prev-body prev-md-body");
  root.replaceChildren(head, body);

  let text = docs.get(path)?.model.getValue();
  if (text === undefined) {
    try {
      const res = await invoke<{ contents: string }>("read_file", { path });
      if (mine !== token) return;
      text = res.contents;
    } catch (e) {
      if (mine !== token) return;
      body.replaceChildren(h("div", "prev-msg", tr("No se pudo leer el archivo: {error}", { error: String(e) })));
      return;
    }
  }

  const doc = h("article", "prev-md");
  for (const b of parseMarkdown(text)) {
    if (b.type === "code") {
      const pre = h("pre", "prev-code");
      if (b.lang) pre.append(h("div", "prev-code-lang", b.lang));
      pre.append(h("code", "", b.text));
      doc.append(pre);
    } else if (b.type === "h") {
      const el = h(`h${Math.min(4, Math.max(1, b.level))}` as "h1" | "h2" | "h3" | "h4", "prev-h");
      renderInline(el, b.text);
      doc.append(el);
    } else if (b.type === "li") {
      const row = h("div", "prev-li");
      row.append(h("span", "prev-li-mark", b.marker));
      const span = h("span", "");
      renderInline(span, b.text);
      row.append(span);
      doc.append(row);
    } else {
      const p = h("p", "prev-p");
      renderInline(p, b.text);
      doc.append(p);
    }
  }
  body.replaceChildren(doc);
}

export async function openAudioPreview(path: string) {
  closePreview();
  const mine = ++token;
  const root = rootEl();
  root.hidden = false;
  window.addEventListener("keydown", onKey, true);

  const info = h("span", "prev-meta", "");
  const head = makeHeader(baseName(path), rel(path), [info]);
  const body = h("div", "prev-body prev-media-body");
  body.append(h("div", "prev-msg", tr("Cargando audio…")));
  root.replaceChildren(head, body);

  try {
    const res = await invoke<BytesChunk>("read_file_bytes", { path, offset: 0, maxBytes: 15 * 1024 * 1024 });
    if (mine !== token) return;
    const blob = new Blob([base64ToBytes(res.base64) as BlobPart], { type: res.mime });
    activeBlobUrl = URL.createObjectURL(blob);
    info.textContent = `${res.mime} · ${formatBytes(res.total_bytes)}`;

    const card = h("div", "prev-audio-card");
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.src = activeBlobUrl;
    audio.className = "prev-audio";
    card.append(h("div", "prev-audio-title", baseName(path)), audio);
    body.replaceChildren(card);
  } catch (e) {
    if (mine !== token) return;
    body.replaceChildren(h("div", "prev-msg", tr("No se pudo cargar el audio: {error}", { error: String(e) })));
  }
}

export async function openPdfPreview(path: string) {
  closePreview();
  const mine = ++token;
  const root = rootEl();
  root.hidden = false;
  window.addEventListener("keydown", onKey, true);

  const info = h("span", "prev-meta", "");
  const head = makeHeader(baseName(path), rel(path), [info]);
  const body = h("div", "prev-body prev-pdf-body");
  body.append(h("div", "prev-msg", tr("Cargando PDF…")));
  root.replaceChildren(head, body);

  try {
    const res = await invoke<BytesChunk>("read_file_bytes", { path, offset: 0, maxBytes: 15 * 1024 * 1024 });
    if (mine !== token) return;
    const blob = new Blob([base64ToBytes(res.base64) as BlobPart], { type: "application/pdf" });
    activeBlobUrl = URL.createObjectURL(blob);
    info.textContent = `PDF · ${formatBytes(res.total_bytes)}`;

    const frame = document.createElement("iframe");
    frame.className = "prev-pdf-frame";
    frame.src = activeBlobUrl;
    frame.title = baseName(path);
    body.replaceChildren(frame);
  } catch (e) {
    if (mine !== token) return;
    body.replaceChildren(h("div", "prev-msg", tr("No se pudo cargar el PDF: {error}", { error: String(e) })));
  }
}

export async function openCsvPreview(path: string) {
  closePreview();
  const mine = ++token;
  const root = rootEl();
  root.hidden = false;
  window.addEventListener("keydown", onKey, true);

  const filterInput = document.createElement("input");
  filterInput.type = "search";
  filterInput.className = "prev-csv-filter";
  filterInput.placeholder = tr("Filtrar filas…");

  const editBtn = h("button", "diff-btn", tr("Volver al editor"));
  editBtn.type = "button";
  editBtn.onclick = closePreview;

  const info = h("span", "prev-meta", "");
  const head = makeHeader(baseName(path), rel(path), [info, filterInput, editBtn]);
  const body = h("div", "prev-body prev-csv-body");
  root.replaceChildren(head, body);

  let text = docs.get(path)?.model.getValue();
  if (text === undefined) {
    try {
      text = await invoke<string>("read_file", { path });
      if (mine !== token) return;
    } catch (e) {
      if (mine !== token) return;
      body.replaceChildren(h("div", "prev-msg", tr("No se pudo leer el archivo: {error}", { error: String(e) })));
      return;
    }
  }

  const delim = path.toLowerCase().endsWith(".tsv") ? "\t" : ",";
  const parsed = parseCsv(text, delim);
  let sortCol = -1;
  let sortAsc = true;

  const renderTable = () => {
    const q = filterInput.value.trim().toLowerCase();
    let rows = parsed.rows;
    if (q) rows = rows.filter((r) => r.some((c) => c.toLowerCase().includes(q)));
    if (sortCol >= 0) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol] ?? "";
        const bv = b[sortCol] ?? "";
        const numA = Number(av);
        const numB = Number(bv);
        const cmp = !Number.isNaN(numA) && !Number.isNaN(numB) && av !== "" && bv !== "" ? numA - numB : av.localeCompare(bv);
        return sortAsc ? cmp : -cmp;
      });
    }
    info.textContent = tr("{rows} filas · {cols} columnas", { rows: rows.length, cols: parsed.headers.length });
    const table = h("table", "prev-csv-table");
    const thead = document.createElement("thead");
    const trHead = document.createElement("tr");
    parsed.headers.forEach((col, idx) => {
      const th = document.createElement("th");
      th.textContent = sortCol === idx ? `${col} ${sortAsc ? "▲" : "▼"}` : col;
      th.onclick = () => {
        if (sortCol === idx) sortAsc = !sortAsc;
        else {
          sortCol = idx;
          sortAsc = true;
        }
        renderTable();
      };
      trHead.append(th);
    });
    thead.append(trHead);
    const tbody = document.createElement("tbody");
    const limit = Math.min(rows.length, 2000);
    for (let i = 0; i < limit; i++) {
      const trEl = document.createElement("tr");
      for (let c = 0; c < parsed.headers.length; c++) {
        const td = document.createElement("td");
        td.textContent = rows[i][c] ?? "";
        trEl.append(td);
      }
      tbody.append(trEl);
    }
    table.append(thead, tbody);
    body.replaceChildren(table);
  };

  filterInput.oninput = renderTable;
  renderTable();
}

export async function openHexPreview(path: string, initialOffset = 0) {
  closePreview();
  const mine = ++token;
  const root = rootEl();
  root.hidden = false;
  window.addEventListener("keydown", onKey, true);

  const PAGE = 16_384;
  let offset = Math.max(0, initialOffset);
  let totalBytes = 0;

  const info = h("span", "prev-meta", "");
  const prevBtn = h("button", "diff-btn", "◀");
  const nextBtn = h("button", "diff-btn", "▶");
  prevBtn.type = nextBtn.type = "button";
  const head = makeHeader(baseName(path), rel(path), [info, prevBtn, nextBtn]);
  const body = h("div", "prev-body prev-hex-body");
  root.replaceChildren(head, body);

  const loadPage = async () => {
    body.replaceChildren(h("div", "prev-msg", tr("Cargando bytes…")));
    try {
      const res = await invoke<BytesChunk>("read_file_bytes", { path, offset, maxBytes: PAGE });
      if (mine !== token) return;
      totalBytes = res.total_bytes;
      const bytes = base64ToBytes(res.base64);
      const lines = formatHexDump(bytes, res.offset, 16);
      const endByte = res.offset + res.length;
      info.textContent = `${formatBytes(res.offset)}–${formatBytes(endByte)} / ${formatBytes(totalBytes)}`;
      prevBtn.disabled = res.offset <= 0;
      nextBtn.disabled = endByte >= totalBytes;

      const pre = h("pre", "prev-hex");
      pre.textContent = lines.map((l) => `${l.offset}  ${l.hex}  |${l.ascii}|`).join("\n");
      body.replaceChildren(pre);
    } catch (e) {
      if (mine !== token) return;
      body.replaceChildren(h("div", "prev-msg", tr("No se pudo leer el archivo binario: {error}", { error: String(e) })));
    }
  };

  prevBtn.onclick = () => {
    offset = Math.max(0, offset - PAGE);
    void loadPage();
  };
  nextBtn.onclick = () => {
    if (offset + PAGE < totalBytes) {
      offset += PAGE;
      void loadPage();
    }
  };
  await loadPage();
}

export async function openPreviewFor(path: string | null) {
  if (!path) {
    setStatus(tr("Abre un archivo para previsualizar"));
    return;
  }
  if (isImageFile(path)) {
    await openImagePreview(path);
    return;
  }
  if (isMarkdownFile(path)) {
    await openMarkdownPreview(path);
    return;
  }
  if (isAudioFile(path)) {
    await openAudioPreview(path);
    return;
  }
  if (isPdfFile(path)) {
    await openPdfPreview(path);
    return;
  }
  if (isCsvFile(path)) {
    await openCsvPreview(path);
    return;
  }
  await openHexPreview(path);
}
