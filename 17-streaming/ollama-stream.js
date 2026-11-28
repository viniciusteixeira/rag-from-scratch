const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const CHAT_MODEL = process.env.OLLAMA_CHAT_MODEL || "llama3.2:3b";

/**
 * Yields tokens as Ollama produces them (NDJSON, one JSON object per line).
 * Cancelling `signal` aborts the HTTP request, which stops generation on the Ollama side.
 */
async function* streamOllama(prompt, { signal, model = CHAT_MODEL } = {}) {
  const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      stream: true,
      options: { temperature: 0 }
    }),
    signal
  });

  if (!response.ok) {
    throw new Error(`Erro Ollama: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let newline;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);

        if (!line) continue;

        const data = JSON.parse(line);
        if (data.response) yield data.response;
        if (data.done) return;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

module.exports = { streamOllama };
