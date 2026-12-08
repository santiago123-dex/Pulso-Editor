//! Navegador nativo integrado mediante WebView hijo de Tauri v2 (`Window::add_child`).
//! Permite navegar a cualquier URL `http://` o `https://` sin bloqueos de `iframe` / `X-Frame-Options`.
//! Todos los comandos son `async` para no bloquear el bucle de mensajes de WebView2 en Windows.
use tauri::{LogicalPosition, LogicalSize, Manager, WebviewBuilder, WebviewUrl};

fn browser_label(window: &tauri::Window) -> String {
    format!("pulso-browser-{}", window.label())
}

/// Valida que la URL use estrictamente `http://` o `https://` (rechaza `file://`, `javascript:`, `data:`, etc.).
pub fn validate_browser_url(raw: &str) -> Result<tauri::Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("La URL está vacía".to_string());
    }
    let parsed = tauri::Url::parse(trimmed).map_err(|_| "URL no válida".to_string())?;
    match parsed.scheme() {
        "http" | "https" => Ok(parsed),
        _ => Err("Solo se permiten URLs http:// o https://".to_string()),
    }
}

fn clamp_bounds(x: f64, y: f64, width: f64, height: f64) -> (LogicalPosition<f64>, LogicalSize<f64>) {
    (LogicalPosition::new(x.max(0.0), y.max(0.0)), LogicalSize::new(width.max(1.0), height.max(1.0)))
}

#[tauri::command]
pub async fn browser_navigate(webview: tauri::Webview, url: String, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    let parsed = validate_browser_url(&url)?;
    let (pos, size) = clamp_bounds(x, y, width, height);
    let window = webview.window();
    let label = browser_label(&window);

    if let Some(wv) = window.get_webview(&label) {
        wv.set_position(pos).map_err(|e| e.to_string())?;
        wv.set_size(size).map_err(|e| e.to_string())?;
        wv.navigate(parsed).map_err(|e| e.to_string())?;
        wv.show().map_err(|e| e.to_string())?;
        return Ok(());
    }

    let builder = WebviewBuilder::new(&label, WebviewUrl::External(parsed));
    window.add_child(builder, pos, size).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn browser_set_bounds(webview: tauri::Webview, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    let window = webview.window();
    let label = browser_label(&window);
    let Some(wv) = window.get_webview(&label) else { return Ok(()) };
    let (pos, size) = clamp_bounds(x, y, width, height);
    wv.set_position(pos).map_err(|e| e.to_string())?;
    wv.set_size(size).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn browser_hide(webview: tauri::Webview) -> Result<(), String> {
    let window = webview.window();
    let label = browser_label(&window);
    if let Some(wv) = window.get_webview(&label) {
        wv.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn browser_show(webview: tauri::Webview) -> Result<(), String> {
    let window = webview.window();
    let label = browser_label(&window);
    if let Some(wv) = window.get_webview(&label) {
        wv.show().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn browser_go_back(webview: tauri::Webview) -> Result<(), String> {
    let window = webview.window();
    let label = browser_label(&window);
    if let Some(wv) = window.get_webview(&label) {
        wv.eval("window.history.back()").map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn browser_go_forward(webview: tauri::Webview) -> Result<(), String> {
    let window = webview.window();
    let label = browser_label(&window);
    if let Some(wv) = window.get_webview(&label) {
        wv.eval("window.history.forward()").map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn browser_reload(webview: tauri::Webview) -> Result<(), String> {
    let window = webview.window();
    let label = browser_label(&window);
    if let Some(wv) = window.get_webview(&label) {
        wv.eval("window.location.reload()").map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_http_and_https_and_rejects_unsafe_schemes() {
        assert!(validate_browser_url("https://github.com/santiago123-dex/Pulso-Editor").is_ok());
        assert!(validate_browser_url("http://localhost:5173/").is_ok());
        assert!(validate_browser_url("file:///etc/passwd").is_err());
        assert!(validate_browser_url("javascript:alert(1)").is_err());
        assert!(validate_browser_url("data:text/html,hi").is_err());
        assert!(validate_browser_url("   ").is_err());
    }
}
