const services = [
  ["Assentamento de tubo DN 150", 120, "m", 68],
  ["Escavação de vala", 80, "m³", 34],
  ["Reaterro compactado", 70, "m³", 22],
];
const brl = (n) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const byId = (id) => document.getElementById(id);
const cost = services.reduce((sum, [, q, , price]) => sum + q * price, 0);
function row(values) {
  const tr = document.createElement("tr");
  for (const value of values) tr.insertCell().textContent = value;
  return tr;
}
function renderBudget() {
  const rate = byId("rate");
  const valid = rate.value !== "" && rate.validity.valid;
  byId("rate-error").textContent = valid
    ? ""
    : "Informe um percentual de 0 a 100.";
  const bdi = valid ? rate.valueAsNumber / 100 : 0;
  byId("budget").replaceChildren(
    ...services.map(([name, q, u, p]) =>
      row([name, q + " " + u, brl(p), brl(q * p)]),
    ),
  );
  byId("proposal").replaceChildren(
    ...services.map(([name, q, u, p]) =>
      row([name, q + " " + u, valid ? brl(q * p * (1 + bdi)) : "—"]),
    ),
  );
  let accumulated = 0;
  byId("abc").replaceChildren(
    ...services.map(([name, q, , p]) => {
      const share = (q * p) / cost;
      accumulated += share;
      return row([
        name,
        pct(100 * share),
        pct(100 * accumulated),
        accumulated <= 0.8 ? "A" : accumulated <= 0.95 ? "B" : "C",
      ]);
    }),
  );
  byId("cost").textContent = brl(cost);
  byId("markup").textContent = valid ? brl(cost * bdi) : "—";
  byId("total").textContent = valid ? brl(cost * (1 + bdi)) : "—";
  byId("print").disabled = !valid;
}
let step = 0;
function go(index) {
  step = index;
  for (const button of document.querySelectorAll("[data-step]")) {
    const active = Number(button.dataset.step) === step;
    byId("panel" + button.dataset.step).hidden = !active;
    if (active) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  byId("next").hidden = step === 3;
  byId("next").textContent = [
    "Ajustar o BDI →",
    "Ver curva ABC →",
    "Ver proposta →",
    "",
  ][step];
}
document
  .querySelectorAll("[data-step]")
  .forEach(
    (button) => (button.onclick = () => go(Number(button.dataset.step))),
  );
byId("next").onclick = () => go(step + 1);
byId("rate").oninput = renderBudget;
byId("print").onclick = () => window.print();
renderBudget();
const topics = [
  [
    "Como importo uma planilha Excel ou CSV?",
    "excel csv xlsx importar importacao arquivo abas planilha colunas",
    "Baixe o exemplo na etapa Planilha. Dentro da licitação, abra a importação, escolha o arquivo e a aba, revise as colunas e confirme os itens na prévia.",
  ],
  [
    "Posso usar o BDI da minha empresa?",
    "bdi impostos lucro percentual taxa",
    "Sim. Na área BDI da licitação você configura as parcelas. Na demonstração você pode experimentar o efeito da taxa final.",
  ],
  [
    "Como confiro os serviços de maior impacto?",
    "abc curva custo peso classificacao",
    "Abra a análise da licitação para conferir a curva ABC. Na demonstração, a etapa Curva ABC ordena os três serviços por valor.",
  ],
  [
    "Como gero a proposta em PDF?",
    "imprimir exportar pdf relatorio proposta",
    "Em Gerar proposta, use a janela de impressão do navegador e escolha salvar como PDF.",
  ],
  [
    "Quanto custa e o que está incluído?",
    "preco valor mensal anual custa pagar pagamento plano assinatura",
    "O plano individual proposto custa R$ 39,90 por mês ou R$ 399 por ano e inclui os recursos de orçamento listados em Preço. A seção informa quando a contratação está disponível.",
  ],
  [
    "Como acesso a conta ou recupero a senha?",
    "entrar email senha login acesso recuperar conta",
    "Na tela Entrar, use seu e-mail e senha. Em Esqueci minha senha, solicite o link e confira também a pasta de spam.",
  ],
];
function normalize(text) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
function help() {
  const words = normalize(byId("question").value)
    .split(/\W+/)
    .filter(
      (w) =>
        w.length > 2 &&
        ![
          "como",
          "uma",
          "posso",
          "para",
          "meu",
          "minha",
          "que",
          "com",
          "dos",
          "tem",
          "qual",
        ].includes(w),
    );
  const ranked = topics
    .map(([q, keywords, a]) => ({
      q,
      a,
      score: words.filter((w) => normalize(q + " " + keywords).includes(w))
        .length,
    }))
    .filter((item) => !words.length || item.score)
    .sort((a, b) => b.score - a.score);
  byId("answers").replaceChildren(
    ...ranked.map(({ q, a }, i) => {
      const details = document.createElement("details"),
        title = document.createElement("summary"),
        body = document.createElement("p");
      title.textContent = q;
      body.textContent = a;
      details.append(title, body);
      details.open = words.length > 0 && i === 0;
      return details;
    }),
  );
  if (!ranked.length)
    byId("answers").textContent =
      "Ainda não temos uma resposta para essa pergunta. Consulte os tópicos de importação, BDI, proposta, preços ou acesso.";
}
byId("question").oninput = help;
help();
async function checkoutAvailable() {
  try {
    const response = await fetch("/api/assinatura", { cache: "no-store" });
    if (!response.ok || !(await response.json()).available) return;
    byId("purchase").hidden = false;
    byId("checkout-status").textContent = "";
  } catch {
    /* A demonstração permanece disponível offline. */
  }
}
byId("checkout").onsubmit = async (event) => {
  event.preventDefault();
  if (byId("purchase").hidden) return;
  const button = byId("purchase").querySelector("button");
  button.disabled = true;
  try {
    const email = byId("email").value.trim().toLowerCase();
    const cycle = new FormData(event.target).get("cycle");
    let order = JSON.parse(
      sessionStorage.getItem("orcasan.checkout") || "null",
    );
    if (!order || order.email !== email || order.cycle !== cycle) {
      order = { email, cycle, order: crypto.randomUUID() };
      sessionStorage.setItem("orcasan.checkout", JSON.stringify(order));
    }
    const response = await fetch("/api/assinatura", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(order),
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    location.assign(data.url);
  } catch {
    byId("checkout-status").textContent =
      "Não foi possível abrir o pagamento. Tente novamente.";
  } finally {
    button.disabled = false;
  }
};
if (new URLSearchParams(location.search).has("retorno")) {
  byId("checkout-status").textContent =
    "A confirmação é enviada após a aprovação do pagamento. Confira sua caixa de entrada e spam. Se já tem uma conta, use Entrar.";
  byId("plano").scrollIntoView();
} else checkoutAvailable();
window.orcasanTrack?.("demo");
