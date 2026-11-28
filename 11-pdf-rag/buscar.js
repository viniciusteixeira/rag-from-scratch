const fs = require("fs/promises");
const path = require("path");

const { calcularBM25 } = require("../07-hybrid-search/bm25");
const { similaridadeCosseno, calcularRRF } = require("../07-hybrid-search/buscar");

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const URL = `${OLLAMA_BASE_URL}/api/embed`;
const MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";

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

  if (!dados.embeddings?.[0]) {
    throw new Error("Embedding não retornado");
  }

  return dados.embeddings[0];
}

async function buscar(pergunta, limite = 5) {
  const arquivo = path.join(
    __dirname,
    "../10-pdf-chunking/database.json"
  );

  let raw;
  try {
    raw = await fs.readFile(arquivo, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error(
        `Índice de PDF não encontrado em ${arquivo}. Execute primeiro: node 10-pdf-chunking/indexar.js`
      );
    }
    throw err;
  }

  const database = JSON.parse(raw);

  if (!database.length) {
    return [];
  }

  // 1. Busca semântica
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

  // 2. Busca lexical
  const rankingBM25 = calcularBM25(pergunta, database)
    .filter(doc => doc.score > 0)
    .sort((a, b) => b.score - a.score);

  // 3. Combinar rankings
  const scores = calcularRRF([
    rankingSemantico,
    rankingBM25
  ]);

  // 4. Ranking final
  return database
    .map(doc => ({
      id: doc.id,
      documento: doc.documento,
      pagina: doc.pagina,
      texto: doc.texto,
      score: scores.get(doc.id) || 0
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limite);
}

module.exports = {
  buscar
};