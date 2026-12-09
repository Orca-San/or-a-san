const { rpc } = require("../lib/assinaturas");
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  const { visitor, event } = req.body || {};
  if (
    !["demo", "proposta"].includes(event) ||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(visitor)
  )
    return res.status(400).end();
  if (process.env.ORCASAN_METRICS !== "1") return res.status(202).end();
  try {
    await rpc("orcasan_metric", { p_id: visitor, p_event: event });
    return res.status(204).end();
  } catch {
    return res.status(503).end();
  }
};
