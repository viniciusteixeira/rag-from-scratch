import { test } from "node:test";
import assert from "node:assert/strict";
import { SessionMemory } from "../src/memory";

test("keeps only the last N turns per session", () => {
  const memory = new SessionMemory({ maxTurns: 2, maxSessions: 10 });

  memory.appendTurn("s1", "q1", "a1");
  memory.appendTurn("s1", "q2", "a2");
  memory.appendTurn("s1", "q3", "a3");

  const history = memory.getHistory("s1");
  assert.equal(history.length, 4);
  assert.deepEqual(history.map(m => m.content), ["q2", "a2", "q3", "a3"]);
});

test("sessions are isolated from each other", () => {
  const memory = new SessionMemory({ maxTurns: 5, maxSessions: 10 });

  memory.appendTurn("alice", "qa", "aa");
  memory.appendTurn("bob", "qb", "ab");

  assert.deepEqual(memory.getHistory("alice").map(m => m.content), ["qa", "aa"]);
  assert.deepEqual(memory.getHistory("bob").map(m => m.content), ["qb", "ab"]);
});

test("evicts the least recently used session when the limit is reached", () => {
  const memory = new SessionMemory({ maxTurns: 5, maxSessions: 2 });

  memory.appendTurn("a", "q", "r");
  memory.appendTurn("b", "q", "r");
  memory.appendTurn("a", "q2", "r2"); // "a" becomes the most recent
  memory.appendTurn("c", "q", "r"); // evicts "b"

  assert.equal(memory.size, 2);
  assert.deepEqual(memory.getHistory("b"), []);
  assert.equal(memory.getHistory("a").length, 4);
});

test("getHistory returns copies, so callers cannot mutate memory", () => {
  const memory = new SessionMemory({ maxTurns: 5, maxSessions: 10 });
  memory.appendTurn("s", "q", "r");

  memory.getHistory("s")[0].content = "tampered";

  assert.equal(memory.getHistory("s")[0].content, "q");
});
