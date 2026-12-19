//! Autocompletado (`Tab`) y edición rápida (`Ctrl+K`) de IA en línea:
//! soporta Ollama local y cualquier endpoint compatible con OpenAI (incluido Pulso Cloud).
use crate::{ollama, secrets::SECRET_SERVICE};
use serde_json::{json, Value};
use std::time::Duration;

const MAX_PREFIX_CHARS: usize = 3500;
const MAX_SUFFIX_CHARS: usize = 1200;
const INLINE_SECRET_KEY: &str = "inline-ai-api-key";
const DEFAULT_CLOUD_MODEL: &str = "pulso-fast";

fn clip_tail(s: &str, max_chars: usize) -> String {
    let count = s.chars().count();
    if count <= max_chars {
        return s.to_string();
    }
    s.chars().skip(count - max_chars).collect()
}

fn clip_head(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

/// Elige el modelo más adecuado para autocompletado de código entre los instalados en Ollama.
pub fn pick_best_model(models: &[String]) -> Option<String> {
    const PREFERRED: [&str; 6] = ["qwen2.5-coder", "qwen3-coder", "deepseek-coder", "starcoder", "codellama", "coder"];
    for pref in PREFERRED {
        if let Some(found) = models.iter().find(|m| m.to_lowercase().contains(pref)) {
            return Some(found.clone());
        }
    }
    models.first().cloned()
}

/// Limpia vallas Markdown accidentales y solapamiento al final con el sufijo inmediato.
pub fn sanitize_completion(raw: &str, suffix: &str) -> String {
    let mut text = raw.replace("\r\n", "\n");
    if let Some(rest) = text.strip_prefix("```") {
        if let Some(nl) = rest.find('\n') {
            text = rest[nl + 1..].to_string();
        }
    }
    if let Some(idx) = text.find("```") {
        text.truncate(idx);
    }
    let next_line = suffix.lines().next().unwrap_or("").trim();
    if !next_line.is_empty() && text.ends_with(next_line) {
        let new_len = text.len().saturating_sub(next_line.len());
        text.truncate(new_len);
    }
    if text.trim().is_empty() {
        return String::new();
    }
    text
}

/// Limpia vallas Markdown en respuestas de edición en línea (`Ctrl+K`) conservando la indentación del código.
pub fn sanitize_inline_edit(raw: &str) -> String {
    let mut text = raw.replace("\r\n", "\n");
    let trimmed = text.trim();
    if let Some(rest) = trimmed.strip_prefix("```") {
        if let Some(nl) = rest.find('\n') {
            let after_fence = &rest[nl + 1..];
            if let Some(end) = after_fence.rfind("```") {
                text = after_fence[..end].to_string();
            } else {
                text = after_fence.to_string();
            }
        }
    }
    text.trim_end_matches('\n').to_string()
}

/// Normaliza y valida una URL base compatible con OpenAI (`/chat/completions`).
pub fn build_chat_completions_url(endpoint: &str) -> Result<String, String> {
    let trimmed = endpoint.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("El endpoint está vacío".to_string());
    }
    let parsed = reqwest::Url::parse(trimmed).map_err(|_| "URL de endpoint no válida".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("El endpoint debe usar http:// o https://".to_string());
    }
    if trimmed.ends_with("/chat/completions") {
        Ok(trimmed.to_string())
    } else {
        Ok(format!("{trimmed}/chat/completions"))
    }
}

/// Normaliza y valida la URL de estado de cuenta/créditos (`/account`) para Pulso Cloud.
pub fn build_account_url(endpoint: &str) -> Result<String, String> {
    let chat_url = build_chat_completions_url(endpoint)?;
    Ok(chat_url.trim_end_matches("/chat/completions").to_string() + "/account")
}

/// Extrae el texto generado de una respuesta estándar OpenAI `/chat/completions`.
pub fn extract_openai_content(val: &Value) -> String {
    if let Some(s) = val["choices"][0]["message"]["content"].as_str() {
        return s.to_string();
    }
    if let Some(parts) = val["choices"][0]["message"]["content"].as_array() {
        let mut out = String::new();
        for p in parts {
            if let Some(t) = p["text"].as_str() {
                out.push_str(t);
            }
        }
        return out;
    }
    val["choices"][0]["text"].as_str().unwrap_or("").to_string()
}

fn read_inline_api_key() -> Option<String> {
    if let Ok(entry) = keyring::Entry::new(SECRET_SERVICE, INLINE_SECRET_KEY) {
        if let Ok(secret) = entry.get_password() {
            let t = secret.trim().to_string();
            if !t.is_empty() {
                return Some(t);
            }
        }
    }
    std::env::var("PULSO_INLINE_API_KEY").ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

#[tauri::command]
pub async fn ai_inline_set_api_key(key: String) -> Result<(), String> {
    let cleaned = key.trim().to_string();
    if cleaned.is_empty() {
        return ai_inline_clear_api_key().await;
    }
    tauri::async_runtime::spawn_blocking(move || {
        keyring::Entry::new(SECRET_SERVICE, INLINE_SECRET_KEY).and_then(|e| e.set_password(&cleaned)).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn ai_inline_has_api_key() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || Ok(read_inline_api_key().is_some())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn ai_inline_clear_api_key() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || match keyring::Entry::new(SECRET_SERVICE, INLINE_SECRET_KEY).and_then(|e| e.delete_credential()) {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn ai_inline_account_status(endpoint: String) -> Result<Value, String> {
    let url = build_account_url(&endpoint)?;
    let client = reqwest::Client::builder().user_agent("Pulso-Editor").timeout(Duration::from_secs(6)).build().map_err(|e| e.to_string())?;
    let mut req = client.get(url);
    if let Some(key) = read_inline_api_key() {
        req = req.bearer_auth(key);
    }
    let resp = req.send().await.map_err(|e| format!("No se pudo conectar con Pulso Cloud: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Pulso Cloud devolvió HTTP {}", resp.status()));
    }
    resp.json::<Value>().await.map_err(|e| e.to_string())
}

async fn resolve_model(client: &reqwest::Client, base: &str, requested: &str) -> Result<String, String> {
    let req = requested.trim();
    if !req.is_empty() {
        return Ok(req.to_string());
    }
    let resp = client.get(format!("{base}/api/tags")).send().await.map_err(|_| "Ollama no responde en este equipo".to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Ollama devolvió HTTP {}", resp.status()));
    }
    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    let names: Vec<String> = ollama::parse_models(&val).into_iter().map(|m| m.id).collect();
    pick_best_model(&names).ok_or_else(|| "Ollama no tiene modelos descargados".to_string())
}

async fn call_openai_compatible(
    client: &reqwest::Client,
    endpoint: &str,
    model: &str,
    system: &str,
    user: &str,
    temperature: f32,
    max_tokens: u32,
) -> Result<String, String> {
    let url = build_chat_completions_url(endpoint)?;
    let chosen = if model.trim().is_empty() { DEFAULT_CLOUD_MODEL } else { model.trim() };
    let body = json!({
        "model": chosen,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": user }
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": false
    });
    let mut req = client.post(url).json(&body);
    if let Some(key) = read_inline_api_key() {
        req = req.bearer_auth(key);
    }
    let resp = req.send().await.map_err(|e| format!("Error consultando el endpoint de IA: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("El endpoint de IA devolvió HTTP {}", resp.status()));
    }
    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(extract_openai_content(&val))
}

#[tauri::command]
pub async fn ai_inline_complete(prefix: String, suffix: String, language: String, model: String, endpoint: Option<String>) -> Result<String, String> {
    let clipped_prefix = clip_tail(&prefix, MAX_PREFIX_CHARS);
    let clipped_suffix = clip_head(&suffix, MAX_SUFFIX_CHARS);
    let ep = endpoint.unwrap_or_default();
    if !ep.trim().is_empty() {
        let client = reqwest::Client::builder().user_agent("Pulso-Editor").timeout(Duration::from_secs(6)).build().map_err(|e| e.to_string())?;
        let system = format!(
            "You are an inline code completion engine for {language}. Output ONLY the exact code continuation to insert at the cursor. Never include explanations or markdown fences."
        );
        let user = format!("<prefix>\n{clipped_prefix}\n</prefix>\n<suffix>\n{clipped_suffix}\n</suffix>\nContinue the code at the cursor:");
        let raw = call_openai_compatible(&client, &ep, &model, &system, &user, 0.15, 96).await?;
        return Ok(sanitize_completion(&raw, &clipped_suffix));
    }

    let base = ollama::base_url();
    let client = reqwest::Client::builder().user_agent("Pulso-Editor").timeout(Duration::from_secs(5)).build().map_err(|e| e.to_string())?;
    let chosen = resolve_model(&client, &base, &model).await?;

    let body = json!({
        "model": chosen,
        "prompt": clipped_prefix,
        "suffix": clipped_suffix,
        "system": format!(
            "You are an inline code completion engine for {language}. Output ONLY the exact code continuation to insert at the cursor. Never include explanations or markdown fences."
        ),
        "stream": false,
        "options": {
            "temperature": 0.15,
            "num_predict": 80,
            "stop": ["\n\n\n", "```", "<|endoftext|>", "<|file_sep|>"]
        }
    });

    let resp = client.post(format!("{base}/api/generate")).json(&body).send().await.map_err(|e| format!("Error consultando Ollama: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Ollama devolvió HTTP {}", resp.status()));
    }

    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    let raw = val["response"].as_str().unwrap_or("");
    Ok(sanitize_completion(raw, &clipped_suffix))
}

#[tauri::command]
pub async fn ai_inline_edit(
    instruction: String,
    code: String,
    before: String,
    after: String,
    language: String,
    model: String,
    endpoint: Option<String>,
) -> Result<String, String> {
    let instr = instruction.trim();
    if instr.is_empty() {
        return Err("La instrucción está vacía".to_string());
    }
    let clipped_before = clip_tail(&before, 1600);
    let clipped_after = clip_head(&after, 1200);
    let prompt = format!(
        "Language: {language}\n\n[Context before]\n{clipped_before}\n\n[Selected code to transform]\n{code}\n\n[Context after]\n{clipped_after}\n\n[Instruction]\n{instr}\n\nReturn ONLY the replacement code for [Selected code to transform]. Do not add explanations or markdown fences."
    );
    let system = format!(
        "You are a precise inline code editor for {language}. Output ONLY the exact replacement code. Never include explanations, prose, or markdown code fences."
    );

    let ep = endpoint.unwrap_or_default();
    if !ep.trim().is_empty() {
        let client = reqwest::Client::builder().user_agent("Pulso-Editor").timeout(Duration::from_secs(30)).build().map_err(|e| e.to_string())?;
        let raw = call_openai_compatible(&client, &ep, &model, &system, &prompt, 0.1, 1024).await?;
        let cleaned = sanitize_inline_edit(&raw);
        if cleaned.trim().is_empty() {
            return Err("El modelo no devolvió código de reemplazo".to_string());
        }
        return Ok(cleaned);
    }

    let base = ollama::base_url();
    let client = reqwest::Client::builder().user_agent("Pulso-Editor").timeout(Duration::from_secs(30)).build().map_err(|e| e.to_string())?;
    let chosen = resolve_model(&client, &base, &model).await?;

    let body = json!({
        "model": chosen,
        "prompt": prompt,
        "system": system,
        "stream": false,
        "options": {
            "temperature": 0.1,
            "num_predict": 1024
        }
    });

    let resp = client.post(format!("{base}/api/generate")).json(&body).send().await.map_err(|e| format!("Error consultando Ollama: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Ollama devolvió HTTP {}", resp.status()));
    }

    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    let raw = val["response"].as_str().unwrap_or("");
    let cleaned = sanitize_inline_edit(raw);
    if cleaned.trim().is_empty() {
        return Err("El modelo no devolvió código de reemplazo".to_string());
    }
    Ok(cleaned)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_coder_model_first() {
        let list = vec!["llama3.2:3b".into(), "qwen2.5-coder:7b".into(), "mistral:latest".into()];
        assert_eq!(pick_best_model(&list).as_deref(), Some("qwen2.5-coder:7b"));
    }

    #[test]
    fn strips_markdown_fences_and_suffix_overlap() {
        let raw = "```ts\nreturn a + b;\n```";
        assert_eq!(sanitize_completion(raw, ""), "return a + b;\n");
        assert_eq!(sanitize_completion("foo(x)", ")"), "foo(x");
    }

    #[test]
    fn sanitize_inline_edit_strips_fences_and_preserves_indent() {
        let raw = "```typescript\n  const x = 1;\n  return x;\n```\n";
        assert_eq!(sanitize_inline_edit(raw), "  const x = 1;\n  return x;");
        assert_eq!(sanitize_inline_edit("plain();\n"), "plain();");
    }

    #[test]
    fn builds_account_url_from_base_or_chat_completions() {
        assert_eq!(build_account_url("https://api.pulso.dev/v1").unwrap(), "https://api.pulso.dev/v1/account");
        assert_eq!(build_account_url("https://api.pulso.dev/v1/chat/completions").unwrap(), "https://api.pulso.dev/v1/account");
    }

    #[test]
    fn builds_and_validates_openai_compatible_urls() {
        assert_eq!(build_chat_completions_url("https://api.pulso.dev/v1").unwrap(), "https://api.pulso.dev/v1/chat/completions");
        assert_eq!(build_chat_completions_url("https://api.groq.com/openai/v1/chat/completions/").unwrap(), "https://api.groq.com/openai/v1/chat/completions");
        assert!(build_chat_completions_url("file:///etc/passwd").is_err());
        assert!(build_chat_completions_url("   ").is_err());
    }

    #[test]
    fn extracts_openai_chat_completion_content() {
        let v = json!({ "choices": [{ "message": { "content": "const ok = true;" } }] });
        assert_eq!(extract_openai_content(&v), "const ok = true;");
    }
}
