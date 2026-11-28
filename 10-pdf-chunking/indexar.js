const fs = require("fs/promises");
const path = require("path");

const { extrairPDF } = require("./extrair");
const { criarChunksDasPaginas } = require("./chunking");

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
      input: `search_document: ${texto}`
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

async function indexar() {
  const arquivoPDF = path.join(
    __dirname,
    "documentos",
    "faq-apostas.pdf"
  );

  const arquivoDatabase = path.join(
    __dirname,
    "database.json"
  );

  console.log("\n1. Extraindo PDF...");

  const paginas = await extrairPDF(arquivoPDF);

  console.log(`Páginas encontradas: ${paginas.length}`);

  console.log("\n2. Dividindo em chunks...");

  const chunks = criarChunksDasPaginas(paginas);

  console.log(`Chunks gerados: ${chunks.length}`);

  console.log("\n3. Gerando embeddings...");

  const database = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];

    const embedding = await gerarEmbedding(chunk.texto);

    database.push({
      ...chunk,
      embedding
    });

    console.log(
      `[${i + 1}/${chunks.length}] ` +
      `Página ${chunk.pagina} | ` +
      `${embedding.length} dimensões`
    );
  }

  console.log("\n4. Salvando banco vetorial...");

  await fs.writeFile(
    arquivoDatabase,
    JSON.stringify(database, null, 2),
    "utf8"
  );

  console.log("\nINDEXAÇÃO CONCLUÍDA!");

  console.log(`Documentos indexados: ${database.length}`);

  console.log(`Arquivo: ${arquivoDatabase}`);
}

if (require.main === module) {
  indexar().catch(console.error);
}

module.exports = { indexar, gerarEmbedding };