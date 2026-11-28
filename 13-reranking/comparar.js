const { buscar } = require("../07-hybrid-search/buscar");
const { rerank, compararRankings } = require("./reranker");

async function main() {
  const pergunta =
    process.argv.slice(2).join(" ") ||
    "Quero recuperar jogadores que pararam de apostar";

  const topKCandidatos = 5;
  const topNFinal = 3;

  console.log("\n==================================");
  console.log("      STAGE 1 + STAGE 2 RERANKING");
  console.log("==================================");
  console.log("\nPERGUNTA:", pergunta);

  // Stage 1: Recuperação inicial rápida (Hybrid Search: BM25 + Embeddings via RRF)
  const stage1 = await buscar(pergunta, topKCandidatos);
  const candidatos = stage1.hibrido;

  console.log(`\n1. ANTES DO RERANKING (Stage 1 - Top ${topKCandidatos} Híbrido)`);
  console.table(
    candidatos.map((doc, idx) => ({
      rank: idx + 1,
      id: doc.id,
      scoreStage1: Number(doc.score.toFixed(5)),
      texto: doc.texto
    }))
  );

  // Stage 2: Reranking independente avaliando cada par (pergunta, documento)
  const inicio = Date.now();
  const reordenados = await rerank(pergunta, candidatos, { topN: candidatos.length });
  const duracaoMs = Date.now() - inicio;

  console.log(`\n2. DEPOIS DO RERANKING (Stage 2 - LLM Cross-Evaluation em ${duracaoMs}ms)`);
  console.table(compararRankings(candidatos, reordenados));

  console.log(`\n3. TOP ${topNFinal} FINAL ENVIADO AO CONTEXT BUILDER`);
  console.table(
    reordenados.slice(0, topNFinal).map(doc => ({
      rankFinal: doc.rerankRank,
      id: doc.id,
      rerankScore: doc.rerankScore,
      texto: doc.texto
    }))
  );
}

if (require.main === module) {
  main().catch(console.error);
}
