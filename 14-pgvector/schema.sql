-- =========================================================
-- Etapa 14: Schema PostgreSQL + pgvector
-- Criação automática da extensão, tabelas e índices
-- =========================================================

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS documents (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL UNIQUE,
  title TEXT,
  content_hash TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_chunks (
  id BIGSERIAL PRIMARY KEY,
  document_id BIGINT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector(768) NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('portuguese', content)) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, chunk_index)
);

-- Índice vetorial HNSW para busca aproximada por similaridade de cosseno (<=>)
-- HNSW funciona bem mesmo com poucos registros (diferente de IVFFlat que requer treino)
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
  ON document_chunks
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Alternativa educacional (IVFFlat - exige tabela já populada para bons clusters):
-- CREATE INDEX idx_document_chunks_embedding_ivfflat
--   ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Índice invertido GIN para busca lexical Full-Text Search em português
CREATE INDEX IF NOT EXISTS idx_document_chunks_tsv
  ON document_chunks
  USING gin (tsv);

-- Índices auxiliares para filtros e junções
CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id
  ON document_chunks (document_id);

CREATE INDEX IF NOT EXISTS idx_document_chunks_metadata_gin
  ON document_chunks
  USING gin (metadata);
