use crate::{files::mtime_ms, fsguard, MAX_OPEN_FILE_BYTES};
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::Path;

/// Tabla oficial de Windows-1252 para el rango 0x80..=0x9F (el resto coincide con Unicode U+0000..U+00FF).
const CP1252_80_9F: [char; 32] = [
    '\u{20AC}', '\u{0081}', '\u{201A}', '\u{0192}', '\u{201E}', '\u{2026}', '\u{2020}', '\u{2021}', '\u{02C6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}',
    '\u{008D}', '\u{017D}', '\u{008F}', '\u{0090}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}', '\u{2022}', '\u{2013}', '\u{2014}', '\u{02DC}', '\u{2122}',
    '\u{0161}', '\u{203A}', '\u{0153}', '\u{009D}', '\u{017E}', '\u{0178}',
];

#[derive(Debug, Serialize)]
pub struct EncodedFile {
    pub text: String,
    pub encoding: String,
}

/// Detecta la codificación más probable inspeccionando BOM y validez UTF-8.
pub(crate) fn detect_encoding(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return "utf-8-bom";
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return "utf-16le";
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return "utf-16be";
    }
    if std::str::from_utf8(bytes).is_ok() {
        return "utf-8";
    }
    "windows-1252"
}

pub(crate) fn decode_bytes(bytes: &[u8], encoding: &str) -> Result<String, String> {
    match encoding {
        "utf-8" => String::from_utf8(bytes.to_vec()).map_err(|_| "El archivo no es UTF-8 válido".to_string()),
        "utf-8-bom" => {
            let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
            String::from_utf8(slice.to_vec()).map_err(|_| "El archivo no es UTF-8 con BOM válido".to_string())
        }
        "utf-16le" => {
            let slice = bytes.strip_prefix(&[0xFF, 0xFE]).unwrap_or(bytes);
            let units: Vec<u16> = slice.as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
            Ok(String::from_utf16_lossy(&units))
        }
        "utf-16be" => {
            let slice = bytes.strip_prefix(&[0xFE, 0xFF]).unwrap_or(bytes);
            let units: Vec<u16> = slice.as_chunks::<2>().0.iter().map(|c| u16::from_be_bytes([c[0], c[1]])).collect();
            Ok(String::from_utf16_lossy(&units))
        }
        "windows-1252" => {
            let mut out = String::with_capacity(bytes.len());
            for &b in bytes {
                if (0x80..=0x9F).contains(&b) {
                    out.push(CP1252_80_9F[(b - 0x80) as usize]);
                } else {
                    out.push(b as char);
                }
            }
            Ok(out)
        }
        _ => Err(format!("Codificación no soportada: {encoding}")),
    }
}

pub(crate) fn encode_text(text: &str, encoding: &str) -> Result<Vec<u8>, String> {
    match encoding {
        "utf-8" => Ok(text.as_bytes().to_vec()),
        "utf-8-bom" => {
            let mut out = Vec::with_capacity(3 + text.len());
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            out.extend_from_slice(text.as_bytes());
            Ok(out)
        }
        "utf-16le" => {
            let mut out = Vec::with_capacity(2 + text.len() * 2);
            out.extend_from_slice(&[0xFF, 0xFE]);
            for u in text.encode_utf16() {
                out.extend_from_slice(&u.to_le_bytes());
            }
            Ok(out)
        }
        "utf-16be" => {
            let mut out = Vec::with_capacity(2 + text.len() * 2);
            out.extend_from_slice(&[0xFE, 0xFF]);
            for u in text.encode_utf16() {
                out.extend_from_slice(&u.to_be_bytes());
            }
            Ok(out)
        }
        "windows-1252" => {
            let mut out = Vec::with_capacity(text.len());
            for ch in text.chars() {
                let cp = ch as u32;
                if cp < 0x80 || (0xA0..=0xFF).contains(&cp) {
                    out.push(cp as u8);
                } else if let Some(idx) = CP1252_80_9F.iter().position(|&c| c == ch) {
                    out.push(0x80 + idx as u8);
                } else {
                    out.push(b'?');
                }
            }
            Ok(out)
        }
        _ => Err(format!("Codificación no soportada: {encoding}")),
    }
}

fn read_checked_bytes(path: &Path) -> Result<Vec<u8>, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_OPEN_FILE_BYTES {
        return Err("El archivo supera el tamaño máximo permitido".to_string());
    }
    fs::read(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn detect_file_encoding(guard: tauri::State<'_, fsguard::WorkspaceGuard>, path: String) -> Result<String, String> {
    let safe = guard.ensure_read(&path)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = read_checked_bytes(&safe)?;
        Ok(detect_encoding(&bytes).to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn read_file_with_encoding(
    guard: tauri::State<'_, fsguard::WorkspaceGuard>,
    path: String,
    encoding: Option<String>,
) -> Result<EncodedFile, String> {
    let safe = guard.ensure_read(&path)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = read_checked_bytes(&safe)?;
        let enc = encoding.as_deref().filter(|s| !s.is_empty()).unwrap_or_else(|| detect_encoding(&bytes)).to_string();
        let text = decode_bytes(&bytes, &enc)?;
        Ok(EncodedFile { text, encoding: enc })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn write_file_with_encoding(
    guard: tauri::State<'_, fsguard::WorkspaceGuard>,
    path: String,
    contents: String,
    encoding: String,
) -> Result<u64, String> {
    let safe = guard.ensure_write(&path)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = encode_text(&contents, &encoding)?;
        let parent = safe.parent().unwrap_or_else(|| Path::new("."));
        let tmp = parent.join(format!(".pulso-enc-{}.tmp", std::process::id()));
        {
            let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
            f.write_all(&bytes).map_err(|e| e.to_string())?;
            let _ = f.sync_all();
        }
        if let Err(e) = fs::rename(&tmp, &safe) {
            let _ = fs::remove_file(&tmp);
            return Err(e.to_string());
        }
        Ok(mtime_ms(&safe).unwrap_or(0))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrips_all_supported_encodings() {
        let sample = "Hola mundo — España € “Pulso”";
        for enc in ["utf-8", "utf-8-bom", "utf-16le", "utf-16be", "windows-1252"] {
            let raw = encode_text(sample, enc).unwrap();
            let decoded = decode_bytes(&raw, enc).unwrap();
            assert_eq!(decoded, sample, "failed for {enc}");
        }
    }

    #[test]
    fn detects_boms_and_cp1252_fallback() {
        assert_eq!(detect_encoding(b"hello"), "utf-8");
        assert_eq!(detect_encoding(&[0xEF, 0xBB, 0xBF, b'a']), "utf-8-bom");
        assert_eq!(detect_encoding(&[0xFF, 0xFE, b'a', 0]), "utf-16le");
        assert_eq!(detect_encoding(&[0xFE, 0xFF, 0, b'a']), "utf-16be");
        assert_eq!(detect_encoding(&[0x80, 0xF1]), "windows-1252");
    }
}
