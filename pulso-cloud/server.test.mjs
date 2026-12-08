import test from "node:test";
import assert from "node:assert/strict";
import { createQuotaStore } from "./quota.mjs";
import { createPulsoCloudServer } from "./server.mjs";

async function startTestServer(opts = {}) {
  const server = createPulsoCloudServer(opts);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("GET /health y GET /v1/account devuelven estado y cuota", async () => {
  const store = createQuotaStore([{ token: "tok-pro", account: "ana@pulso.dev", plan: "pro", creditsUsed: 10 }]);
  const srv = await startTestServer({ store });
  try {
    const h = await fetch(`${srv.base}/health`).then((r) => r.json());
    assert.equal(h.ok, true);

    const unauth = await fetch(`${srv.base}/v1/account`);
    assert.equal(unauth.status, 401);

    const acc = await fetch(`${srv.base}/v1/account`, {
      headers: { authorization: "Bearer tok-pro" },
    }).then((r) => r.json());
    assert.equal(acc.account, "ana@pulso.dev");
    assert.equal(acc.plan, "pro");
    assert.equal(acc.creditsRemaining, 4990);
    assert.ok(acc.models.includes("pulso-fast"));
  } finally {
    await srv.close();
  }
});

test("POST /v1/chat/completions enruta modelos, descuenta créditos y respeta cuota", async () => {
  const store = createQuotaStore([{ token: "tok-free", account: "leo@pulso.dev", plan: "free", creditsLimit: 2 }]);
  const srv = await startTestServer({
    store,
    upstreamCall: async ({ route }) => ({
      id: "cmpl-1",
      choices: [{ message: { role: "assistant", content: `ok:${route.tier}` } }],
    }),
  });
  try {
    const r1 = await fetch(`${srv.base}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer tok-free" },
      body: JSON.stringify({ model: "pulso-fast", messages: [{ role: "user", content: "const x = " }] }),
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("x-pulso-credits-remaining"), "1");
    assert.equal(r1.headers.get("x-pulso-zero-retention"), "true");
    const d1 = await r1.json();
    assert.equal(d1.choices[0].message.content, "ok:fast");

    // Pedir pulso-pro (cuesta 5 créditos) con solo 1 restante debe devolver 402
    const r2 = await fetch(`${srv.base}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer tok-free" },
      body: JSON.stringify({ model: "pulso-pro", messages: [{ role: "user", content: "refactoriza todo" }] }),
    });
    assert.equal(r2.status, 402);
  } finally {
    await srv.close();
  }
});
