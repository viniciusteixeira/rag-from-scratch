const { test } = require("node:test");
const assert = require("node:assert/strict");

const { formatSseEvent, parseSseBuffer } = require("../17-streaming/sse");

test("formatSseEvent produces a parseable event block", () => {
  const bloco = formatSseEvent("token", { text: "Olá\nmundo" });

  assert.equal(bloco, 'event: token\ndata: {"text":"Olá\\nmundo"}\n\n');

  const { events, rest } = parseSseBuffer(bloco);
  assert.deepEqual(events, [{ event: "token", data: { text: "Olá\nmundo" } }]);
  assert.equal(rest, "");
});

test("parseSseBuffer returns complete events and keeps the incomplete tail", () => {
  const buffer =
    formatSseEvent("meta", { sessionId: "s1" }) +
    formatSseEvent("token", { text: "a" }) +
    'event: token\ndata: {"text":"pa';

  const { events, rest } = parseSseBuffer(buffer);

  assert.deepEqual(events.map(e => e.event), ["meta", "token"]);
  assert.equal(rest, 'event: token\ndata: {"text":"pa');
});

test("parseSseBuffer handles an event split across chunks", () => {
  const completo = formatSseEvent("done", { ok: true });
  const metade = completo.slice(0, 10);

  const primeira = parseSseBuffer(metade);
  assert.deepEqual(primeira.events, []);

  const segunda = parseSseBuffer(primeira.rest + completo.slice(10));
  assert.deepEqual(segunda.events, [{ event: "done", data: { ok: true } }]);
});
