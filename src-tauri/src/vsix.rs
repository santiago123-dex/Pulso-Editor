//! Importador seguro de paquetes `.vsix` de VS Code hacia el formato declarativo de Pulso Editor.
//! Valida contra Zip Slip, symlinks, límites de tamaño/archivos y realiza staging atómico.
use crate::extensions::{validate_manifest, ExtensionContributes, ExtensionInstallPreview, ExtensionManifest, ExtensionState, SnippetContrib, ThemeContrib};
use serde_json::Value;
use std::fs;
use std::io::{Read, Seek};
use std::path::{Component, Path, PathBuf};
use tauri::State;

const MAX_VSIX_FILES: usize = 500;
const MAX_VSIX_BYTES: u64 = 25 * 1024 * 1024;

/// Valida y normaliza una ruta interna dentro de `extension/` del archivo `.vsix` (protección contra Zip Slip).
pub(crate) fn safe_vsix_rel_path(raw_name: &str) -> Option<PathBuf> {
    let normalized = raw_name.replace('\\', "/");
    let stripped = normalized.strip_prefix("extension/")?;
    if stripped.is_empty() || stripped.starts_with('/') {
        return None;
    }
    let mut out = PathBuf::new();
    for comp in Path::new(stripped).components() {
        match comp {
            Component::Normal(seg) => out.push(seg),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }
    if out.as_os_str().is_empty() {
        None
    } else {
        Some(out)
    }
}

fn sanitize_id_part(raw: &str) -> String {
    let s: String =
        raw.to_ascii_lowercase().chars().map(|c| if c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '-' | '_') { c } else { '-' }).collect();
    s.trim_matches('-').to_string()
}

fn normalize_semver(raw: &str) -> String {
    let core = raw.split(['-', '+']).next().unwrap_or("1.0.0");
    let parts: Vec<&str> = core.split('.').filter(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit())).collect();
    match parts.len() {
        3 => format!("{}.{}.{}", parts[0], parts[1], parts[2]),
        2 => format!("{}.{}.0", parts[0], parts[1]),
        1 => format!("{}.0.0", parts[0]),
        _ => "1.0.0".to_string(),
    }
}

fn clean_rel_contrib(raw: &str) -> String {
    raw.trim().replace('\\', "/").trim_start_matches("./").to_string()
}

/// Convierte `extension/package.json` de un `.vsix` al contrato `ExtensionManifest` de Pulso (temas y snippets).
pub(crate) fn convert_vscode_package_json(pkg_raw: &str) -> Result<ExtensionManifest, String> {
    let v: Value = serde_json::from_str(pkg_raw).map_err(|e| format!("package.json del .vsix inválido: {e}"))?;
    let publisher = sanitize_id_part(v["publisher"].as_str().unwrap_or("vsix"));
    let name_slug = sanitize_id_part(v["name"].as_str().unwrap_or("ext"));
    let id = if publisher.is_empty() { name_slug.clone() } else { format!("{publisher}.{name_slug}") };
    let display_name = v["displayName"]
        .as_str()
        .filter(|s| !s.trim().is_empty() && !s.starts_with('%'))
        .or_else(|| v["name"].as_str())
        .unwrap_or("Extensión VSIX")
        .trim()
        .to_string();
    let version = normalize_semver(v["version"].as_str().unwrap_or("1.0.0"));
    let description = v["description"].as_str().filter(|s| !s.starts_with('%')).unwrap_or("").trim().to_string();
    let author = v["publisher"].as_str().unwrap_or("").trim().to_string();

    let mut themes = Vec::new();
    if let Some(arr) = v["contributes"]["themes"].as_array() {
        for (idx, item) in arr.iter().enumerate() {
            let Some(path) = item["path"].as_str().map(clean_rel_contrib).filter(|p| !p.is_empty()) else {
                continue;
            };
            let label = item["label"].as_str().or_else(|| item["id"].as_str()).unwrap_or("Theme").trim().to_string();
            let tid = item["id"].as_str().map(sanitize_id_part).filter(|s| !s.is_empty()).unwrap_or_else(|| format!("theme-{}", idx + 1));
            themes.push(ThemeContrib { id: tid, label, path });
        }
    }

    let mut snippets = Vec::new();
    if let Some(arr) = v["contributes"]["snippets"].as_array() {
        for item in arr {
            let Some(language) = item["language"].as_str().map(str::trim).filter(|s| !s.is_empty()) else {
                continue;
            };
            let Some(path) = item["path"].as_str().map(clean_rel_contrib).filter(|p| !p.is_empty()) else {
                continue;
            };
            snippets.push(SnippetContrib { language: language.to_string(), path });
        }
    }

    if themes.is_empty() && snippets.is_empty() {
        return Err("El paquete .vsix no contiene temas ni snippets compatibles con Pulso.".to_string());
    }

    let manifest = ExtensionManifest {
        id,
        name: display_name,
        version,
        description,
        author,
        permissions: Vec::new(),
        contributes: ExtensionContributes { themes, snippets, commands: Vec::new(), language_servers: Vec::new() },
    };
    let serialized = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    validate_manifest(&serialized)
}

/// Extrae un `.vsix` a una carpeta de staging segura y escribe el `manifest.json` convertido.
pub(crate) fn extract_vsix_reader<R: Read + Seek>(reader: R, staging_dir: &Path) -> Result<ExtensionManifest, String> {
    let mut archive = zip::ZipArchive::new(reader).map_err(|e| format!("El archivo .vsix no es un ZIP válido: {e}"))?;
    if archive.len() > MAX_VSIX_FILES {
        return Err("El paquete .vsix supera el límite máximo de archivos permitidos.".to_string());
    }
    fs::create_dir_all(staging_dir).map_err(|e| e.to_string())?;

    let mut total_bytes = 0u64;
    let mut pkg_json_raw: Option<String> = None;

    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| e.to_string())?;
        if entry.is_dir() || entry.is_symlink() {
            continue;
        }
        let Ok(entry_name) = entry.name() else {
            continue;
        };
        let Some(rel) = safe_vsix_rel_path(&entry_name) else {
            continue;
        };
        let size = entry.size();
        total_bytes = total_bytes.saturating_add(size);
        if total_bytes > MAX_VSIX_BYTES {
            return Err("El paquete .vsix descomprimido supera el límite de 25 MB.".to_string());
        }

        let target = staging_dir.join(&rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut buf = Vec::with_capacity(size.min(4 * 1024 * 1024) as usize);
        entry.take(MAX_VSIX_BYTES).read_to_end(&mut buf).map_err(|e| e.to_string())?;
        if rel == Path::new("package.json") {
            pkg_json_raw = Some(String::from_utf8_lossy(&buf).into_owned());
        }
        fs::write(&target, &buf).map_err(|e| e.to_string())?;
    }

    let pkg_raw = pkg_json_raw.ok_or_else(|| "El paquete .vsix no contiene extension/package.json.".to_string())?;
    let manifest = convert_vscode_package_json(&pkg_raw)?;
    let manifest_json = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    fs::write(staging_dir.join("manifest.json"), manifest_json).map_err(|e| e.to_string())?;
    Ok(manifest)
}

#[tauri::command]
pub async fn ext_pick_vsix_for_install(app: tauri::AppHandle, state: State<'_, ExtensionState>) -> Result<Option<ExtensionInstallPreview>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || app.dialog().file().add_filter("VS Code Extension (.vsix)", &["vsix"]).blocking_pick_file())
        .await
        .map_err(|e| e.to_string())?;
    let Some(file_path) = picked else { return Ok(None) };
    let vsix_path = file_path.into_path().map_err(|e| e.to_string())?;

    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let staging = std::env::temp_dir().join(format!("pulso-vsix-{}-{stamp}", std::process::id()));
    let staging_clone = staging.clone();

    let manifest = tauri::async_runtime::spawn_blocking(move || {
        let f = fs::File::open(&vsix_path).map_err(|e| format!("No se pudo abrir el .vsix: {e}"))?;
        let res = extract_vsix_reader(f, &staging_clone);
        if res.is_err() {
            let _ = fs::remove_dir_all(&staging_clone);
        }
        res
    })
    .await
    .map_err(|e| e.to_string())??;

    let token = format!("vsix-{}-{stamp}", manifest.id);
    state.pending_installs.lock().map_err(|e| e.to_string())?.insert(token.clone(), staging);
    Ok(Some(ExtensionInstallPreview { token, manifest }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};
    use zip::write::SimpleFileOptions;

    #[test]
    fn rejects_zip_slip_and_non_extension_entries() {
        assert!(safe_vsix_rel_path("extension/package.json").is_some());
        assert!(safe_vsix_rel_path("extension/themes/dark.json").is_some());
        assert!(safe_vsix_rel_path("extension/../evil.json").is_none());
        assert!(safe_vsix_rel_path("../secret.txt").is_none());
        assert!(safe_vsix_rel_path("/etc/passwd").is_none());
        assert!(safe_vsix_rel_path("extension/themes/../../out.json").is_none());
        assert!(safe_vsix_rel_path("OtherDir/file.json").is_none());
    }

    #[test]
    fn converts_and_extracts_vsix_zip_safely() {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zw = zip::ZipWriter::new(&mut cursor);
            let opts = SimpleFileOptions::default();
            zw.start_file("extension/package.json", opts).unwrap();
            zw.write_all(
                br#"{
                    "publisher": "PulsoLabs",
                    "name": "NeonTheme",
                    "displayName": "Neon Theme Pack",
                    "version": "2.1",
                    "description": "Temas neon para Pulso",
                    "contributes": {
                        "themes": [{"id": "neon-dark", "label": "Neon Dark", "path": "./themes/neon.json"}],
                        "snippets": [{"language": "typescript", "path": "./snippets/ts.json"}]
                    }
                }"#,
            )
            .unwrap();
            zw.start_file("extension/themes/neon.json", opts).unwrap();
            zw.write_all(br#"{"name":"Neon Dark","colors":{}}"#).unwrap();
            zw.start_file("extension/snippets/ts.json", opts).unwrap();
            zw.write_all(br#"{"log":{"prefix":"clg","body":["console.log($1);"]}}"#).unwrap();
            zw.start_file("extension/../../evil.txt", opts).unwrap();
            zw.write_all(b"nope").unwrap();
            zw.finish().unwrap();
        }
        cursor.set_position(0);
        let dir = std::env::temp_dir().join(format!("pulso-vsix-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let m = extract_vsix_reader(cursor, &dir).expect("extracción válida");
        assert_eq!(m.id, "pulsolabs.neontheme");
        assert_eq!(m.version, "2.1.0");
        assert_eq!(m.contributes.themes.len(), 1);
        assert_eq!(m.contributes.snippets.len(), 1);
        assert!(dir.join("manifest.json").is_file());
        assert!(dir.join("themes/neon.json").is_file());
        assert!(!dir.parent().unwrap().join("evil.txt").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
