const { buscar } = require("../07-hybrid-search/buscar");

const { construirContexto } = require("./context");
const { gerarResposta } = require("./generate");

async function rag(pergunta, limite = 3) {
  // 1. Recuperar documentos relevantes
  const resultado = await buscar(pergunta, limite);

  const documentos = resultado.hibrido;

  // 2. Construir o contexto
  const contexto = construirContexto(documentos);

  // 3. Verificar se encontramos documentos
  if (!documentos.length) {
    return {
      pergunta,
      documentos: [],
      contexto: "",
      resposta: "Não encontrei documentos relevantes."
    };
  }

  // 4. Gerar resposta com LLM
  const resposta = await gerarResposta(pergunta, contexto);

  return {
    pergunta,
    documentos,
    contexto,
    resposta
  };
}

// Executar pelo terminal
async function main() {
  const pergunta =
    process.argv.slice(2).join(" ") ||
    "Como funciona o cashback VIP?";

  const resultado = await rag(pergunta);

  console.log("\n==================================");
  console.log("          RAG ENGINE");
  console.log("==================================");

  console.log("\nPERGUNTA:");
  console.log(resultado.pergunta);

  console.log("\nDOCUMENTOS RECUPERADOS:");

  console.table(
    resultado.documentos.map(doc => ({
      id: doc.id,
      texto: doc.texto,
      score: Number(doc.score.toFixed(5))
    }))
  );

  console.log("\nCONTEXTO ENVIADO AO LLM:");
  console.log(resultado.contexto);

  console.log("\nRESPOSTA GERADA:");
  console.log(resultado.resposta);
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = {
  rag
};