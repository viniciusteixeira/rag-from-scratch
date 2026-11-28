const { aplicarSchema, getPool, closePool } = require("./db");
const { gerarEmbeddings, hashTexto, upsertDocumentoComChunks } = require("./indexar");
const { buscarVetorial, buscarHibrido } = require("./buscar");

async function main() {
  console.log("\n==================================");
  console.log("   EXEMPLO POSTGRESQL + PGVECTOR");
  console.log("==================================");

  await aplicarSchema();

  // Exemplo de inserção parametrizada
  const textoExemplo =
    "Jogadores VIP recebem gerente dedicado e cashback semanal de 10%.";
  const [embedding] = await gerarEmbeddings([textoExemplo]);

  const upsert = await upsertDocumentoComChunks({
    source: "exemplo/politica-vip-pgvector",
    title: "Política VIP",
    contentHash: hashTexto(textoExemplo),
    metadata: { categoria: "crm", ambiente: "exemplo" },
    chunks: [
      {
        chunkIndex: 0,
        content: textoExemplo,
        metadata: { pagina: 1 },
        embedding
      }
    ]
  });

  console.log("\n1. Inserção/Atualização:", upsert);

  const contagem = await getPool().query(
    "SELECT COUNT(*)::int AS total FROM document_chunks"
  );
  console.log("2. Total de chunks na tabela:", contagem.rows[0].total);

  const pergunta = "Quais benefícios tem o cliente VIP?";
  const vetoriais = await buscarVetorial(pergunta, 3);
  const hibridos = await buscarHibrido(pergunta, 3);

  console.log(`\n3. Consulta Vetorial para "${pergunta}":`);
  console.table(
    vetoriais.map(r => ({
      id: r.id,
      fonte: r.documento,
      cosseno: Number(r.score.toFixed(4)),
      trecho: r.texto.slice(0, 65)
    }))
  );

  console.log(`\n4. Consulta Híbrida para "${pergunta}":`);
  console.table(
    hibridos.map(r => ({
      id: r.id,
      fonte: r.documento,
      rrf: Number(r.score.toFixed(5)),
      trecho: r.texto.slice(0, 65)
    }))
  );

  await closePool();
}

if (require.main === module) {
  main().catch(async err => {
    console.error("Erro ao executar exemplo pgvector:", err.message);
    await closePool();
    process.exitCode = 1;
  });
}
