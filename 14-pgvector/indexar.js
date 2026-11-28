const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const { getPool, formatarVector, aplicarSchema, closePool } = require("./db");

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const EMBED_MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";

async function gerarEmbeddings(textos, prefixo = "search_document") {
  if (!Array.isArray(textos) || textos.length === 0) return [];

  const resposta = await fetch(`${OLLAMA_BASE_URL}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: EMBED_MODEL,
      input: textos.map(t => `${prefixo}: ${t}`)
    })
  });

  if (!resposta.ok) {
    throw new Error(`Erro Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();
  if (!Array.isArray(dados.embeddings)) {
    throw new Error("Ollama não retornou embeddings válidos");
  }
  return dados.embeddings;
}

function hashTexto(texto) {
  return crypto.createHash("sha256").update(texto).digest("hex");
}

/**
 * Insere ou atualiza um documento e seus chunks em transação, usando consultas parametrizadas.
 */
async function upsertDocumentoComChunks({
  source,
  title = null,
  contentHash,
  metadata = {},
  chunks = []
}) {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const existente = await client.query(
      "SELECT id, content_hash FROM documents WHERE source = $1",
      [source]
    );

    if (existente.rows.length > 0 && existente.rows[0].content_hash === contentHash) {
      await client.query("COMMIT");
      return {
        status: "skipped",
        documentId: Number(existente.rows[0].id),
        chunksInserted: 0
      };
    }

    const docRes = await client.query(
      `INSERT INTO documents (source, title, content_hash, metadata)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (source) DO UPDATE
         SET title = EXCLUDED.title,
             content_hash = EXCLUDED.content_hash,
             metadata = EXCLUDED.metadata,
             updated_at = NOW()
       RETURNING id`,
      [source, title, contentHash, JSON.stringify(metadata)]
    );

    const documentId = Number(docRes.rows[0].id);

    await client.query("DELETE FROM document_chunks WHERE document_id = $1", [documentId]);

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      await client.query(
        `INSERT INTO document_chunks (document_id, chunk_index, content, metadata, embedding)
         VALUES ($1, $2, $3, $4::jsonb, $5::vector)`,
        [
          documentId,
          chunk.chunkIndex ?? i,
          chunk.content,
          JSON.stringify(chunk.metadata || {}),
          formatarVector(chunk.embedding)
        ]
      );
    }

    await client.query("COMMIT");

    return {
      status: existente.rows.length > 0 ? "updated" : "inserted",
      documentId,
      chunksInserted: chunks.length
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function indexarDocumentosBase() {
  await aplicarSchema();

  const arquivo = path.join(__dirname, "../06-vector-database/documentos.json");
  const documentos = JSON.parse(await fs.readFile(arquivo, "utf8"));
  const embeddings = await gerarEmbeddings(documentos.map(d => d.texto));

  const resultados = [];
  for (let i = 0; i < documentos.length; i++) {
    const doc = documentos[i];
    const res = await upsertDocumentoComChunks({
      source: `corpus-base/doc-${doc.id}`,
      title: `Documento base #${doc.id}`,
      contentHash: hashTexto(doc.texto),
      metadata: { origin: "06-vector-database/documentos.json", originalId: doc.id },
      chunks: [
        {
          chunkIndex: 0,
          content: doc.texto,
          metadata: { originalId: doc.id },
          embedding: embeddings[i]
        }
      ]
    });
    resultados.push({ id: doc.id, ...res });
  }

  return resultados;
}

async function main() {
  console.log("Aplicando schema e indexando documentos base no PostgreSQL + pgvector...");
  const resultados = await indexarDocumentosBase();
  console.table(resultados);
  await closePool();
}

if (require.main === module) {
  main().catch(async err => {
    console.error("Erro na indexação pgvector:", err.message);
    await closePool();
    process.exitCode = 1;
  });
}

module.exports = {
  gerarEmbeddings,
  hashTexto,
  upsertDocumentoComChunks,
  indexarDocumentosBase
};
