/** Modelo puro del panel de Navegador integrado (pestañas, historial atrás/adelante, URLs públicas/localhost y búsqueda). */

export const BROWSER_WELCOME_URL = "local:welcome";

export interface BrowserTab {
  id: string;
  url: string;
  title: string;
  history: string[];
  historyIndex: number;
}

export interface BrowserState {
  tabs: BrowserTab[];
  activeId: string;
}

let tabSeq = 0;

const UNSAFE_SCHEME = /^(?:javascript|file|data|vbscript|about|blob):/i;

/**
 * Normaliza entradas del omnibox del navegador nativo:
 * - `local:welcome` / `inicio` → página de inicio
 * - Puerto numérico (`5173`) → `http://localhost:5173/`
 * - `localhost:...` / `127.0.0.1:...` → `http://...`
 * - URL `http://` o `https://` válida → tal cual
 * - Dominio sin esquema (`github.com`, `docs.rs/tauri`) → `https://...`
 * - Consulta de texto libre → búsqueda en DuckDuckGo
 * Rechaza siempre esquemas inseguros (`javascript:`, `file:`, `data:`, etc.).
 */
export function normalizeBrowserUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed === BROWSER_WELCOME_URL || trimmed.toLowerCase() === "inicio") return BROWSER_WELCOME_URL;
  if (UNSAFE_SCHEME.test(trimmed)) return null;

  let candidate = trimmed;
  if (/^\d{2,5}$/.test(candidate)) {
    candidate = `http://localhost:${candidate}/`;
  } else if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(candidate)) {
    candidate = `http://${candidate}`;
  } else if (/^https?:\/\//i.test(candidate)) {
    // ya tiene esquema permitido
  } else if (!/\s/.test(candidate) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/:?#].*)?$/i.test(candidate)) {
    candidate = `https://${candidate}`;
  } else {
    return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
  }

  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Valida estrictamente direcciones locales (`http://localhost` o `http://127.0.0.1`). */
export function normalizeLocalOnlyUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (/^\d{2,5}$/.test(candidate)) {
    candidate = `http://localhost:${candidate}/`;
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

/** Etiqueta corta y legible para una pestaña del navegador. */
export function browserTabLabel(url: string, welcomeLabel = "Inicio"): string {
  if (url === BROWSER_WELCOME_URL) return welcomeLabel;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, "");
    const hostPort = u.port ? `${host}:${u.port}` : host;
    const path = u.pathname && u.pathname !== "/" ? u.pathname : "";
    return `${hostPort}${path}`.slice(0, 28);
  } catch {
    return url.slice(0, 28) || welcomeLabel;
  }
}

export function createBrowserTab(initialUrl = BROWSER_WELCOME_URL, welcomeLabel = "Inicio"): BrowserTab {
  const url = normalizeBrowserUrl(initialUrl) ?? BROWSER_WELCOME_URL;
  return {
    id: `btab-${Date.now()}-${++tabSeq}`,
    url,
    title: browserTabLabel(url, welcomeLabel),
    history: [url],
    historyIndex: 0,
  };
}

export function createInitialBrowserState(initialUrl = BROWSER_WELCOME_URL, welcomeLabel = "Inicio"): BrowserState {
  const first = createBrowserTab(initialUrl, welcomeLabel);
  return { tabs: [first], activeId: first.id };
}

export function getActiveBrowserTab(state: BrowserState): BrowserTab | undefined {
  return state.tabs.find((t) => t.id === state.activeId) ?? state.tabs[0];
}

export function addBrowserTab(state: BrowserState, initialUrl = BROWSER_WELCOME_URL, welcomeLabel = "Inicio"): BrowserState {
  const tab = createBrowserTab(initialUrl, welcomeLabel);
  return { tabs: [...state.tabs, tab], activeId: tab.id };
}

export function activateBrowserTab(state: BrowserState, id: string): BrowserState {
  if (!state.tabs.some((t) => t.id === id)) return state;
  return { ...state, activeId: id };
}

export function closeBrowserTab(state: BrowserState, id: string): BrowserState {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return state;
  const nextTabs = state.tabs.filter((t) => t.id !== id);
  if (!nextTabs.length) return { tabs: [], activeId: "" };
  const nextActive = state.activeId === id ? nextTabs[Math.min(idx, nextTabs.length - 1)].id : state.activeId;
  return { tabs: nextTabs, activeId: nextActive };
}

export function navigateTab(state: BrowserState, id: string, rawUrl: string, welcomeLabel = "Inicio"): BrowserState {
  const url = normalizeBrowserUrl(rawUrl);
  if (!url) return state;
  return {
    ...state,
    tabs: state.tabs.map((tab) => {
      if (tab.id !== id) return tab;
      if (tab.url === url) return tab;
      const truncated = tab.history.slice(0, tab.historyIndex + 1);
      truncated.push(url);
      return {
        ...tab,
        url,
        title: browserTabLabel(url, welcomeLabel),
        history: truncated,
        historyIndex: truncated.length - 1,
      };
    }),
  };
}

export const canGoBack = (tab?: BrowserTab) => !!tab && tab.historyIndex > 0;
export const canGoForward = (tab?: BrowserTab) => !!tab && tab.historyIndex < tab.history.length - 1;

export function stepTabHistory(state: BrowserState, id: string, delta: -1 | 1, welcomeLabel = "Inicio"): BrowserState {
  return {
    ...state,
    tabs: state.tabs.map((tab) => {
      if (tab.id !== id) return tab;
      const nextIdx = tab.historyIndex + delta;
      if (nextIdx < 0 || nextIdx >= tab.history.length) return tab;
      const url = tab.history[nextIdx];
      return {
        ...tab,
        url,
        title: browserTabLabel(url, welcomeLabel),
        historyIndex: nextIdx,
      };
    }),
  };
}

/** Detecta URLs locales (`http://localhost:PORT` o `http://127.0.0.1:PORT`) en la salida de la terminal. */
export function detectLocalUrlsInText(text: string): string[] {
  const found = new Set<string>();
  const re = /http:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}(?:\/[^\s"'<>)]*)?/gi;
  for (const m of text.matchAll(re)) {
    const clean = normalizeLocalOnlyUrl(m[0].replace(/[.,;]+$/, ""));
    if (clean) found.add(clean);
  }
  return Array.from(found);
}
