/** Modal «Qué hay de nuevo» al actualizar a una versión nueva de Pulso Editor. */
import { readStorage, writeStorage } from "./core/storage";
import { t } from "./i18n";
import { h } from "./util";

const LAST_VERSION_KEY = "pulso.lastSeenVersion";

export interface ChangelogEntry {
  title: () => string;
  detail: () => string;
}

const HIGHLIGHTS: ChangelogEntry[] = [
  {
    title: () => t("Extensiones integradas sin descargas"),
    detail: () =>
      t(
        "9 extensiones oficiales listas para activar en 1 clic: snippets, temas extra, TODO/FIXME, colores inline, escudo .env, Git Blame y cliente HTTP.",
      ),
  },
  {
    title: () => t("Tablero Kanban local y Cliente HTTP"),
    detail: () =>
      t("Gestiona tareas sin conexión en .pulso/board.json y envía peticiones directamente desde archivos .http / .rest con Ctrl+Alt+R."),
  },
  {
    title: () => t("Configuración por proyecto y Perfiles rápidos"),
    detail: () =>
      t("Soporte para .pulso/settings.json, .editorconfig, perfiles Desarrollo/Presentación/Minimalista y exportación portable."),
  },
  {
    title: () => t("Breadcrumbs, Modo Zen y Centro de Notificaciones"),
    detail: () =>
      t(
        "Navegación rápida por ruta de archivo, modo sin distracciones (Ctrl+Alt+Z) e historial persistente de notificaciones en la barra de estado.",
      ),
  },
];

/** Decide si se debe mostrar el modal de novedades para la versión actual. */
export function shouldShowChangelog(currentVersion: string, lastSeen: string | null): boolean {
  const cur = currentVersion.trim();
  if (!cur) return false;
  return lastSeen !== cur;
}

export function openChangelogModal(version: string) {
  document.querySelector(".changelog-modal-back")?.remove();
  const back = h("div", "modal-back changelog-modal-back");
  const box = h("div", "modal changelog-modal");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");

  box.append(
    h("div", "modal-title", t("Novedades en Pulso {version}", { version: `v${version}` })),
    h("p", "modal-msg", t("Estas son las mejoras principales incorporadas recientemente:")),
  );

  const ul = h("ul", "changelog-list");
  for (const item of HIGHLIGHTS) {
    const li = h("li", "changelog-item");
    li.append(h("strong", "", item.title()), h("span", "", item.detail()));
    ul.append(li);
  }
  box.append(ul);

  const actions = h("div", "modal-actions");
  const closeBtn = h("button", "modal-btn primary", t("Entendido"));
  const close = () => {
    window.removeEventListener("keydown", onEsc, true);
    back.remove();
  };
  const onEsc = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  closeBtn.onclick = close;
  back.onclick = (e) => {
    if (e.target === back) close();
  };
  window.addEventListener("keydown", onEsc, true);
  actions.append(closeBtn);
  box.append(actions);

  back.append(box);
  document.body.append(back);
  writeStorage(LAST_VERSION_KEY, version.trim());
  closeBtn.focus();
}

/** Muestra el modal automáticamente una sola vez cuando cambia la versión instalada. */
export function maybeShowChangelog(version: string): boolean {
  const lastSeen = readStorage(LAST_VERSION_KEY);
  if (!shouldShowChangelog(version, lastSeen)) return false;
  // En la primera instalación limpia solo guardamos la versión para no chocar con el onboarding.
  if (lastSeen === null) {
    writeStorage(LAST_VERSION_KEY, version.trim());
    return false;
  }
  openChangelogModal(version);
  return true;
}
