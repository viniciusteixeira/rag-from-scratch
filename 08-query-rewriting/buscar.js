const { buscar: buscarHibrido } = require("../07-hybrid-search/buscar");
const { reescreverPergunta } = require("./rewrite");

// Combina dois rankings usando Reciprocal Rank Fusion
function combinarRRF(rankings, k = 60) {
  const documentos = new Map();

  for (const ranking of rankings) {
    ranking.forEach((doc, index) => {
      const atual = documentos.get(doc.id) || {
        id: doc.id,
        texto: doc.texto,
        score: 0
      };

      atual.score += 1 / (k + index + 1);

      if (doc.texto) {
        atual.texto = doc.texto;
      }

      documentos.set(doc.id, atual);
    });
  }

  return [...documentos.values()]
    .sort((a, b) => b.score - a.score);
}

// Busca usando pergunta original + reformulada
async function buscar(pergunta, limite = 3) {
  // 1. Reformular a pergunta com LLM
  const perguntaReescrita = await reescreverPergunta(pergunta);

  // 2. Buscar usando a pergunta original
  const resultadoOriginal = await buscarHibrido(pergunta, 5);

  // 3. Buscar usando a pergunta reformulada
  const resultadoReescrito =
    perguntaReescrita.toLowerCase() === pergunta.toLowerCase()
      ? resultadoOriginal
      : await buscarHibrido(perguntaReescrita, 5);

  // 4. Combinar os rankings
  const rankingFinal = combinarRRF([
    resultadoOriginal.hibrido,
    resultadoReescrito.hibrido
  ]);

  return {
    perguntaOriginal: pergunta,
    perguntaReescrita,
    original: resultadoOriginal.hibrido,
    reescrito: resultadoReescrito.hibrido,
    final: rankingFinal.slice(0, limite)
  };
}

// Executar diretamente pelo terminal
async function main() {
  const pergunta =
    process.argv.slice(2).join(" ") ||
    "Quero recuperar jogadores que pararam de apostar";

  const resultado = await buscar(pergunta, 5);

  console.log("\n==================================");
  console.log("      QUERY EXPANSION ENGINE");
  console.log("==================================");

  console.log("\nPERGUNTA ORIGINAL:");
  console.log(resultado.perguntaOriginal);

  console.log("\nPERGUNTA REESCRITA:");
  console.log(resultado.perguntaReescrita);

  console.log("\n1. RESULTADOS ORIGINAIS");
  console.table(resultado.original);

  console.log("\n2. RESULTADOS REESCRITOS");
  console.table(resultado.reescrito);

  console.log("\n3. RANKING FINAL (RRF)");
  console.table(resultado.final);
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = {
  buscar,
  combinarRRF
};