const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const CHAT_MODEL = process.env.OLLAMA_CHAT_MODEL || "llama3.2:3b";

/**
 * Generates a complete (non-streamed) answer from Ollama.
 * Streaming lives in 17-streaming; here we only need the final text.
 */
async function generateText(prompt, { model = CHAT_MODEL, signal, options = {}, format } = {}) {
  const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      ...(format ? { format } : {}),
      options: { temperature: 0, ...options }
    }),
    signal
  });

  if (!response.ok) {
    throw new Error(`Erro Ollama: ${response.status}`);
  }

  const data = await response.json();
  return (data.response || "").trim();
}

module.exports = { generateText };
