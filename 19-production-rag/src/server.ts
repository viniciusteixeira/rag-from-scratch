import http from "node:http";
import path from "node:path";
import dotenv from "dotenv";

import { loadConfig } from "./config";
import { createLogger } from "./logger";
import { applySchema, createPool } from "./db";
import { createOllamaEmbeddings } from "./embeddings";
import { createAnthropicLlm, createOllamaLlm } from "./llm";
import type { LlmClient } from "./llm";
import { hybridSearch } from "./retrieval";
import type { Retriever } from "./rag";
import { ConversationalRag } from "./rag";
import { SessionMemory } from "./memory";
import { createRequestHandler } from "./app";

// Loads the repository-level .env in development. In Docker, variables come from the environment.
dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

// The schema file is shared with stage 14, so both stages use the same table definitions.
const SCHEMA_PATH = path.resolve(__dirname, "../../14-pgvector/schema.sql");

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL, { service: "production-rag" });

  const pool = createPool(config.DATABASE_URL, config.PG_POOL_MAX);
  pool.on("error", err => logger.error("database pool error", { error: err.message }));

  await applySchema(pool, SCHEMA_PATH);

  const llm: LlmClient =
    config.LLM_PROVIDER === "anthropic"
      ? createAnthropicLlm({
          apiUrl: config.ANTHROPIC_API_URL,
          apiKey: config.ANTHROPIC_API_KEY ?? "",
          model: config.ANTHROPIC_MODEL,
          timeoutMs: config.LLM_TIMEOUT_MS
        })
      : createOllamaLlm({
          baseUrl: config.OLLAMA_BASE_URL,
          model: config.OLLAMA_CHAT_MODEL,
          timeoutMs: config.LLM_TIMEOUT_MS
        });

  const embeddings = createOllamaEmbeddings({
    baseUrl: config.OLLAMA_BASE_URL,
    model: config.OLLAMA_EMBED_MODEL,
    timeoutMs: config.EMBEDDING_TIMEOUT_MS
  });

  const retriever: Retriever = (question, limit, signal) =>
    hybridSearch({ pool, embeddings }, question, limit, signal);

  const memory = new SessionMemory({
    maxTurns: config.MAX_HISTORY_TURNS,
    maxSessions: config.MAX_SESSIONS
  });

  const rag = new ConversationalRag({
    llm,
    retriever,
    memory,
    topK: config.RETRIEVAL_TOP_K,
    logger
  });

  const server = http.createServer(
    createRequestHandler({
      limits: {
        MAX_BODY_BYTES: config.MAX_BODY_BYTES,
        MAX_QUERY_LENGTH: config.MAX_QUERY_LENGTH,
        REQUEST_TIMEOUT_MS: config.REQUEST_TIMEOUT_MS
      },
      logger,
      pool,
      llm,
      rag,
      retriever
    })
  );

  server.listen(config.PORT, () => {
    logger.info("server listening", { port: config.PORT, llm: llm.name, topK: config.RETRIEVAL_TOP_K });
  });

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info("shutting down", { signal });
    server.close();
    server.closeIdleConnections();
    await pool.end().catch(() => undefined);
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch(err => {
  process.stderr.write(
    `${JSON.stringify({ timestamp: new Date().toISOString(), level: "error", message: "startup failed", error: (err as Error).message })}\n`
  );
  process.exit(1);
});
