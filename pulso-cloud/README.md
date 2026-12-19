# Pulso Cloud (Servidor Proxy de Referencia)

Servidor HTTP ligero en Node.js 22+ (cero dependencias externas) compatible con OpenAI (`/v1/chat/completions`) y con el panel de cuenta/créditos de Pulso Editor (`/v1/account`).

## Arranque rápido en local

```bash
cd pulso-cloud
npm test
npm start
```

Por defecto escucha en `http://127.0.0.1:8787/v1` con el token de desarrollo `pulso-dev-token`.

## Conectar desde Pulso Editor

1. Abre **Configuración (`Ctrl+,`) → Editor**.
2. En **Endpoint de IA en línea**, escribe: `http://127.0.0.1:8787/v1`.
3. En **Clave API del endpoint en línea**, pega `pulso-dev-token` y pulsa **Guardar**.
4. En **Modelo de IA en línea**, escribe `pulso-fast` (o `pulso-auto`).
5. Pulsa **Comprobar cuenta y créditos** para ver tu plan y saldo en vivo.

## Variables de entorno (producción)

- `PORT`: puerto HTTP (por defecto `8787`).
- `HOST`: interfaz de escucha (por defecto `127.0.0.1`; usa `0.0.0.0` en contenedor).
- `PULSO_UPSTREAM_URL`: URL base del proveedor upstream compatible con OpenAI (por ejemplo Groq, Fireworks, OpenRouter, vLLM o tu propio servidor de inferencia).
- `PULSO_UPSTREAM_API_KEY`: clave del proveedor upstream.
- `PULSO_FAST_MODEL`: modelo real para `pulso-fast` (latencia ultra baja para `Tab` y `Ctrl+K`).
- `PULSO_PRO_MODEL`: modelo real para `pulso-pro` (razonamiento profundo).
