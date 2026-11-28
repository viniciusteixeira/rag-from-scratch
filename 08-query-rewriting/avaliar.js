const { buscar: buscarHibrido } = require("../07-hybrid-search/buscar");
const { buscar: buscarExpandido } = require("./buscar");

// Casos de teste
const testes = [
  {
    pergunta: "Quero recuperar jogadores que pararam de apostar",
    esperado: [5]
  },
  {
    pergunta: "Quais benefícios existem para clientes premium?",
    esperado: [1, 3]
  },
  {
    pergunta: "Qual o depósito mínimo?",
    esperado: [2]
  },
  {
    pergunta: "Quanto tempo demora um saque?",
    esperado: [4]
  },
  {
    pergunta: "Como funciona o cashback VIP?",
    esperado: [1]
  }
];

// Precision@K
function precisionAtK(resultados, esperados, k) {
  const relevantes = resultados
    .slice(0, k)
    .filter(doc => esperados.includes(doc.id))
    .length;

  return relevantes / k;
}

// Recall@K
function recallAtK(resultados, esperados, k) {
  if (esperados.length === 0) return 0;

  const topK = resultados.slice(0, k);
  const encontrados = esperados.filter(
    id => topK.some(doc => doc.id === id)
  ).length;

  return encontrados / esperados.length;
}

// Reciprocal Rank
function reciprocalRank(resultados, esperados) {
  const posicao = resultados.findIndex(
    doc => esperados.includes(doc.id)
  );

  return posicao === -1 ? 0 : 1 / (posicao + 1);
}

// Calcula as métricas de uma estratégia
function calcularMetricas(resultados, esperados, k = 3) {
  return {
    precision: precisionAtK(resultados, esperados, k),
    recall: recallAtK(resultados, esperados, k),
    mrr: reciprocalRank(resultados, esperados)
  };
}

// Acumula métricas
function somarMetricas(total, metricas) {
  total.precision += metricas.precision;
  total.recall += metricas.recall;
  total.mrr += metricas.mrr;
}

// Calcula médias
function calcularMedias(total, quantidade) {
  return {
    precision: (total.precision / quantidade).toFixed(3),
    recall: (total.recall / quantidade).toFixed(3),
    mrr: (total.mrr / quantidade).toFixed(3)
  };
}

// Executar avaliação
async function avaliar() {
  const k = 3;

  const totais = {
    original: { precision: 0, recall: 0, mrr: 0 },
    reescrito: { precision: 0, recall: 0, mrr: 0 },
    expandido: { precision: 0, recall: 0, mrr: 0 }
  };

  console.log("\n==================================");
  console.log("      QUERY REWRITING EVALUATION");
  console.log("==================================");

  for (const teste of testes) {
    // Busca original
    const original = await buscarHibrido(teste.pergunta, 5);

    // Busca expandida (também retorna a reescrita isolada)
    const expandido = await buscarExpandido(teste.pergunta, 5);

    const resultados = {
      original: original.hibrido,
      reescrito: expandido.reescrito,
      expandido: expandido.final
    };

    console.log("\n----------------------------------");
    console.log("PERGUNTA:", teste.pergunta);
    console.log("REESCRITA:", expandido.perguntaReescrita);
    console.log("ESPERADOS:", teste.esperado);

    for (const [estrategia, documentos] of Object.entries(resultados)) {
      const metricas = calcularMetricas(
        documentos,
        teste.esperado,
        k
      );

      somarMetricas(totais[estrategia], metricas);

      console.log(`\n${estrategia.toUpperCase()}`);
      console.log("IDs:", documentos.map(doc => doc.id));

      console.table({
        "Precision@3": metricas.precision.toFixed(3),
        "Recall@3": metricas.recall.toFixed(3),
        "MRR": metricas.mrr.toFixed(3)
      });
    }
  }

  // Resultado consolidado
  console.log("\n==================================");
  console.log("         RESULTADO FINAL");
  console.log("==================================");

  console.table({
    "Hybrid Original": calcularMedias(
      totais.original,
      testes.length
    ),
    "Query Rewriting": calcularMedias(
      totais.reescrito,
      testes.length
    ),
    "Query Expansion + RRF": calcularMedias(
      totais.expandido,
      testes.length
    )
  });
}

if (require.main === module) {
  avaliar().catch(console.error);
}

module.exports = {
  precisionAtK,
  recallAtK,
  reciprocalRank,
  avaliar
};