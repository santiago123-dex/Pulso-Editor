/** Disposición flexible de paneles (barra lateral izquierda/derecha y panel inferior/derecho), persistida por workspace. */
import { readJsonStorage, writeJsonStorage } from "./core/storage";
import { t } from "./i18n";
import { setStatus } from "./ui";

export type SidebarSide = "left" | "right";
export type PanelDock = "bottom" | "right";

export interface LayoutDockState {
  sidebarSide: SidebarSide;
  panelDock: PanelDock;
}

const DEFAULT_DOCK: LayoutDockState = { sidebarSide: "left", panelDock: "bottom" };
const GLOBAL_KEY = "pulso.layoutDock";

function storageKey(workspaceRoot?: string | null): string {
  const clean = workspaceRoot?.trim().replace(/\\/g, "/").toLowerCase();
  return clean ? `${GLOBAL_KEY}:${clean}` : GLOBAL_KEY;
}

let activeRoot: string | null = null;
let current: LayoutDockState = { ...DEFAULT_DOCK };

export function loadLayoutDock(workspaceRoot?: string | null): LayoutDockState {
  const saved = readJsonStorage<Partial<LayoutDockState>>(storageKey(workspaceRoot), {});
  const fallback = workspaceRoot ? readJsonStorage<Partial<LayoutDockState>>(GLOBAL_KEY, {}) : {};
  const sidebarSide: SidebarSide =
    saved.sidebarSide === "right" || saved.sidebarSide === "left" ? saved.sidebarSide : fallback.sidebarSide === "right" ? "right" : "left";
  const panelDock: PanelDock =
    saved.panelDock === "right" || saved.panelDock === "bottom" ? saved.panelDock : fallback.panelDock === "right" ? "right" : "bottom";
  return { sidebarSide, panelDock };
}

export function getLayoutDock(): LayoutDockState {
  return { ...current };
}

export function applyLayoutDock(next: LayoutDockState, workspaceRoot: string | null = activeRoot): void {
  current = { ...next };
  activeRoot = workspaceRoot;
  writeJsonStorage(storageKey(workspaceRoot), current);
  writeJsonStorage(GLOBAL_KEY, current);
  const app = typeof document !== "undefined" ? document.getElementById("app") : null;
  if (app) {
    app.classList.toggle("sidebar-right", current.sidebarSide === "right");
    app.classList.toggle("panel-right", current.panelDock === "right");
  }
}

export function initLayoutDock(workspaceRoot?: string | null): LayoutDockState {
  activeRoot = workspaceRoot ?? null;
  const loaded = loadLayoutDock(activeRoot);
  applyLayoutDock(loaded, activeRoot);
  return loaded;
}

export function toggleSidebarSide(): SidebarSide {
  const nextSide: SidebarSide = current.sidebarSide === "left" ? "right" : "left";
  applyLayoutDock({ ...current, sidebarSide: nextSide });
  setStatus(nextSide === "right" ? t("Barra lateral movida a la derecha") : t("Barra lateral movida a la izquierda"), 2500);
  return nextSide;
}

export function togglePanelDock(): PanelDock {
  const nextDock: PanelDock = current.panelDock === "bottom" ? "right" : "bottom";
  applyLayoutDock({ ...current, panelDock: nextDock });
  setStatus(nextDock === "right" ? t("Panel acoplado a la derecha") : t("Panel acoplado abajo"), 2500);
  return nextDock;
}

export function resetLayoutDock(): void {
  applyLayoutDock({ ...DEFAULT_DOCK });
  setStatus(t("Disposición de paneles restablecida"), 2500);
}
