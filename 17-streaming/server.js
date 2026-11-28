const http = require("http");

const { ConversationalRag } = require("../16-conversational-rag/rag");
const { streamOllama } = require("./ollama-stream");
const { formatSseEvent } = require("./sse");
const { closePool } = require("../14-pgvector/db");

const PORT = Number(process.env.PORT || 3001);
const REQUEST_TIMEOUT_MS = Number(process.env.REQUEST_TIMEOUT_MS || 90000);
const MAX_BODY_BYTES = 64 * 1024;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_QUESTION_CHARS = 2000;

const rag = new ConversationalRag();

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, "Corpo da requisição grande demais"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new HttpError(400, "JSON inválido"));
      }
    });

    req.on("error", reject);
  });
}

function validateChatBody(body) {
  const { sessionId, question } = body || {};

  if (typeof sessionId !== "string" || !SESSION_ID_PATTERN.test(sessionId)) {
    throw new HttpError(400, "sessionId deve ter de 1 a 64 caracteres [A-Za-z0-9_-]");
  }

  if (typeof question !== "string" || !question.trim()) {
    throw new HttpError(400, "question é obrigatória");
  }

  if (question.length > MAX_QUESTION_CHARS) {
    throw new HttpError(400, `question deve ter no máximo ${MAX_QUESTION_CHARS} caracteres`);
  }

  return { sessionId, question: question.trim() };
}

/**
 * Creates an AbortController that stops the work when:
 * - the request takes longer than REQUEST_TIMEOUT_MS;
 * - the client disconnects before the response ends.
 */
function createRequestController(res) {
  const controller = new AbortController();

  const timer = setTimeout(() => {
    controller.abort(new Error("timeout"));
  }, REQUEST_TIMEOUT_MS);

  res.on("close", () => {
    clearTimeout(timer);
    if (!res.writableEnded) {
      controller.abort(new Error("client_disconnected"));
    }
  });

  return controller;
}

function toPublicSource(source) {
  return {
    ref: source.ref,
    documento: source.documento,
    pagina: source.pagina,
    score: Number(source.score.toFixed(5))
  };
}

async function handleChatStream(req, res) {
  const { sessionId, question } = validateChatBody(await readJsonBody(req));
  const controller = createRequestController(res);

  // Prepare the turn before writing headers, so retrieval errors still get a real HTTP status.
  const turn = await rag.prepareTurn(sessionId, question, { signal: controller.signal });

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });

  const send = (event, data) => res.write(formatSseEvent(event, data));

  send("meta", {
    sessionId,
    standaloneQuestion: turn.standaloneQuestion,
    sources: turn.sources.map(toPublicSource)
  });

  try {
    let answer = "";

    for await (const token of streamOllama(turn.prompt, { signal: controller.signal })) {
      answer += token;
      send("token", { text: token });
    }

    // Only completed answers enter the conversation memory.
    rag.commitTurn(sessionId, question, answer);
    send("done", { answer });
  } catch (err) {
    const reason = controller.signal.reason?.message;
    if (reason !== "client_disconnected") {
      send("error", { message: reason === "timeout" ? "Tempo limite excedido" : err.message });
    }
    const level = reason === "client_disconnected" ? "warn" : "error";
    console.error(JSON.stringify({ level, message: err.message, reason }));
  } finally {
    res.end();
  }
}

async function requestHandler(req, res) {
  try {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    if (req.method === "POST" && req.url === "/chat/stream") {
      await handleChatStream(req, res);
      return;
    }

    throw new HttpError(404, "Rota não encontrada");
  } catch (err) {
    if (res.headersSent) {
      res.end();
      return;
    }
    const status = err instanceof HttpError ? err.statusCode : 500;
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: status === 500 ? "Erro interno" : err.message }));
  }
}

function createServer() {
  return http.createServer(requestHandler);
}

if (require.main === module) {
  const server = createServer();

  server.listen(PORT, () => {
    console.log(`Streaming RAG em http://localhost:${PORT}  (POST /chat/stream)`);
  });

  const shutdown = async signal => {
    console.log(`\nEncerrando (${signal})...`);
    server.close();
    server.closeIdleConnections?.();
    await closePool();
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

module.exports = { createServer, validateChatBody };
