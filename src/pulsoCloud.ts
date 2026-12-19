/** Cliente ligero para consultar el plan y saldo de créditos de Pulso Cloud (`/v1/account`). */
import { invoke } from "@tauri-apps/api/core";

export interface PulsoCloudAccount {
  account: string;
  plan: string;
  creditsUsed: number;
  creditsLimit: number;
  creditsRemaining: number;
  resetAt?: string;
  models: string[];
}

export function parseCloudAccountStatus(raw: unknown): PulsoCloudAccount | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const account = typeof obj.account === "string" ? obj.account.trim() : "";
  const plan = typeof obj.plan === "string" ? obj.plan.trim() : "";
  const creditsLimit = typeof obj.creditsLimit === "number" && Number.isFinite(obj.creditsLimit) ? Math.max(0, obj.creditsLimit) : 0;
  const creditsUsed = typeof obj.creditsUsed === "number" && Number.isFinite(obj.creditsUsed) ? Math.max(0, obj.creditsUsed) : 0;
  const creditsRemaining =
    typeof obj.creditsRemaining === "number" && Number.isFinite(obj.creditsRemaining)
      ? Math.max(0, obj.creditsRemaining)
      : Math.max(0, creditsLimit - creditsUsed);
  if (!account && !plan && !creditsLimit) return null;
  const models = Array.isArray(obj.models) ? obj.models.filter((m): m is string => typeof m === "string" && !!m.trim()) : [];
  return {
    account: account || "pulso",
    plan: plan || "free",
    creditsUsed,
    creditsLimit,
    creditsRemaining,
    resetAt: typeof obj.resetAt === "string" ? obj.resetAt : undefined,
    models,
  };
}

export function formatCloudCreditsSummary(info: PulsoCloudAccount): string {
  const plan = info.plan.toUpperCase();
  if (info.creditsLimit > 0) {
    return `${info.account} · ${plan} · ${info.creditsRemaining}/${info.creditsLimit}`;
  }
  return `${info.account} · ${plan}`;
}

export async function fetchPulsoCloudAccount(endpoint: string): Promise<PulsoCloudAccount | null> {
  const raw = await invoke<unknown>("ai_inline_account_status", { endpoint });
  return parseCloudAccountStatus(raw);
}
