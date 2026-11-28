const { getPool, formatarVector, closePool } = require("./db");
const { gerarEmbeddings } = require("./indexar");

/**
 * Busca puramente vetorial usando similaridade de cosseno no pgvector (<=>).
 */
async function buscarVetorial(pergunta, limite = 5, opcoes = {}) {
  const [vetorPergunta] = await gerarEmbeddings([pergunta], "search_query");
  const vectorStr = formatarVector(vetorPergunta);

  const filtros = [];
  const params = [vectorStr, limite];

  if (opcoes.source) {
    params.push(opcoes.source);
    filtros.push(`d.source = $${params.length}`);
  }

  const whereClause = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";

  const sql = `
    SELECT
      c.id,
      c.document_id,
      c.chunk_index,
      d.source AS documento,
      c.content AS texto,
      c.metadata,
      1 - (c.embedding <=> $1::vector) AS score
    FROM document_chunks c
    JOIN documents d ON d.id = c.document_id
    ${whereClause}
    ORDER BY c.embedding <=> $1::vector ASC
    LIMIT $2
  `;

  const { rows } = await getPool().query(sql, params);
  return rows.map(row => ({
    ...row,
    id: Number(row.id),
    document_id: Number(row.document_id),
    pagina: row.metadata?.pagina ?? null,
    score: Number(row.score)
  }));
}

/**
 * Constrói uma consulta OR segura para websearch_to_tsquery a partir das palavras da pergunta,
 * evitando que a ausência de uma única palavra zere toda a busca lexical (comportamento AND padrão).
 */
function montarConsultaLexicalOR(pergunta) {
  const tokens = (pergunta || "").toLowerCase().match(/\p{L}+/gu) || [];
  const unicos = [...new Set(tokens)].filter(t => t.length > 1);
  return unicos.join(" OR ") || pergunta;
}

/**
 * Busca lexical via PostgreSQL Full-Text Search (portuguese) com consultas parametrizadas.
 */
async function buscarLexical(pergunta, limite = 10, opcoes = {}) {
  const consulta = montarConsultaLexicalOR(pergunta);
  const filtros = ["c.tsv @@ websearch_to_tsquery('portuguese', $1)"];
  const params = [consulta, limite];

  if (opcoes.source) {
    params.push(opcoes.source);
    filtros.push(`d.source = $${params.length}`);
  }

  const sql = `
    SELECT
      c.id,
      c.document_id,
      c.chunk_index,
      d.source AS documento,
      c.content AS texto,
      c.metadata,
      ts_rank_cd(c.tsv, websearch_to_tsquery('portuguese', $1)) AS score
    FROM document_chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE ${filtros.join(" AND ")}
    ORDER BY score DESC
    LIMIT $2
  `;

  const { rows } = await getPool().query(sql, params);
  return rows.map(row => ({
    ...row,
    id: Number(row.id),
    document_id: Number(row.document_id),
    pagina: row.metadata?.pagina ?? null,
    score: Number(row.score)
  }));
}

function combinarRRF(rankings, k = 60) {
  const mapa = new Map();

  for (const ranking of rankings) {
    ranking.forEach((doc, idx) => {
      const atual = mapa.get(doc.id) || {
        ...doc,
        score: 0,
        vectorRank: null,
        lexicalRank: null
      };
      atual.score += 1 / (k + idx + 1);
      mapa.set(doc.id, atual);
    });
  }

  return [...mapa.values()].sort((a, b) => b.score - a.score);
}

/**
 * Busca híbrida combinando pgvector (cosseno) + PostgreSQL FTS com RRF.
 */
async function buscarHibrido(pergunta, limite = 5, opcoes = {}) {
  const candidatosK = Math.max(limite * 3, 15);
  const [vetorial, lexical] = await Promise.all([
    buscarVetorial(pergunta, candidatosK, opcoes),
    buscarLexical(pergunta, candidatosK, opcoes)
  ]);

  const combinado = combinarRRF([vetorial, lexical], opcoes.rrfK || 60);
  return combinado.slice(0, limite);
}

async function main() {
  const pergunta =
    process.argv.slice(2).join(" ") ||
    "Quero recuperar jogadores que pararam de apostar";

  console.log("\n==================================");
  console.log("      PGVECTOR HYBRID SEARCH");
  console.log("==================================");
  console.log("\nPERGUNTA:", pergunta);

  const vetorial = await buscarVetorial(pergunta, 5);
  console.log("\n1. BUSCA VETORIAL (pgvector <=>)");
  console.table(
    vetorial.map(r => ({
      id: r.id,
      documento: r.documento,
      score: Number(r.score.toFixed(4)),
      texto: r.texto.slice(0, 60)
    }))
  );

  const hibrido = await buscarHibrido(pergunta, 5);
  console.log("\n2. BUSCA HÍBRIDA (pgvector + FTS + RRF)");
  console.table(
    hibrido.map(r => ({
      id: r.id,
      documento: r.documento,
      score: Number(r.score.toFixed(5)),
      texto: r.texto.slice(0, 60)
    }))
  );

  await closePool();
}

if (require.main === module) {
  main().catch(async err => {
    console.error("Erro na busca pgvector:", err.message);
    await closePool();
    process.exitCode = 1;
  });
}

module.exports = {
  buscarVetorial,
  buscarLexical,
  buscarHibrido,
  combinarRRF
};
