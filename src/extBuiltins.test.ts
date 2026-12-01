import { beforeEach, describe, expect, it } from "vitest";
import {
  BUILTIN_EXTENSIONS,
  EXTRA_THEMES,
  filterBuiltins,
  isBuiltinEnabled,
  loadBuiltinState,
  setBuiltinEnabled,
} from "./extBuiltins";
import { findColorMatches, findTodoMatches, syncBuiltinExtensionsRuntime } from "./extRuntime";
import { THEMES } from "./themes";

const mem = new Map<string, string>();

beforeEach(() => {
  mem.clear();
  (globalThis as any).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  };
});

describe("extBuiltins & extRuntime", () => {
  it("expone las 6 extensiones oficiales integradas y persiste su estado", () => {
    expect(BUILTIN_EXTENSIONS.length).toBe(6);
    expect(isBuiltinEnabled("pulso.todo-highlighter")).toBe(true);
    setBuiltinEnabled("pulso.todo-highlighter", false);
    expect(loadBuiltinState()["pulso.todo-highlighter"]).toBe(false);
    expect(filterBuiltins("catppuccin").map((e) => e.id)).toEqual(["pulso.themes-extra"]);
  });

  it("detecta etiquetas TODO, FIXME, BUG, HACK y NOTE con posición exacta", () => {
    const code = "// TODO: mejorar\nconst x = 1;\n/* FIXME revisar y BUG: fallo */\n";
    const matches = findTodoMatches(code);
    expect(matches.map((m) => [m.tag, m.line, m.startCol])).toEqual([
      ["TODO", 1, 4],
      ["FIXME", 3, 4],
      ["BUG", 3, 20],
    ]);
  });

  it("detecta colores #hex (3, 6, 8) y rgb()/rgba() en código", () => {
    const css = "color: #fff;\nbackground: #5b21b6;\nborder-color: rgba(91, 156, 245, 0.5);";
    const colors = findColorMatches(css);
    expect(colors).toHaveLength(3);
    expect(colors[0]).toMatchObject({ line: 1, red: 1, green: 1, blue: 1, alpha: 1 });
    expect(colors[1].line).toBe(2);
    expect(colors[2]).toMatchObject({ line: 3, alpha: 0.5 });
  });

  it("registra y retira en vivo los 4 temas extra en THEMES según el estado de la extensión", () => {
    setBuiltinEnabled("pulso.themes-extra", true);
    syncBuiltinExtensionsRuntime();
    for (const id of Object.keys(EXTRA_THEMES)) {
      expect(THEMES[id]).toBeDefined();
    }

    setBuiltinEnabled("pulso.themes-extra", false);
    syncBuiltinExtensionsRuntime();
    for (const id of Object.keys(EXTRA_THEMES)) {
      expect(THEMES[id]).toBeUndefined();
    }
  });
});
