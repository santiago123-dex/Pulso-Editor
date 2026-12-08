import { describe, expect, it } from "vitest";
import { buildInlineEditFallbackPrompt, computeInlineDiffLines } from "./inlineEdit";

describe("inlineEdit", () => {
  it("computes compact diff lines with context, deletions, and additions", () => {
    const before = "const a = 1;\nconst b = 2;\nreturn a + b;";
    const after = "const a = 1;\nconst b = 10;\nconst c = 5;\nreturn a + b;";
    const lines = computeInlineDiffLines(before, after);
    expect(lines).toEqual([
      { kind: "ctx", text: "const a = 1;" },
      { kind: "del", text: "const b = 2;" },
      { kind: "add", text: "const b = 10;" },
      { kind: "add", text: "const c = 5;" },
      { kind: "ctx", text: "return a + b;" },
    ]);
  });

  it("builds a structured fallback prompt for AI chat", () => {
    const prompt = buildInlineEditFallbackPrompt("Hazlo async", "src/app.ts", 10, 12, "function run() {}", "typescript");
    expect(prompt).toContain("Hazlo async");
    expect(prompt).toContain("`src/app.ts (L10-L12)`");
    expect(prompt).toContain("```typescript\nfunction run() {}\n```");
  });
});
