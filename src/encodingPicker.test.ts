import { describe, expect, it } from "vitest";
import { encodingLabel, getDocEncoding, setDocEncoding, SUPPORTED_ENCODINGS } from "./encodingPicker";

describe("encodingPicker", () => {
  it("expone las codificaciones soportadas y resuelve etiquetas legibles", () => {
    expect(SUPPORTED_ENCODINGS.map((e) => e.id)).toEqual(["utf-8", "utf-8-bom", "utf-16le", "utf-16be", "windows-1252"]);
    expect(encodingLabel("utf-16le")).toBe("UTF-16 LE");
    expect(encodingLabel("windows-1252")).toBe("Windows-1252");
    expect(encodingLabel("desconocida")).toBe("UTF-8");
  });

  it("almacena y recupera la codificación por ruta normalizada", () => {
    expect(getDocEncoding("C:/repo/legacy.txt")).toBe("utf-8");
    setDocEncoding("C:/repo/legacy.txt", "windows-1252");
    expect(getDocEncoding("C:/repo/legacy.txt")).toBe("windows-1252");
  });
});
