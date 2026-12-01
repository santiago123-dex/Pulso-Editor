/** Modo Zen: oculta barras y paneles secundarios para programar sin distracciones (Esc Esc o Ctrl+Alt+Z para salir). */
import { t } from "./i18n";
import { setStatus } from "./ui";

let zenActive = false;
let lastEscTime = 0;
let listenerBound = false;

export function isZenMode(): boolean {
  return zenActive;
}

export function setZenMode(on: boolean) {
  zenActive = on;
  const app = document.getElementById("app");
  if (app) app.classList.toggle("zen-mode", on);
  if (on) {
    setStatus(t("Modo Zen activado (pulsa Esc dos veces o Ctrl+Alt+Z para salir)"), 4000);
  } else {
    setStatus(t("Modo Zen desactivado"), 2500);
  }
}

export function toggleZenMode() {
  setZenMode(!zenActive);
}

export function initZenMode() {
  if (listenerBound) return;
  listenerBound = true;
  document.addEventListener("keydown", (e) => {
    if (!zenActive || e.key !== "Escape") return;
    const now = Date.now();
    if (now - lastEscTime <= 500) {
      lastEscTime = 0;
      setZenMode(false);
    } else {
      lastEscTime = now;
    }
  });
}
