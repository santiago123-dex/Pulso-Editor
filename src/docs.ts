import { t } from "./i18n";
import * as monaco from "monaco-editor";
import { invoke } from "@tauri-apps/api/core";
import { backupDelayFor, isLargeFile } from "./largeFile";
import { state } from "./settings";
import { setStatus, showDialog } from "./ui";
import { baseName, fileKey, norm } from "./util";

export type ConflictDiffOpener = (req: {
  title: string;
  sub: string;
  path: string;
  openPath: string;
  load: () => Promise<{ original: string; modified: string; binary: boolean }>;
}) => Promise<void>;

let conflictDiffOpener: ConflictDiffOpener | null = null;
/** Registra el visor de diferencias sin introducir una dependencia circular con diffView. */
export function setConflictDiffOpener(fn: ConflictDiffOpener): void {
  conflictDiffOpener = fn;
}

/** Un archivo abierto. Su modelo se comparte entre todos los grupos de editores. */
export interface Doc {
  path: string;
  model: monaco.editor.ITextModel;
  /** Versión del modelo que coincide con lo guardado en disco (-1 = siempre sucio). */
  savedVersion: number;
  /** Fecha de modificación del disco que conoce el editor; sirve para detectar cambios externos. */
  mtime: number;
  /** Huella del contenido que el editor sabe que hay en disco ("" = desconocido). Distingue un cambio real de un simple "tocado". */
  diskHash: string;
}

/** Huella rápida (FNV-1a de 32 bits + longitud). No es criptográfica: solo compara dos textos del mismo archivo. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${text.length}:${(h >>> 0).toString(16)}`;
}

/** Copia de seguridad de cambios sin guardar. */
export interface Backup {
  path: string;
  contents: string;
  base_mtime: number;
  saved_at: number;
}

export const docs = new Map<string, Doc>();

/** Devuelve el documento existente aunque Windows o LSP usen otra capitalización. */
export function findOpenDoc(path: string): Doc | undefined {
  const exact = docs.get(path);
  if (exact) return exact;
  const key = fileKey(path);
  return Array.from(docs.values()).find((d) => fileKey(d.path) === key);
}

const subs = new Set<() => void>();
export const onDocsChange = (f: () => void) => {
  subs.add(f);
};
const emit = () => subs.forEach((f) => f());

const savedSubs = new Set<(path: string) => void>();
/** Se llama después de guardar un archivo (para refrescar Git, por ejemplo). */
export const onDocSaved = (f: (path: string) => void) => {
  savedSubs.add(f);
};

export const isDirty = (d: Doc) => d.model.getAlternativeVersionId() !== d.savedVersion;
export const dirtyDocs = () => Array.from(docs.values()).filter(isDirty);
// Las pestañas y el explorador solo dependen de si el documento está modificado, no de cada pulsación.
const notifiedDirty = new WeakMap<Doc, boolean>();
function notifyDirtyChange(d: Doc) {
  const dirty = isDirty(d);
  if (notifiedDirty.get(d) === dirty) return;
  notifiedDirty.set(d, dirty);
  emit();
}

// ---------- Autoguardado y copias de recuperación ----------
const timers = new Map<string, number>();
function scheduleAutoSave(d: Doc) {
  if (!state.settings.autoSave) return;
  clearTimeout(timers.get(d.path));
  timers.set(
    d.path,
    window.setTimeout(() => {
      if (isDirty(d)) void saveDoc(d, false, false, true);
    }, 800),
  );
}

const backupTimers = new Map<string, number>();
const backupOperations = new Map<string, Promise<void>>();
// A lo sumo una escritura pendiente por ruta, además de la que ya está en curso.
const pendingBackupWrites = new Map<string, object>();

// Serializar por ruta evita que una copia antigua reaparezca después de guardar o descartar.
function queueBackup(path: string, operation: () => Promise<void>): Promise<void> {
  const previous = backupOperations.get(path) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(operation)
    .catch((e) => {
      setStatus(t("No se pudo actualizar la recuperación de {file}: {error}", { file: baseName(path), error: String(e) }), 10000);
    });
  backupOperations.set(path, next);
  void next.then(() => {
    if (backupOperations.get(path) === next) backupOperations.delete(path);
  });
  return next;
}

function runBackup(d: Doc) {
  backupTimers.delete(d.path);
  if (docs.get(d.path) !== d) return;
  if (!isDirty(d)) {
    void removeBackup(d.path);
    return;
  }
  if (pendingBackupWrites.has(d.path)) return;
  const pending = {};
  pendingBackupWrites.set(d.path, pending);
  void queueBackup(d.path, async () => {
    if (pendingBackupWrites.get(d.path) === pending) pendingBackupWrites.delete(d.path);
    if (docs.get(d.path) !== d || !isDirty(d)) return;
    // Capturar aquí evita conservar múltiples copias grandes mientras el disco está ocupado.
    const contents = d.model.getValue();
    await invoke("backup_write", { path: d.path, contents, baseMtime: d.mtime });
  });
}

/** Guarda en segundo plano una copia de los cambios sin guardar, por si la app se cierra de golpe. */
function scheduleBackup(d: Doc) {
  // En Monaco `getValueLength()` es O(1) y no serializa el texto; en stubs de prueba cae al retardo normal.
  const chars = typeof d.model.getValueLength === "function" ? d.model.getValueLength() : 0;
  const delay = backupDelayFor(chars);
  if (isLargeFile(chars)) {
    // En archivos grandes esperamos una pausa real de escritura antes de serializar varios MB por IPC.
    clearTimeout(backupTimers.get(d.path));
    backupTimers.set(
      d.path,
      window.setTimeout(() => runBackup(d), delay),
    );
    return;
  }
  if (backupTimers.has(d.path)) return;
  backupTimers.set(
    d.path,
    window.setTimeout(() => runBackup(d), delay),
  );
}

/**
 * Escribe ya las copias que estaban esperando su pausa. Se usa al perder el foco u ocultarse la ventana,
 * que es cuando es más probable que el sistema cierre la aplicación sin avisar.
 */
export function flushBackups() {
  for (const [path, timer] of Array.from(backupTimers)) {
    clearTimeout(timer);
    const d = docs.get(path);
    if (d) runBackup(d);
    else backupTimers.delete(path);
  }
}

/** Borra la copia de recuperación de un archivo (ya se guardó o se descartó a propósito). */
export function removeBackup(path: string): Promise<void> {
  clearTimeout(backupTimers.get(path));
  backupTimers.delete(path);
  // Las ediciones posteriores al borrado necesitan su propia escritura detrás de él en la cola.
  pendingBackupWrites.delete(path);
  return queueBackup(path, () => invoke<void>("backup_remove", { path }));
}

function register(path: string, text: string, mtime: number): Doc {
  const model = monaco.editor.createModel(text, undefined, monaco.Uri.file(path));
  model.updateOptions({ tabSize: state.settings.tabSize });
  const d: Doc = { path, model, savedVersion: model.getAlternativeVersionId(), mtime, diskHash: hashText(text) };
  notifiedDirty.set(d, false);
  model.onDidChangeContent(() => {
    notifyDirtyChange(d);
    scheduleAutoSave(d);
    scheduleBackup(d);
  });
  docs.set(path, d);
  return d;
}

const loading = new Map<string, Promise<Doc>>();

export function loadDoc(path: string): Promise<Doc> {
  path = norm(path);
  const key = fileKey(path);
  const existing = findOpenDoc(path);
  if (existing) return Promise.resolve(existing);
  let p = loading.get(key);
  if (!p) {
    p = (async () => {
      const text = await invoke<string>("read_file", { path });
      const mtime = await invoke<number>("file_mtime", { path });
      return register(path, text, mtime);
    })().finally(() => loading.delete(key));
    loading.set(key, p);
  }
  return p;
}

// ---------- Guardado ----------
let beforeSave: ((d: Doc) => Promise<void>) | null = null;
/** Registra lo que se ejecuta justo antes de guardar a mano (el formateo lo aporta el cliente LSP). */
export const setBeforeSave = (f: ((d: Doc) => Promise<void>) | null) => {
  beforeSave = f;
};
const conflictOpen = new Set<string>();
const saving = new Set<string>();

/**
 * Guarda el archivo de forma atómica. Si el disco cambió desde que se abrió pregunta qué hacer
 * (salvo `force`), para no pisar en silencio el trabajo de otro programa.
 */
export async function saveDoc(d: Doc, force = false, retried = false, auto = false): Promise<boolean> {
  if (saving.has(d.path)) return false;
  saving.add(d.path);
  // Formatear antes de escribir, solo en guardados manuales: en el autoguardado movería el texto mientras se escribe.
  if (!auto && !retried && state.settings.formatOnSave && beforeSave) {
    try {
      await beforeSave(d);
    } catch (e) {
      setStatus(t("No se pudo formatear {file}: {error}", { file: baseName(d.path), error: String(e) }), 6000);
    }
  }
  const version = d.model.getAlternativeVersionId();
  try {
    const contents = d.model.getValue();
    d.mtime = await invoke<number>("write_file", {
      path: d.path,
      contents,
      expectedMtime: force ? null : d.mtime,
    });
    d.diskHash = hashText(contents);
    d.savedVersion = version;
    if (isDirty(d)) scheduleBackup(d);
    else await removeBackup(d.path);
    notifyDirtyChange(d);
    savedSubs.forEach((f) => f(d.path));
    // El usuario pudo seguir escribiendo mientras se guardaba: no cerrar esos cambios.
    return !isDirty(d);
  } catch (e) {
    if (String(e).includes("CONFLICT")) {
      saving.delete(d.path);
      // Otro programa solo "tocó" el archivo (mismo contenido, otra fecha): no es un conflicto real.
      if (!force && !retried && (await unchangedOnDisk(d))) return saveDoc(d, false, true);
      return resolveConflict(d);
    }
    setStatus(t("Error al guardar {file}: {error}", { file: baseName(d.path), error: String(e) }));
    return false;
  } finally {
    saving.delete(d.path);
  }
}

async function resolveConflict(d: Doc): Promise<boolean> {
  if (conflictOpen.has(d.path)) return false;
  conflictOpen.add(d.path);
  try {
    const r = await showDialog({
      title: t("El archivo cambió en el disco"),
      message: t("{file} se modificó fuera del editor después de abrirlo. Si guardas ahora, esos cambios se perderán.", {
        file: baseName(d.path),
      }),
      buttons: [
        { label: t("Cancelar"), value: "cancel" },
        { label: t("Ver diferencias"), value: "diff" },
        { label: t("Cargar la versión del disco"), value: "reload" },
        { label: t("Sobrescribir con la mía"), value: "overwrite", danger: true },
      ],
    });
    if (r === "diff") {
      const disk = await invoke<string>("read_file", { path: d.path });
      await conflictDiffOpener?.({
        title: t("{file} (conflicto)", { file: baseName(d.path) }),
        sub: t("Disco (externo) ↔ Editor (tus cambios sin guardar)"),
        path: d.path,
        openPath: d.path,
        load: async () => ({ original: disk, modified: d.model.getValue(), binary: false }),
      });
      return false;
    }
    if (r === "overwrite") return await saveDoc(d, true);
    if (r === "reload") {
      await reloadDoc(d.path);
      setStatus(t("{file} se recargó desde el disco", { file: baseName(d.path) }));
    }
    return false;
  } catch (e) {
    setStatus(t("No se pudo resolver el conflicto de {file}: {error}", { file: baseName(d.path), error: String(e) }));
    return false;
  } finally {
    conflictOpen.delete(d.path);
  }
}

/**
 * ¿El disco tiene el mismo contenido que el editor conocía? Si es así solo cambió la fecha
 * (git, sincronización en la nube, un formateador…), se actualiza y no hay nada que resolver.
 */
async function unchangedOnDisk(d: Doc): Promise<boolean> {
  if (!d.diskHash) return false;
  try {
    const before = await invoke<number>("file_mtime", { path: d.path });
    const text = await invoke<string>("read_file", { path: d.path });
    const after = await invoke<number>("file_mtime", { path: d.path });
    if (before !== after || hashText(text) !== d.diskHash) return false;
    d.mtime = after;
    return true;
  } catch {
    return false;
  }
}

/** Vuelve a leer el archivo del disco conservando el historial de deshacer. */
export async function reloadDoc(path: string) {
  const d = docs.get(path);
  if (!d) return;
  const text = await invoke<string>("read_file", { path });
  d.model.pushEditOperations([], [{ range: d.model.getFullModelRange(), text }], () => null);
  d.savedVersion = d.model.getAlternativeVersionId();
  d.diskHash = hashText(text);
  d.mtime = await invoke<number>("file_mtime", { path });
  void removeBackup(path);
  notifyDirtyChange(d);
}

export function disposeDoc(path: string) {
  const d = docs.get(path);
  if (!d) return;
  clearTimeout(timers.get(path));
  d.model.dispose();
  docs.delete(path);
  // Si se llegó aquí el archivo se guardó, se descartó a propósito o se eliminó.
  void removeBackup(path);
}

/** Copia un documento a otra ruta (para renombrar/mover) conservando el estado. */
export function cloneDoc(d: Doc, newPath: string): Doc {
  const dirty = isDirty(d);
  const nd = register(newPath, d.model.getValue(), d.mtime);
  nd.diskHash = d.diskHash;
  if (dirty) {
    nd.savedVersion = -1;
    notifyDirtyChange(nd);
    scheduleBackup(nd);
  }
  return nd;
}

// ---------- Cambios externos ----------
let checking = false;

/** Detecta archivos modificados fuera del editor y ofrece recargarlos. */
export async function checkExternal() {
  if (checking) return;
  checking = true;
  try {
    for (const d of Array.from(docs.values())) {
      let m: number;
      try {
        m = await invoke<number>("file_mtime", { path: d.path });
      } catch {
        continue;
      }
      if (m === d.mtime) continue;
      if (await unchangedOnDisk(d)) continue;
      if (!isDirty(d)) {
        await reloadDoc(d.path);
        setStatus(t("{file} se recargó porque cambió en el disco", { file: baseName(d.path) }));
        continue;
      }
      const r = await showDialog({
        title: t("El archivo cambió en el disco"),
        message: t("{file} se modificó fuera del editor y tienes cambios sin guardar.", { file: baseName(d.path) }),
        buttons: [
          { label: t("Mantener los míos"), value: "keep" },
          { label: t("Ver diferencias"), value: "diff" },
          { label: t("Recargar desde el disco"), value: "reload", danger: true },
        ],
      });
      if (r === "diff") {
        const disk = await invoke<string>("read_file", { path: d.path });
        await conflictDiffOpener?.({
          title: t("{file} (conflicto)", { file: baseName(d.path) }),
          sub: t("Disco (externo) ↔ Editor (tus cambios sin guardar)"),
          path: d.path,
          openPath: d.path,
          load: async () => ({ original: disk, modified: d.model.getValue(), binary: false }),
        });
      }
      // Con "mantener", guardar volverá a avisar del conflicto: la decisión final es al guardar.
      if (r === "reload") await reloadDoc(d.path);
    }
  } finally {
    checking = false;
  }
}

// ---------- Recuperación tras un cierre inesperado ----------
function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return t("hace unos segundos");
  if (s < 3600) return t("hace {n} min", { n: Math.round(s / 60) });
  if (s < 86400) return t("hace {n} h", { n: Math.round(s / 3600) });
  return t("hace {n} d", { n: Math.round(s / 86400) });
}

/** Vuelve a poner en un documento los cambios de una copia de recuperación. */
export async function restoreFromBackup(b: Backup): Promise<Doc> {
  let d = docs.get(b.path);
  if (!d) {
    try {
      d = await loadDoc(b.path);
    } catch {
      // El archivo ya no existe: se recrea como documento sin guardar.
      const created = register(b.path, b.contents, 0);
      created.savedVersion = -1;
      notifyDirtyChange(created);
      scheduleBackup(created);
      return created;
    }
  }
  d.model.pushEditOperations([], [{ range: d.model.getFullModelRange(), text: b.contents }], () => null);
  // Se conserva la fecha que tenía el archivo al hacer la copia: si cambió en el disco desde entonces,
  // guardar avisará del conflicto en vez de pisarlo.
  // Si el disco ya no es el que vio la copia, su contenido anterior es desconocido: debe avisar al guardar.
  if (d.mtime !== b.base_mtime) d.diskHash = "";
  d.mtime = b.base_mtime;
  if (isDirty(d)) scheduleBackup(d);
  else void removeBackup(b.path);
  notifyDirtyChange(d);
  return d;
}

/** Al iniciar, ofrece recuperar los cambios sin guardar de la sesión anterior. */
export async function offerRecovery(open: (path: string) => Promise<void>): Promise<void> {
  let list: Backup[];
  try {
    list = await invoke<Backup[]>("backup_list");
  } catch {
    return;
  }
  if (!list.length) return;
  const shown = list
    .slice(0, 8)
    .map((b) => `• ${baseName(b.path)} (${ago(b.saved_at)})`)
    .join("\n");
  const more = list.length > 8 ? "\n" + t("… y {count} más", { count: list.length - 8 }) : "";
  const r = await showDialog({
    title: t("Recuperar cambios sin guardar"),
    message: t("Pulso se cerró antes de guardar estos archivos:") + `\n\n${shown}${more}`,
    buttons: [
      { label: t("Descartar"), value: "discard", danger: true },
      { label: t("Más tarde"), value: "later" },
      { label: t("Restaurar"), value: "restore", primary: true },
    ],
  });
  if (r === "discard") {
    await Promise.all(list.map((b) => removeBackup(b.path)));
  } else if (r === "restore") {
    for (const b of list) {
      await restoreFromBackup(b);
      await open(b.path);
    }
    setStatus(t("{count} archivo(s) restaurado(s). Revisa los cambios y guarda.", { count: list.length }));
  }
}

/** Descarta las copias de todos los archivos con cambios sin guardar (al salir sin guardar a propósito). */
export async function discardDirtyBackups() {
  await Promise.all(dirtyDocs().map((d) => removeBackup(d.path)));
}
