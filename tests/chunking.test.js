const { test } = require("node:test");
const assert = require("node:assert/strict");

const { dividirEmChunks } = require("../10-pdf-chunking/chunking");

test("dividirEmChunks splits text with overlap", () => {
  const chunks = dividirEmChunks("abcdefghij", 4, 1);

  assert.deepEqual(
    chunks.map(c => c.texto),
    ["abcd", "defg", "ghij"]
  );
  assert.deepEqual(
    chunks.map(c => [c.inicio, c.fim]),
    [[0, 4], [3, 7], [6, 10]]
  );
});

test("dividirEmChunks returns an empty list for blank text", () => {
  assert.deepEqual(dividirEmChunks("   \n  "), []);
  assert.deepEqual(dividirEmChunks(""), []);
});

test("dividirEmChunks rejects invalid size and overlap", () => {
  assert.throws(() => dividirEmChunks("texto", 0, 0), /tamanho/);
  assert.throws(() => dividirEmChunks("texto", 10, 10), /Overlap/);
  assert.throws(() => dividirEmChunks("texto", 10, -1), /Overlap/);
});
