/** Gestión de cuentas y créditos mensuales de Pulso Cloud (almacén en memoria reemplazable por Postgres/Redis). */

export const PLAN_LIMITS = {
  free: 300,
  pro: 5000,
  team: 20000,
};

export function createQuotaStore(seedAccounts = []) {
  const accounts = new Map();
  const nextReset = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0)).toISOString();
  };

  for (const item of seedAccounts) {
    const plan = item.plan in PLAN_LIMITS ? item.plan : "free";
    accounts.set(item.token, {
      token: item.token,
      account: item.account || "user@pulso.dev",
      plan,
      creditsUsed: item.creditsUsed ?? 0,
      creditsLimit: item.creditsLimit ?? PLAN_LIMITS[plan],
      resetAt: item.resetAt || nextReset(),
    });
  }

  return {
    getByToken(token) {
      return accounts.get(token) || null;
    },
    consume(token, cost) {
      const acc = accounts.get(token);
      if (!acc) return { ok: false, status: 401, error: "Token no válido" };
      if (acc.creditsUsed + cost > acc.creditsLimit) {
        return {
          ok: false,
          status: 402,
          error: "Cuota mensual de créditos agotada",
          remaining: Math.max(0, acc.creditsLimit - acc.creditsUsed),
        };
      }
      acc.creditsUsed += cost;
      return {
        ok: true,
        remaining: Math.max(0, acc.creditsLimit - acc.creditsUsed),
        account: acc,
      };
    },
    summary(acc) {
      return {
        account: acc.account,
        plan: acc.plan,
        creditsUsed: acc.creditsUsed,
        creditsLimit: acc.creditsLimit,
        creditsRemaining: Math.max(0, acc.creditsLimit - acc.creditsUsed),
        resetAt: acc.resetAt,
      };
    },
  };
}
