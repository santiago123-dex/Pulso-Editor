/** Router de modelos virtuales de Pulso Cloud (`pulso-fast`, `pulso-auto`, `pulso-pro`). */

export const VIRTUAL_MODELS = ["pulso-fast", "pulso-auto", "pulso-pro"];

/**
 * Resuelve un modelo virtual al modelo real del proveedor upstream y su peso en créditos.
 * `pulso-auto` usa `fast` para prompts cortos/inline y escala a `pro` en tareas largas o complejas.
 */
export function resolveRoute(requestedModel, messages, env = process.env) {
  const fastModel = env.PULSO_FAST_MODEL || "qwen2.5-coder:7b";
  const proModel = env.PULSO_PRO_MODEL || "claude-sonnet-4-5";
  const req = String(requestedModel || "pulso-fast").trim();

  if (req === "pulso-fast") {
    return { tier: "fast", virtualModel: "pulso-fast", upstreamModel: fastModel, creditCost: 1 };
  }
  if (req === "pulso-pro") {
    return { tier: "pro", virtualModel: "pulso-pro", upstreamModel: proModel, creditCost: 5 };
  }
  if (req === "pulso-auto") {
    const totalChars = (Array.isArray(messages) ? messages : []).reduce((acc, m) => {
      const c = typeof m?.content === "string" ? m.content.length : 0;
      return acc + c;
    }, 0);
    if (totalChars > 2400) {
      return { tier: "pro", virtualModel: "pulso-auto", upstreamModel: proModel, creditCost: 5 };
    }
    return { tier: "fast", virtualModel: "pulso-auto", upstreamModel: fastModel, creditCost: 1 };
  }
  // Modelo explícito (compatibilidad avanzada)
  return { tier: "custom", virtualModel: req, upstreamModel: req, creditCost: 2 };
}
