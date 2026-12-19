# Arquitectura de Pulso Cloud (Modelo Propio y Plan Pro)

Pulso Cloud es el backend ligero de IA diseñado para que cualquier usuario pueda usar **autocompletado instantáneo (`Tab`)**, **edición rápida (`Ctrl+K`)** y el **Agente de IA** en 1 clic, sin configurar claves de terceros ni múltiples facturas.

## 1. Principios de diseño

1. **Compatible 100 % con OpenAI (`/v1/chat/completions`):** Pulso Editor se conecta mediante el mismo motor ya integrado en `src-tauri/src/inline_ai.rs` (y con la clave cifrada en el Keyring del sistema operativo).
2. **Privacidad verificable (Zero Data Retention):** el proxy no guarda ni registra el contenido de los prompts ni del código fuente; únicamente almacena métricas de consumo (conteo de tokens, modelo virtual y marca de tiempo) para el cálculo de créditos.
3. **Router inteligente de modelos virtuales:** el usuario elige intención, no nombres técnicos de modelos:
   - `pulso-fast`: modelo pequeño/destilado o proveedor de baja latencia (<150 ms) optimizado para `Tab` Ghost Text y `Ctrl+K`.
   - `pulso-auto`: enruta automáticamente a `pulso-fast` para tareas cortas/inline y escala a `pulso-pro` para prompts extensos o refactorizaciones complejas.
   - `pulso-pro`: modelo de alta capacidad para arquitectura, depuración compleja y turnos del Agente.
4. **Cero bloqueo (BYOK + Local siempre gratis):** Ollama local y las claves propias de modelos en la nube siguen funcionando sin cuenta de Pulso.

## 2. Diagrama de componentes

```text
┌─────────────────────────────┐
│        Pulso Editor         │
│  Tab · Ctrl+K · Agente IA   │
│  Clave en Keyring del SO    │
└──────────────┬──────────────┘
               │ HTTPS (Bearer token)
               ▼
┌─────────────────────────────┐
│      Pulso Cloud API        │
│  - Auth (GitHub/Google/JWT) │
│  - Cuotas y créditos        │
│  - Router (fast/auto/pro)   │
│  - Zero Data Retention      │
└──────┬───────────────┬──────┘
       │               │
       ▼               ▼
┌─────────────┐ ┌─────────────┐
│ Modelo Fast │ │ Modelo Pro  │
│ (FIM/Tab)   │ │ (Agente)    │
└─────────────┘ └─────────────┘
```

## 3. Contrato HTTP

| Endpoint | Método | Autenticación | Propósito |
| --- | --- | --- | --- |
| `/health` | `GET` | Pública | Estado del servicio y versión. |
| `/v1/account` | `GET` | `Bearer <token>` | Devuelve plan (`free`/`pro`/`team`), créditos usados/límite, fecha de reinicio y modelos virtuales disponibles. |
| `/v1/chat/completions` | `POST` | `Bearer <token>` | Proxy OpenAI-compatible con enrutamiento inteligente, deducción de créditos y cabeceras `X-Pulso-Credits-Remaining` y `X-Pulso-Model-Routed`. |

### Ejemplo de respuesta de `GET /v1/account`

```json
{
  "account": "dev@pulso.dev",
  "plan": "pro",
  "creditsUsed": 120,
  "creditsLimit": 5000,
  "creditsRemaining": 4880,
  "resetAt": "2026-12-31T23:59:59.000Z",
  "models": ["pulso-fast", "pulso-auto", "pulso-pro"]
}
```

## 4. Planes y economía sugerida

| Plan | Precio | Incluye |
| --- | --- | --- |
| **Gratis** | \$0 / mes | Editor completo + Ollama local + BYOK + 300 créditos/mes de prueba en Pulso Cloud (`pulso-fast`). |
| **Pro** | \$12 / mes | `Tab` y `Ctrl+K` con `pulso-fast` de baja latencia + 5 000 créditos/mes para `pulso-auto` / `pulso-pro` + prioridad. |
| **Team** | \$25 / usuario / mes | Todo Pro + facturación unificada + política contractual Zero Data Retention + métricas por equipo. |

## 5. Servidor de referencia incluido

En [`pulso-cloud/`](../pulso-cloud/README.md) se incluye un servidor de referencia ejecutable con Node.js 22+ (cero dependencias externas) listo para desarrollo local, pruebas automatizadas y despliegue como contenedor o servicio administrado (Fly.io, Railway, Cloud Run o Cloudflare Containers).
