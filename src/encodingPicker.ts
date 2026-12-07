/** Selector de codificación de archivos (UTF-8, UTF-8 BOM, UTF-16 LE/BE, Windows-1252). */
import { invoke } from "@tauri-apps/api/core";
import { docs, hashText } from "./docs";
import { t } from "./i18n";
import { setStatus, showDialog } from "./ui";
import { fileKey } from "./util";

export type FileEncodingId = "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" | "windows-1252";

export interface EncodingSpec {
  id: FileEncodingId;
  label: string;
}

export const SUPPORTED_ENCODINGS: readonly EncodingSpec[] = [
  { id: "utf-8", label: "UTF-8" },
  { id: "utf-8-bom", label: "UTF-8 BOM" },
  { id: "utf-16le", label: "UTF-16 LE" },
  { id: "utf-16be", label: "UTF-16 BE" },
  { id: "windows-1252", label: "Windows-1252" },
];

const docEncodings = new Map<string, FileEncodingId>();

export function encodingLabel(id: string | undefined): string {
  return SUPPORTED_ENCODINGS.find((e) => e.id === id)?.label ?? "UTF-8";
}

export function getDocEncoding(path: string): FileEncodingId {
  return docEncodings.get(fileKey(path)) ?? "utf-8";
}

export function setDocEncoding(path: string, enc: FileEncodingId): void {
  docEncodings.set(fileKey(path), enc);
}

/** Detecta en segundo plano la codificación real de un archivo abierto y actualiza el caché. */
export async function detectDocEncoding(path: string, onDetected?: (enc: FileEncodingId) => void): Promise<FileEncodingId> {
  const key = fileKey(path);
  const existing = docEncodings.get(key);
  if (existing) return existing;
  try {
    const detected = (await invoke<string>("detect_file_encoding", { path })) as FileEncodingId;
    const valid = SUPPORTED_ENCODINGS.some((e) => e.id === detected) ? detected : "utf-8";
    docEncodings.set(key, valid);
    onDetected?.(valid);
    return valid;
  } catch {
    return "utf-8";
  }
}

async function pickEncodingDialog(title: string, current: FileEncodingId): Promise<FileEncodingId | null> {
  const buttons = [
    ...SUPPORTED_ENCODINGS.map((enc) => ({
      label: enc.id === current ? `${enc.label} (${t("actual")})` : enc.label,
      value: enc.id,
      primary: enc.id === current,
    })),
    { label: t("Cancelar"), value: "cancel" },
  ];
  const res = await showDialog({
    title,
    message: t("Elige la codificación para este archivo:"),
    buttons,
  });
  if (!res || res === "cancel") return null;
  return res as FileEncodingId;
}

/** Abre el selector de acción (Reabrir con codificación / Guardar con codificación) para el archivo activo. */
export async function openEncodingPicker(path: string, onUpdated: () => void): Promise<void> {
  const d = docs.get(path);
  if (!d) return;
  const current = await detectDocEncoding(path);
  const action = await showDialog({
    title: t("Codificación del archivo ({enc})", { enc: encodingLabel(current) }),
    message: t("Puedes reinterpretar los bytes del disco con otra codificación o guardar el archivo convertido."),
    buttons: [
      { label: t("Reabrir con codificación…"), value: "reopen", primary: true },
      { label: t("Guardar con codificación…"), value: "save" },
      { label: t("Cancelar"), value: "cancel" },
    ],
  });
  if (action !== "reopen" && action !== "save") return;

  const chosen = await pickEncodingDialog(action === "reopen" ? t("Reabrir con codificación") : t("Guardar con codificación"), current);
  if (!chosen) return;

  try {
    if (action === "reopen") {
      const res = await invoke<{ text: string; encoding: FileEncodingId }>("read_file_with_encoding", {
        path,
        encoding: chosen,
      });
      d.model.pushEditOperations([], [{ range: d.model.getFullModelRange(), text: res.text }], () => null);
      d.savedVersion = d.model.getAlternativeVersionId();
      d.diskHash = hashText(res.text);
      setDocEncoding(path, chosen);
      setStatus(t("Archivo reabierto como {enc}", { enc: encodingLabel(chosen) }), 3500);
    } else {
      const text = d.model.getValue();
      const mtime = await invoke<number>("write_file_with_encoding", {
        path,
        contents: text,
        encoding: chosen,
      });
      d.savedVersion = d.model.getAlternativeVersionId();
      d.mtime = mtime;
      d.diskHash = hashText(text);
      setDocEncoding(path, chosen);
      setStatus(t("Archivo guardado como {enc}", { enc: encodingLabel(chosen) }), 3500);
    }
    onUpdated();
  } catch (e) {
    setStatus(t("Error de codificación: {error}", { error: e instanceof Error ? e.message : String(e) }), 5000);
  }
}
