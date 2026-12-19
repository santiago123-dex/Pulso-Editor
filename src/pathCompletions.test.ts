import { describe, expect, it } from "vitest";
import { extractRelativeStringPath, isIgnoreFile, suggestIgnoreEntries, suggestRelativePaths } from "./pathCompletions";

describe("pathCompletions", () => {
  it("recognizes ignore files and suggests matching dotfiles and folders", () => {
    expect(isIgnoreFile("C:/repo/.gitignore")).toBe(true);
    expect(isIgnoreFile("src/main.ts")).toBe(false);

    const res = suggestIgnoreEntries(
      ".env",
      ["src/index.ts", "prisma/dev.db"],
      [
        { name: ".env", is_dir: false },
        { name: ".env.local", is_dir: false },
        { name: "node_modules", is_dir: true },
        { name: ".git", is_dir: true },
      ],
    );
    expect(res?.startCol).toBe(1);
    expect(res?.items.map((i) => i.label)).toEqual([".env", ".env.local"]);
  });

  it("extracts and completes relative paths in imports/strings", () => {
    const match = extractRelativeStringPath('import { x } from "./ai/ch');
    expect(match).toEqual({ prefix: "./ai/ch", startCol: 20 });

    const items = suggestRelativePaths("src/main.ts", "./ai/ch", ["src/ai/checkpoints.ts", "src/ai/chatState.ts", "src/other.ts"]);
    expect(items.map((i) => i.insertText)).toEqual(["./ai/chatState.ts", "./ai/checkpoints.ts"]);
  });
});
