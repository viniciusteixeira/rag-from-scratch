import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config";

const base = { DATABASE_URL: "postgresql://rag:rag@localhost:5432/rag_db" };

test("loadConfig applies defaults when only DATABASE_URL is set", () => {
  const config = loadConfig(base);

  assert.equal(config.PORT, 3000);
  assert.equal(config.LLM_PROVIDER, "ollama");
  assert.equal(config.MAX_HISTORY_TURNS, 6);
  assert.equal(config.RETRIEVAL_TOP_K, 3);
});

test("loadConfig coerces numeric strings from the environment", () => {
  const config = loadConfig({ ...base, PORT: "8080", MAX_HISTORY_TURNS: "2" });

  assert.equal(config.PORT, 8080);
  assert.equal(config.MAX_HISTORY_TURNS, 2);
});

test("loadConfig requires DATABASE_URL", () => {
  assert.throws(() => loadConfig({}), /DATABASE_URL/);
});

test("loadConfig requires an API key when LLM_PROVIDER=anthropic", () => {
  assert.throws(
    () => loadConfig({ ...base, LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "" }),
    /ANTHROPIC_API_KEY/
  );
});

test("loadConfig accepts anthropic when the key is present", () => {
  const config = loadConfig({ ...base, LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "test-key" });
  assert.equal(config.LLM_PROVIDER, "anthropic");
});

test("loadConfig rejects out-of-range values", () => {
  assert.throws(() => loadConfig({ ...base, RETRIEVAL_TOP_K: "0" }), /RETRIEVAL_TOP_K/);
  assert.throws(() => loadConfig({ ...base, LOG_LEVEL: "verbose" }), /LOG_LEVEL/);
});
