/** Centro de notificaciones con historial persistente en sesión y panel desplegable en la barra de estado. */
import { lang, t } from "./i18n";
import { $, h } from "./util";

export type NotificationLevel = "info" | "warn" | "error";

export interface NotificationItem {
  id: number;
  text: string;
  level: NotificationLevel;
  source?: string;
  at: number;
  read: boolean;
}

const MAX_ITEMS = 80;
let seq = 0;
let items: NotificationItem[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

/** Infiere severidad a partir del texto cuando el llamador usa `setStatus` sin nivel explícito. */
export function inferNotificationLevel(text: string): NotificationLevel {
  const low = text.toLowerCase();
  if (/(error|fall[oó]|no se pudo|failed|rechazad|denegad|inv[aá]lid)/.test(low)) return "error";
  if (/(aviso|advertencia|warning|faltan?|tard[oó]|conflicto|bloquead|sin conexi[oó]n)/.test(low)) return "warn";
  return "info";
}

export function pushNotification(text: string, level?: NotificationLevel, source?: string, now = Date.now()): NotificationItem | null {
  const clean = text.trim();
  if (!clean) return null;
  const latest = items[0];
  if (latest && latest.text === clean && now - latest.at < 2000) {
    return latest;
  }
  const entry: NotificationItem = {
    id: ++seq,
    text: clean,
    level: level ?? inferNotificationLevel(clean),
    source,
    at: now,
    read: false,
  };
  items = [entry, ...items].slice(0, MAX_ITEMS);
  emit();
  return entry;
}

export function getNotifications(): readonly NotificationItem[] {
  return items;
}

export function unreadCount(): number {
  let n = 0;
  for (const it of items) if (!it.read) n++;
  return n;
}

export function markAllRead(): void {
  if (!unreadCount()) return;
  items = items.map((it) => (it.read ? it : { ...it, read: true }));
  emit();
}

export function clearNotifications(): void {
  if (!items.length) return;
  items = [];
  emit();
}

export function onNotificationsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let popoverOpen = false;
let filterErrorsOnly = false;

function closePopover() {
  if (!popoverOpen) return;
  popoverOpen = false;
  document.getElementById("notif-popover")?.remove();
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("mousedown", onOutside, true);
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    closePopover();
  }
}

function onOutside(e: MouseEvent) {
  const pop = document.getElementById("notif-popover");
  const btn = document.getElementById("status-notif");
  const target = e.target as Node | null;
  if (pop && target && !pop.contains(target) && (!btn || !btn.contains(target))) {
    closePopover();
  }
}

function renderPopover() {
  let pop = document.getElementById("notif-popover");
  if (!popoverOpen) {
    pop?.remove();
    return;
  }
  if (!pop) {
    pop = h("div", "notif-popover");
    pop.id = "notif-popover";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", t("Centro de notificaciones"));
    document.body.append(pop);
  }
  pop.replaceChildren();

  const head = h("div", "notif-head");
  head.append(h("span", "notif-title", t("Notificaciones")));

  const filterBtn = h("button", `notif-act${filterErrorsOnly ? " active" : ""}`, t("Solo errores"));
  filterBtn.type = "button";
  filterBtn.onclick = () => {
    filterErrorsOnly = !filterErrorsOnly;
    renderPopover();
  };

  const clearBtn = h("button", "notif-act", t("Limpiar"));
  clearBtn.type = "button";
  clearBtn.disabled = !items.length;
  clearBtn.onclick = () => clearNotifications();

  const closeBtn = h("button", "notif-act", "×");
  closeBtn.type = "button";
  closeBtn.title = t("Cerrar");
  closeBtn.onclick = closePopover;

  head.append(h("span", "grow"), filterBtn, clearBtn, closeBtn);
  pop.append(head);

  const list = h("div", "notif-list");
  const visible = filterErrorsOnly ? items.filter((i) => i.level === "error" || i.level === "warn") : items;
  if (!visible.length) {
    list.append(h("div", "notif-empty", t("No hay notificaciones.")));
  } else {
    for (const it of visible) {
      const row = h("div", `notif-item notif-${it.level}`);
      const dot = h("span", `notif-dot notif-dot-${it.level}`);
      const body = h("div", "notif-body");
      body.append(h("div", "notif-text", it.text));
      const time = new Date(it.at).toLocaleTimeString(lang(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      body.append(h("div", "notif-time", it.source ? `${it.source} · ${time}` : time));
      row.append(dot, body);
      list.append(row);
    }
  }
  pop.append(list);
}

function updateBell() {
  const btn = document.getElementById("status-notif");
  if (!btn) return;
  const n = unreadCount();
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" class="notif-bell-icon" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/></svg>' +
    (n > 0 ? `<span class="notif-badge">${n > 99 ? "99+" : n}</span>` : "");
  btn.title = n > 0 ? t("Notificaciones ({n} sin leer)", { n }) : t("Notificaciones");
  btn.setAttribute("aria-label", btn.title);
  if (popoverOpen) renderPopover();
}

export function toggleNotificationsPopover() {
  if (popoverOpen) {
    closePopover();
    return;
  }
  popoverOpen = true;
  markAllRead();
  renderPopover();
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("mousedown", onOutside, true);
}

export function initNotificationsUI() {
  const btn = $("status-notif");
  btn.onclick = toggleNotificationsPopover;
  btn.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleNotificationsPopover();
    }
  };
  onNotificationsChange(updateBell);
  updateBell();
}
