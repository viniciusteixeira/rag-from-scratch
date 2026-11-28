const { buscar } = require("./buscar");

const { construirContexto } = require("./context");

const { gerarResposta } = require("../09-rag-generation/generate");

async function rag(pergunta, limite = 5) {
  // 1. Recuperar chunks relevantes
  const documentos = await buscar(pergunta, limite);

  if (!documentos.length) {
    return {
      pergunta,
      documentos: [],
      resposta: "Não encontrei documentos relevantes."
    };
  }

  // 2. Construir contexto
  const contexto = construirContexto(documentos);

  // 3. Gerar resposta
  const resposta = await gerarResposta(pergunta, contexto);

  return {
    pergunta,
    documentos,
    contexto,
    resposta
  };
}

async function main() {
  const pergunta =
    process.argv.slice(2).join(" ") ||
    "Como funciona a identificação dos apostadores?";

  const resultado = await rag(pergunta);

  console.log("\n==================================");
  console.log("            PDF RAG");
  console.log("==================================");

  console.log("\nPERGUNTA:");
  console.log(resultado.pergunta);

  console.log("\nCHUNKS RECUPERADOS:");

  console.table(
    resultado.documentos.map(doc => ({
      id: doc.id,
      pagina: doc.pagina,
      score: Number(doc.score.toFixed(5)),
      texto: doc.texto.slice(0, 90)
    }))
  );

  console.log("\nRESPOSTA:");
  console.log(resultado.resposta);

  console.log("\nFONTES RECUPERADAS:");

  for (const doc of resultado.documentos) {
    console.log(
      `Fonte ${doc.id} | ${doc.documento} | Página ${doc.pagina}`
    );
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = {
  rag
};