const { createHmac, timingSafeEqual } = require("node:crypto");

const plans = {
  mensal: { months: 1, cents: 3990 },
  anual: { months: 12, cents: 39900 },
};
function enabled() {
  return (
    ["teste", "ativo"].includes(process.env.BILLING_MODE) &&
    [
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "MP_ACCESS_TOKEN",
      "MP_WEBHOOK_SECRET",
      "SUPABASE_SERVICE_ROLE_KEY",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_APP_URL",
    ].every((key) => Boolean(process.env[key]))
  );
}
async function jsonRequest(url, options) {
  const response = await fetch(url, options);
  if (!response.ok)
    throw new Error("Falha no serviço externo: HTTP " + response.status);
  return response.status === 204 ? null : response.json();
}
function mp(path, options = {}) {
  return jsonRequest("https://api.mercadopago.com" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + process.env.MP_ACCESS_TOKEN,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
}
function supabase(path, body, method = "POST") {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return jsonRequest(new URL(path, process.env.NEXT_PUBLIC_SUPABASE_URL), {
    method,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
function rpc(name, body) {
  return supabase("/rest/v1/rpc/" + name, body);
}
function signed(req, id) {
  const parts = Object.fromEntries(
    String(req.headers["x-signature"] || "")
      .split(",")
      .map((s) => s.trim().split("=")),
  );
  const requestId = req.headers["x-request-id"];
  if (
    !requestId ||
    !/^\d+$/.test(parts.ts || "") ||
    !/^[0-9a-f]{64}$/i.test(parts.v1 || "")
  )
    return false;
  const expected = createHmac("sha256", process.env.MP_WEBHOOK_SECRET)
    .update(`id:${id.toLowerCase()};request-id:${requestId};ts:${parts.ts};`)
    .digest();
  return timingSafeEqual(expected, Buffer.from(parts.v1, "hex"));
}
module.exports = { plans, enabled, mp, supabase, rpc, signed };
