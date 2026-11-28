const { ConversationalRag } = require("./rag");
const { closePool } = require("../14-pgvector/db");

// Three turns in the same session. Turns 2 and 3 depend on the previous ones,
// so the question must be contextualized before retrieval.
const SESSION_ID = "exemplo-sessao-1";
const TURNS = [
  "Quais regras existem para saques?",
  "E o prazo para o dinheiro cair na conta?",
  "E o depósito mínimo, qual é?"
];

async function main() {
  const rag = new ConversationalRag();

  for (const question of TURNS) {
    console.log("\n==================================");
    console.log("PERGUNTA:", question);

    const result = await rag.answer(SESSION_ID, question);

    console.log("PERGUNTA CONTEXTUALIZADA:", result.standaloneQuestion);
    console.log("FONTES:");
    for (const source of result.sources) {
      console.log(`  [Source ${source.ref}] ${source.documento}${source.pagina ? ` p.${source.pagina}` : ""}`);
    }
    console.log("RESPOSTA:");
    console.log(result.answer);
  }

  await closePool();
}

if (require.main === module) {
  main().catch(async err => {
    console.error("Erro no RAG conversacional:", err.message);
    await closePool();
    process.exitCode = 1;
  });
}

module.exports = { TURNS };
