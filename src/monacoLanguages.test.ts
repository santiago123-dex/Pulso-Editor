import { describe, expect, it } from "vitest";
import { detectExtraLanguage, EXTRA_LANGUAGES } from "./monacoLanguages";

describe("monacoLanguages", () => {
  it("expone las 8 gramáticas Monarch adicionales y detecta sus archivos", () => {
    expect(EXTRA_LANGUAGES.map((l) => l.id)).toEqual(["toml", "zig", "prisma", "vue", "svelte", "astro", "dotenv", "http"]);
    expect(detectExtraLanguage("Cargo.toml")).toBe("toml");
    expect(detectExtraLanguage("src/main.zig")).toBe("zig");
    expect(detectExtraLanguage("prisma/schema.prisma")).toBe("prisma");
    expect(detectExtraLanguage("src/App.vue")).toBe("vue");
    expect(detectExtraLanguage("src/Page.svelte")).toBe("svelte");
    expect(detectExtraLanguage("src/index.astro")).toBe("astro");
    expect(detectExtraLanguage(".env.local")).toBe("dotenv");
    expect(detectExtraLanguage("api/users.http")).toBe("http");
    expect(detectExtraLanguage("src/main.ts")).toBeNull();
  });
});
