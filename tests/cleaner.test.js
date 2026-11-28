const { test } = require("node:test");
const assert = require("node:assert/strict");

const { limparTexto, limparPaginas, hashConteudo } = require("../15-ingestion-pipeline/cleaner");

test("limparTexto joins words hyphenated across line breaks", () => {
  assert.equal(limparTexto("regula-\nmentação"), "regulamentação");
});

test("limparTexto removes control characters and collapses whitespace", () => {
  const sujo = "linha\u0007 um   com\t\tespaços\r\n\r\n\r\n\r\nfim";
  assert.equal(limparTexto(sujo), "linha um com espaços\n\nfim");
});

test("limparTexto returns an empty string for invalid input", () => {
  assert.equal(limparTexto(null), "");
  assert.equal(limparTexto(42), "");
});

test("limparPaginas drops empty pages and keeps page numbers", () => {
  const paginas = limparPaginas([
    { pagina: 1, texto: "  Texto  " },
    { pagina: 2, texto: "   " }
  ]);

  assert.deepEqual(paginas, [{ pagina: 1, texto: "Texto" }]);
});

test("hashConteudo is stable and changes with content", () => {
  assert.equal(hashConteudo("abc"), hashConteudo("abc"));
  assert.notEqual(hashConteudo("abc"), hashConteudo("abd"));
  assert.match(hashConteudo("abc"), /^[a-f0-9]{64}$/);
});
