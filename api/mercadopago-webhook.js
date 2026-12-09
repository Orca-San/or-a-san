const {
  enabled,
  plans,
  signed,
  mp,
  rpc,
  supabase,
} = require("../lib/assinaturas");
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).end();
  if (!enabled()) return res.status(503).end();
  const id = String(req.query["data.id"] || "");
  if (!/^[a-z\d_-]{1,100}$/i.test(id) || !signed(req, id))
    return res.status(401).end();
  const type = req.body?.type || req.query.type;
  if (!["subscription_authorized_payment", "payment"].includes(type))
    return res.status(200).end();
  try {
    let invoice;
    if (type === "subscription_authorized_payment")
      invoice = await mp("/authorized_payments/" + id);
    else {
      const results = await mp("/authorized_payments/search?payment_id=" + id);
      invoice = results.results?.find(
        (item) => String(item.payment?.id) === id,
      );
    }
    if (!invoice?.payment?.id || !invoice.preapproval_id)
      return res.status(200).end();
    const [payment, sub] = await Promise.all([
      mp("/v1/payments/" + encodeURIComponent(invoice.payment.id)),
      mp("/preapproval/" + encodeURIComponent(invoice.preapproval_id)),
    ]);
    if (payment.live_mode !== (process.env.BILLING_MODE === "ativo"))
      return res.status(200).end();
    if (!/^[a-f\d-]{36}$/i.test(sub.external_reference || ""))
      return res.status(200).end();
    const order = await rpc("orcasan_find_order", {
      p_id: sub.external_reference,
    });
    if (!order) return res.status(200).end();
    if (!order.sub_id) return res.status(503).end(); // The checkout may still be saving its binding.
    if (order.sub_id !== String(sub.id)) return res.status(200).end();
    const plan = plans[order.cycle];
    const approved =
      payment.status === "approved" &&
      !Number(payment.transaction_amount_refunded) &&
      payment.currency_id === "BRL" &&
      Math.round(Number(payment.transaction_amount) * 100) === plan.cents;
    const invite = await rpc("orcasan_record_payment", {
      p_id: order.id,
      p_payment: String(payment.id),
      p_approved: approved,
      p_paid_at: payment.date_approved || payment.date_created,
      p_changed: payment.date_last_updated,
    });
    if (invite) {
      await supabase(
        "/auth/v1/invite?redirect_to=" +
          encodeURIComponent(
            new URL("/", process.env.NEXT_PUBLIC_APP_URL).href,
          ),
        { email: order.email },
      );
    }
    return res.status(200).end();
  } catch {
    return res.status(503).end();
  }
};
