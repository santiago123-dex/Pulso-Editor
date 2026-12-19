import { describe, expect, it } from "vitest";
import { buildProblemFixAiPrompt, extractContextMentionIds, filterContextMentions, formatProblemsForAi } from "./contextMentions";

describe("ai contextMentions", () => {
  it("filters smart mentions by prefix and extracts them from user prompts", () => {
    expect(filterContextMentions("").map((m) => m.id)).toEqual(["diff", "problems", "terminal", "codebase"]);
    expect(filterContextMentions("pro").map((m) => m.id)).toEqual(["problems"]);
    expect(extractContextMentionIds("Revisa @diff y @problems por favor")).toEqual(["diff", "problems"]);
    expect(extractContextMentionIds("email user@diff.com no cuenta, pero @terminal sí")).toEqual(["terminal"]);
  });

  it("formats editor problems and builds a structured fix prompt", () => {
    const p = {
      path: "C:/repo/src/app.ts",
      line: 14,
      col: 5,
      endLine: 14,
      endCol: 12,
      severity: "error" as const,
      message: "Property 'foo' does not exist on type 'Bar'.",
      source: "ts",
      code: "2339",
    };
    const list = formatProblemsForAi([p], (x) => x.replace("C:/repo/", ""));
    expect(list).toContain("- (error) src/app.ts:14:5 [ts 2339]: Property 'foo' does not exist on type 'Bar'.");

    const prompt = buildProblemFixAiPrompt(p, "src/app.ts");
    expect(prompt).toContain("`src/app.ts`");
    expect(prompt).toContain("línea 14");
    expect(prompt).toContain("ts 2339");
  });
});
