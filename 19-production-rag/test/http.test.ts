import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";

import { createRequestHandler } from "../src/app";
import { ConversationalRag } from "../src/rag";
import { SessionMemory } from "../src/memory";
import { createLogger } from "../src/logger";
import { parseSseBuffer } from "../src/sse";
import type { LlmClient } from "../src/llm";
import type { SearchResult } from "../src/retrieval";

// Fake LLM: streams two fragments and records the prompts it received.
const prompts: string[] = [];
const fakeLlm: LlmClient = {
  name: "fake:test",
  async *stream(prompt) {
    prompts.push(prompt);
    yield "Olá";
    yield " mundo";
  }
};

const fakeResults: SearchResult[] = [
  { id: 1, documento: "politica.pdf", pagina: 2, texto: "Saques em até 24 horas.", score: 0.9 }
];

const fakePool = {
  query: async () => ({ rows: [{ "?column?": 1 }] })
};

const memory = new SessionMemory({ maxTurns: 6, maxSessions: 100 });
const rag = new ConversationalRag({
  llm: fakeLlm,
  retriever: async () => fakeResults,
  memory,
  topK: 3,
  logger: createLogger("error")
});

const limits = { MAX_BODY_BYTES: 2048, MAX_QUERY_LENGTH: 200, REQUEST_TIMEOUT_MS: 5000 };

describe("HTTP API", () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    server = http.createServer(
      createRequestHandler({
        limits,
        logger: createLogger("error"),
        pool: fakePool as never,
        llm: fakeLlm,
        rag,
        retriever: async () => fakeResults
      })
    );
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  test("GET /health reports ok when the database answers", async () => {
    const response = await fetch(`${baseUrl}/health`);
    const body = (await response.json()) as { status: string; checks: { database: string } };

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.checks.database, "ok");
  });

  test("POST /v1/chat/stream sends meta, token and done events", async () => {
    const response = await fetch(`${baseUrl}/v1/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "stream-1", question: "Quanto tempo leva o saque?" })
    });

    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);

    const { events } = parseSseBuffer(await response.text());
    const names = events.map(e => e.event);

    assert.deepEqual(names, ["meta", "token", "token", "done"]);
    assert.deepEqual(events.at(-1)?.data, {
      answer: "Olá mundo",
      sources: [
        { ref: 1, id: 1, documento: "politica.pdf", pagina: 2, score: 0.9, texto: "Saques em até 24 horas." }
      ]
    });
  });

  test("the streamed turn is stored in memory and used for the next question", async () => {
    await fetch(`${baseUrl}/v1/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "memory-1", question: "Quanto tempo leva o saque?" })
    }).then(r => r.text());

    const before = prompts.length;
    await fetch(`${baseUrl}/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "memory-1", question: "E o depósito?" })
    });

    // The second turn has history, so the LLM is called once to rewrite the question and once to answer.
    assert.equal(prompts.length - before, 2);
    assert.match(prompts[prompts.length - 1], /Quanto tempo leva o saque\?/);
  });

  test("POST /v1/chat returns JSON with the standalone question and sources", async () => {
    const response = await fetch(`${baseUrl}/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "json-1", question: "Qual o depósito mínimo?" })
    });
    const body = (await response.json()) as { answer: string; standaloneQuestion: string; sources: unknown[] };

    assert.equal(response.status, 200);
    assert.equal(body.answer, "Olá mundo");
    assert.equal(body.standaloneQuestion, "Qual o depósito mínimo?");
    assert.equal(body.sources.length, 1);
  });

  test("invalid bodies get a 400 with a validation message", async () => {
    const response = await fetch(`${baseUrl}/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "../hack", question: "oi" })
    });
    const body = (await response.json()) as { error: { code: string; message: string } };

    assert.equal(response.status, 400);
    assert.equal(body.error.code, "bad_request");
    assert.match(body.error.message, /sessionId/);
  });

  test("malformed JSON gets a 400", async () => {
    const response = await fetch(`${baseUrl}/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json"
    });

    assert.equal(response.status, 400);
    assert.equal(((await response.json()) as { error: { code: string } }).error.code, "invalid_json");
  });

  test("bodies over MAX_BODY_BYTES get a 413", async () => {
    const response = await fetch(`${baseUrl}/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "big", question: "x".repeat(5000) })
    });

    assert.equal(response.status, 413);
  });

  test("unknown routes get a 404", async () => {
    const response = await fetch(`${baseUrl}/nope`);
    assert.equal(response.status, 404);
  });

  test("responses echo a safe X-Request-Id and generate one otherwise", async () => {
    const withId = await fetch(`${baseUrl}/health`, { headers: { "X-Request-Id": "req-123" } });
    assert.equal(withId.headers.get("x-request-id"), "req-123");

    const generated = await fetch(`${baseUrl}/health`, { headers: { "X-Request-Id": "bad id with spaces" } });
    assert.notEqual(generated.headers.get("x-request-id"), "bad id with spaces");
  });
});
