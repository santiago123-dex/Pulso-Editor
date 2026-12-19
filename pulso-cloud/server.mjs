/**
 * Servidor proxy de referencia para Pulso Cloud (Node.js 22+, cero dependencias externas).
 * Expone:
 *   GET  /health
 *   GET  /v1/account
 *   POST /v1/chat/completions
 */
import http from "node:http";
import { pathToFileURL } from "node:url";
import { createQuotaStore } from "./quota.mjs";
import { resolveRoute, VIRTUAL_MODELS } from "./router.mjs";

const MAX_BODY_BYTES = 512 * 1024;

function sendJson(res, status, data, extraHeaders = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-pulso-zero-retention": "true",
    ...extraHeaders,
  });
  res.end(payload);
}

function bearerToken(req) {
  const auth = req.headers.authorization || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) throw Object.assign(new Error("Cuerpo demasiado grande"), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw Object.assign(new Error("JSON no válido"), { status: 400 });
  }
}

export function createPulsoCloudServer(options = {}) {
  const env = options.env || process.env;
  const store =
    options.store ||
    createQuotaStore([
      {
        token: env.PULSO_DEV_TOKEN || "pulso-dev-token",
        account: env.PULSO_DEV_ACCOUNT || "dev@pulso.dev",
        plan: env.PULSO_DEV_PLAN || "pro",
      },
    ]);

  const upstreamCall =
    options.upstreamCall ||
    (async ({ route, body }) => {
      const upstreamUrl = (env.PULSO_UPSTREAM_URL || "").trim().replace(/\/+$/, "");
      if (!upstreamUrl) {
        // Modo local/demo cuando aún no hay upstream configurado.
        return {
          id: `pulso-demo-${Date.now()}`,
          object: "chat.completion",
          model: route.virtualModel,
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: "// Pulso Cloud conectado (configura PULSO_UPSTREAM_URL)" },
              finish_reason: "stop",
            },
          ],
        };
      }
      const target = upstreamUrl.endsWith("/chat/completions") ? upstreamUrl : `${upstreamUrl}/chat/completions`;
      const headers = { "content-type": "application/json" };
      if (env.PULSO_UPSTREAM_API_KEY) headers.authorization = `Bearer ${env.PULSO_UPSTREAM_API_KEY}`;
      const resp = await fetch(target, {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...body,
          model: route.upstreamModel,
          stream: false,
        }),
      });
      if (!resp.ok) {
        throw Object.assign(new Error(`Upstream devolvió HTTP ${resp.status}`), { status: 502 });
      }
      return await resp.json();
    });

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/health") {
        return sendJson(res, 200, { ok: true, service: "pulso-cloud", version: "0.1.0" });
      }

      if (req.method === "GET" && url.pathname === "/v1/account") {
        const token = bearerToken(req);
        const acc = store.getByToken(token);
        if (!acc) return sendJson(res, 401, { error: "Token de Pulso Cloud no válido o ausente" });
        return sendJson(res, 200, { ...store.summary(acc), models: VIRTUAL_MODELS });
      }

      if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
        const token = bearerToken(req);
        const acc = store.getByToken(token);
        if (!acc) return sendJson(res, 401, { error: "Token de Pulso Cloud no válido o ausente" });

        const body = await readJsonBody(req);
        if (!Array.isArray(body.messages) || !body.messages.length) {
          return sendJson(res, 400, { error: "El campo messages es obligatorio" });
        }

        const route = resolveRoute(body.model, body.messages, env);
        const charge = store.consume(token, route.creditCost);
        if (!charge.ok) {
          return sendJson(res, charge.status, { error: charge.error, creditsRemaining: charge.remaining ?? 0 });
        }

        const completion = await upstreamCall({ route, body, account: acc });
        return sendJson(res, 200, completion, {
          "x-pulso-model-routed": `${route.virtualModel}:${route.upstreamModel}`,
          "x-pulso-credits-remaining": String(charge.remaining),
        });
      }

      return sendJson(res, 404, { error: "Ruta no encontrada" });
    } catch (err) {
      const status = typeof err?.status === "number" ? err.status : 500;
      return sendJson(res, status, { error: String(err?.message || err) });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || "127.0.0.1";
  const server = createPulsoCloudServer();
  server.listen(port, host, () => {
    console.log(`Pulso Cloud listo en http://${host}:${port}/v1`);
  });
}
