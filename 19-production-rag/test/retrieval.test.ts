import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLexicalQuery, reciprocalRankFusion } from "../src/retrieval";
import type { SearchResult } from "../src/retrieval";

const doc = (id: number, score = 0): SearchResult => ({
  id,
  documento: `doc-${id}.pdf`,
  pagina: null,
  texto: `texto ${id}`,
  score
});

test("reciprocalRankFusion rewards documents that appear in several rankings", () => {
  const vector = [doc(1), doc(2), doc(3)];
  const lexical = [doc(3), doc(1)];

  const fused = reciprocalRankFusion([vector, lexical]);

  // doc 1: 1/61 + 1/62; doc 3: 1/63 + 1/61; doc 2 appears only once.
  assert.deepEqual(fused.map(d => d.id), [1, 3, 2]);
});

test("reciprocalRankFusion keeps one entry per document", () => {
  const fused = reciprocalRankFusion([[doc(1), doc(2)], [doc(2), doc(1)]]);
  assert.equal(fused.length, 2);
});

test("buildLexicalQuery joins distinct words with OR and drops single letters", () => {
  assert.equal(buildLexicalQuery("Quero recuperar a conta"), "quero OR recuperar OR conta");
  assert.equal(buildLexicalQuery("a o e"), "a o e");
});
