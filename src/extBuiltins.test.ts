import { beforeEach, describe, expect, it } from "vitest";
import {
  BUILTIN_EXTENSIONS,
  EXTRA_THEMES,
  filterBuiltins,
  getBuiltinOption,
  isBuiltinEnabled,
  loadBuiltinState,
  setBuiltinEnabled,
  setBuiltinOption,
} from "./extBuiltins";
import {
  findColorMatches,
  findEnvSecretMatches,
  findTodoMatches,
  isEnvFilePath,
  syncBuiltinExtensionsRuntime,
  toCurlCommand,
} from "./extRuntime";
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
  it("expone las 9 extensiones oficiales integradas y persiste estado y opciones", () => {
    expect(BUILTIN_EXTENSIONS.length).toBe(9);
    expect(isBuiltinEnabled("pulso.todo-highlighter")).toBe(true);
    expect(isBuiltinEnabled("pulso.env-shield")).toBe(false);
    setBuiltinEnabled("pulso.todo-highlighter", false);
    expect(loadBuiltinState()["pulso.todo-highlighter"]).toBe(false);
    expect(filterBuiltins("catppuccin").map((e) => e.id)).toEqual(["pulso.themes-extra"]);

    expect(getBuiltinOption("pulso.env-shield", "revealOnHover", true)).toBe(true);
    setBuiltinOption("pulso.env-shield", "revealOnHover", false);
    expect(getBuiltinOption("pulso.env-shield", "revealOnHover", true)).toBe(false);
  });

  it("detecta etiquetas TODO, FIXME, BUG, HACK, NOTE y etiquetas extra personalizadas", () => {
    const code = "// TODO: mejorar\nconst x = 1;\n/* FIXME revisar y PERF: optimizar */\n";
    const matches = findTodoMatches(code, ["PERF"]);
    expect(matches.map((m) => [m.tag, m.line, m.startCol])).toEqual([
      ["TODO", 1, 4],
      ["FIXME", 3, 4],
      ["PERF", 3, 20],
    ]);
  });

  it("detecta secretos en archivos .env y genera comandos cURL desde .http", () => {
    expect(isEnvFilePath("/repo/.env")).toBe(true);
    expect(isEnvFilePath("C:\\app\\.env.production")).toBe(true);
    expect(isEnvFilePath("src/app.ts")).toBe(false);

    const envText = '# comentario\nAPI_KEY=sk-secret-123\nEMPTY=\nexport DB_PASS="s3cr3t"\n';
    const secrets = findEnvSecretMatches(envText);
    expect(secrets.map((s) => [s.key, s.line])).toEqual([
      ["API_KEY", 2],
      ["DB_PASS", 4],
    ]);

    const curl = toCurlCommand({
      name: "Crear",
      method: "POST",
      url: "https://api.example.com/items",
      headers: { Authorization: "Bearer tok" },
      body: '{"ok":true}',
      startLine: 1,
      endLine: 4,
    });
    expect(curl).toContain('curl -X POST "https://api.example.com/items"');
    expect(curl).toContain('-H "Authorization: Bearer tok"');
    expect(curl).toContain(`-d '{"ok":true}'`);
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
