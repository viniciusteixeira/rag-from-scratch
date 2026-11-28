const fs = require("fs/promises");
const path = require("path");

const { extrairPDF } = require("../10-pdf-chunking/extrair");
const { dividirEmChunks } = require("../10-pdf-chunking/chunking");
const { semanticChunkingDetalhado } = require("../12-semantic-chunking/semantic");
const { aplicarSchema, getPool, closePool } = require("../14-pgvector/db");
const { gerarEmbeddings, upsertDocumentoComChunks } = require("../14-pgvector/indexar");
const { limparTexto, limparPaginas, hashConteudo } = require("./cleaner");

function logEtapa(level, stage, message, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    stage,
    message,
    ...meta
  };
  const out = level === "error" ? console.error : console.log;
  out(JSON.stringify(entry));
}

async function listarArquivosSuportados(diretorio) {
  const entradas = await fs.readdir(diretorio, { withFileTypes: true });
  const arquivos = [];

  for (const entrada of entradas) {
    const completo = path.join(diretorio, entrada.name);
    if (entrada.isDirectory()) {
      arquivos.push(...(await listarArquivosSuportados(completo)));
    } else if (/\.(pdf|txt|md)$/i.test(entrada.name)) {
      arquivos.push(completo);
    }
  }

  return arquivos.sort();
}

async function extrairDocumento(caminhoArquivo) {
  const ext = path.extname(caminhoArquivo).toLowerCase();

  if (ext === ".pdf") {
    return extrairPDF(caminhoArquivo);
  }

  const texto = await fs.readFile(caminhoArquivo, "utf8");
  return [{ pagina: 1, texto }];
}

async function gerarChunks(paginasLimpas, nomeDocumento, opcoes = {}) {
  const strategy = opcoes.chunkStrategy || "fixed";
  const chunkSize = opcoes.chunkSize || Number(process.env.CHUNK_SIZE || 600);
  const overlap = opcoes.overlap || Number(process.env.CHUNK_OVERLAP || 100);

  const chunks = [];
  let idx = 0;

  for (const pagina of paginasLimpas) {
    if (strategy === "semantic") {
      const semanticos = await semanticChunkingDetalhado(
        {
          texto: pagina.texto,
          metadata: { documento: nomeDocumento, pagina: pagina.pagina }
        },
        {
          threshold: opcoes.semanticThreshold ?? 0.65,
          maxChunkSize: chunkSize
        }
      );

      for (const c of semanticos) {
        chunks.push({
          chunkIndex: idx++,
          content: c.texto,
          metadata: {
            ...c.metadata,
            strategy: "semantic",
            motivoCorte: c.motivoCorte
          }
        });
      }
    } else {
      const partes = dividirEmChunks(pagina.texto, chunkSize, overlap);
      for (const parte of partes) {
        chunks.push({
          chunkIndex: idx++,
          content: parte.texto,
          metadata: {
            documento: nomeDocumento,
            pagina: pagina.pagina,
            inicio: parte.inicio,
            fim: parte.fim,
            strategy: "fixed"
          }
        });
      }
    }
  }

  return chunks;
}

async function gerarEmbeddingsEmLote(chunks, batchSize = 16) {
  const vetores = [];
  for (let i = 0; i < chunks.length; i += batchSize) {
    const lote = chunks.slice(i, i + batchSize).map(c => c.content);
    const embeddingsLote = await gerarEmbeddings(lote, "search_document");
    vetores.push(...embeddingsLote);
  }
  return vetores;
}

async function ingestFile(caminhoArquivo, opcoes = {}) {
  const inicioMs = Date.now();
  const stat = await fs.stat(caminhoArquivo);
  const nomeArquivo = path.basename(caminhoArquivo);
  const source = opcoes.source || path.relative(path.join(__dirname, ".."), caminhoArquivo);

  logEtapa("info", "extraction", "Iniciando extração de documento", {
    source,
    sizeBytes: stat.size
  });

  const paginasBrutas = await extrairDocumento(caminhoArquivo);
  const paginasLimpas = limparPaginas(paginasBrutas);

  if (paginasLimpas.length === 0) {
    throw new Error(`Documento sem conteúdo textual extraível: ${source}`);
  }

  const textoCompleto = paginasLimpas.map(p => p.texto).join("\n\n");
  const contentHash = hashConteudo(textoCompleto);

  logEtapa("info", "cleaning", "Texto limpo e normalizado", {
    source,
    pages: paginasLimpas.length,
    chars: textoCompleto.length,
    contentHash: contentHash.slice(0, 12)
  });

  // Verifica duplicata de conteúdo sob outro `source` antes de gastar chamadas de embedding
  if (!opcoes.forceReindex) {
    const pool = getPool();
    const existenteMesmoSource = await pool.query(
      "SELECT id, content_hash FROM documents WHERE source = $1",
      [source]
    );

    if (
      existenteMesmoSource.rows.length > 0 &&
      existenteMesmoSource.rows[0].content_hash === contentHash
    ) {
      logEtapa("info", "deduplication", "Documento inalterado, ignorando reprocessamento", {
        source,
        documentId: Number(existenteMesmoSource.rows[0].id),
        durationMs: Date.now() - inicioMs
      });
      return {
        source,
        status: "skipped",
        reason: "unchanged_hash",
        documentId: Number(existenteMesmoSource.rows[0].id),
        chunksInserted: 0
      };
    }

    const duplicadoOutroSource = await pool.query(
      "SELECT id, source FROM documents WHERE content_hash = $1 AND source <> $2 LIMIT 1",
      [contentHash, source]
    );

    if (duplicadoOutroSource.rows.length > 0 && !opcoes.allowDuplicateContent) {
      logEtapa("info", "deduplication", "Conteúdo duplicado já indexado em outra origem", {
        source,
        duplicateOf: duplicadoOutroSource.rows[0].source,
        durationMs: Date.now() - inicioMs
      });
      return {
        source,
        status: "skipped",
        reason: "duplicate_content",
        duplicateOf: duplicadoOutroSource.rows[0].source,
        chunksInserted: 0
      };
    }
  }

  const chunks = await gerarChunks(paginasLimpas, nomeArquivo, opcoes);

  logEtapa("info", "chunking", "Chunks gerados", {
    source,
    chunks: chunks.length,
    strategy: opcoes.chunkStrategy || "fixed"
  });

  const embeddings = await gerarEmbeddingsEmLote(chunks, opcoes.batchSize || 16);

  const chunksComEmbedding = chunks.map((chunk, i) => ({
    ...chunk,
    embedding: embeddings[i]
  }));

  logEtapa("info", "embedding", "Embeddings gerados via Ollama", {
    source,
    vectors: embeddings.length,
    dimensions: embeddings[0]?.length || 0
  });

  const resultadoUpsert = await upsertDocumentoComChunks({
    source,
    title: opcoes.title || nomeArquivo,
    contentHash: opcoes.forceReindex ? `${contentHash}:force:${Date.now()}` : contentHash,
    metadata: {
      filename: nomeArquivo,
      extension: path.extname(nomeArquivo).toLowerCase(),
      sizeBytes: stat.size,
      pages: paginasLimpas.length,
      ingestedAt: new Date().toISOString(),
      ...(opcoes.metadata || {})
    },
    chunks: chunksComEmbedding
  });

  // Se forceReindex usou sufixo temporário acima, restaura hash real após update:
  if (opcoes.forceReindex) {
    await getPool().query("UPDATE documents SET content_hash = $1 WHERE id = $2", [
      contentHash,
      resultadoUpsert.documentId
    ]);
  }

  logEtapa("info", "storage", "Persistência concluída no PostgreSQL + pgvector", {
    source,
    ...resultadoUpsert,
    durationMs: Date.now() - inicioMs
  });

  return {
    source,
    ...resultadoUpsert,
    durationMs: Date.now() - inicioMs
  };
}

async function runIngestionPipeline(diretorios, opcoes = {}) {
  await aplicarSchema();

  const listaDirs = Array.isArray(diretorios) ? diretorios : [diretorios];
  const arquivos = [];

  for (const dir of listaDirs) {
    try {
      const encontrados = await listarArquivosSuportados(dir);
      arquivos.push(...encontrados);
    } catch (err) {
      logEtapa("error", "discovery", "Falha ao listar diretório", {
        directory: dir,
        error: err.message
      });
    }
  }

  const resumo = {
    totalFiles: arquivos.length,
    inserted: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    results: []
  };

  for (const arquivo of arquivos) {
    try {
      const res = await ingestFile(arquivo, opcoes);
      resumo[res.status] = (resumo[res.status] || 0) + 1;
      resumo.results.push(res);
    } catch (err) {
      resumo.errors += 1;
      logEtapa("error", "pipeline", "Erro ao processar arquivo; continuando lote", {
        file: arquivo,
        error: err.message
      });
      resumo.results.push({
        source: path.relative(path.join(__dirname, ".."), arquivo),
        status: "error",
        error: err.message
      });
    }
  }

  logEtapa("info", "summary", "Pipeline de ingestão finalizado", {
    totalFiles: resumo.totalFiles,
    inserted: resumo.inserted,
    updated: resumo.updated,
    skipped: resumo.skipped,
    errors: resumo.errors
  });

  return resumo;
}

async function main() {
  const args = process.argv.slice(2);
  const forceReindex = args.includes("--force");
  const semantic = args.includes("--semantic");
  const dirsArg = args.filter(a => !a.startsWith("--"));

  const diretorios = dirsArg.length
    ? dirsArg.map(d => path.resolve(d))
    : [
        path.join(__dirname, "../10-pdf-chunking/documentos"),
        path.join(__dirname, "documentos")
      ];

  const resumo = await runIngestionPipeline(diretorios, {
    forceReindex,
    chunkStrategy: semantic ? "semantic" : "fixed"
  });

  console.table(
    resumo.results.map(r => ({
      source: r.source,
      status: r.status,
      chunks: r.chunksInserted ?? 0,
      reason: r.reason || r.error || "-"
    }))
  );

  await closePool();
}

if (require.main === module) {
  main().catch(async err => {
    logEtapa("error", "fatal", "Falha crítica no pipeline", { error: err.message });
    await closePool();
    process.exitCode = 1;
  });
}

module.exports = {
  ingestFile,
  runIngestionPipeline,
  listarArquivosSuportados,
  gerarChunks,
  limparTexto
};
