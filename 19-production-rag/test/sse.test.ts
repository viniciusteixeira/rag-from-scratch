import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSseEvent, parseSseBuffer } from "../src/sse";

test("formatSseEvent produces a parseable event block", () => {
  const block = formatSseEvent("token", { text: "Olá" });

  assert.equal(block, 'event: token\ndata: {"text":"Olá"}\n\n');
});

test("parseSseBuffer returns complete events and keeps the incomplete tail", () => {
  const buffer =
    formatSseEvent("token", { text: "a" }) +
    formatSseEvent("token", { text: "b" }) +
    'event: token\ndata: {"text":"pa';

  const { events, rest } = parseSseBuffer(buffer);

  assert.deepEqual(events, [
    { event: "token", data: { text: "a" } },
    { event: "token", data: { text: "b" } }
  ]);
  assert.equal(rest, 'event: token\ndata: {"text":"pa');
});

test("parseSseBuffer handles an event split across chunks", () => {
  const full = formatSseEvent("done", { answer: "fim" });
  const first = parseSseBuffer(full.slice(0, 10));
  assert.deepEqual(first.events, []);

  const second = parseSseBuffer(first.rest + full.slice(10));
  assert.deepEqual(second.events, [{ event: "done", data: { answer: "fim" } }]);
});
