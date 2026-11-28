import { test } from "node:test";
import assert from "node:assert/strict";
import { chatRequestSchema, searchRequestSchema } from "../src/schemas";

test("chat request accepts a valid session and trims the question", () => {
  const result = chatRequestSchema(100).safeParse({ sessionId: "abc_123-X", question: "  Olá?  " });

  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.question, "Olá?");
});

test("chat request rejects unsafe session ids", () => {
  for (const sessionId of ["", "com espaço", "../etc", "a".repeat(65)]) {
    const result = chatRequestSchema(100).safeParse({ sessionId, question: "oi" });
    assert.equal(result.success, false, `should reject sessionId=${JSON.stringify(sessionId)}`);
  }
});

test("chat request rejects empty and oversized questions", () => {
  assert.equal(chatRequestSchema(10).safeParse({ sessionId: "s", question: "   " }).success, false);
  assert.equal(chatRequestSchema(10).safeParse({ sessionId: "s", question: "x".repeat(11) }).success, false);
});

test("search request defaults the limit to 5 and caps it at 20", () => {
  const defaults = searchRequestSchema(100).safeParse({ query: "cashback" });
  assert.equal(defaults.success && defaults.data.limit, 5);

  assert.equal(searchRequestSchema(100).safeParse({ query: "x", limit: 21 }).success, false);
});
