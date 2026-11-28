import { AppError, isTimeoutError } from "./errors";

export interface EmbeddingClient {
  embedQuery(text: string, signal?: AbortSignal): Promise<number[]>;
}

export interface OllamaEmbeddingOptions {
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

/** Combines the caller's cancellation signal with a per-call timeout. */
export function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/**
 * Query embeddings from Ollama. The `search_query:` prefix is the task prefix
 * expected by nomic-embed-text; documents are embedded with `search_document:`.
 */
export function createOllamaEmbeddings(options: OllamaEmbeddingOptions): EmbeddingClient {
  return {
    async embedQuery(text, signal) {
      let response: Response;

      try {
        response = await fetch(`${options.baseUrl}/api/embed`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: options.model, input: `search_query: ${text}` }),
          signal: withTimeout(signal, options.timeoutMs)
        });
      } catch (err) {
        if (isTimeoutError(err)) {
          throw new AppError(504, "embedding_timeout", "Embedding service timed out");
        }
        throw new AppError(502, "embedding_unavailable", "Embedding service is unavailable");
      }

      if (!response.ok) {
        throw new AppError(502, "embedding_failed", `Embedding service returned ${response.status}`);
      }

      const data = (await response.json()) as { embeddings?: number[][] };
      const vector = data.embeddings?.[0];

      if (!vector || vector.length === 0) {
        throw new AppError(502, "embedding_failed", "Embedding service returned no vector");
      }

      return vector;
    }
  };
}
