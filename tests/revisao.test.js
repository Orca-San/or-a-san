const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const engine = vm.createContext({});
vm.runInContext(
  fs.readFileSync(require.resolve("../revisao.js"), "utf8"),
  engine,
);
test("conferência mantém códigos com zeros, identifica duplicidade, falta e divergência", () => {
  const ref = {
    rows: [
      { code: "01", unit: "m³", quantity: 4, unitPrice: 1 },
      { code: "02", unit: "m", quantity: 2, unitPrice: null },
    ],
  };
  const offers = [
    { code: "01", unit: "m3", quantity: 5, unitPrice: 0 },
    { code: "1", unit: "m", unitPrice: 5 },
    { code: "1", unit: "m", unitPrice: 3 },
  ];
  const rows = engine.reconcileBudget(ref, offers);
  assert.equal(rows.length, 4);
  assert.deepEqual(
    [...rows[0].issues],
    ["Sem preço ofertado", "Quantidade divergente"],
  );
  assert.ok(rows[1].issues.includes("Ausente da proposta"));
  assert.ok(rows[2].issues.includes("Código duplicado"));
});
test("acervo conta cada registro uma vez, só aceita unidade compatível e mantém saldo não negativo", () => {
  const req = { quantity: 120, unit: "m", certificates: ["a", "a", "b"] },
    docs = [
      { id: "a", unit: "M", quantity: 75 },
      { id: "b", unit: "m²", quantity: 90 },
    ];
  assert.equal(engine.qualificationBalance(req, docs).remaining, 45);
  req.quantity = 60;
  assert.equal(engine.qualificationBalance(req, docs).remaining, 0);
});
