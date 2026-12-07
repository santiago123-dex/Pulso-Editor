import { describe, expect, it } from "vitest";
import {
  addLocalTask,
  deleteLocalTask,
  emptyLocalBoard,
  localTaskToIssue,
  moveLocalTask,
  parseLocalBoard,
  serializeLocalBoard,
  updateLocalTask,
} from "./localBoard";
import { detectFormatterForFile } from "./formatters";
import { findRequestAtLine, formatHttpResponse, parseHttpDocument } from "./httpClientModel";

describe("Fase 4 integrations (localBoard, formatters, httpClientModel)", () => {
  it("gestiona tareas en el tablero Kanban local (.pulso/board.json) y las adapta a Issue", () => {
    let board = emptyLocalBoard();
    board = addLocalTask(board, "Implementar modo offline", "todo", ["kanban"], "Sin cuenta");
    board = addLocalTask(board, "Probar formato", "doing", ["dx"]);
    expect(board.tasks).toHaveLength(2);

    board = moveLocalTask(board, 1, "review");
    board = updateLocalTask(board, 1, { title: "Modo offline completo", labels: ["kanban", "v2"] });
    const roundtrip = parseLocalBoard(serializeLocalBoard(board));
    expect(roundtrip.tasks.find((t) => t.id === 1)?.column).toBe("review");
    expect(roundtrip.tasks.find((t) => t.id === 1)?.title).toBe("Modo offline completo");

    const asIssue = localTaskToIssue(roundtrip.tasks.find((t) => t.id === 1)!);
    expect(asIssue.state).toBe("open");
    expect(asIssue.labels.some((l) => l.name === "pulso: in review")).toBe(true);

    board = deleteLocalTask(roundtrip, 2);
    expect(board.tasks).toHaveLength(1);
  });

  it("detecta el formateador externo correcto por extensión y configuración del proyecto", () => {
    expect(detectFormatterForFile("src/main.rs", [])?.kind).toBe("rustfmt");
    expect(detectFormatterForFile("app.py", [])?.kind).toBe("ruff");
    expect(detectFormatterForFile("cmd/main.go", [])?.kind).toBe("gofmt");
    expect(detectFormatterForFile("src/app.ts", ["biome.json"])?.kind).toBe("biome");
    expect(detectFormatterForFile("src/app.ts", [".prettierrc.json"])?.kind).toBe("prettier");
    expect(detectFormatterForFile("src/app.ts", ["README.md"])).toBeNull();
  });

  it("parsea bloques .http múltiples, ubica la petición por línea y embellece respuestas JSON", () => {
    const doc = `
### Listar releases
GET https://api.github.com/repos/santiago123-dex/Pulso-Editor-releases/releases
Accept: application/vnd.github+json

### Crear tarea
POST https://example.com/api/tasks
Content-Type: application/json

{"title": "Probar cliente HTTP"}
`;
    const reqs = parseHttpDocument(doc);
    expect(reqs).toHaveLength(2);
    expect(reqs[0].name).toBe("Listar releases");
    expect(reqs[0].method).toBe("GET");
    expect(reqs[1].method).toBe("POST");
    expect(reqs[1].body).toContain("Probar cliente HTTP");
    expect(findRequestAtLine(reqs, reqs[1].startLine)?.name).toBe("Crear tarea");

    const formatted = formatHttpResponse(200, 42.4, '{"ok":true}');
    expect(formatted).toContain("HTTP 200 · 42 ms");
    expect(formatted).toContain('"ok": true');
  });
});
