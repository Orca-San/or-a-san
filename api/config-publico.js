const { enabled } = require("../lib/assinaturas");
module.exports = (req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Only publish keys explicitly intended for a browser.
  let browserKey = String(key || "").startsWith("sb_publishable_");
  if (!browserKey && key) {
    try {
      browserKey =
        JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role === "anon";
    } catch {}
  }
  const config = { byInvitation: enabled() };
  if (url && browserKey) {
    config.url = new URL("/rest/v1/", url).href;
    config.key = key;
  }
  res.status(200).send("window.orcasanConfig=" + JSON.stringify(config) + ";");
};
