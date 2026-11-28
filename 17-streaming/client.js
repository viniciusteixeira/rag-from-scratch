const { parseSseBuffer } = require("./sse");

/**
 * Example client: POSTs a question and prints tokens as they arrive.
 * Press Ctrl+C to disconnect early; the server then cancels the generation.
 *
 *   node 17-streaming/server.js            (terminal 1)
 *   node 17-streaming/client.js "pergunta" (terminal 2)
 */
async function main() {
  const question = process.argv.slice(2).join(" ") || "Quais regras existem para saques?";
  const sessionId = process.env.SESSION_ID || "cliente-exemplo";
  const url = process.env.STREAM_URL || "http://localhost:3001/chat/stream";

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, question })
  });

  if (!response.ok) {
    throw new Error(`Servidor respondeu ${response.status}: ${await response.text()}`);
  }

  const decoder = new TextDecoder();
  let buffer = "";

  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });

    const parsed = parseSseBuffer(buffer);
    buffer = parsed.rest;

    for (const { event, data } of parsed.events) {
      if (event === "meta") {
        console.log(`[pergunta contextualizada] ${data.standaloneQuestion}`);
        console.log("[fontes]", data.sources.map(s => `${s.documento}${s.pagina ? ` p.${s.pagina}` : ""}`).join(" | "));
        process.stdout.write("\n[resposta] ");
      } else if (event === "token") {
        process.stdout.write(data.text);
      } else if (event === "error") {
        console.error(`\n[erro] ${data.message}`);
      } else if (event === "done") {
        console.log("\n[concluído]");
      }
    }
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error("Falha no cliente:", err.message);
    process.exitCode = 1;
  });
}

module.exports = { main };
