/**
 * Panel de Navegador Nativo estilo Scrakk:
 * - WebView hijo nativo de Tauri v2 (`browser_navigate` / `browser_set_bounds` / `browser_hide`)
 *   para navegar cualquier sitio web público (`https://`) o `localhost` sin bloqueos de `iframe`.
 * - Panel acoplado lado a lado con el editor, redimensionable, maximizable, multipestaña e historial.
 * - Tipografía Inter, radios cápsula e iconos SVG limpios.
 */
import { invoke } from "@tauri-apps/api/core";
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
  normalizeLocalOnlyUrl,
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

const PUBLIC_BOOKMARKS: ReadonlyArray<{ title: string; sub: string; url: string }> = [
  { title: "Google", sub: "google.com", url: "https://www.google.com/" },
  { title: "GitHub", sub: "github.com", url: "https://github.com/" },
  { title: "MDN Docs", sub: "developer.mozilla.org", url: "https://developer.mozilla.org/" },
  { title: "Stack Overflow", sub: "stackoverflow.com", url: "https://stackoverflow.com/" },
];

const LOCAL_LAUNCHERS: ReadonlyArray<{ port: number; name: string }> = [
  { port: 5173, name: "Vite" },
  { port: 3000, name: "Next / React" },
  { port: 4321, name: "Astro" },
  { port: 8080, name: "API / Vue" },
  { port: 8787, name: "Pulso Cloud" },
];

const SVG = {
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  forward: '<svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>',
  reload: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  desktop: '<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  tablet: '<svg viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
  mobile: '<svg viewBox="0 0 24 24"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
  max: '<svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  split: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 3h7v7M10 14L21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg>',
};

export type ViewportPreset = "desktop" | "tablet" | "mobile";

export const VIEWPORT_WIDTHS: Record<ViewportPreset, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

/** Valida y normaliza una dirección de vista previa local (solo `http://localhost` o `http://127.0.0.1`). */
export function normalizeLocalPreviewUrl(raw: string): string | null {
  return normalizeLocalOnlyUrl(raw);
}

const isTauriEnv = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let browserState: BrowserState | null = null;
let browserOpen = false;
let browserMaximized = false;
let preset: ViewportPreset = "desktop";
let resizerBound = false;
let boundsObserver: ResizeObserver | null = null;
let modalObserver: MutationObserver | null = null;
let activeStageEl: HTMLElement | null = null;
let lastNativeUrl = "";

function hasBlockingOverlay(): boolean {
  const settings = document.getElementById("settings-page");
  const quickopen = document.getElementById("quickopen");
  return (
    (!!settings && !settings.hidden) ||
    (!!quickopen && !quickopen.hidden) ||
    !!document.querySelector(".modal, .onb-backdrop, .inline-edit-overlay")
  );
}

function syncNativeBounds(): void {
  if (!isTauriEnv() || !browserOpen || !activeStageEl) return;
  const active = browserState ? getActiveBrowserTab(browserState) : undefined;
  if (!active || active.url === BROWSER_WELCOME_URL || hasBlockingOverlay()) {
    void invoke("browser_hide").catch(() => {});
    return;
  }
  const rect = activeStageEl.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) {
    void invoke("browser_hide").catch(() => {});
    return;
  }
  const args = { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  if (lastNativeUrl !== active.url) {
    lastNativeUrl = active.url;
    void invoke("browser_navigate", { url: active.url, ...args }).catch((err) => {
      lastNativeUrl = "";
      const holder = activeStageEl?.querySelector<HTMLElement>(".bp-native-placeholder");
      if (holder) holder.textContent = String(err);
      setStatus(String(err), 5000);
    });
  } else {
    void invoke("browser_set_bounds", args).catch(() => {});
    void invoke("browser_show").catch(() => {});
  }
}

function attachObservers(): void {
  if (!isTauriEnv()) return;
  if (!modalObserver) {
    modalObserver = new MutationObserver(() => syncNativeBounds());
    modalObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
    window.addEventListener("resize", () => syncNativeBounds());
  }
}

function syncBrowserUiState(): void {
  const app = document.getElementById("app");
  const panel = document.getElementById("browser-panel");
  const resizer = document.getElementById("browser-resizer");
  app?.classList.toggle("browser-open", browserOpen);
  app?.classList.toggle("browser-max", browserOpen && browserMaximized);
  if (panel) panel.hidden = !browserOpen;
  if (resizer) resizer.hidden = !browserOpen || browserMaximized;
  document.querySelector<HTMLElement>('.act[data-view="browser"]')?.classList.toggle("active", browserOpen);
  const savedW = readStorage(STORAGE_WIDTH_KEY);
  if (savedW && app) {
    const parsed = Number.parseFloat(savedW);
    if (Number.isFinite(parsed) && savedW.endsWith("px")) {
      const maxW = Math.max(280, Math.round(window.innerWidth * 0.62));
      app.style.setProperty("--browser-w", `${Math.min(maxW, Math.max(280, Math.round(parsed)))}px`);
    } else {
      app.style.setProperty("--browser-w", savedW);
    }
  }
  if (!browserOpen && isTauriEnv()) {
    void invoke("browser_hide").catch(() => {});
  }
}

function bindBrowserResizer(): void {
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
      const clamped = Math.max(300, Math.min(window.innerWidth - 360, px));
      const val = `${Math.round(clamped)}px`;
      app.style.setProperty("--browser-w", val);
      writeStorage(STORAGE_WIDTH_KEY, val);
      syncNativeBounds();
    };
    const up = () => {
      resizer.classList.remove("dragging");
      panel.classList.remove("dragging-resize");
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      syncNativeBounds();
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
    const startUrl = initialUrl ?? BROWSER_WELCOME_URL;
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
  attachObservers();
  syncBrowserUiState();
  renderBrowserPanel();
}

function makeIconBtn(svg: string, title: string, active = false): HTMLButtonElement {
  const b = h("button", `bp-nav-btn${active ? " active" : ""}`) as HTMLButtonElement;
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.innerHTML = svg;
  return b;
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
    const ico = h("span", "bp-tab-icon");
    ico.innerHTML = tab.url === BROWSER_WELCOME_URL ? SVG.home : SVG.globe;
    btn.append(ico, h("span", "bp-tab-title", tab.title));
    const closeTab = h("button", "bp-tab-close") as HTMLButtonElement;
    closeTab.type = "button";
    closeTab.title = t("Cerrar pestaña");
    closeTab.innerHTML = SVG.close;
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
  const addBtn = h("button", "bp-tab-add") as HTMLButtonElement;
  addBtn.type = "button";
  addBtn.title = t("Nueva pestaña");
  addBtn.innerHTML = SVG.plus;
  addBtn.onclick = () => {
    if (!browserState) return;
    browserState = addBrowserTab(browserState, BROWSER_WELCOME_URL, welcomeLabel);
    renderBrowserPanel();
  };
  strip.append(addBtn);

  // 2. Barra de navegación (iconos SVG limpios + omnibox cápsula)
  const toolbar = h("div", "bp-toolbar");
  const backBtn = makeIconBtn(SVG.back, t("Atrás"));
  backBtn.disabled = !canGoBack(active);
  backBtn.onclick = () => {
    if (!browserState) return;
    browserState = stepTabHistory(browserState, active.id, -1, welcomeLabel);
    renderBrowserPanel();
  };

  const fwdBtn = makeIconBtn(SVG.forward, t("Adelante"));
  fwdBtn.disabled = !canGoForward(active);
  fwdBtn.onclick = () => {
    if (!browserState) return;
    browserState = stepTabHistory(browserState, active.id, 1, welcomeLabel);
    renderBrowserPanel();
  };

  const reloadBtn = makeIconBtn(SVG.reload, t("Recargar vista previa"));
  reloadBtn.disabled = active.url === BROWSER_WELCOME_URL;
  reloadBtn.onclick = () => {
    if (isTauriEnv()) {
      void invoke("browser_reload").catch(() => {});
    } else {
      renderBrowserPanel();
    }
  };

  const homeBtn = makeIconBtn(SVG.home, t("Inicio"), active.url === BROWSER_WELCOME_URL);
  homeBtn.onclick = () => {
    if (!browserState) return;
    browserState = navigateTab(browserState, active.id, BROWSER_WELCOME_URL, welcomeLabel);
    renderBrowserPanel();
  };

  const urlWrap = h("div", "bp-url-wrap");
  const urlIcon = h("span", "bp-url-icon");
  urlIcon.innerHTML = active.url.startsWith("https://") ? SVG.lock : SVG.globe;
  const urlInput = document.createElement("input");
  urlInput.type = "text";
  urlInput.className = "webprev-url";
  urlInput.value = active.url === BROWSER_WELCOME_URL ? "" : active.url;
  urlInput.placeholder = t("Buscar en la web o escribir una URL (ej. github.com, 5173)…");
  urlInput.setAttribute("aria-label", t("URL local (localhost)"));
  const goTo = (raw: string) => {
    if (!browserState) return;
    const normalized = normalizeBrowserUrl(raw);
    if (!normalized) {
      setStatus(t("URL no permitida en el navegador integrado"), 4000);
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
  urlWrap.append(urlIcon, urlInput);

  const deskBtn = makeIconBtn(SVG.desktop, t("Escritorio"), preset === "desktop");
  deskBtn.onclick = () => {
    preset = "desktop";
    renderBrowserPanel();
  };
  const tabBtn = makeIconBtn(SVG.tablet, "Tablet (768px)", preset === "tablet");
  tabBtn.onclick = () => {
    preset = "tablet";
    renderBrowserPanel();
  };
  const mobBtn = makeIconBtn(SVG.mobile, "Móvil (390px)", preset === "mobile");
  mobBtn.onclick = () => {
    preset = "mobile";
    renderBrowserPanel();
  };

  const maxBtn = makeIconBtn(
    browserMaximized ? SVG.split : SVG.max,
    browserMaximized ? t("Mostrar lado a lado con el editor") : t("Maximizar navegador"),
    browserMaximized,
  );
  maxBtn.onclick = () => {
    browserMaximized = !browserMaximized;
    syncBrowserUiState();
    renderBrowserPanel();
    requestAnimationFrame(() => syncNativeBounds());
    window.setTimeout(() => syncNativeBounds(), 190);
  };

  const extBtn = makeIconBtn(SVG.ext, t("Abrir en el navegador del sistema"));
  extBtn.disabled = active.url === BROWSER_WELCOME_URL;
  extBtn.onclick = () => {
    if (active.url !== BROWSER_WELCOME_URL) void openExternal(active.url);
  };

  const closeBtn = makeIconBtn(SVG.close, t("Cerrar navegador"));
  closeBtn.onclick = closeWebPreview;

  toolbar.append(backBtn, fwdBtn, reloadBtn, homeBtn, urlWrap, deskBtn, tabBtn, mobBtn, h("span", "bp-sep"), maxBtn, extBtn, closeBtn);

  // 3. Cuerpo: Página de inicio o WebView nativo de Tauri (fallback a iframe fuera de Tauri)
  boundsObserver?.disconnect();
  boundsObserver = null;
  activeStageEl = null;

  const body = h("div", "webprev-body");
  if (active.url === BROWSER_WELCOME_URL) {
    if (isTauriEnv()) void invoke("browser_hide").catch(() => {});
    const welcome = h("div", "bp-welcome");

    const hero = h("div", "bp-welcome-hero");
    hero.append(
      h("h3", "", t("Navegador integrado de Pulso")),
      h("p", "", t("Navega documentación, GitHub o tu servidor localhost lado a lado con tu código.")),
    );

    const searchBox = h("div", "bp-search-box");
    searchBox.innerHTML = SVG.search;
    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "bp-search-input";
    searchInput.placeholder = t("Buscar en la web o escribir una URL (ej. github.com, 5173)…");
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && searchInput.value.trim()) {
        e.preventDefault();
        goTo(searchInput.value);
      }
    });
    searchBox.append(searchInput);

    const pubSec = h("div", "");
    pubSec.append(h("div", "bp-sec-title", t("Accesos rápidos")));
    const pubCards = h("div", "bp-cards");
    for (const site of PUBLIC_BOOKMARKS) {
      const card = h("button", "bp-card") as HTMLButtonElement;
      card.type = "button";
      card.append(h("span", "bp-card-title", site.title), h("span", "bp-card-sub", site.sub));
      card.onclick = () => goTo(site.url);
      pubCards.append(card);
    }
    pubSec.append(pubCards);

    const locSec = h("div", "");
    locSec.append(h("div", "bp-sec-title", t("Servidores locales")));
    const chips = h("div", "bp-chips");
    for (const item of LOCAL_LAUNCHERS) {
      const chip = h("button", "bp-chip") as HTMLButtonElement;
      chip.type = "button";
      chip.append(h("span", "bp-chip-port", `:${item.port}`), h("span", "", item.name));
      chip.onclick = () => goTo(String(item.port));
      chips.append(chip);
    }
    locSec.append(chips);

    welcome.append(hero, searchBox, pubSec, locSec);
    body.append(welcome);
  } else {
    const stage = h("div", `webprev-stage${preset !== "desktop" ? " framed" : ""}`);
    stage.style.width = VIEWPORT_WIDTHS[preset];
    activeStageEl = stage;

    if (isTauriEnv()) {
      stage.append(h("div", "bp-native-placeholder", t("Cargando {url}…", { url: active.url })));
      body.append(stage);
      panel.replaceChildren(strip, toolbar, body);
      boundsObserver = new ResizeObserver(() => syncNativeBounds());
      boundsObserver.observe(stage);
      requestAnimationFrame(() => syncNativeBounds());
      window.setTimeout(() => syncNativeBounds(), 190);
      return;
    }

    const frame = document.createElement("iframe");
    frame.className = "webprev-frame";
    frame.src = active.url;
    frame.title = t("Vista previa web (localhost)");
    stage.append(frame);
    body.append(stage);
  }

  panel.replaceChildren(strip, toolbar, body);
}
