import { beforeEach, describe, expect, it } from "vitest";
import { applyCheckpointRestore, clearCheckpoints, createCheckpoint, latestCheckpoint } from "./checkpoints";

describe("ai checkpoints", () => {
  beforeEach(() => {
    clearCheckpoints();
  });

  it("stores latest checkpoint per conversation and restores only modified files", async () => {
    const disk = new Map<string, string>([
      ["C:/proj/a.ts", "const a = 1;"],
      ["C:/proj/b.ts", "const b = 2;"],
    ]);

    const cp = createCheckpoint("conv-1", "Refactoriza a.ts", Object.fromEntries(disk));
    expect(cp).not.toBeNull();
    expect(latestCheckpoint("conv-1")?.id).toBe(cp!.id);

    // Simula edición del agente solo sobre a.ts
    disk.set("C:/proj/a.ts", "const a = 999;");

    const result = await applyCheckpointRestore(cp!, {
      readCurrent: async (p) => disk.get(p) ?? null,
      writeContent: async (p, content) => {
        disk.set(p, content);
      },
    });

    expect(result.restored).toEqual(["C:/proj/a.ts"]);
    expect(result.failed).toEqual([]);
    expect(disk.get("C:/proj/a.ts")).toBe("const a = 1;");
    expect(disk.get("C:/proj/b.ts")).toBe("const b = 2;");
    expect(latestCheckpoint("conv-1")).toBeNull();
  });

  it("ignores empty snapshots", () => {
    expect(createCheckpoint("conv-2", "sin archivos", {})).toBeNull();
    expect(latestCheckpoint("conv-2")).toBeNull();
  });
});
