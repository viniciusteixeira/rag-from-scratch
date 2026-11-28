import http from "node:http";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { ZodType } from "zod";

import { AppError, isClientDisconnect, isTimeoutError } from "./errors";
import { formatSseEvent } from "./sse";
import { chatRequestSchema, searchRequestSchema } from "./schemas";
import type { ChatRequest, SearchRequest } from "./schemas";
import type { ConversationalRag, Source } from "./rag";
import type { LlmClient } from "./llm";
import { completeText } from "./llm";
import type { Retriever } from "./rag";
import type { SearchResult } from "./retrieval";
import type { Logger } from "./logger";

export interface AppLimits {
  MAX_BODY_BYTES: number;
  MAX_QUERY_LENGTH: number;
  REQUEST_TIMEOUT_MS: number;
}

export interface AppDeps {
  limits: AppLimits;
  logger: Logger;
  pool: Pick<Pool, "query">;
  llm: LlmClient;
  rag: ConversationalRag;
  retriever: Retriever;
}

const HEALTH_TIMEOUT_MS = 2_000;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Builds the HTTP request listener. It is independent of `http.createServer`,
 * so tests can exercise it with fake dependencies.
 *
 * Routes:
 *   GET  /health            liveness + database check
 *   POST /v1/search         hybrid retrieval only (no generation)
 *   POST /v1/chat           conversational answer as JSON
 *   POST /v1/chat/stream    conversational answer as Server-Sent Events
 */
export function createRequestHandler(deps: AppDeps): http.RequestListener {
  return (req, res) => {
    const incomingId = req.headers["x-request-id"];
    const requestId =
      typeof incomingId === "string" && REQUEST_ID_PATTERN.test(incomingId) ? incomingId : randomUUID();

    const log = deps.logger.child({ requestId });
    const startedAt = Date.now();

    res.setHeader("X-Request-Id", requestId);
    res.on("finish", () => {
      log.info("request finished", {
        method: req.method,
        path: pathOf(req),
        status: res.statusCode,
        durationMs: Date.now() - startedAt
      });
    });

    route(req, res, deps, log).catch(err => handleError(err, res, log));
  };
}

async function route(req: http.IncomingMessage, res: http.ServerResponse, deps: AppDeps, log: Logger): Promise<void> {
  const method = req.method;
  const path = pathOf(req);

  if (method === "GET" && path === "/health") return handleHealth(res, deps);
  if (method === "POST" && path === "/v1/search") return handleSearch(req, res, deps);
  if (method === "POST" && path === "/v1/chat") return handleChat(req, res, deps, log);
  if (method === "POST" && path === "/v1/chat/stream") return handleChatStream(req, res, deps, log);

  throw new AppError(404, "not_found", "Route not found");
}

function pathOf(req: http.IncomingMessage): string {
  return new URL(req.url ?? "/", "http://localhost").pathname;
}

/** Reads and validates a JSON body. Enforces the size limit while streaming the body. */
async function parseBody<T>(req: http.IncomingMessage, maxBytes: number, schema: ZodType<T>): Promise<T> {
  const raw = await readBody(req, maxBytes);

  let json: unknown;
  try {
    json = raw.length ? JSON.parse(raw) : {};
  } catch {
    throw new AppError(400, "invalid_json", "Request body must be valid JSON");
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map(issue => `${issue.path.join(".") || "body"} ${issue.message}`)
      .join("; ");
    throw new AppError(400, "bad_request", details);
  }

  return parsed.data;
}

function readBody(req: http.IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let rejected = false;

    req.on("data", (chunk: Buffer) => {
      if (rejected) return;
      size += chunk.length;

      if (size > maxBytes) {
        rejected = true;
        reject(new AppError(413, "payload_too_large", `Body must have at most ${maxBytes} bytes`));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (!rejected) resolve(Buffer.concat(chunks).toString("utf8"));
    });

    req.on("error", reject);
  });
}

/**
 * Per-request cancellation: aborts when the request exceeds its time budget
 * or when the client disconnects before the response is finished.
 */
function createRequestController(res: http.ServerResponse, timeoutMs: number): AbortController {
  const controller = new AbortController();

  const timer = setTimeout(() => {
    const timeout = new Error("timeout");
    timeout.name = "TimeoutError";
    controller.abort(timeout);
  }, timeoutMs);

  res.on("close", () => {
    clearTimeout(timer);
    if (!res.writableFinished) {
      controller.abort(new Error("client_disconnected"));
    }
  });

  return controller;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function toPublicSource(source: Source) {
  return {
    ref: source.ref,
    id: source.id,
    documento: source.documento,
    pagina: source.pagina,
    score: Number(source.score.toFixed(5)),
    texto: source.texto
  };
}

function toPublicResult(result: SearchResult) {
  return {
    id: result.id,
    documento: result.documento,
    pagina: result.pagina,
    score: Number(result.score.toFixed(5)),
    texto: result.texto
  };
}

async function handleHealth(res: http.ServerResponse, deps: AppDeps): Promise<void> {
  let database: "ok" | "unavailable" = "ok";

  try {
    await withDeadline(deps.pool.query("SELECT 1"), HEALTH_TIMEOUT_MS);
  } catch {
    database = "unavailable";
  }

  const healthy = database === "ok";
  sendJson(res, healthy ? 200 : 503, {
    status: healthy ? "ok" : "degraded",
    checks: { database, llm: deps.llm.name }
  });
}

async function handleSearch(req: http.IncomingMessage, res: http.ServerResponse, deps: AppDeps): Promise<void> {
  const body: SearchRequest = await parseBody(req, deps.limits.MAX_BODY_BYTES, searchRequestSchema(deps.limits.MAX_QUERY_LENGTH));
  const controller = createRequestController(res, deps.limits.REQUEST_TIMEOUT_MS);

  const results = await deps.retriever(body.query, body.limit, controller.signal);
  sendJson(res, 200, { query: body.query, results: results.map(toPublicResult) });
}

async function handleChat(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  deps: AppDeps,
  log: Logger
): Promise<void> {
  const body: ChatRequest = await parseBody(req, deps.limits.MAX_BODY_BYTES, chatRequestSchema(deps.limits.MAX_QUERY_LENGTH));
  const controller = createRequestController(res, deps.limits.REQUEST_TIMEOUT_MS);

  const turn = await deps.rag.prepareTurn(body.sessionId, body.question, controller.signal);
  const answer = await completeText(deps.llm, turn.prompt, { signal: controller.signal });
  deps.rag.commitTurn(body.sessionId, body.question, answer);

  log.info("chat answered", { sources: turn.sources.length, answerChars: answer.length });

  sendJson(res, 200, {
    sessionId: body.sessionId,
    question: body.question,
    standaloneQuestion: turn.standaloneQuestion,
    answer,
    sources: turn.sources.map(toPublicSource)
  });
}

async function handleChatStream(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  deps: AppDeps,
  log: Logger
): Promise<void> {
  const body: ChatRequest = await parseBody(req, deps.limits.MAX_BODY_BYTES, chatRequestSchema(deps.limits.MAX_QUERY_LENGTH));
  const controller = createRequestController(res, deps.limits.REQUEST_TIMEOUT_MS);

  // Retrieval errors happen before headers are sent, so they still return a proper HTTP status.
  const turn = await deps.rag.prepareTurn(body.sessionId, body.question, controller.signal);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });

  const send = (event: string, data: unknown): void => {
    if (!res.writableEnded) res.write(formatSseEvent(event, data));
  };

  send("meta", {
    sessionId: body.sessionId,
    standaloneQuestion: turn.standaloneQuestion,
    sources: turn.sources.map(toPublicSource)
  });

  let answer = "";

  try {
    for await (const token of deps.llm.stream(turn.prompt, { signal: controller.signal })) {
      answer += token;
      send("token", { text: token });
    }

    // Only a complete answer is stored in memory; a cancelled stream leaves no partial turn.
    deps.rag.commitTurn(body.sessionId, body.question, answer);
    send("done", { answer, sources: turn.sources.map(toPublicSource) });
    log.info("stream finished", { sources: turn.sources.length, answerChars: answer.length });
  } catch (err) {
    if (isClientDisconnect(controller.signal)) {
      log.info("client disconnected; generation cancelled", { answerChars: answer.length });
    } else if (isTimeoutError(controller.signal.reason) || isTimeoutError(err)) {
      send("error", { code: "timeout", message: "Request timed out" });
    } else {
      const code = err instanceof AppError ? err.code : "internal_error";
      const message = err instanceof AppError ? err.message : "Internal server error";
      send("error", { code, message });
      log.error("stream failed", { code, error: (err as Error).message });
    }
  } finally {
    res.end();
  }
}

function handleError(err: unknown, res: http.ServerResponse, log: Logger): void {
  if (res.headersSent) {
    res.end();
    return;
  }

  if (err instanceof AppError) {
    sendJson(res, err.statusCode, { error: { code: err.code, message: err.message } });
    return;
  }

  if (isTimeoutError(err)) {
    sendJson(res, 504, { error: { code: "timeout", message: "Request timed out" } });
    return;
  }

  if (err instanceof Error && err.name === "AbortError") {
    // The client already went away; there is nobody to answer.
    log.info("request aborted by client");
    return;
  }

  log.error("unhandled error", { error: err instanceof Error ? err.message : String(err), stack: (err as Error)?.stack });
  sendJson(res, 500, { error: { code: "internal_error", message: "Internal server error" } });
}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("deadline exceeded")), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}
