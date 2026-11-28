import { AppError, isTimeoutError } from "./errors";

export interface GenerateOptions {
  signal?: AbortSignal;
  /** Ollama-only: request JSON output. Ignored by providers that do not support it. */
  format?: "json";
}

export interface LlmClient {
  readonly name: string;
  /** Streams the model output as text fragments. Cancelling `signal` aborts the request. */
  stream(prompt: string, options?: GenerateOptions): AsyncGenerator<string, void, undefined>;
}

/** Collects a complete answer from a streaming client. */
export async function completeText(llm: LlmClient, prompt: string, options?: GenerateOptions): Promise<string> {
  let text = "";
  for await (const fragment of llm.stream(prompt, options)) {
    text += fragment;
  }
  return text.trim();
}

/**
 * fetch() with error mapping:
 * - timeouts become 504 and network failures become 502, both with stable codes;
 * - aborts caused by the client are re-thrown untouched, so the caller can ignore them.
 */
async function callUpstream(label: string, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err;
    if (isTimeoutError(err)) {
      throw new AppError(504, "llm_timeout", `${label} timed out`);
    }
    throw new AppError(502, "llm_unavailable", `${label} is unavailable`);
  }
}

/** Yields complete lines from a fetch body, always releasing the reader. */
async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        yield buffer.slice(0, newline).trimEnd();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
    }

    if (buffer.trim()) yield buffer.trimEnd();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** Combines the caller's cancellation with the provider-level timeout. */
function requestSignal(callerSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
}

export interface OllamaOptions {
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

export function createOllamaLlm(options: OllamaOptions): LlmClient {
  return {
    name: `ollama:${options.model}`,
    async *stream(prompt, generateOptions = {}) {
      const label = "LLM (Ollama)";
      const response = await callUpstream(label, `${options.baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: options.model,
          prompt,
          stream: true,
          ...(generateOptions.format ? { format: generateOptions.format } : {}),
          options: { temperature: 0 }
        }),
        signal: requestSignal(generateOptions.signal, options.timeoutMs)
      });

      if (!response.ok || !response.body) {
        throw new AppError(502, "llm_failed", `${label} returned ${response.status}`);
      }

      for await (const line of readLines(response.body)) {
        if (!line.trim()) continue;
        const data = JSON.parse(line) as { response?: string; done?: boolean };
        if (data.response) yield data.response;
        if (data.done) return;
      }
    }
  };
}

export interface AnthropicOptions {
  apiUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxTokens?: number;
}

/**
 * Claude via the Messages API, with streaming. Only text deltas are forwarded.
 * The API key travels in a header and is never logged or echoed in errors.
 */
export function createAnthropicLlm(options: AnthropicOptions): LlmClient {
  return {
    name: `anthropic:${options.model}`,
    async *stream(prompt, generateOptions = {}) {
      const label = "LLM (Anthropic)";
      const response = await callUpstream(label, options.apiUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": options.apiKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: options.model,
          max_tokens: options.maxTokens ?? 1024,
          stream: true,
          temperature: 0,
          messages: [{ role: "user", content: prompt }]
        }),
        signal: requestSignal(generateOptions.signal, options.timeoutMs)
      });

      if (!response.ok || !response.body) {
        throw new AppError(502, "llm_failed", `${label} returned ${response.status}`);
      }

      for await (const line of readLines(response.body)) {
        if (!line.startsWith("data:")) continue;

        const payload = JSON.parse(line.slice(5).trim()) as {
          type?: string;
          delta?: { type?: string; text?: string };
        };

        if (payload.type === "error") {
          throw new AppError(502, "llm_failed", `${label} reported a stream error`);
        }

        if (payload.type === "content_block_delta" && payload.delta?.type === "text_delta" && payload.delta.text) {
          yield payload.delta.text;
        }
      }
    }
  };
}
