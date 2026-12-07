import { beforeEach, describe, expect, it } from "vitest";
import { applyLayoutDock, getLayoutDock, initLayoutDock, loadLayoutDock } from "./layoutDock";

const mem = new Map<string, string>();

beforeEach(() => {
  mem.clear();
  (globalThis as any).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  };
});

describe("layoutDock", () => {
  it("usa izquierda/abajo por defecto y persiste la disposición por workspace", () => {
    expect(loadLayoutDock("C:/repo-a")).toEqual({ sidebarSide: "left", panelDock: "bottom" });

    initLayoutDock("C:/repo-a");
    applyLayoutDock({ sidebarSide: "right", panelDock: "right" }, "C:/repo-a");
    expect(getLayoutDock()).toEqual({ sidebarSide: "right", panelDock: "right" });
    expect(loadLayoutDock("C:/repo-a")).toEqual({ sidebarSide: "right", panelDock: "right" });

    applyLayoutDock({ sidebarSide: "left", panelDock: "bottom" }, "C:/repo-b");
    expect(loadLayoutDock("C:/repo-a")).toEqual({ sidebarSide: "right", panelDock: "right" });
    expect(loadLayoutDock("C:/repo-b")).toEqual({ sidebarSide: "left", panelDock: "bottom" });
  });
});
