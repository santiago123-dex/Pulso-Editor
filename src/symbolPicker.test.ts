import { describe, expect, it } from "vitest";
import { extractSymbolsFromText } from "./symbolPicker";

describe("symbolPicker", () => {
  it("extrae funciones, clases, interfaces y tipos en TypeScript", () => {
    const ts = `
export interface User { id: string; }
export type Role = "admin" | "dev";
export class AuthService {}
export async function login() {}
export const refresh = async () => {};
`;
    const syms = extractSymbolsFromText(ts, "typescript");
    expect(syms.map((s) => [s.kind, s.name])).toEqual([
      ["iface", "User"],
      ["type", "Role"],
      ["class", "AuthService"],
      ["fn", "login"],
      ["fn", "refresh"],
    ]);
  });

  it("extrae símbolos en Rust, Python y encabezados Markdown", () => {
    const rs = "pub struct Engine {}\npub async fn start() {}\nimpl Engine {\n}";
    expect(extractSymbolsFromText(rs, "rust").map((s) => [s.kind, s.name])).toEqual([
      ["class", "Engine"],
      ["fn", "start"],
      ["mod", "impl Engine"],
    ]);

    const py = "class Worker:\n    async def run(self):\n        pass\n";
    expect(extractSymbolsFromText(py, "python").map((s) => [s.kind, s.name])).toEqual([
      ["class", "Worker"],
      ["fn", "run"],
    ]);

    const md = "# Pulso\nTexto\n## Instalación\n";
    expect(extractSymbolsFromText(md, "markdown").map((s) => [s.kind, s.name])).toEqual([
      ["heading", "# Pulso"],
      ["heading", "## Instalación"],
    ]);
  });
});
