use crate::fsguard;
use std::io::Write;
use std::process::{Command, Stdio};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Devuelve `(programa, args)` para los formateadores permitidos operando por stdin → stdout.
pub(crate) fn formatter_command(kind: &str, file_path: &str) -> Result<(String, Vec<String>), String> {
    #[cfg(windows)]
    let npx = "npx.cmd";
    #[cfg(not(windows))]
    let npx = "npx";

    match kind {
        "prettier" => Ok((npx.to_string(), vec!["--no-install".into(), "prettier".into(), "--stdin-filepath".into(), file_path.into()])),
        "biome" => Ok((npx.to_string(), vec!["--no-install".into(), "biome".into(), "format".into(), "--stdin-file-path".into(), file_path.into()])),
        "rustfmt" => Ok(("rustfmt".into(), vec!["--edition".into(), "2021".into()])),
        "ruff" => Ok(("ruff".into(), vec!["format".into(), "--stdin-filename".into(), file_path.into(), "-".into()])),
        "gofmt" => Ok(("gofmt".into(), vec![])),
        _ => Err(format!("Formateador no soportado: {kind}")),
    }
}

#[tauri::command]
pub(crate) async fn format_with_tool(
    guard: tauri::State<'_, fsguard::WorkspaceGuard>,
    root: String,
    path: String,
    kind: String,
    content: String,
) -> Result<Option<String>, String> {
    let safe_root = guard.ensure_dir(&root)?;
    let safe_path = guard.ensure_read(&path)?;
    let path_str = safe_path.to_string_lossy().into_owned();
    let (program, args) = formatter_command(&kind, &path_str)?;

    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new(&program);
        cmd.args(&args).current_dir(&safe_root).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            // Si el ejecutable no está instalado en el sistema, devolvemos None silenciosamente.
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(format!("No se pudo lanzar {program}: {e}")),
        };

        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(content.as_bytes());
        }
        let output = child.wait_with_output().map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Ok(None);
        }
        let formatted = String::from_utf8(output.stdout).map_err(|e| e.to_string())?;
        if formatted == content {
            return Ok(None);
        }
        Ok(Some(formatted))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_allowlisted_formatters_only() {
        assert!(formatter_command("prettier", "src/a.ts").is_ok());
        assert!(formatter_command("biome", "src/a.ts").is_ok());
        assert!(formatter_command("rustfmt", "src/lib.rs").is_ok());
        assert!(formatter_command("ruff", "app.py").is_ok());
        assert!(formatter_command("gofmt", "main.go").is_ok());
        assert!(formatter_command("rm -rf /", "a.ts").is_err());
    }
}
