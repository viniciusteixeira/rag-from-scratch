const { test } = require("node:test");
const assert = require("node:assert/strict");

const { ConversationMemory } = require("../16-conversational-rag/memory");
const { contextualizeQuestion } = require("../16-conversational-rag/contextualize");

test("memory keeps only the last N turns per session", () => {
  const memory = new ConversationMemory({ maxTurns: 2 });

  for (let i = 1; i <= 4; i++) {
    memory.appendTurn("s1", `pergunta ${i}`, `resposta ${i}`);
  }

  const history = memory.getHistory("s1");
  assert.equal(history.length, 4);
  assert.equal(history[0].content, "pergunta 3");
  assert.equal(history[3].content, "resposta 4");
});

test("sessions are isolated from each other", () => {
  const memory = new ConversationMemory();
  memory.appendTurn("a", "oi", "olá");

  assert.deepEqual(memory.getHistory("b"), []);
  assert.equal(memory.getHistory("a").length, 2);
});

test("memory evicts the least recently used session", () => {
  const memory = new ConversationMemory({ maxSessions: 2 });

  memory.append("a", "user", "1");
  memory.append("b", "user", "2");
  // Touching "a" makes "b" the least recently used.
  memory.append("a", "assistant", "3");
  memory.append("c", "user", "4");

  assert.equal(memory.getHistory("b").length, 0);
  assert.equal(memory.getHistory("a").length, 2);
  assert.equal(memory.getHistory("c").length, 1);
});

test("getHistory returns copies that callers cannot use to mutate memory", () => {
  const memory = new ConversationMemory();
  memory.append("s", "user", "original");

  const history = memory.getHistory("s");
  history[0].content = "alterado";

  assert.equal(memory.getHistory("s")[0].content, "original");
});

test("clear removes a session", () => {
  const memory = new ConversationMemory();
  memory.appendTurn("s", "q", "a");
  memory.clear("s");
  assert.deepEqual(memory.getHistory("s"), []);
});

test("contextualizeQuestion skips the LLM when there is no history", async () => {
  const pergunta = "Quais regras existem para saques?";
  const resultado = await contextualizeQuestion(pergunta, []);
  assert.equal(resultado, pergunta);
});
