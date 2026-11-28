const fs = require("fs/promises");
const path = require("path");

const MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const URL = `${OLLAMA_BASE_URL}/api/embed`;

async function gerarEmbeddings(textos) {
  const resposta = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: MODEL,
      input: textos
    })
  });

  if (!resposta.ok) {
    throw new Error(`Erro Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();

  return dados.embeddings;
}

async function indexar() {
  const arquivo = path.join(__dirname, "documentos.json");

  const documentos = JSON.parse(
    await fs.readFile(arquivo, "utf8")
  );

  console.log(`Indexando ${documentos.length} documentos...`);

  const textos = documentos.map(

    doc => `search_document: ${doc.texto}`
  
  );

  const embeddings = await gerarEmbeddings(textos);

  const database = documentos.map((doc, index) => ({
    ...doc,
    embedding: embeddings[index]
  }));

  await fs.writeFile(
    path.join(__dirname, "database.json"),
    JSON.stringify(database, null, 2)
  );

  console.log("Indexação concluída!");
  console.log(`${database.length} documentos armazenados.`);
}

if (require.main === module) {
  indexar().catch(console.error);
}

module.exports = { indexar, gerarEmbeddings };