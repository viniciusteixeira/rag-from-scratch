const { buscar } = require("./buscar");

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

// Precision@K: proporção de documentos relevantes no Top-K
function precisionAtK(resultados, esperados, k) {
  const topK = resultados.slice(0, k);

  const relevantes = topK.filter(
    doc => esperados.includes(doc.id)
  ).length;

  return relevantes / k;
}

// Recall@K: proporção dos documentos relevantes recuperados
function recallAtK(resultados, esperados, k) {
  if (esperados.length === 0) return 0;

  const topK = resultados.slice(0, k);

  const encontrados = esperados.filter(
    id => topK.some(doc => doc.id === id)
  ).length;

  return encontrados / esperados.length;
}

// Reciprocal Rank: posição do primeiro documento relevante
function reciprocalRank(resultados, esperados) {
  const posicao = resultados.findIndex(
    doc => esperados.includes(doc.id)
  );

  if (posicao === -1) return 0;

  return 1 / (posicao + 1);
}

// Executa os testes
async function avaliar() {
  const k = 3;

  let totalPrecision = 0;
  let totalRecall = 0;
  let totalMRR = 0;

  console.log("\n==================================");
  console.log("       RAG EVALUATION ENGINE");
  console.log("==================================");

  for (const teste of testes) {
    const resultado = await buscar(teste.pergunta, 5);

    const documentos = resultado.hibrido;

    const precision = precisionAtK(
      documentos,
      teste.esperado,
      k
    );

    const recall = recallAtK(
      documentos,
      teste.esperado,
      k
    );

    const mrr = reciprocalRank(
      documentos,
      teste.esperado
    );

    totalPrecision += precision;
    totalRecall += recall;
    totalMRR += mrr;

    console.log("\n----------------------------------");
    console.log("Pergunta:", teste.pergunta);
    console.log("Esperados:", teste.esperado);
    console.log("Retornados:", documentos.map(d => d.id));

    console.table({
      "Precision@3": precision.toFixed(3),
      "Recall@3": recall.toFixed(3),
      "Reciprocal Rank": mrr.toFixed(3)
    });
  }

  const total = testes.length;

  console.log("\n==================================");
  console.log("         RESULTADO FINAL");
  console.log("==================================");

  console.table({
    "Precision@3": (totalPrecision / total).toFixed(3),
    "Recall@3": (totalRecall / total).toFixed(3),
    "MRR": (totalMRR / total).toFixed(3)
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