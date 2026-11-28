const fs = require("fs/promises");
const path = require("path");

const { calcularBM25 } = require("./bm25");

const MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const URL = `${OLLAMA_BASE_URL}/api/embed`;

// 1. Gerar embedding da pergunta
async function gerarEmbedding(texto) {
  const resposta = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: MODEL,
      input: `search_query: ${texto}`
    })
  });

  if (!resposta.ok) {
    throw new Error(`Erro Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();

  return dados.embeddings[0];
}

// 2. Calcular similaridade de cosseno
function similaridadeCosseno(a, b) {
  if (a.length !== b.length) {
    throw new Error("Vetores com dimensões diferentes");
  }

  let produto = 0;
  let normaA = 0;
  let normaB = 0;

  for (let i = 0; i < a.length; i++) {
    produto += a[i] * b[i];

    normaA += a[i] ** 2;
    normaB += b[i] ** 2;
  }

  const denominador = Math.sqrt(normaA) * Math.sqrt(normaB);

  return denominador === 0 ? 0 : produto / denominador;
}

// 3. Combinar rankings usando Reciprocal Rank Fusion
function calcularRRF(rankings) {
  const k = 60;
  const scores = new Map();

  for (const ranking of rankings) {
    ranking.forEach((doc, index) => {
      const scoreAtual = scores.get(doc.id) || 0;

      const novoScore = scoreAtual + 1 / (k + index + 1);

      scores.set(doc.id, novoScore);
    });
  }

  return scores;
}

// 4. Executar busca híbrida
async function buscar(pergunta, limite = 3) {
  const arquivo = path.join(
    __dirname,
    "../06-vector-database/database.json"
  );

  let raw;
  try {
    raw = await fs.readFile(arquivo, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error(
        `Índice não encontrado em ${arquivo}. Execute primeiro: node 06-vector-database/indexar.js`
      );
    }
    throw err;
  }

  const database = JSON.parse(raw);

  if (database.length === 0) {
    return {
      semantico: [],
      bm25: [],
      hibrido: []
    };
  }

  // Busca semântica
  const vetorPergunta = await gerarEmbedding(pergunta);

  const rankingSemantico = database
    .map(doc => ({
      id: doc.id,
      score: similaridadeCosseno(
        vetorPergunta,
        doc.embedding
      )
    }))
    .sort((a, b) => b.score - a.score);

  // Busca lexical BM25
  const rankingBM25 = calcularBM25(pergunta, database)
    .filter(doc => doc.score > 0)
    .sort((a, b) => b.score - a.score);

  // Combinar rankings
  const scoresRRF = calcularRRF([
    rankingSemantico,
    rankingBM25
  ]);

  // Ranking híbrido
  const rankingHibrido = database
    .map(doc => ({
      id: doc.id,
      texto: doc.texto,
      score: scoresRRF.get(doc.id) || 0
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limite);

  return {
    semantico: rankingSemantico,
    bm25: rankingBM25,
    hibrido: rankingHibrido
  };
}

// 5. Executar pelo terminal
async function main() {
  const pergunta = process.argv.slice(2).join(" ") ||
    "Quero recuperar jogadores que pararam de apostar";

  const resultado = await buscar(pergunta, 5);

  console.log("\n==================================");
  console.log("       HYBRID SEARCH ENGINE");
  console.log("==================================");

  console.log("\nPERGUNTA:", pergunta);

  console.log("\n1. RANKING SEMÂNTICO");
  console.table(
    resultado.semantico.map(doc => ({
      id: doc.id,
      score: Number(doc.score.toFixed(4))
    }))
  );

  console.log("\n2. RANKING BM25");
  console.table(
    resultado.bm25.map(doc => ({
      id: doc.id,
      score: Number(doc.score.toFixed(4))
    }))
  );

  console.log("\n3. RANKING HÍBRIDO");
  console.table(
    resultado.hibrido.map(doc => ({
      id: doc.id,
      texto: doc.texto,
      score: Number(doc.score.toFixed(5))
    }))
  );
}

// 6. Executar somente quando chamado diretamente
if (require.main === module) {
  main().catch(console.error);
}

// 7. Exportar para avaliação e outros módulos
module.exports = {
  buscar,
  similaridadeCosseno,
  calcularRRF
};