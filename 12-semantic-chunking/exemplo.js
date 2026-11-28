const path = require("path");
const { extrairPDF } = require("../10-pdf-chunking/extrair");
const { semanticChunkingDetalhado } = require("./semantic");

async function main() {
  const arquivoPDF = path.join(
    __dirname,
    "../10-pdf-chunking/documentos/faq-apostas.pdf"
  );

  console.log("\n==================================");
  console.log("      SEMANTIC CHUNKING (PDF)");
  console.log("==================================");

  const paginas = await extrairPDF(arquivoPDF);
  const amostras = paginas.slice(1, 3); // Páginas 2 e 3 como demonstração

  const todosChunks = [];

  for (const pagina of amostras) {
    const chunks = await semanticChunkingDetalhado(
      {
        texto: pagina.texto,
        metadata: {
          source: "faq-apostas.pdf",
          pagina: pagina.pagina,
          origem: "SPA/MF FAQ"
        }
      },
      {
        threshold: 0.65,
        maxChunkSize: 600
      }
    );

    todosChunks.push(...chunks);
  }

  console.log(`\nPáginas processadas: ${amostras.length}`);
  console.log(`Chunks semânticos gerados: ${todosChunks.length}`);

  console.table(
    todosChunks.map((c, idx) => ({
      chunk: idx + 1,
      pagina: c.metadata.pagina,
      origem: c.metadata.source,
      chars: c.tamanho,
      segmentos: c.segmentos,
      motivoCorte: c.motivoCorte,
      simCorte: c.similaridadeCorte
    }))
  );

  console.log("\nExemplo de chunk com metadados preservados:");
  console.log(JSON.stringify(todosChunks[0], null, 2));
}

if (require.main === module) {
  main().catch(console.error);
}
