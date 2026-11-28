const { test } = require("node:test");
const assert = require("node:assert/strict");

const { calcularRRF } = require("../07-hybrid-search/buscar");
const { combinarRRF } = require("../14-pgvector/buscar");

test("calcularRRF gives higher scores to documents ranked in several lists", () => {
  const scores = calcularRRF([
    [{ id: 1 }, { id: 2 }],
    [{ id: 2 }, { id: 3 }]
  ]);

  // id 2 appears at rank 2 and rank 1; ids 1 and 3 appear once each, at rank 1 and rank 2.
  assert.ok(scores.get(2) > scores.get(1));
  assert.ok(scores.get(2) > scores.get(3));
  assert.equal(scores.get(1), 1 / 61);
  assert.equal(scores.get(3), 1 / 62);
});

test("combinarRRF keeps one entry per document, sorted by fused score", () => {
  const combinado = combinarRRF([
    [{ id: 1, texto: "a" }, { id: 2, texto: "b" }],
    [{ id: 2, texto: "b" }, { id: 3, texto: "c" }]
  ]);

  assert.deepEqual(combinado.map(d => d.id), [2, 1, 3]);
  assert.equal(new Set(combinado.map(d => d.id)).size, combinado.length);
  assert.equal(combinado[0].score, 1 / 62 + 1 / 61);
});

test("combinarRRF respects a custom k", () => {
  const combinado = combinarRRF([[{ id: 1 }]], 10);
  assert.equal(combinado[0].score, 1 / 11);
});
