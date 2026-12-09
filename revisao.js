// Shared by the proposal review screens, import and print paths.
function emptyReview(input = {}) {
  const source = input || {};
  return {
    stamp: source.stamp || "",
    reference: source.reference || null,
    requirements: Array.isArray(source.requirements) ? source.requirements : [],
    versions: Array.isArray(source.versions) ? source.versions : [],
  };
}
function reviewKey(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR");
}
function reconcileBudget(reference, items) {
  const groups = new Map();
  function collect(rows, side) {
    for (const row of rows) {
      const key = reviewKey(row.code);
      // An unidentified row cannot match a row on the other side.
      const id = key || Symbol();
      if (!groups.has(id)) groups.set(id, { refs: [], offers: [] });
      groups.get(id)[side].push(row);
    }
  }
  collect(reference?.rows || [], "refs");
  collect(items, "offers");
  const result = [];
  for (const { refs, offers } of groups.values()) {
    for (let i = 0; i < Math.max(refs.length, offers.length); i++) {
      const ref = refs[i],
        offer = offers[i],
        issues = [];
      if (!reviewKey(ref?.code ?? offer?.code)) issues.push("Sem código");
      if (refs.length > 1 || offers.length > 1) issues.push("Código duplicado");
      if (!offer && ref) issues.push("Ausente da proposta");
      if (reference && !ref && offer) issues.push("Fora do edital");
      if (offer && !(offer.unitPrice > 0)) issues.push("Sem preço ofertado");
      if (ref && !(ref.unitPrice > 0)) issues.push("Sem preço de referência");
      if (ref && ref.quantity == null)
        issues.push("Sem quantidade de referência");
      if (ref && !ref.unit) issues.push("Sem unidade de referência");
      if (ref && offer && refs.length === 1 && offers.length === 1) {
        if (ref.unit && reviewKey(ref.unit) !== reviewKey(offer.unit))
          issues.push("Unidade divergente");
        if (
          ref.quantity != null &&
          Math.abs(ref.quantity - offer.quantity) > 0.000001
        )
          issues.push("Quantidade divergente");
      }
      result.push({ ref, offer, issues });
    }
  }
  return result;
}
function qualificationBalance(requirement, evidence) {
  const ids = new Set(requirement.certificates || []);
  const unit = reviewKey(requirement.unit);
  const matched = evidence.filter(
    (row) => ids.has(row.id) && reviewKey(row.unit) === unit,
  );
  const proven = matched.reduce((sum, row) => sum + Number(row.quantity), 0);
  return {
    matched,
    proven,
    remaining: Math.max(0, requirement.quantity - proven),
  };
}
function sourceFields(value = {}) {
  return {
    kind: value?.kind || "",
    source: value?.source || "",
    month: value?.month || "",
    dn: value?.dn || "",
    depth: value?.depth || "",
  };
}
function touchReview() {
  getActiveBudget().review.stamp = createId();
  saveState();
  renderReview();
}
function reviewRows(headers, rows) {
  if (!rows.length) return "";
  return (
    '<div class="review-scroll"><table><thead><tr>' +
    headers.map((h) => '<th scope="col">' + escapeHtml(h) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (cells) =>
          "<tr>" + cells.map((v) => "<td>" + v + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function qty(value) {
  return value == null
    ? "—"
    : Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 6 });
}
function reviewText(id, text) {
  document.getElementById(id).textContent = text;
}
let reviewPage = 0;
let reviewBudgetId = "";
function renderReview() {
  const budget = getActiveBudget();
  budget.review ||= emptyReview();
  if (document.querySelector('[data-page="revisao"]').hidden) return;
  if (reviewBudgetId !== budget.id) {
    reviewBudgetId = budget.id;
    reviewPage = 0;
    document.getElementById("scenario-form").reset();
  }
  const review = budget.review,
    ref = review.reference;
  const reconciled = reconcileBudget(ref, budget.items);
  const count = reconciled.filter((x) => x.issues.length).length;
  reviewText(
    "reference-status",
    ref
      ? ref.name +
          " · " +
          ref.rows.length +
          " linhas · " +
          count +
          " linha(s) com pendência."
      : "Importe a planilha do edital para conferir a proposta.",
  );
  const field = document.getElementById("scenario-discount");
  const discount =
    field.value !== "" && field.validity.valid ? field.valueAsNumber : null;
  const finalFactor =
    discount == null
      ? null
      : (1 + getBdiPercent(budget) / 100) * (1 - discount / 100);
  const basis = ref?.withBdi ? "com BDI" : "sem BDI";
  const factor = ref?.withBdi ? 1 + getBdiPercent(budget) / 100 : 1;
  const shown = document.getElementById("review-only-issues").checked
    ? reconciled.filter((x) => x.issues.length)
    : reconciled;
  const pages = Math.max(1, Math.ceil(shown.length / 100));
  reviewPage = Math.min(reviewPage, pages - 1);
  document.getElementById("review-pages").hidden = pages === 1;
  document.getElementById("review-prev").disabled = reviewPage === 0;
  document.getElementById("review-next").disabled = reviewPage === pages - 1;
  reviewText("review-page-number", reviewPage + 1 + " de " + pages);
  document.getElementById("reference-rows").innerHTML = reviewRows(
    [
      "Código",
      "Serviço edital / proposta",
      "Un. edital / proposta",
      "Qtd. edital / proposta",
      "Ref. " + basis,
      "Oferta " + basis + " antes do desconto",
      "Oferta final c/ BDI e desconto",
      "Conferência",
    ],
    shown
      .slice(reviewPage * 100, (reviewPage + 1) * 100)
      .map(({ ref: r, offer: o, issues }) => [
        escapeHtml(r?.code || o?.code || "—"),
        escapeHtml(r?.description || "—") +
          "<br>" +
          escapeHtml(o?.description || "—"),
        escapeHtml(r?.unit || "—") + " / " + escapeHtml(o?.unit || "—"),
        qty(r?.quantity) + " / " + qty(o?.quantity),
        r?.unitPrice == null ? "—" : toCurrency(r.unitPrice),
        o ? toCurrency(o.unitPrice * factor) : "—",
        o && finalFactor != null ? toCurrency(o.unitPrice * finalFactor) : "—",
        escapeHtml(issues.join(" · ") || "Conferido"),
      ]),
  );
  document.getElementById("qualification-rows").innerHTML = reviewRows(
    [
      "Exigência",
      "Página / item",
      "Exigido",
      "Atestados vinculados",
      "Comprovado",
      "Saldo a comprovar",
      "",
    ],
    review.requirements.map((req) => {
      const result = qualificationBalance(req, state.evidence);
      return [
        escapeHtml(req.name),
        escapeHtml(req.page),
        qty(req.quantity) + " " + escapeHtml(req.unit),
        result.matched
          .map((c) => escapeHtml(c.document) + " · " + escapeHtml(c.service))
          .join("<br>") || "—",
        qty(result.proven) + " " + escapeHtml(req.unit),
        qty(result.remaining) + " " + escapeHtml(req.unit),
        '<button type="button" class="ghost-button compact" data-edit-requirement="' +
          escapeHtml(req.id) +
          '">Editar vínculos</button>',
      ];
    }),
  );
  document.getElementById("evidence-rows").innerHTML = reviewRows(
    ["Atestado / CAT", "Serviço comprovado", "Quantidade"],
    state.evidence.map((e) => [
      escapeHtml(e.document),
      escapeHtml(e.service),
      qty(e.quantity) + " " + escapeHtml(e.unit),
    ]),
  );
  renderScenario();
  document.getElementById("version-rows").innerHTML = reviewRows(
    [
      "Versão enviada",
      "Registrada em",
      "BDI",
      "Desconto",
      "Valor ofertado",
      "",
    ],
    review.versions
      .slice()
      .reverse()
      .map((v) => [
        escapeHtml(v.name),
        escapeHtml(new Date(v.date).toLocaleString("pt-BR")),
        toPercent(getBdiPercent(v.budget)),
        toPercent(v.discount),
        toCurrency(calculateBudget(v.budget, v.discount).totalWithBdi),
        '<button class="ghost-button compact" data-open-version="' +
          escapeHtml(v.id) +
          '">Abrir versão</button>',
      ]),
  );
}
function renderScenario() {
  const field = document.getElementById("scenario-discount"),
    budget = getActiveBudget();
  const valid = field.value !== "" && field.validity.valid;
  document.getElementById("archive-version").disabled =
    !valid || !budget.items.length;
  const discounts = [0, 3, 5, 8];
  if (valid && !discounts.includes(field.valueAsNumber))
    discounts.push(field.valueAsNumber);
  const full = calculateBudget(budget);
  document.getElementById("scenario-rows").innerHTML = reviewRows(
    [
      "Desconto",
      "Preço ofertado",
      "Redução em reais",
      "Oferta menos custo direto",
    ],
    discounts.map((d) => {
      const offered = full.totalWithBdi * (1 - d / 100);
      return [
        toPercent(d),
        toCurrency(offered),
        toCurrency(full.totalWithBdi - offered),
        toCurrency(offered - full.totalBase),
      ];
    }),
  );
}
function proposalWarnings(budget) {
  const reference = budget.review?.reference;
  const rows = reconcileBudget(reference, budget.items);
  const totals = new Map();
  rows.forEach((row) =>
    row.issues.forEach((issue) =>
      totals.set(issue, (totals.get(issue) || 0) + 1),
    ),
  );
  const list = [...totals].map(([label, n]) => label + " (" + n + ")");
  if (!reference) list.unshift("Planilha do edital ainda não importada");
  if (!budget.items.length) list.unshift("Proposta sem itens");
  return list;
}
function acceptProposalWarnings(budget) {
  const warnings = proposalWarnings(budget);
  return (
    !warnings.length ||
    window.confirm(
      "Pendências na conferência:\n" +
        warnings.join("\n") +
        "\n\nDeseja continuar mesmo assim?",
    )
  );
}
function renderCertificateOptions(selected = []) {
  const unit = reviewKey(document.getElementById("req-unit").value);
  const box = document.getElementById("certificate-options");
  box.replaceChildren();
  const options = state.evidence.filter(
    (e) => unit && reviewKey(e.unit) === unit,
  );
  if (!options.length)
    box.textContent =
      "Cadastre um atestado com a mesma unidade para vinculá-lo.";
  for (const e of options) {
    const label = document.createElement("label"),
      input = document.createElement("input");
    input.type = "checkbox";
    input.value = e.id;
    input.checked = selected.includes(e.id);
    label.append(
      input,
      document.createTextNode(
        e.document + " · " + e.service + " · " + qty(e.quantity) + " " + e.unit,
      ),
    );
    box.append(label);
  }
}
function editRequirement(id = "") {
  const req = getActiveBudget().review.requirements.find((x) => x.id === id);
  const form = document.getElementById("requirement-form");
  form.reset();
  form.dataset.id = req?.id || "";
  for (const key of ["name", "page", "quantity", "unit"])
    form.elements[key].value = req?.[key] ?? "";
  renderCertificateOptions(req?.certificates || []);
  document.getElementById("requirement-dialog").showModal();
}
function submitRequirement(event) {
  event.preventDefault();
  const form = event.currentTarget,
    fields = new FormData(form);
  const req = {
    id: form.dataset.id || createId(),
    name: fields.get("name").trim(),
    page: fields.get("page").trim(),
    quantity: Number(fields.get("quantity")),
    unit: fields.get("unit").trim(),
    certificates: [
      ...form.querySelectorAll("input[type=checkbox]:checked"),
    ].map((el) => el.value),
  };
  if (!req.name || !req.page || !req.unit || !(req.quantity > 0))
    return showToast(
      "Informe a exigência, a página, a unidade e a quantidade.",
    );
  const reqs = getActiveBudget().review.requirements,
    index = reqs.findIndex((x) => x.id === req.id);
  if (index >= 0) reqs[index] = req;
  else reqs.push(req);
  document.getElementById("requirement-dialog").close();
  touchReview();
}
function addEvidence(event) {
  event.preventDefault();
  const form = event.currentTarget,
    data = new FormData(form);
  const entry = {
    id: createId(),
    document: data.get("document").trim(),
    service: data.get("service").trim(),
    unit: data.get("unit").trim(),
    quantity: Number(data.get("quantity")),
  };
  if (!entry.document || !entry.service || !entry.unit || !(entry.quantity > 0))
    return showToast("Informe os dados do atestado.");
  if (
    state.evidence.some((e) =>
      ["document", "service", "unit"].every(
        (k) => reviewKey(e[k]) === reviewKey(entry[k]),
      ),
    )
  )
    return showToast(
      "Este serviço já está cadastrado para o mesmo atestado e unidade.",
    );
  state.evidence.push(entry);
  form.reset();
  saveState();
  renderReview();
}
function storeReference() {
  const cols = selectedBudgetImportColumns();
  if (
    cols.code === undefined ||
    cols.unit === undefined ||
    cols.quantity === undefined
  ) {
    setImportMessage(
      "Mapeie item/código, descrição, unidade e quantidade para conferir o edital.",
    );
    return;
  }
  const rows = pendingBudgetImportRows
    .slice(1)
    .filter((row) => importValue(row, cols.description))
    .map((row) => {
      const number = (key) => {
        const value = importValue(row, cols[key]);
        return /\d/.test(value) ? parseNumber(value) : null;
      };
      return {
        code: importValue(row, cols.code),
        description: importValue(row, cols.description),
        unit: importValue(row, cols.unit),
        quantity: number("quantity"),
        unitPrice: number("unitPrice"),
      };
    });
  const review = getActiveBudget().review;
  if (
    review.reference &&
    !window.confirm("Substituir a planilha de referência desta licitação?")
  )
    return;
  review.reference = {
    name:
      budgetImportFileName.textContent +
      (currentWorkbook
        ? " · " + sheetSelect.selectedOptions[0].textContent
        : ""),
    withBdi: document.getElementById("reference-basis").value === "with",
    rows,
  };
  if (
    !activeItems().length &&
    document.getElementById("start-reference").checked
  ) {
    for (const row of rows)
      activeItems().push(
        normalizeItem(
          { ...row, id: createId(), unitPrice: 0 },
          activeItems().length,
        ),
      );
  }
  closeBudgetImportModal();
  touchReview();
  render();
  showPage("#revisao");
  showToast("Referência do edital salva.");
}
function archiveProposal(event) {
  event.preventDefault();
  const budget = getActiveBudget(),
    form = event.currentTarget,
    name = form.elements.versionName.value.trim();
  if (!name || !budget.items.length || !acceptProposalWarnings(budget)) return;
  const version = {
    id: createId(),
    name,
    date: new Date().toISOString(),
    discount: form.elements.discount.valueAsNumber,
    budget: clone({ bid: budget.bid, bdi: budget.bdi, items: budget.items }),
    reference: clone(budget.review.reference),
    qualifications: budget.review.requirements.map((r) => ({
      ...clone(r),
      evidence: clone(qualificationBalance(r, state.evidence).matched),
    })),
  };
  budget.review.versions.push(version);
  try {
    touchReview();
  } catch (error) {
    getActiveBudget().review.versions =
      getActiveBudget().review.versions.filter((v) => v.id !== version.id);
    renderReview();
    showToast("Não foi possível guardar a versão neste dispositivo.");
    return;
  }
  form.elements.versionName.value = "";
  showToast("Versão enviada registrada.");
}
function openVersion(id) {
  const version = getActiveBudget().review.versions.find((v) => v.id === id);
  if (!version) return;
  const dialog = document.getElementById("version-dialog");
  dialog.dataset.id = id;
  reviewText("version-title", version.name);
  document.getElementById("version-content").innerHTML =
    buildProposalDocument(version.budget, version.discount, version.date) +
    reviewRows(
      [
        "Serviço",
        "Composição aplicada",
        "Fonte / competência",
        "Insumos na emissão",
      ],
      version.budget.items
        .filter((i) => i.composition)
        .map((i) => {
          const c = i.composition,
            p = c.provenance || {};
          return [
            escapeHtml(i.description),
            escapeHtml(c.title),
            escapeHtml(
              [p.kind, p.source, p.month].filter(Boolean).join(" · ") ||
                "Não informada",
            ),
            (c.inputs || [])
              .map(
                (x) =>
                  escapeHtml(x.description) +
                  " · " +
                  qty(x.quantity) +
                  " × " +
                  toCurrency(x.unitCost),
              )
              .join("<br>"),
          ];
        }),
    );
  dialog.showModal();
}
function bindReview() {
  document.getElementById("import-reference").onclick = () =>
    openBudgetImportModal("reference");
  document.getElementById("review-only-issues").onchange = () => {
    reviewPage = 0;
    renderReview();
  };
  document.getElementById("review-prev").onclick = () => {
    reviewPage--;
    renderReview();
  };
  document.getElementById("review-next").onclick = () => {
    reviewPage++;
    renderReview();
  };
  document.getElementById("add-requirement").onclick = () => editRequirement();
  document.getElementById("requirement-form").onsubmit = submitRequirement;
  document.getElementById("evidence-form").onsubmit = addEvidence;
  document.getElementById("req-unit").oninput = () =>
    renderCertificateOptions();
  document.getElementById("qualification-rows").onclick = (e) => {
    const b = e.target.closest("[data-edit-requirement]");
    if (b) editRequirement(b.dataset.editRequirement);
  };
  document.getElementById("scenario-discount").oninput = renderReview;
  document.getElementById("scenario-form").onsubmit = archiveProposal;
  document.getElementById("version-rows").onclick = (e) => {
    const b = e.target.closest("[data-open-version]");
    if (b) openVersion(b.dataset.openVersion);
  };
  document
    .querySelectorAll("[data-close-review]")
    .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
  document.getElementById("print-version").onclick = () => {
    const dialog = document.getElementById("version-dialog"),
      v = getActiveBudget().review.versions.find(
        (v) => v.id === dialog.dataset.id,
      );
    if (!v) return;
    dialog.close();
    printProposalHtml(buildProposalDocument(v.budget, v.discount, v.date));
  };
  document.getElementById("library-search").oninput = filterLibrary;
  document.getElementById("create-service").onclick = createServiceTemplate;
  document.getElementById("price-item-form").onsubmit = priceExistingItem;
}
function filterLibrary() {
  const term = reviewKey(document.getElementById("library-search").value);
  for (const card of compositionList.querySelectorAll(
    "[data-composition-id]",
  )) {
    const c = state.compositions.find(
      (c) => c.id === card.dataset.compositionId,
    );
    card.hidden = !reviewKey(
      [c.code, c.title, c.note, ...Object.values(c.provenance || {})].join(" "),
    ).includes(term);
  }
}
function createServiceTemplate() {
  const type = document.getElementById("service-template").selectedIndex;
  const templates = [
    {
      title: "Assentamento de tubulação",
      unit: "m",
      inputs: [
        ["material", "Tubo e conexões", "m"],
        ["labor", "Equipe de assentamento", "h"],
      ],
    },
    {
      title: "Escavação de vala",
      unit: "m³",
      inputs: [
        ["equipment", "Escavadeira", "h"],
        ["labor", "Equipe de apoio", "h"],
      ],
    },
    {
      title: "Recomposição de pavimento",
      unit: "m²",
      inputs: [
        ["material", "Material de recomposição", "t"],
        ["equipment", "Compactador", "h"],
        ["labor", "Equipe de execução", "h"],
      ],
    },
  ];
  const template = templates[type];
  state.compositions.unshift(
    normalizeComposition(
      {
        id: createId(),
        code: "SAN-" + createId().slice(-8),
        title: template.title,
        unit: template.unit,
        provenance: { kind: "Empresa" },
        note: "Preencher coeficientes, preços, fonte e competência.",
        inputs: template.inputs.map(([type, description, unit]) => ({
          id: createId(),
          type,
          description,
          unit,
          quantity: 0,
          unitCost: 0,
        })),
      },
      0,
    ),
  );
  document.getElementById("library-search").value = "";
  saveState();
  renderCompositions();
}
function selectPriceItem(id) {
  const c = state.compositions.find((c) => c.id === id);
  const items = activeItems().filter(
    (i) => reviewKey(i.unit) === reviewKey(c.unit),
  );
  if (!items.length)
    return showToast(
      "A proposta precisa ter um item na unidade " + c.unit + ".",
    );
  const dialog = document.getElementById("price-item-dialog");
  dialog.dataset.id = id;
  document
    .getElementById("price-item-select")
    .replaceChildren(
      ...items.map((i) => new Option(i.code + " · " + i.description, i.id)),
    );
  dialog.showModal();
}
function priceExistingItem(event) {
  event.preventDefault();
  const dialog = document.getElementById("price-item-dialog");
  const c = state.compositions.find((c) => c.id === dialog.dataset.id),
    item = activeItems().find(
      (i) => i.id === document.getElementById("price-item-select").value,
    );
  if (!item || !c || reviewKey(item.unit) !== reviewKey(c.unit)) return;
  item.unitPrice = calculateCompositionCost(c);
  item.composition = clone(c);
  dialog.close();
  saveState();
  render();
  showToast("Item precificado.");
}
