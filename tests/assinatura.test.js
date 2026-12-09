const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const checkout = require("../api/assinatura");
const webhook = require("../api/mercadopago-webhook");
function response() {
  return {
    setHeader() {},
    status(n) {
      this.code = n;
      return this;
    },
    end() {
      return this;
    },
    json(value) {
      this.value = value;
      return this;
    },
  };
}
test("checkout desligado por padrão e preço definido no servidor", async (t) => {
  const res = response();
  await checkout({ method: "GET" }, res);
  assert.equal(res.value.available, false);
  for (const key of [
    "MP_ACCESS_TOKEN",
    "MP_WEBHOOK_SECRET",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ])
    process.env[key] = "somente_teste";
  Object.assign(process.env, {
    BILLING_MODE: "teste",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid",
    NEXT_PUBLIC_APP_URL: "https://app.invalid",
  });
  const order = "11111111-1111-4111-8111-111111111111";
  const seen = [];
  let refunded = false;
  t.mock.method(global, "fetch", async (url, opts) => {
    const path = new URL(url).pathname;
    const body = opts.body ? JSON.parse(opts.body) : null;
    seen.push([path, body]);
    const mock = {
      "/rest/v1/rpc/orcasan_checkout": { state: "create" },
      "/preapproval/search": { results: [] },
      "/preapproval": {
        id: "sub",
        init_point: "https://www.mercadopago.com.br/checkout",
      },
      "/rest/v1/rpc/orcasan_checkout_ready": true,
      "/authorized_payments/100": {
        preapproval_id: "sub",
        payment: { id: 200 },
      },
      "/preapproval/sub": { id: "sub", external_reference: order },
      "/v1/payments/200": {
        id: 200,
        live_mode: false,
        status: "approved",
        date_approved: "2026-12-09T12:00:00Z",
        date_last_updated: "2026-12-09T12:00:00Z",
        currency_id: "BRL",
        transaction_amount: 39.9,
        transaction_amount_refunded: refunded ? 39.9 : 0,
      },
      "/rest/v1/rpc/orcasan_find_order": {
        id: order,
        sub_id: "sub",
        cycle: "mensal",
        email: "teste@example.invalid",
      },
      "/rest/v1/rpc/orcasan_record_payment": !refunded,
      "/auth/v1/invite": {},
    };
    assert.ok(Object.hasOwn(mock, path));
    return Response.json(mock[path]);
  });
  await checkout(
    {
      method: "POST",
      body: {
        cycle: "mensal",
        order,
        email: "teste@example.invalid",
        amount: 1,
      },
    },
    res,
  );
  assert.equal(res.code, 200);
  assert.equal(
    seen.find(([p]) => p === "/preapproval")[1].auto_recurring
      .transaction_amount,
    39.9,
  );
  const req = {
    method: "POST",
    query: { "data.id": "100" },
    body: { type: "subscription_authorized_payment" },
    headers: { "x-request-id": "req" },
  };
  await webhook(req, res);
  assert.equal(res.code, 401);
  const ts = "1500000000",
    sig = createHmac("sha256", process.env.MP_WEBHOOK_SECRET)
      .update("id:100;request-id:req;ts:" + ts + ";")
      .digest("hex");
  req.headers["x-signature"] = "ts=" + ts + ",v1=" + sig;
  await webhook(req, res);
  assert.equal(res.code, 200);
  assert.ok(seen.find(([p]) => p === "/auth/v1/invite"));
  refunded = true;
  await webhook(req, res);
  assert.equal(res.code, 200);
  assert.equal(
    seen.filter(([p]) => p === "/rest/v1/rpc/orcasan_record_payment").at(-1)[1]
      .p_approved,
    false,
  );
});
