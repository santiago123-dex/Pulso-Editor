import { describe, expect, it } from "vitest";
import { formatWorkspaceSymbolsSummary, indexWorkspaceSymbolsFromContents, languageForSymbolFile } from "./workspaceSymbols";

describe("workspaceSymbols", () => {
  it("detects supported source languages by file extension", () => {
    expect(languageForSymbolFile("src/app.tsx")).toBe("typescript");
    expect(languageForSymbolFile("src-tauri/src/lib.rs")).toBe("rust");
    expect(languageForSymbolFile("scripts/main.py")).toBe("python");
    expect(languageForSymbolFile("assets/logo.png")).toBeNull();
  });

  it("indexes symbols across multiple languages and formats a compact summary", () => {
    const entries = indexWorkspaceSymbolsFromContents([
      {
        path: "C:/proj/src/math.ts",
        relPath: "src/math.ts",
        text: "export function add(a: number, b: number) { return a + b; }\nexport interface Point { x: number; }\n",
      },
      {
        path: "C:/proj/src-tauri/src/core.rs",
        relPath: "src-tauri/src/core.rs",
        text: "pub struct Engine {}\npub fn boot() {}\n",
      },
      {
        path: "C:/proj/logo.png",
        relPath: "logo.png",
        text: "binary",
      },
    ]);

    expect(entries.map((e) => `${e.relPath}:${e.kind}:${e.name}:${e.line}`)).toEqual([
      "src/math.ts:fn:add:1",
      "src/math.ts:iface:Point:2",
      "src-tauri/src/core.rs:class:Engine:1",
      "src-tauri/src/core.rs:fn:boot:2",
    ]);

    const summary = formatWorkspaceSymbolsSummary(entries);
    expect(summary).toContain("- src/math.ts: fn add:1, iface Point:2");
    expect(summary).toContain("- src-tauri/src/core.rs: class Engine:1, fn boot:2");
  });
});
