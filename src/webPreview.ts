/** Vista previa web integrada (Live Browser Preview) acotada a servidores locales localhost/127.0.0.1. */
import { readStorage, writeStorage } from "./core/storage";
import { openExternal } from "./external";
import { t } from "./i18n";
import { closePreview } from "./preview";
import { setStatus } from "./ui";
import { $, h } from "./util";
import "./webPreview.css";

const STORAGE_URL_KEY = "pulso.webPreviewUrl";
const QUICK_PORTS = [5173, 3000, 8080, 4321];

export type ViewportPreset = "desktop" | "tablet" | "mobile";

export const VIEWPORT_WIDTHS: Record<ViewportPreset, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

/** Valida y normaliza una dirección de vista previa local (solo `http://localhost` o `http://127.0.0.1`). */
export function normalizeLocalPreviewUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (/^\d{2,5}$/.test(candidate)) {
    candidate = `http://localhost:${candidate}`;
  } else if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(candidate)) {
    candidate = `http://${candidate}`;
  }
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:") return null;
    if (u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return null;
    return u.toString();
  } catch {
    return null;
  }
}

let webPreviewOpen = false;

function syncBrowserActBtn(active: boolean) {
  document.querySelector<HTMLElement>('.act[data-view="browser"]')?.classList.toggle("active", active);
}

export function isWebPreviewOpen(): boolean {
  const root = document.getElementById("preview-view");
  return webPreviewOpen && !!root && !root.hidden;
}

export function toggleWebPreview(initialUrl?: string) {
  if (isWebPreviewOpen()) {
    webPreviewOpen = false;
    syncBrowserActBtn(false);
    closePreview();
    return;
  }
  openWebPreview(initialUrl);
}

export function openWebPreview(initialUrl?: string) {
  closePreview();
  const root = $("preview-view");
  root.hidden = false;
  webPreviewOpen = true;
  syncBrowserActBtn(true);

  const saved = readStorage(STORAGE_URL_KEY) ?? "http://localhost:5173";
  let currentUrl = normalizeLocalPreviewUrl(initialUrl ?? saved) ?? "http://localhost:5173";
  let preset: ViewportPreset = "desktop";

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && !document.querySelector(".modal")) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  const close = () => {
    webPreviewOpen = false;
    syncBrowserActBtn(false);
    window.removeEventListener("keydown", onKey, true);
    closePreview();
  };
  window.addEventListener("keydown", onKey, true);

  const head = h("div", "prev-head webprev-head");
  const urlInput = document.createElement("input");
  urlInput.type = "text";
  urlInput.className = "webprev-url";
  urlInput.value = currentUrl;
  urlInput.placeholder = "http://localhost:5173";
  urlInput.setAttribute("aria-label", t("URL local (localhost)"));

  const reloadBtn = h("button", "diff-btn", "↻");
  reloadBtn.type = "button";
  reloadBtn.title = t("Recargar vista previa");

  const deskBtn = h("button", "diff-btn active", t("Escritorio"));
  const tabBtn = h("button", "diff-btn", "768px");
  const mobBtn = h("button", "diff-btn", "390px");
  deskBtn.type = tabBtn.type = mobBtn.type = "button";

  const extBtn = h("button", "diff-btn", t("Abrir fuera"));
  extBtn.type = "button";
  extBtn.title = t("Abrir en el navegador del sistema");

  const closeBtn = h("button", "icon-btn prev-close");
  closeBtn.type = "button";
  closeBtn.title = t("Cerrar (Esc)");
  closeBtn.setAttribute("aria-label", t("Cerrar"));
  closeBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  closeBtn.onclick = close;

  head.append(urlInput, reloadBtn, deskBtn, tabBtn, mobBtn, extBtn, closeBtn);

  const portsBar = h("div", "webprev-ports");
  portsBar.append(h("span", "webprev-ports-label", t("Puertos rápidos:")));

  const body = h("div", "prev-body webprev-body");
  const frameWrap = h("div", "webprev-stage");
  const frame = document.createElement("iframe");
  frame.className = "webprev-frame";
  frame.src = currentUrl;
  frame.title = t("Vista previa web (localhost)");
  frameWrap.append(frame);
  body.append(frameWrap);

  const navigate = (raw: string) => {
    const normalized = normalizeLocalPreviewUrl(raw);
    if (!normalized) {
      setStatus(t("Solo se permiten direcciones locales (http://localhost o http://127.0.0.1)"), 4500);
      return;
    }
    currentUrl = normalized;
    urlInput.value = normalized;
    writeStorage(STORAGE_URL_KEY, normalized);
    frame.src = normalized;
  };

  const applyPreset = (next: ViewportPreset) => {
    preset = next;
    frameWrap.style.width = VIEWPORT_WIDTHS[next];
    frameWrap.classList.toggle("framed", next !== "desktop");
    deskBtn.classList.toggle("active", next === "desktop");
    tabBtn.classList.toggle("active", next === "tablet");
    mobBtn.classList.toggle("active", next === "mobile");
  };

  for (const port of QUICK_PORTS) {
    const chip = h("button", "webprev-chip", `:${port}`);
    chip.type = "button";
    chip.onclick = () => navigate(`http://localhost:${port}`);
    portsBar.append(chip);
  }

  urlInput.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      navigate(urlInput.value);
    }
  };
  reloadBtn.onclick = () => {
    frame.src = currentUrl;
  };
  deskBtn.onclick = () => applyPreset("desktop");
  tabBtn.onclick = () => applyPreset("tablet");
  mobBtn.onclick = () => applyPreset("mobile");
  extBtn.onclick = () => void openExternal(currentUrl);

  applyPreset(preset);
  root.replaceChildren(head, portsBar, body);
}
