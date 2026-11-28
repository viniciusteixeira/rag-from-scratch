import type { Pool } from "pg";
import type { EmbeddingClient } from "./embeddings";

export interface SearchResult {
  id: number;
  documento: string;
  pagina: number | null;
  texto: string;
  score: number;
}

interface ChunkRow {
  id: string;
  documento: string;
  pagina_texto: string | null;
  texto: string;
  score: string | number;
}

const RRF_K = 60;

/** Vector search by cosine distance (pgvector `<=>`). */
export async function vectorSearch(pool: Pool, embedding: number[], limit: number): Promise<SearchResult[]> {
  const vector = `[${embedding.join(",")}]`;
  const { rows } = await pool.query<ChunkRow>(
    `SELECT c.id, d.source AS documento, c.metadata->>'pagina' AS pagina_texto,
            c.content AS texto, 1 - (c.embedding <=> $1::vector) AS score
       FROM document_chunks c
       JOIN documents d ON d.id = c.document_id
      ORDER BY c.embedding <=> $1::vector ASC
      LIMIT $2`,
    [vector, limit]
  );
  return rows.map(toSearchResult);
}

/**
 * Lexical search with PostgreSQL full-text search (Portuguese dictionary).
 * Terms are joined with OR so a single missing word does not empty the result set.
 */
export async function lexicalSearch(pool: Pool, question: string, limit: number): Promise<SearchResult[]> {
  const query = buildLexicalQuery(question);
  const { rows } = await pool.query<ChunkRow>(
    `SELECT c.id, d.source AS documento, c.metadata->>'pagina' AS pagina_texto,
            c.content AS texto, ts_rank_cd(c.tsv, websearch_to_tsquery('portuguese', $1)) AS score
       FROM document_chunks c
       JOIN documents d ON d.id = c.document_id
      WHERE c.tsv @@ websearch_to_tsquery('portuguese', $1)
      ORDER BY score DESC
      LIMIT $2`,
    [query, limit]
  );
  return rows.map(toSearchResult);
}

export function buildLexicalQuery(question: string): string {
  const tokens = question.toLowerCase().match(/\p{L}+/gu) ?? [];
  const unique = [...new Set(tokens)].filter(token => token.length > 1);
  return unique.length > 0 ? unique.join(" OR ") : question;
}

/** Reciprocal Rank Fusion: score(d) = sum over rankings of 1 / (k + rank). */
export function reciprocalRankFusion(rankings: SearchResult[][], k = RRF_K): SearchResult[] {
  const fused = new Map<number, SearchResult>();

  for (const ranking of rankings) {
    ranking.forEach((doc, index) => {
      const existing = fused.get(doc.id);
      const contribution = 1 / (k + index + 1);

      if (existing) {
        existing.score += contribution;
      } else {
        fused.set(doc.id, { ...doc, score: contribution });
      }
    });
  }

  return [...fused.values()].sort((a, b) => b.score - a.score);
}

export interface HybridSearchDeps {
  pool: Pool;
  embeddings: EmbeddingClient;
}

/** Hybrid retrieval: vector + lexical candidates fused with RRF. */
export async function hybridSearch(
  deps: HybridSearchDeps,
  question: string,
  limit: number,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  const candidateCount = Math.max(limit * 3, 15);
  const embedding = await deps.embeddings.embedQuery(question, signal);

  const [vector, lexical] = await Promise.all([
    vectorSearch(deps.pool, embedding, candidateCount),
    lexicalSearch(deps.pool, question, candidateCount)
  ]);

  return reciprocalRankFusion([vector, lexical]).slice(0, limit);
}

function toSearchResult(row: ChunkRow): SearchResult {
  return {
    id: Number(row.id),
    documento: row.documento,
    pagina: row.pagina_texto === null ? null : Number(row.pagina_texto),
    texto: row.texto,
    score: Number(row.score)
  };
}
