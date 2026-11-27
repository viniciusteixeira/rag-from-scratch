const fs = require("fs/promises");
const path = require("path");

const MODEL = "nomic-embed-text";
const URL = "http://localhost:11434/api/embed";

async function gerarEmbedding(texto) {
  const resposta = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: MODEL,
      input: texto
    })
  });

  if (!resposta.ok) {
    throw new Error(`Erro Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();

  return dados.embeddings[0];
}

function similaridadeCosseno(a, b) {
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

async function buscar(pergunta, limite = 3) {
  const arquivo = path.join(__dirname, "database.json");

  const database = JSON.parse(
    await fs.readFile(arquivo, "utf8")
  );

  const vetorPergunta = await gerarEmbedding(
    `search_query: ${pergunta}`
  );

  const resultados = database.map(doc => ({
    id: doc.id,
    texto: doc.texto,
    score: similaridadeCosseno(
      vetorPergunta,
      doc.embedding
    )
  }));

  return resultados
    .sort((a, b) => b.score - a.score)
    .slice(0, limite);
}

async function main() {
  const pergunta = process.argv.slice(2).join(" ")
    || "Quais benefícios existem para jogadores especiais?";

  const resultados = await buscar(pergunta);

  console.log("\nPergunta:", pergunta);

  console.table(
    resultados.map(doc => ({
      ...doc,
      score: Number(doc.score.toFixed(4))
    }))
  );
}

main().catch(console.error);