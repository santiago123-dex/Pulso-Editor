import { describe, expect, it } from "vitest";
import {
  addBrowserTab,
  BROWSER_WELCOME_URL,
  canGoBack,
  canGoForward,
  closeBrowserTab,
  createInitialBrowserState,
  detectLocalUrlsInText,
  getActiveBrowserTab,
  navigateTab,
  normalizeBrowserUrl,
  stepTabHistory,
} from "./browserModel";

describe("browserModel", () => {
  it("normalizes local URLs, ports, and welcome URL while rejecting external hosts", () => {
    expect(normalizeBrowserUrl("5173")).toBe("http://localhost:5173/");
    expect(normalizeBrowserUrl("localhost:3000/app")).toBe("http://localhost:3000/app");
    expect(normalizeBrowserUrl(BROWSER_WELCOME_URL)).toBe(BROWSER_WELCOME_URL);
    expect(normalizeBrowserUrl("https://evil.example.com")).toBeNull();
  });

  it("manages multiple tabs and per-tab back/forward history", () => {
    let st = createInitialBrowserState();
    const t1 = getActiveBrowserTab(st)!;
    expect(t1.url).toBe(BROWSER_WELCOME_URL);
    expect(canGoBack(t1)).toBe(false);

    st = navigateTab(st, t1.id, "5173");
    st = navigateTab(st, t1.id, "3000");
    expect(getActiveBrowserTab(st)?.url).toBe("http://localhost:3000/");
    expect(canGoBack(getActiveBrowserTab(st))).toBe(true);

    st = stepTabHistory(st, t1.id, -1);
    expect(getActiveBrowserTab(st)?.url).toBe("http://localhost:5173/");
    expect(canGoForward(getActiveBrowserTab(st))).toBe(true);

    // Navegar desde el medio descarta el historial futuro
    st = navigateTab(st, t1.id, "8080");
    expect(canGoForward(getActiveBrowserTab(st))).toBe(false);

    // Añadir y cerrar pestañas
    st = addBrowserTab(st, "4321");
    expect(st.tabs).toHaveLength(2);
    const t2 = getActiveBrowserTab(st)!;
    expect(t2.url).toBe("http://localhost:4321/");
    st = closeBrowserTab(st, t2.id);
    expect(st.tabs).toHaveLength(1);
    expect(st.activeId).toBe(t1.id);
  });

  it("detects localhost dev server URLs from terminal output", () => {
    const out = "  ➜  Local:   http://localhost:5173/\n  ➜  API: http://127.0.0.1:8787/v1";
    expect(detectLocalUrlsInText(out)).toEqual(["http://localhost:5173/", "http://127.0.0.1:8787/v1"]);
  });
});
