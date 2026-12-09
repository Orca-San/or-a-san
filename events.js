// Count each stage once per browser. No name, email or budget content is sent.
window.orcasanTrack = async function (event) {
  try {
    let visitor = localStorage.getItem("orcasan.analytics.visitor");
    if (!visitor) {
      visitor = crypto.randomUUID();
      localStorage.setItem("orcasan.analytics.visitor", visitor);
    }
    const key = "orcasan.analytics." + event;
    if (localStorage.getItem(key)) return;
    const response = await fetch("/api/evento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitor, event }),
      keepalive: true,
    });
    if (response.status === 204) localStorage.setItem(key, "1");
  } catch {
    /* Measurement must never interrupt an estimate. */
  }
};
