import { describe, expect, it } from "vitest";
import { formatHexDump, parseCsv, viewerKindFor } from "./fileViewersModel";

describe("fileViewersModel", () => {
  it("clasifica archivos por tipo de visor nativo", () => {
    expect(viewerKindFor("icon.svg")).toBe("svg");
    expect(viewerKindFor("photo.png")).toBe("image");
    expect(viewerKindFor("README.md")).toBe("markdown");
    expect(viewerKindFor("track.mp3")).toBe("audio");
    expect(viewerKindFor("manual.pdf")).toBe("pdf");
    expect(viewerKindFor("datos.csv")).toBe("csv");
    expect(viewerKindFor("tabla.tsv")).toBe("csv");
    expect(viewerKindFor("firmware.bin")).toBe("hex");
  });

  it("parsea CSV con comillas, comas internas y comillas escapadas", () => {
    const raw = 'nombre,notas,precio\n"Pulso, IDE","Dijo ""hola""",0\nScrakk,Electron,0\n';
    const table = parseCsv(raw);
    expect(table.headers).toEqual(["nombre", "notas", "precio"]);
    expect(table.rows).toEqual([
      ["Pulso, IDE", 'Dijo "hola"', "0"],
      ["Scrakk", "Electron", "0"],
    ]);
  });

  it("genera líneas hexadecimales con offset y representación ASCII", () => {
    const bytes = new Uint8Array([0x48, 0x6f, 0x6c, 0x61, 0x00, 0xff]);
    const lines = formatHexDump(bytes, 16, 8);
    expect(lines).toHaveLength(1);
    expect(lines[0].offset).toBe("00000010");
    expect(lines[0].hex.startsWith("48 6F 6C 61 00 FF")).toBe(true);
    expect(lines[0].ascii.startsWith("Hola..")).toBe(true);
  });
});
