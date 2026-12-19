# Guía de Actualizaciones Automáticas (Tauri v2 Updater)

Pulso Editor ya cuenta con detección de versiones nuevas en `src/updates.ts` y generación de instaladores NSIS/MSI en GitHub Releases (`.github/workflows/release.yml`). Esta guía documenta los pasos exactos para activar actualizaciones automáticas firmadas en 1 clic con `tauri-plugin-updater` cuando el certificado de firma esté activo.

## 1. Generar el par de claves de actualización (una sola vez)

```powershell
npx tauri signer generate -w "$env:USERPROFILE\.tauri\pulso.key"
```

- Guarda la **clave privada** (`pulso.key`) y su contraseña únicamente en **GitHub Actions Secrets**:
  - `TAURI_SIGNING_PRIVATE_KEY`
  - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
- Copia la **clave pública** (`pulso.key.pub`) en `src-tauri/tauri.conf.json` bajo `plugins.updater.pubkey`.

## 2. Añadir el plugin en `src-tauri` y frontend

1. Rust (`src-tauri/Cargo.toml`):
   ```toml
   tauri-plugin-updater = "2"
   ```
2. Registro en `src-tauri/src/lib.rs`:
   ```rust
   .plugin(tauri_plugin_updater::Builder::new().build())
   ```
3. Configuración en `src-tauri/tauri.conf.json`:
   ```json
   {
     "bundle": {
       "createUpdaterArtifacts": true
     },
     "plugins": {
       "updater": {
         "pubkey": "<CLAVE_PUBLICA_AQUI>",
         "endpoints": [
           "https://github.com/santiago123-dex/Pulso-Editor/releases/latest/download/latest.json"
         ]
       }
     }
   }
   ```
4. Frontend (`@tauri-apps/plugin-updater`): en `src/updates.ts`, reemplazar el enlace externo de descarga por `check()` → `update.downloadAndInstall()` con barra de progreso y reinicio limpio.

## 3. Verificación previa a publicar

1. Confirmar que el flujo `release.yml` publica `latest.json` junto a los instaladores `.exe` / `.msi` y sus firmas `.sig`.
2. Probar una actualización de versión `v0.3.0` → `v0.3.1` en un Windows limpio sin herramientas de desarrollo.
3. Mantener la política de firma de código de [FIRMA.md](FIRMA.md) alineada con SignPath Foundation.
