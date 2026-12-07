use serde::Serialize;
use std::collections::HashMap;
use std::time::{Duration, Instant};

const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;
const ALLOWED_METHODS: &[&str] = &["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

#[derive(Debug, Serialize)]
pub struct HttpResponse {
    pub status: u16,
    pub status_text: String,
    pub elapsed_ms: u64,
    pub size_bytes: usize,
    pub truncated: bool,
    pub headers: HashMap<String, String>,
    pub body: String,
}

pub(crate) fn validate_request(method: &str, url: &str) -> Result<reqwest::Method, String> {
    let upper = method.trim().to_ascii_uppercase();
    if !ALLOWED_METHODS.contains(&upper.as_str()) {
        return Err(format!("Método HTTP no permitido: {method}"));
    }
    let clean_url = url.trim();
    if !(clean_url.starts_with("http://") || clean_url.starts_with("https://")) {
        return Err("Solo se permiten URLs con esquema http:// o https://".to_string());
    }
    reqwest::Method::from_bytes(upper.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn http_send_request(
    method: String,
    url: String,
    headers: HashMap<String, String>,
    body: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<HttpResponse, String> {
    let parsed_method = validate_request(&method, &url)?;
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(15_000).clamp(500, 60_000));
    let client = reqwest::Client::builder()
        .timeout(timeout)
        .user_agent(concat!("Pulso-Editor/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("Error al crear cliente HTTP: {e}"))?;

    let mut req = client.request(parsed_method, url.trim());
    for (k, v) in headers {
        if !k.trim().is_empty() {
            req = req.header(k.trim(), v);
        }
    }
    if let Some(b) = body {
        if !b.is_empty() {
            req = req.body(b);
        }
    }

    let start = Instant::now();
    let resp = req.send().await.map_err(|e| format!("Error de red: {e}"))?;
    let status = resp.status().as_u16();
    let status_text = resp.status().canonical_reason().unwrap_or("").to_string();

    let mut resp_headers = HashMap::new();
    for (k, v) in resp.headers() {
        if let Ok(val) = v.to_str() {
            resp_headers.insert(k.to_string(), val.to_string());
        }
    }

    let bytes = resp.bytes().await.map_err(|e| format!("Error al leer respuesta: {e}"))?;
    let elapsed_ms = start.elapsed().as_millis() as u64;
    let size_bytes = bytes.len();
    let truncated = size_bytes > MAX_RESPONSE_BYTES;
    let slice = if truncated { &bytes[..MAX_RESPONSE_BYTES] } else { &bytes[..] };
    let body_str = String::from_utf8_lossy(slice).into_owned();

    Ok(HttpResponse { status, status_text, elapsed_ms, size_bytes, truncated, headers: resp_headers, body: body_str })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_method_and_scheme() {
        assert!(validate_request("get", "https://api.example.com/v1").is_ok());
        assert!(validate_request("POST", "http://localhost:3000/test").is_ok());
        assert!(validate_request("TRACE", "https://example.com").is_err());
        assert!(validate_request("GET", "file:///etc/passwd").is_err());
        assert!(validate_request("GET", "ftp://example.com").is_err());
    }
}
