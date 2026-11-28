const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  relevanceKey,
  isRelevant,
  precisionAtK,
  recallAtK,
  reciprocalRank,
  mean
} = require("../18-evaluation/metrics");

const relevantes = [
  { source: "politica.pdf", pagina: 1 },
  { source: "politica.pdf", pagina: 2 }
];

const recuperados = [
  { documento: "faq.pdf", pagina: 5 },
  { documento: "politica.pdf", pagina: 1 },
  { documento: "politica.pdf", pagina: 9 },
  { documento: "politica.pdf", pagina: 2 }
];

test("relevanceKey distinguishes pages and corpus items without a page", () => {
  assert.equal(relevanceKey("a.pdf", 3), "a.pdf#3");
  assert.equal(relevanceKey("corpus-base/doc-1"), "corpus-base/doc-1#");
});

test("isRelevant matches on source and page", () => {
  assert.equal(isRelevant({ documento: "politica.pdf", pagina: 2 }, relevantes), true);
  assert.equal(isRelevant({ documento: "politica.pdf", pagina: 9 }, relevantes), false);
});

test("precisionAtK divides by K, not by the number of retrieved items", () => {
  // Top-3 is [faq, politica p1, politica p9]: 1 relevant out of K=3.
  assert.equal(precisionAtK(recuperados, relevantes, 3), 1 / 3);
  // Top-4 has 2 relevant out of K=4.
  assert.equal(precisionAtK(recuperados, relevantes, 4), 2 / 4);
});

test("recallAtK counts distinct relevant items found in the top-K", () => {
  assert.equal(recallAtK(recuperados, relevantes, 2), 1 / 2);
  assert.equal(recallAtK(recuperados, relevantes, 4), 2 / 2);
});

test("recallAtK returns 0 when there are no relevant items", () => {
  assert.equal(recallAtK(recuperados, [], 3), 0);
});

test("reciprocalRank uses the first relevant position", () => {
  assert.equal(reciprocalRank(recuperados, relevantes), 1 / 2);
  assert.equal(reciprocalRank([{ documento: "x.pdf", pagina: 1 }], relevantes), 0);
});

test("mean handles empty lists", () => {
  assert.equal(mean([]), 0);
  assert.equal(mean([1, 2, 3]), 2);
});
