/**
 * Panel de Navegador integrado estilo Scrakk:
 * - Acoplado lado a lado con el editor (redimensionable y maximizable).
 * - Múltiples pestañas (+ / ×), historial atrás/adelante, recarga y página de inicio local.
 * - Presets de viewport (Escritorio / 768px / 390px) y puertos rápidos localhost.
 */
import {
  activateBrowserTab,
  addBrowserTab,
  BROWSER_WELCOME_URL,
  canGoBack,
  canGoForward,
  closeBrowserTab,
  createInitialBrowserState,
  getActiveBrowserTab,
  navigateTab,
  normalizeBrowserUrl,
  stepTabHistory,
  type BrowserState,
} from "./browserModel";
import { readStorage, writeStorage } from "./core/storage";
import { openExternal } from "./external";
import { t } from "./i18n";
import { getLayoutDock } from "./layoutDock";
import { setStatus } from "./ui";
import { h } from "./util";
import "./webPreview.css";

const STORAGE_URL_KEY = "pulso.webPreviewUrl";
const STORAGE_WIDTH_KEY = "pulso.browserWidth";

const QUICK_LAUNCHERS: ReadonlyArray<{ port: number; name: string }> = [
  { port: 5173, name: "Vite" },
  { port: 3000, name: "Next.js / React" },
  { port: 4321, name: "Astro" },
  { port: 8080, name: "API / Vue" },
  { port: 8787, name: "Pulso Cloud" },
];

export type ViewportPreset = "desktop" | "tablet" | "mobile";

export const VIEWPORT_WIDTHS: Record<ViewportPreset, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

/** Valida y normaliza una dirección de vista previa local (solo `http://localhost` o `http://127.0.0.1`). */
export function normalizeLocalPreviewUrl(raw: string): string | null {
  const url = normalizeBrowserUrl(raw);
  return url && url !== BROWSER_WELCOME_URL ? url : null;
}

let browserState: BrowserState | null = null;
let browserOpen = false;
let browserMaximized = false;
let preset: ViewportPreset = "desktop";
let resizerBound = false;
let reloadCounter = 0;

function syncBrowserUiState() {
  const app = document.getElementById("app");
  const panel = document.getElementById("browser-panel");
  const resizer = document.getElementById("browser-resizer");
  app?.classList.toggle("browser-open", browserOpen);
  app?.classList.toggle("browser-max", browserOpen && browserMaximized);
  if (panel) panel.hidden = !browserOpen;
  if (resizer) resizer.hidden = !browserOpen || browserMaximized;
  document.querySelector<HTMLElement>('.act[data-view="browser"]')?.classList.toggle("active", browserOpen);
  const savedW = readStorage(STORAGE_WIDTH_KEY);
  if (savedW && app) app.style.setProperty("--browser-w", savedW);
}

function bindBrowserResizer() {
  if (resizerBound) return;
  const resizer = document.getElementById("browser-resizer");
  const panel = document.getElementById("browser-panel");
  const app = document.getElementById("app");
  if (!resizer || !panel || !app) return;
  resizerBound = true;

  resizer.onmousedown = (e) => {
    e.preventDefault();
    resizer.classList.add("dragging");
    panel.classList.add("dragging-resize");
    const move = (ev: MouseEvent) => {
      const rightSide = getLayoutDock().sidebarSide !== "right";
      const px = rightSide ? window.innerWidth - ev.clientX - 10 : ev.clientX - 10;
      const clamped = Math.max(280, Math.min(window.innerWidth - 360, px));
      const val = `${Math.round(clamped)}px`;
      app.style.setProperty("--browser-w", val);
      writeStorage(STORAGE_WIDTH_KEY, val);
    };
    const up = () => {
      resizer.classList.remove("dragging");
      panel.classList.remove("dragging-resize");
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
}

export function isWebPreviewOpen(): boolean {
  const panel = document.getElementById("browser-panel");
  return browserOpen && !!panel && !panel.hidden;
}

export function closeWebPreview(): void {
  browserOpen = false;
  browserMaximized = false;
  syncBrowserUiState();
}

export function toggleWebPreview(initialUrl?: string): void {
  if (isWebPreviewOpen()) {
    closeWebPreview();
    return;
  }
  openWebPreview(initialUrl);
}

export function openWebPreview(initialUrl?: string): void {
  const welcomeLabel = t("Inicio");
  if (!browserState || !browserState.tabs.length) {
    const startUrl = initialUrl ?? readStorage(STORAGE_URL_KEY) ?? BROWSER_WELCOME_URL;
    browserState = createInitialBrowserState(startUrl, welcomeLabel);
  } else if (initialUrl) {
    const normalized = normalizeBrowserUrl(initialUrl);
    if (normalized) {
      const active = getActiveBrowserTab(browserState);
      if (active) {
        browserState = navigateTab(browserState, active.id, normalized, welcomeLabel);
      }
    }
  }
  browserOpen = true;
  bindBrowserResizer();
  syncBrowserUiState();
  renderBrowserPanel();
}

function renderBrowserPanel(): void {
  const panel = document.getElementById("browser-panel");
  if (!panel || !browserState) return;
  const welcomeLabel = t("Inicio");
  const active = getActiveBrowserTab(browserState);
  if (!active) {
    closeWebPreview();
    return;
  }

  // 1. Barra de pestañas propia del navegador (estilo Scrakk)
  const strip = h("div", "bp-tabstrip");
  for (const tab of browserState.tabs) {
    const btn = h("div", `bp-tab${tab.id === active.id ? " active" : ""}`);
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(tab.id === active.id));
    btn.title = tab.url === BROWSER_WELCOME_URL ? welcomeLabel : tab.url;
    btn.onclick = () => {
      if (!browserState) return;
      browserState = activateBrowserTab(browserState, tab.id);
      renderBrowserPanel();
    };
    btn.append(h("span", "bp-tab-title", tab.title));
    const closeTab = h("button", "bp-tab-close", "×") as HTMLButtonElement;
    closeTab.type = "button";
    closeTab.title = t("Cerrar pestaña");
    closeTab.onclick = (e) => {
      e.stopPropagation();
      if (!browserState) return;
      browserState = closeBrowserTab(browserState, tab.id);
      if (!browserState.tabs.length) {
        closeWebPreview();
      } else {
        renderBrowserPanel();
      }
    };
    btn.append(closeTab);
    strip.append(btn);
  }
  const addBtn = h("button", "bp-tab-add", "+") as HTMLButtonElement;
  addBtn.type = "button";
  addBtn.title = t("Nueva pestaña");
  addBtn.onclick = () => {
    if (!browserState) return;
    browserState = addBrowserTab(browserState, BROWSER_WELCOME_URL, welcomeLabel);
    renderBrowserPanel();
  };
  strip.append(addBtn);

  // 2. Barra de navegación (Atrás, Adelante, Recargar, Inicio, Omnibox, Presets, Maximizar, Externo, Cerrar)
  const toolbar = h("div", "bp-toolbar");
  const backBtn = h("button", "bp-nav-btn", "←") as HTMLButtonElement;
  backBtn.type = "button";
  backBtn.title = t("Atrás");
  backBtn.disabled = !canGoBack(active);
  backBtn.onclick = () => {
    if (!browserState) return;
    browserState = stepTabHistory(browserState, active.id, -1, welcomeLabel);
    renderBrowserPanel();
  };

  const fwdBtn = h("button", "bp-nav-btn", "→") as HTMLButtonElement;
  fwdBtn.type = "button";
  fwdBtn.title = t("Adelante");
  fwdBtn.disabled = !canGoForward(active);
  fwdBtn.onclick = () => {
    if (!browserState) return;
    browserState = stepTabHistory(browserState, active.id, 1, welcomeLabel);
    renderBrowserPanel();
  };

  const reloadBtn = h("button", "bp-nav-btn", "↻") as HTMLButtonElement;
  reloadBtn.type = "button";
  reloadBtn.title = t("Recargar vista previa");
  reloadBtn.disabled = active.url === BROWSER_WELCOME_URL;
  reloadBtn.onclick = () => {
    reloadCounter++;
    renderBrowserPanel();
  };

  const homeBtn = h("button", "bp-nav-btn", "⌂") as HTMLButtonElement;
  homeBtn.type = "button";
  homeBtn.title = t("Inicio");
  homeBtn.onclick = () => {
    if (!browserState) return;
    browserState = navigateTab(browserState, active.id, BROWSER_WELCOME_URL, welcomeLabel);
    renderBrowserPanel();
  };

  const urlInput = document.createElement("input");
  urlInput.type = "text";
  urlInput.className = "webprev-url";
  urlInput.value = active.url === BROWSER_WELCOME_URL ? "" : active.url;
  urlInput.placeholder = t("http://localhost:5173 o puerto (ej. 3000)…");
  urlInput.setAttribute("aria-label", t("URL local (localhost)"));
  const goTo = (raw: string) => {
    if (!browserState) return;
    const normalized = normalizeBrowserUrl(raw);
    if (!normalized) {
      setStatus(t("Solo se permiten direcciones locales (http://localhost o http://127.0.0.1)"), 4500);
      return;
    }
    browserState = navigateTab(browserState, active.id, normalized, welcomeLabel);
    if (normalized !== BROWSER_WELCOME_URL) writeStorage(STORAGE_URL_KEY, normalized);
    renderBrowserPanel();
  };
  urlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      goTo(urlInput.value);
    }
  });

  const makePresetBtn = (p: ViewportPreset, label: string) => {
    const b = h("button", `bp-nav-btn${preset === p ? " active" : ""}`, label) as HTMLButtonElement;
    b.type = "button";
    b.onclick = () => {
      preset = p;
      renderBrowserPanel();
    };
    return b;
  };
  const deskBtn = makePresetBtn("desktop", t("Escritorio"));
  const tabBtn = makePresetBtn("tablet", "768px");
  const mobBtn = makePresetBtn("mobile", "390px");

  const maxBtn = h("button", `bp-nav-btn${browserMaximized ? " active" : ""}`, browserMaximized ? "⤡" : "⤢") as HTMLButtonElement;
  maxBtn.type = "button";
  maxBtn.title = browserMaximized ? t("Mostrar lado a lado con el editor") : t("Maximizar navegador");
  maxBtn.onclick = () => {
    browserMaximized = !browserMaximized;
    syncBrowserUiState();
    renderBrowserPanel();
  };

  const extBtn = h("button", "bp-nav-btn", "↗") as HTMLButtonElement;
  extBtn.type = "button";
  extBtn.title = t("Abrir en el navegador del sistema");
  extBtn.disabled = active.url === BROWSER_WELCOME_URL;
  extBtn.onclick = () => {
    if (active.url !== BROWSER_WELCOME_URL) void openExternal(active.url);
  };

  const closeBtn = h("button", "bp-nav-btn", "×") as HTMLButtonElement;
  closeBtn.type = "button";
  closeBtn.title = t("Cerrar navegador");
  closeBtn.onclick = closeWebPreview;

  toolbar.append(backBtn, fwdBtn, reloadBtn, homeBtn, urlInput, deskBtn, tabBtn, mobBtn, maxBtn, extBtn, closeBtn);

  // 3. Cuerpo: página de inicio local o iframe con viewport responsive
  const body = h("div", "webprev-body");
  if (active.url === BROWSER_WELCOME_URL) {
    const welcome = h("div", "bp-welcome");
    const intro = h("div", "");
    intro.append(
      h("h3", "", t("Navegador integrado de Pulso")),
      h("p", "", t("Abre tu servidor local lado a lado con el código. Escribe un puerto (ej. 5173) o elige un acceso rápido:")),
    );
    const cards = h("div", "bp-cards");
    for (const item of QUICK_LAUNCHERS) {
      const card = h("button", "bp-card") as HTMLButtonElement;
      card.type = "button";
      card.append(h("span", "bp-card-port", `localhost:${item.port}`), h("span", "bp-card-name", item.name));
      card.onclick = () => goTo(String(item.port));
      cards.append(card);
    }
    welcome.append(intro, cards);
    body.append(welcome);
  } else {
    const stage = h("div", `webprev-stage${preset !== "desktop" ? " framed" : ""}`);
    stage.style.width = VIEWPORT_WIDTHS[preset];
    const frame = document.createElement("iframe");
    frame.className = "webprev-frame";
    frame.dataset.reload = String(reloadCounter);
    frame.src = active.url;
    frame.title = t("Vista previa web (localhost)");
    stage.append(frame);
    body.append(stage);
  }

  panel.replaceChildren(strip, toolbar, body);
}
