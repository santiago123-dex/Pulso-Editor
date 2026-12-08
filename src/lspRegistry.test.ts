import { afterEach, describe, expect, it } from "vitest";
import { lspMarkerOwner, lspTargetForPath, setCustomLspServers } from "./lspRegistry";

afterEach(() => {
  setCustomLspServers({});
});

describe("lspRegistry", () => {
  it("asigna servidor y languageId para los 18 servidores LSP integrados", () => {
    expect(lspTargetForPath("/proj/src/app.tsx")).toEqual({ server: "typescript", languageId: "typescriptreact" });
    expect(lspTargetForPath("C:/proj/index.mjs")).toEqual({ server: "typescript", languageId: "javascript" });
    expect(lspTargetForPath("/proj/app.py")).toEqual({ server: "python", languageId: "python" });
    expect(lspTargetForPath("/proj/types.pyi")).toEqual({ server: "python", languageId: "python" });
    expect(lspTargetForPath("/proj/src/main.rs")).toEqual({ server: "rust", languageId: "rust" });
    expect(lspTargetForPath("/proj/cmd/main.go")).toEqual({ server: "go", languageId: "go" });
    expect(lspTargetForPath("/proj/lib.c")).toEqual({ server: "cpp", languageId: "c" });
    expect(lspTargetForPath("/proj/engine.cpp")).toEqual({ server: "cpp", languageId: "cpp" });
    expect(lspTargetForPath("/proj/Main.java")).toEqual({ server: "java", languageId: "java" });
    expect(lspTargetForPath("/proj/Program.cs")).toEqual({ server: "csharp", languageId: "csharp" });
    expect(lspTargetForPath("/proj/index.php")).toEqual({ server: "php", languageId: "php" });
    expect(lspTargetForPath("/proj/app.rb")).toEqual({ server: "ruby", languageId: "ruby" });
    expect(lspTargetForPath("/proj/Main.kt")).toEqual({ server: "kotlin", languageId: "kotlin" });
    expect(lspTargetForPath("/proj/main.dart")).toEqual({ server: "dart", languageId: "dart" });
    expect(lspTargetForPath("/proj/App.vue")).toEqual({ server: "vue", languageId: "vue" });
    expect(lspTargetForPath("/proj/Page.svelte")).toEqual({ server: "svelte", languageId: "svelte" });
    expect(lspTargetForPath("/proj/deploy.sh")).toEqual({ server: "bash", languageId: "shellscript" });
    expect(lspTargetForPath("/proj/ci.yml")).toEqual({ server: "yaml", languageId: "yaml" });
    expect(lspTargetForPath("/proj/Cargo.toml")).toEqual({ server: "toml", languageId: "toml" });
    expect(lspTargetForPath("/proj/init.lua")).toEqual({ server: "lua", languageId: "lua" });
    expect(lspTargetForPath("/proj/build.zig")).toEqual({ server: "zig", languageId: "zig" });
    expect(lspTargetForPath("/proj/README.md")).toBeNull();
  });

  it("permite registrar servidores LSP personalizados por extensión", () => {
    setCustomLspServers({ elixir: { languageId: "elixir", extensions: [".ex", ".exs"] } });
    expect(lspTargetForPath("/proj/lib/app.ex")).toEqual({ server: "elixir", languageId: "elixir" });
  });

  it("mantiene propietarios de marcadores separados por servidor", () => {
    expect(lspMarkerOwner("typescript")).toBe("pulso-lsp");
    expect(lspMarkerOwner("python")).toBe("pulso-lsp-python");
    expect(lspMarkerOwner("rust")).toBe("pulso-lsp-rust");
    expect(lspMarkerOwner("java")).toBe("pulso-lsp-java");
  });
});
