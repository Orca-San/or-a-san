const { plans, enabled, mp, rpc } = require("../lib/assinaturas");
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET")
    return res.status(200).json({ available: enabled() });
  if (req.method !== "POST") return res.status(405).end();
  if (!enabled()) return res.status(503).end();
  const { cycle, email, order } = req.body || {};
  const plan = Object.hasOwn(plans, cycle) && plans[cycle];
  if (
    !plan ||
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      order,
    )
  )
    return res.status(400).end();
  const address = email.trim().toLowerCase();
  try {
    const intent = await rpc("orcasan_checkout", {
      p_id: order,
      p_email: address,
      p_cycle: cycle,
    });
    if (intent.state === "ready")
      return res.status(200).json({ url: intent.url });
    if (intent.state !== "create") return res.status(409).end();
    // Recover an interrupted request before creating another subscription.
    const previous = await mp(
      "/preapproval/search?external_reference=" + encodeURIComponent(order),
    );
    let sub = previous.results?.find(
      (s) => s.external_reference === order && s.status === "pending",
    );
    if (!sub && previous.results?.some((s) => s.external_reference === order))
      return res.status(409).end();
    if (!sub)
      sub = await mp("/preapproval", {
        method: "POST",
        headers: { "X-Idempotency-Key": order },
        body: JSON.stringify({
          reason: "OrçaSan Profissional · " + cycle,
          external_reference: order,
          payer_email: address,
          auto_recurring: {
            frequency: plan.months,
            frequency_type: "months",
            transaction_amount: plan.cents / 100,
            currency_id: "BRL",
          },
          back_url: new URL("/demo/?retorno=1", process.env.NEXT_PUBLIC_APP_URL)
            .href,
          status: "pending",
        }),
      });
    if (!sub.init_point && sub.id)
      sub = await mp("/preapproval/" + encodeURIComponent(sub.id));
    const url = new URL(sub.init_point);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)mercadopago\.com(\.br)?$/.test(url.hostname)
    )
      throw Error("Checkout indisponível");
    await rpc("orcasan_checkout_ready", {
      p_id: order,
      p_sub: String(sub.id),
      p_url: url.href,
    });
    return res.status(200).json({ url: url.href });
  } catch {
    return res
      .status(502)
      .json({ error: "Não foi possível abrir a assinatura." });
  }
};
