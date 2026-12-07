import "./ext.css";
import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";
import { setStatus, showDialog } from "./ui";
import { h } from "./util";
import {
  contributesSummary,
  filterExtensions,
  formatInstallConsent,
  permissionLabel,
  type ExtensionManifest,
  type InstalledExtension,
} from "./extModel";
import { BUILTIN_EXTENSIONS, filterBuiltins, getBuiltinOption, loadBuiltinState, setBuiltinEnabled, setBuiltinOption } from "./extBuiltins";
import { syncBuiltinExtensionsRuntime } from "./extRuntime";

const inTauri = "__TAURI_INTERNALS__" in window;

interface InstallPreview {
  token: string;
  manifest: ExtensionManifest;
}

type ExtTab = "builtin" | "installed";

let extensions: InstalledExtension[] = [];
let query = "";
let activeTab: ExtTab = "builtin";
const expandedOpts = new Set<string>();

function updateTabButtons() {
  const bBtn = document.getElementById("ext-tab-builtin");
  const iBtn = document.getElementById("ext-tab-installed");
  if (bBtn) {
    bBtn.className = `ext-tab${activeTab === "builtin" ? " active" : ""}`;
    bBtn.setAttribute("aria-selected", String(activeTab === "builtin"));
    bBtn.textContent = `${t("Integradas")} (${BUILTIN_EXTENSIONS.length})`;
  }
  if (iBtn) {
    iBtn.className = `ext-tab${activeTab === "installed" ? " active" : ""}`;
    iBtn.setAttribute("aria-selected", String(activeTab === "installed"));
    iBtn.textContent = `${t("Instaladas")} (${extensions.length})`;
  }
}

function renderBuiltins(list: HTMLElement) {
  const state = loadBuiltinState();
  const shown = filterBuiltins(query);
  if (!shown.length) {
    list.append(h("div", "ext-empty", t("Ninguna extensión coincide con el filtro.")));
    return;
  }

  for (const ext of shown) {
    const enabled = Boolean(state[ext.id]);
    const name = ext.name();
    const card = h("div", `ext-card${enabled ? "" : " disabled"}`);
    card.setAttribute("role", "listitem");

    const head = h("div", "ext-head");
    head.append(
      h("span", "ext-name", name),
      h("span", "ext-badge-official", t("Oficial")),
      h("span", "ext-pill", enabled ? t("Activa") : t("Desactivada")),
    );
    card.append(head);
    card.append(h("div", "ext-desc", ext.description()));
    card.append(h("div", "ext-meta", `${ext.category()} · ${ext.summary()}`));

    const actions = h("div", "ext-actions");
    const toggleLabel = enabled ? t("Desactivar") : t("Activar");
    const toggleBtn = h("button", "", toggleLabel);
    toggleBtn.type = "button";
    toggleBtn.setAttribute("aria-label", `${toggleLabel} ${name}`);
    toggleBtn.onclick = () => {
      setBuiltinEnabled(ext.id, !enabled);
      syncBuiltinExtensionsRuntime();
      setStatus(!enabled ? t("Extensión «{name}» activada.", { name }) : t("Extensión «{name}» desactivada.", { name }), 3000);
      renderExtensions();
    };
    actions.append(toggleBtn);
    if (enabled && ext.options?.length) {
      const optsBtn = h("button", "", expandedOpts.has(ext.id) ? t("Ocultar ajustes") : t("Ajustes"));
      optsBtn.type = "button";
      optsBtn.onclick = () => {
        if (expandedOpts.has(ext.id)) expandedOpts.delete(ext.id);
        else expandedOpts.add(ext.id);
        renderExtensions();
      };
      actions.append(optsBtn);
    }
    card.append(actions);

    if (enabled && ext.options?.length && expandedOpts.has(ext.id)) {
      const panel = h("div", "ext-opts");
      for (const opt of ext.options) {
        const row = h("label", "ext-opt-row");
        if (opt.type === "boolean") {
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = getBuiltinOption(ext.id, opt.key, Boolean(opt.defaultValue));
          cb.onchange = () => {
            setBuiltinOption(ext.id, opt.key, cb.checked);
            syncBuiltinExtensionsRuntime();
          };
          row.append(cb, h("span", "", opt.label()));
        } else {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.className = "ext-opt-input";
          inp.value = getBuiltinOption(ext.id, opt.key, String(opt.defaultValue));
          if (opt.placeholder) inp.placeholder = opt.placeholder;
          inp.onchange = () => {
            setBuiltinOption(ext.id, opt.key, inp.value.trim());
            syncBuiltinExtensionsRuntime();
          };
          row.classList.add("col");
          row.append(h("span", "", opt.label()), inp);
        }
        panel.append(row);
      }
      card.append(panel);
    }
    list.append(card);
  }
}

function renderInstalled(list: HTMLElement) {
  const shown = filterExtensions(extensions, query);
  if (!shown.length) {
    list.append(
      h(
        "div",
        "ext-empty",
        extensions.length
          ? t("Ninguna extensión coincide con el filtro.")
          : t("No hay extensiones instaladas. Pulsa + para instalar una extensión declarativa desde una carpeta con manifest.json."),
      ),
    );
    return;
  }

  for (const item of shown) {
    const m = item.manifest;
    const card = h("div", `ext-card${item.enabled ? "" : " disabled"}`);
    card.setAttribute("role", "listitem");
    const head = h("div", "ext-head");
    head.append(
      h("span", "ext-name", m.name),
      h("span", "ext-ver", `v${m.version}`),
      h("span", "ext-pill", item.enabled ? t("Activa") : t("Desactivada")),
    );
    card.append(head);
    if (m.description) card.append(h("div", "ext-desc", m.description));
    const summary = contributesSummary(m.contributes);
    if (summary) card.append(h("div", "ext-meta", summary));

    if (m.permissions.length) {
      const perms = h("div", "ext-perms");
      for (const p of m.permissions) {
        const badge = h("span", "ext-perm", p);
        badge.title = permissionLabel(p);
        perms.append(badge);
      }
      card.append(perms);
    }

    const actions = h("div", "ext-actions");
    const toggleLabel = item.enabled ? t("Desactivar") : t("Activar");
    const toggleBtn = h("button", "", toggleLabel);
    toggleBtn.type = "button";
    toggleBtn.setAttribute("aria-label", `${toggleLabel} ${m.name}`);
    toggleBtn.onclick = async () => {
      if (!inTauri) return;
      try {
        await invoke("ext_set_enabled", { id: m.id, enabled: !item.enabled });
        await refreshExtensions();
      } catch (e) {
        setStatus(String(e), 5000);
      }
    };
    const removeBtn = h("button", "danger", t("Desinstalar"));
    removeBtn.type = "button";
    removeBtn.onclick = async () => {
      if (!inTauri) return;
      const r = await showDialog({
        title: t("Desinstalar extensión"),
        message: t("¿Quieres desinstalar «{name}» ({id})?", { name: m.name, id: m.id }),
        buttons: [
          { label: t("Cancelar"), value: "cancel" },
          { label: t("Desinstalar"), value: "remove", danger: true },
        ],
      });
      if (r !== "remove") return;
      try {
        await invoke("ext_uninstall", { id: m.id });
        setStatus(t("Extensión «{name}» desinstalada.", { name: m.name }), 4000);
        await refreshExtensions();
      } catch (e) {
        setStatus(String(e), 5000);
      }
    };
    actions.append(toggleBtn, removeBtn);
    card.append(actions);
    list.append(card);
  }
}

function renderExtensions() {
  const list = document.getElementById("ext-list");
  if (!list) return;
  list.innerHTML = "";
  const hasTabs = Boolean(document.getElementById("ext-tabs"));
  if (hasTabs) {
    updateTabButtons();
    if (activeTab === "builtin") {
      renderBuiltins(list);
      return;
    }
  }
  renderInstalled(list);
}

export async function refreshExtensions() {
  if (!inTauri) {
    renderExtensions();
    return;
  }
  try {
    extensions = await invoke<InstalledExtension[]>("ext_list");
  } catch (e) {
    setStatus(String(e), 5000);
  }
  renderExtensions();
}

export async function installExtensionFromFolder() {
  if (!inTauri) return;
  try {
    const preview = await invoke<InstallPreview | null>("ext_pick_for_install");
    if (!preview) return;
    const r = await showDialog({
      title: t("Instalar extensión"),
      message: formatInstallConsent(preview.manifest),
      buttons: [
        { label: t("Cancelar"), value: "cancel" },
        { label: t("Conceder permisos e instalar"), value: "install", primary: true },
      ],
    });
    if (r !== "install") return;
    const installed = await invoke<InstalledExtension>("ext_confirm_install", { token: preview.token });
    setStatus(t("Extensión «{name}» instalada.", { name: installed.manifest.name }), 4000);
    activeTab = "installed";
    await refreshExtensions();
  } catch (e) {
    setStatus(String(e), 6000);
  }
}

export async function installExtensionFromVsix() {
  if (!inTauri) return;
  try {
    const preview = await invoke<InstallPreview | null>("ext_pick_vsix_for_install");
    if (!preview) return;
    const r = await showDialog({
      title: t("Importar paquete .vsix"),
      message: formatInstallConsent(preview.manifest),
      buttons: [
        { label: t("Cancelar"), value: "cancel" },
        { label: t("Importar e instalar"), value: "install", primary: true },
      ],
    });
    if (r !== "install") return;
    const installed = await invoke<InstalledExtension>("ext_confirm_install", { token: preview.token });
    setStatus(t("Extensión «{name}» instalada.", { name: installed.manifest.name }), 4000);
    activeTab = "installed";
    await refreshExtensions();
  } catch (e) {
    setStatus(String(e), 6000);
  }
}

export function setExtensionsVisible(on: boolean) {
  if (on) void refreshExtensions();
}

export function initExtensions() {
  syncBuiltinExtensionsRuntime();

  const search = document.getElementById("ext-search") as HTMLInputElement | null;
  if (search) {
    search.oninput = () => {
      query = search.value;
      renderExtensions();
    };
  }
  const bBtn = document.getElementById("ext-tab-builtin");
  if (bBtn) {
    bBtn.onclick = () => {
      activeTab = "builtin";
      renderExtensions();
    };
  }
  const iBtn = document.getElementById("ext-tab-installed");
  if (iBtn) {
    iBtn.onclick = () => {
      activeTab = "installed";
      renderExtensions();
    };
  }
  const installBtn = document.getElementById("ext-install");
  if (installBtn) installBtn.onclick = () => void installExtensionFromFolder();
  const vsixBtn = document.getElementById("ext-import-vsix");
  if (vsixBtn) vsixBtn.onclick = () => void installExtensionFromVsix();
  const refreshBtn = document.getElementById("ext-refresh");
  if (refreshBtn) refreshBtn.onclick = () => void refreshExtensions();
  renderExtensions();
}
