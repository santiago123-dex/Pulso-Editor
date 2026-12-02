import { describe, expect, it } from "vitest";
import { buildBreadcrumbSegments } from "./breadcrumbs";

describe("breadcrumbs", () => {
  it("construye segmentos relativos limpios respecto a la raíz del proyecto", () => {
    const segs = buildBreadcrumbSegments("C:\\Users\\ASUS\\Pulso\\src\\ai\\providers.ts", "C:\\Users\\ASUS\\Pulso");
    expect(segs).toEqual([
      { label: "src", relPath: "src", isFile: false },
      { label: "ai", relPath: "src/ai", isFile: false },
      { label: "providers.ts", relPath: "src/ai/providers.ts", isFile: true },
    ]);
  });

  it("devuelve lista vacía cuando no hay archivo activo", () => {
    expect(buildBreadcrumbSegments(null, "C:\\Users\\ASUS\\Pulso")).toEqual([]);
    expect(buildBreadcrumbSegments(undefined, null)).toEqual([]);
  });
});
