/** Interfaz en vivo para enviar peticiones HTTP desde archivos `.http` / `.rest`. */
import { invoke } from "@tauri-apps/api/core";
import { activePath, focusedEditor } from "./groups";
import { findRequestAtLine, formatHttpResponse, parseHttpDocument } from "./httpClientModel";
import { t } from "./i18n";
import { setStatus } from "./ui";
import { h } from "./util";

interface HttpResponsePayload {
  status: number;
  status_text: string;
  elapsed_ms: number;
  size_bytes: number;
  truncated: boolean;
  headers: Record<string, string>;
  body: string;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function statusClass(code: number): string {
  if (code >= 200 && code < 300) return "ok";
  if (code >= 300 && code < 400) return "info";
  if (code >= 400 && code < 500) return "warn";
  return "err";
}

function showHttpResponseModal(reqName: string, method: string, url: string, res: HttpResponsePayload) {
  document.querySelector(".http-modal-back")?.remove();
  const back = h("div", "modal-back http-modal-back");
  const modal = h("div", "modal http-modal");
  modal.style.width = "min(760px, 92vw)";
  modal.style.maxHeight = "82vh";
  modal.style.display = "flex";
  modal.style.flexDirection = "column";

  const head = h("div", "http-modal-head");
  head.style.display = "flex";
  head.style.alignItems = "center";
  head.style.gap = "8px";
  head.style.marginBottom = "10px";

  const badge = h("span", `http-status ${statusClass(res.status)}`, `${res.status} ${res.status_text}`.trim());
  badge.style.padding = "2px 8px";
  badge.style.borderRadius = "4px";
  badge.style.fontWeight = "600";
  badge.style.fontSize = "12px";
  badge.style.background =
    res.status >= 200 && res.status < 300
      ? "rgba(63, 185, 80, 0.2)"
      : res.status >= 400
        ? "rgba(248, 81, 73, 0.2)"
        : "rgba(88, 166, 255, 0.2)";

  const meta = h("span", "", `${method} ${url}`);
  meta.style.flex = "1";
  meta.style.overflow = "hidden";
  meta.style.textOverflow = "ellipsis";
  meta.style.whiteSpace = "nowrap";
  meta.style.opacity = "0.85";
  meta.title = `${reqName} — ${method} ${url}`;

  const stats = h("span", "", `${res.elapsed_ms} ms · ${formatBytes(res.size_bytes)}`);
  stats.style.fontSize = "12px";
  stats.style.opacity = "0.75";

  head.append(badge, meta, stats);

  const details = document.createElement("details");
  details.style.marginBottom = "10px";
  const summary = document.createElement("summary");
  summary.textContent = t("Cabeceras de respuesta ({n})", { n: Object.keys(res.headers).length });
  summary.style.cursor = "pointer";
  summary.style.fontSize = "12px";
  summary.style.opacity = "0.85";
  const hdrPre = h(
    "pre",
    "",
    Object.entries(res.headers)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n"),
  );
  hdrPre.style.maxHeight = "140px";
  hdrPre.style.overflow = "auto";
  hdrPre.style.fontSize = "12px";
  hdrPre.style.padding = "8px";
  hdrPre.style.marginTop = "6px";
  hdrPre.style.borderRadius = "6px";
  hdrPre.style.background = "var(--bg-1, rgba(0,0,0,0.25))";
  details.append(summary, hdrPre);

  const formatted = formatHttpResponse(res.status, res.elapsed_ms, res.body);
  const bodyOnly = formatted.split("\n\n").slice(1).join("\n\n");
  const bodyPre = h("pre", "", bodyOnly);
  bodyPre.style.flex = "1";
  bodyPre.style.overflow = "auto";
  bodyPre.style.fontSize = "12.5px";
  bodyPre.style.lineHeight = "1.45";
  bodyPre.style.padding = "10px";
  bodyPre.style.margin = "0 0 12px";
  bodyPre.style.borderRadius = "6px";
  bodyPre.style.background = "var(--bg-1, rgba(0,0,0,0.25))";
  bodyPre.style.whiteSpace = "pre-wrap";
  bodyPre.style.wordBreak = "break-word";

  const actions = h("div", "modal-actions");
  const copyBtn = h("button", "modal-btn", t("Copiar respuesta"));
  copyBtn.onclick = () => {
    void navigator.clipboard.writeText(bodyOnly);
    setStatus(t("Respuesta HTTP copiada al portapapeles"), 2500);
  };
  const closeBtn = h("button", "modal-btn primary", t("Cerrar"));
  const close = () => {
    window.removeEventListener("keydown", onEsc, true);
    back.remove();
  };
  const onEsc = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  closeBtn.onclick = close;
  back.onclick = (e) => {
    if (e.target === back) close();
  };
  window.addEventListener("keydown", onEsc, true);
  actions.append(copyBtn, closeBtn);

  modal.append(head, details, bodyPre, actions);
  back.append(modal);
  document.body.append(back);
}

/** Envía la petición HTTP ubicada en la línea actual del editor activo. */
export async function sendActiveHttpRequest(): Promise<void> {
  const ed = focusedEditor();
  const model = ed?.getModel();
  if (!ed || !model) {
    setStatus(t("Abre un archivo .http o .rest para enviar una petición"), 3500);
    return;
  }
  const path = activePath() ?? "";
  const requests = parseHttpDocument(model.getValue());
  if (!requests.length) {
    setStatus(t("No se encontró ninguna petición HTTP válida en {file}", { file: path || t("el editor") }), 4000);
    return;
  }
  const line = ed.getPosition()?.lineNumber ?? 1;
  const spec = findRequestAtLine(requests, line);
  if (!spec) return;

  setStatus(t("Enviando {method} {url}…", { method: spec.method, url: spec.url }), 15000);
  try {
    const res = await invoke<HttpResponsePayload>("http_send_request", {
      method: spec.method,
      url: spec.url,
      headers: spec.headers,
      body: spec.body || null,
      timeoutMs: 15000,
    });
    setStatus(`HTTP ${res.status} · ${res.elapsed_ms} ms`, 4000);
    showHttpResponseModal(spec.name, spec.method, spec.url, res);
  } catch (e) {
    setStatus(t("Error HTTP: {error}", { error: e instanceof Error ? e.message : String(e) }), 6000);
  }
}
