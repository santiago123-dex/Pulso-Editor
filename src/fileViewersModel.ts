/** Modelos puros para los visores nativos de Pulso (CSV/TSV, Hex/Binario, Audio, PDF, SVG, Markdown). */

export type ViewerKind = "image" | "svg" | "markdown" | "audio" | "pdf" | "csv" | "hex";

const AUDIO_RE = /\.(mp3|wav|ogg|flac|m4a)$/i;
const PDF_RE = /\.pdf$/i;
const CSV_RE = /\.(csv|tsv)$/i;
const SVG_RE = /\.svg$/i;
const RASTER_IMG_RE = /\.(png|jpe?g|webp|gif|ico|bmp)$/i;
const MD_RE = /\.(md|markdown|mdx)$/i;

export const isAudioFile = (path: string) => AUDIO_RE.test(path);
export const isPdfFile = (path: string) => PDF_RE.test(path);
export const isCsvFile = (path: string) => CSV_RE.test(path);
export const isSvgFile = (path: string) => SVG_RE.test(path);

export function viewerKindFor(path: string): ViewerKind {
  if (SVG_RE.test(path)) return "svg";
  if (RASTER_IMG_RE.test(path)) return "image";
  if (MD_RE.test(path)) return "markdown";
  if (AUDIO_RE.test(path)) return "audio";
  if (PDF_RE.test(path)) return "pdf";
  if (CSV_RE.test(path)) return "csv";
  return "hex";
}

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

/** Parser CSV/TSV compatible con comillas y saltos de línea internos (RFC 4180). */
export function parseCsv(text: string, delimiter = ","): CsvTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  if (!rows.length) return { headers: [], rows: [] };
  const [headers, ...body] = rows;
  return { headers, rows: body };
}

export interface HexLine {
  offset: string;
  hex: string;
  ascii: string;
}

/** Formatea un buffer de bytes en filas Offset | Hex | ASCII para el visor hexadecimal. */
export function formatHexDump(bytes: Uint8Array, baseOffset = 0, width = 16): HexLine[] {
  const lines: HexLine[] = [];
  for (let i = 0; i < bytes.length; i += width) {
    const slice = bytes.subarray(i, Math.min(i + width, bytes.length));
    const offset = (baseOffset + i).toString(16).toUpperCase().padStart(8, "0");
    const hexParts: string[] = [];
    let ascii = "";
    for (let j = 0; j < width; j++) {
      if (j < slice.length) {
        const b = slice[j];
        hexParts.push(b.toString(16).toUpperCase().padStart(2, "0"));
        ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".";
      } else {
        hexParts.push("  ");
        ascii += " ";
      }
    }
    lines.push({ offset, hex: hexParts.join(" "), ascii });
  }
  return lines;
}

/** Decodifica una cadena base64 a Uint8Array en el navegador/WebView. */
export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
