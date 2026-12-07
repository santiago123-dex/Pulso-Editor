import { describe, expect, it } from "vitest";
import { normalizeLocalPreviewUrl } from "./webPreview";

describe("webPreview", () => {
  it("acepta y normaliza puertos y URLs locales válidas", () => {
    expect(normalizeLocalPreviewUrl("5173")).toBe("http://localhost:5173/");
    expect(normalizeLocalPreviewUrl("localhost:3000/app")).toBe("http://localhost:3000/app");
    expect(normalizeLocalPreviewUrl("127.0.0.1:8080")).toBe("http://127.0.0.1:8080/");
    expect(normalizeLocalPreviewUrl("http://localhost:4321/docs")).toBe("http://localhost:4321/docs");
  });

  it("rechaza orígenes externos o esquemas peligrosos", () => {
    expect(normalizeLocalPreviewUrl("https://google.com")).toBeNull();
    expect(normalizeLocalPreviewUrl("http://192.168.1.10:3000")).toBeNull();
    expect(normalizeLocalPreviewUrl("file:///C:/Windows/win.ini")).toBeNull();
    expect(normalizeLocalPreviewUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeLocalPreviewUrl("")).toBeNull();
  });
});
