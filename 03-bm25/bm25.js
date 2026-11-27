const documentos = [
  { id: 1, texto: "Clientes VIP recebem cashback de 10%." },
  { id: 2, texto: "Clientes VIP possuem atendimento exclusivo." },
  { id: 3, texto: "Clientes podem realizar saques diariamente." },
  { id: 4, texto: "O cashback é liberado após o depósito." },
  { id: 5, texto: "Clientes recebem bônus de fidelidade." },
  { id: 6, texto: "VIP cashback cashback cashback cashback cashback" }
];

const stopWords = [
  "o", "a", "os", "as", "de", "do",
  "da", "dos", "das", "qual", "é",
  "um", "uma"
];

function tokenizar(texto) {
  return (texto.toLowerCase().match(/\p{L}+/gu) || [])
    .filter(palavra => !stopWords.includes(palavra));
}

// Calcula o tamanho médio dos documentos
function calcularTamanhoMedio() {
  const total = documentos.reduce((soma, doc) => {
    return soma + tokenizar(doc.texto).length;
  }, 0);

  return documentos.length > 0
    ? total / documentos.length
    : 0;
}

// Calcula o IDF do BM25
function calcularIDF(palavra) {
  const N = documentos.length;

  const df = documentos.filter(doc => {
    return tokenizar(doc.texto).includes(palavra);
  }).length;

  return Math.log(1 + (N - df + 0.5) / (df + 0.5));
}

// Busca utilizando BM25
function buscar(pergunta, limit = 5) {
  const palavrasBusca = [...new Set(tokenizar(pergunta))];

  const k1 = 1.5;
  const b = 0.75;

  const tamanhoMedio = calcularTamanhoMedio();

  if (tamanhoMedio === 0) return [];

  const resultados = documentos.map(doc => {
    const palavrasDocumento = tokenizar(doc.texto);

    const tamanhoDocumento = palavrasDocumento.length;

    let score = 0;

    for (const palavra of palavrasBusca) {
      const tf = palavrasDocumento.filter(
        p => p === palavra
      ).length;

      if (tf === 0) continue;

      const idf = calcularIDF(palavra);

      const numerador = tf * (k1 + 1);

      const denominador = tf + k1 * (
        1 - b + b * (tamanhoDocumento / tamanhoMedio)
      );

      score += idf * (numerador / denominador);
    }

    return {
      id: doc.id,
      texto: doc.texto,
      score: Number(score.toFixed(3))
    };
  });

  return resultados
    .filter(doc => doc.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Testes
console.log("\nBusca 1: cashback vip");
console.table(buscar("cashback vip"));

console.log("\nBusca 2: atendimento exclusivo");
console.table(buscar("atendimento exclusivo"));

console.log("\nBusca 3: benefícios para jogadores especiais");
console.table(buscar("benefícios para jogadores especiais"));