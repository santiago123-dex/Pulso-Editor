import { describe, expect, it } from "vitest";
import { buildSelectionAiPrompt } from "./aiSelectionActions";

describe("aiSelectionActions", () => {
  it("genera prompts estructurados con ruta, líneas y bloque de código", () => {
    const p = buildSelectionAiPrompt("explain", "src/math.ts", 10, 14, "export const sum = (a: number, b: number) => a + b;", "typescript");
    expect(p).toContain("src/math.ts (L10-L14)");
    expect(p).toContain("```typescript");
    expect(p).toContain("export const sum");

    const tPrompt = buildSelectionAiPrompt("tests", "src/math.ts", 1, 2, "fn add() {}", "rust");
    expect(tPrompt).toContain("```rust");
  });
});
