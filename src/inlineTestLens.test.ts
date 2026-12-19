import { describe, expect, it } from "vitest";
import { findInlineTestBlocks, isTestFilePath } from "./inlineTestLens";

describe("inlineTestLens", () => {
  it("recognizes test file naming conventions across languages", () => {
    expect(isTestFilePath("src/app.test.ts")).toBe(true);
    expect(isTestFilePath("src/button.spec.tsx")).toBe(true);
    expect(isTestFilePath("tests/test_auth.py")).toBe(true);
    expect(isTestFilePath("pkg/server_test.go")).toBe(true);
    expect(isTestFilePath("src-tauri/src/tests.rs")).toBe(true);
    expect(isTestFilePath("src/main.ts")).toBe(false);
  });

  it("extracts test blocks in TS, Rust, Python, and Go", () => {
    expect(findInlineTestBlocks('describe("math", () => {\n  it("adds", () => {});\n});', "src/math.test.ts")).toEqual([
      { line: 1, title: "math" },
      { line: 2, title: "adds" },
    ]);

    expect(findInlineTestBlocks("#[test]\nfn checks_sum() {}\n", "src/lib.rs")).toEqual([{ line: 1, title: "checks_sum" }]);
    expect(findInlineTestBlocks("def test_login():\n  pass\n", "test_login.py")).toEqual([{ line: 1, title: "test_login" }]);
    expect(findInlineTestBlocks("func TestHealth(t *testing.T) {}\n", "health_test.go")).toEqual([{ line: 1, title: "TestHealth" }]);
  });
});
