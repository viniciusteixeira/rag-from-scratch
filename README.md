# RAG From Scratch

A Retrieval-Augmented Generation (RAG) system built step by step with Node.js, without LangChain, LlamaIndex, or a pre-built vector database. Each folder adds one idea on top of the previous one, so the evolution is visible both in the code and in the Git history.

**Educational goal:** understand what happens inside every stage of a RAG pipeline (lexical search, ranking, embeddings, vector storage, chunking, reranking, conversational memory, streaming, evaluation and a production API) before relying on a framework.

## Highlights

- Lexical search (keyword, TF-IDF, BM25) implemented by hand.
- Real embeddings with Ollama (`nomic-embed-text`) and storage in PostgreSQL + pgvector (HNSW index).
- Hybrid search (vector + PostgreSQL full-text) fused with Reciprocal Rank Fusion.
- Semantic chunking, LLM-based reranking, and a document ingestion pipeline with deduplication.
- Conversational RAG with query contextualization and bounded session memory.
- Token streaming over Server-Sent Events, with client-disconnect cancellation.
- An evaluation harness with deterministic retrieval metrics and LLM-judged metrics, reported separately.
- A TypeScript production API with validation, timeouts, structured logs, healthcheck, and Docker Compose.

## Architecture

```mermaid
flowchart LR
    subgraph Ingestion
        A[PDF / text] --> B[Extraction]
        B --> C[Cleaning]
        C --> D[Chunking]
        D --> E[Embeddings<br/>Ollama]
    end

    E --> F[(PostgreSQL + pgvector<br/>HNSW + GIN/tsvector)]

    subgraph Query
        Q[Question] --> R[Contextualize<br/>with history]
        R --> S[Hybrid search<br/>vector + FTS + RRF]
        F --> S
        S --> T[Reranker<br/>optional]
        T --> G[Prompt with<br/>retrieved sources]
        M[(Session memory)] --> R
        M --> G
        G --> L[LLM<br/>Ollama or Claude Haiku]
    end

    L --> O[Answer with citations<br/>streamed over SSE]
```

## Tech stack

| Area | Technology |
| --- | --- |
| Runtime | Node.js 22, JavaScript (stages 01–19) and TypeScript (stage 19) |
| Embeddings and chat (local) | Ollama: `nomic-embed-text`, `llama3.2:3b` |
| Generation (optional) | Anthropic Messages API, Claude Haiku (`claude-haiku-4-5`, configurable) |
| Database | PostgreSQL 16 with pgvector (`vector(768)`, cosine distance, HNSW index) |
| PDF parsing | `pdfjs-dist` |
| API validation | `zod` |
| Tests | `node:test` (built into Node.js), `tsx` |
| Containers | Docker Compose |

## Stages

| Stage | Folder | Concept |
| --- | --- | --- |
| 01 | `01-keyword-search` | Keyword search: count how many query words appear in each document. |
| 02 | `02-tfidf` | TF-IDF: weight words by frequency in the document and rarity in the corpus. |
| 03 | `03-bm25` | BM25 with term-frequency saturation (`k1 = 1.5`) and length normalization (`b = 0.75`). |
| 04 | `04-embeddings` | Hand-made vectors and cosine similarity, to see what a vector represents. |
| 05 | `05-real-embeddings` | Real embeddings from Ollama (`nomic-embed-text`). |
| 06 | `06-vector-database` | A persistent vector index (JSON file) with top-K search. |
| 07 | `07-hybrid-search` | Lexical BM25 combined with vector search using Reciprocal Rank Fusion (RRF, `k = 60`). |
| 08 | `08-query-rewriting` | An LLM rewrites the user question into a better search query before retrieval. |
| 09 | `09-rag-generation` | Retrieved context is placed in a prompt; the answer cites sources as `[Source N]`. |
| 10 | `10-pdf-chunking` | PDF extraction, line-aware text reconstruction, and overlapping chunks with page metadata. |
| 11 | `11-pdf-rag` | End-to-end RAG over the chunked PDF corpus. |
| 12 | `12-semantic-chunking` | Splits text where the similarity between consecutive sentences drops below a threshold. |
| 13 | `13-reranking` | A second pass where the LLM scores each candidate (0–10) and re-sorts them. |
| 14 | `14-pgvector` | Moves storage to PostgreSQL + pgvector: schema, HNSW and GIN indexes, parameterized queries, and hybrid search in SQL. |
| 15 | `15-ingestion-pipeline` | PDF → extraction → cleaning → chunking → embeddings → PostgreSQL, with SHA-256 deduplication, `--force` reindexing, and JSON stage logs. |
| 16 | `16-conversational-rag` | Multi-turn chat: follow-up questions are rewritten into standalone queries; memory is bounded per session and never used as a retrieval source. |
| 17 | `17-streaming` | HTTP endpoint `POST /chat/stream` with SSE events (`meta`, `token`, `done`, `error`), token streaming from Ollama, and cancellation when the client disconnects. |
| 18 | `18-evaluation` | Evaluation harness: Precision@K, Recall@K, MRR (deterministic) and Context Relevance, Faithfulness, Answer Relevance (LLM-judged). |
| 19 | `19-production-rag` | TypeScript production API: REST + streaming, Zod validation, input limits, timeouts, structured logs, healthcheck, Docker Compose. |

## Concepts

- **Lexical vs. semantic retrieval.** Keyword and BM25 scores depend on exact words. Embeddings compare meaning, so they handle paraphrases but can miss exact identifiers. Hybrid search combines both.
- **Reciprocal Rank Fusion.** Each ranking contributes `1 / (k + rank)` per document. Documents that rank well in several lists rise to the top without needing comparable raw scores.
- **Chunking.** Fixed-size chunks with overlap are simple and predictable. Semantic chunking follows the meaning of the text at the cost of extra embedding calls.
- **Reranking.** The first stage is cheap and recalls many candidates; the reranker is more expensive and orders a small set.
- **Conversational memory vs. knowledge.** Memory only resolves references ("and the deadline?"). Facts in answers must come from retrieved documents, which is why the prompt separates `<conversation_memory>` from `<retrieved_documents>`.
- **Streaming.** SSE sends one event per token block. If the client disconnects, the server aborts the upstream LLM request and does not store an incomplete turn in memory.
- **Evaluation.** Precision@K, Recall@K and MRR are exact given the labels. LLM-judged metrics are estimates from a small model and are reported separately.

## Requirements

- Node.js 22 or newer
- Ollama running locally, with the models pulled:
  ```bash
  ollama pull nomic-embed-text
  ollama pull llama3.2:3b
  ```
- Docker (for PostgreSQL + pgvector, and optionally the full stack)
- Optional: an Anthropic API key, only if you set `LLM_PROVIDER=anthropic`

## Installation

```bash
git clone https://github.com/viniciusteixeira/rag-from-scratch.git
cd rag-from-scratch
npm install
cp .env.example .env
```

## Configuration

All configuration is read from environment variables (see `.env.example`). Nothing sensitive is committed. `.env` is git-ignored.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://rag:rag@localhost:5435/rag_db` | PostgreSQL connection string |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama endpoint |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | Embedding model |
| `OLLAMA_CHAT_MODEL` | `llama3.2:3b` | Chat model used by stages 08–17 and the default API provider |
| `LLM_PROVIDER` | `ollama` | `ollama` or `anthropic` (stage 19) |
| `ANTHROPIC_API_KEY` | _(empty)_ | Required only when `LLM_PROVIDER=anthropic` |
| `ANTHROPIC_MODEL` | `claude-haiku-4-5` | Claude model used when the provider is `anthropic` |
| `RETRIEVAL_TOP_K` | `3` | Number of sources passed to the LLM (stage 19) |
| `MAX_HISTORY_TURNS` | `6` | Conversation turns kept per session |
| `MAX_SESSIONS` | `1000` | Sessions kept in memory (least recently used are evicted) |
| `MAX_QUERY_LENGTH` / `MAX_BODY_BYTES` | `2000` / `1048576` | Input limits |
| `EMBEDDING_TIMEOUT_MS` / `LLM_TIMEOUT_MS` / `REQUEST_TIMEOUT_MS` | `15000` / `60000` / `90000` | Timeouts |
| `PORT` | `3000` (API), `3001` (stage 17 server) | HTTP port |

## Running

Start PostgreSQL with pgvector (local dev credentials, see the note below):

```bash
npm run db:up
```

Stages in order:

```bash
node 06-vector-database/indexar.js        # build the JSON vector index (stage 06)
npm run pgvector                          # apply schema and run stage 14 examples
npm run ingest                            # ingest PDFs from 10 and 15 into PostgreSQL
npm run rerank                            # compare stage 1 ranking with reranked results
npm run chat                              # conversational RAG example (stage 16)
npm run stream:server                     # streaming server on port 3001 (stage 17)
npm run stream:client                     # SSE client in another terminal (stage 17)
npm run eval -- --no-judge                # deterministic evaluation only (stage 18)
npm run eval                              # full evaluation with the LLM judge (stage 18)
```

Production API (stage 19):

```bash
npm run api                               # development mode with tsx, port 3000
npm run typecheck                         # TypeScript check
npm run build:api && npm start            # compiled build
```

Or run the whole production stack in Docker (PostgreSQL + API; Ollama stays on the host):

```bash
docker compose -f 19-production-rag/docker-compose.yml up --build
```

Run `14-pgvector/docker-compose.yml` or `19-production-rag/docker-compose.yml`, not both: they use the same default host port.

Tests:

```bash
npm test
```

### Example API calls

```bash
curl -s localhost:3000/health

curl -s -X POST localhost:3000/v1/search \
  -H 'content-type: application/json' \
  -d '{"query":"saques prazo","limit":3}'

curl -s -X POST localhost:3000/v1/chat \
  -H 'content-type: application/json' \
  -d '{"sessionId":"demo-1","question":"Qual o depósito mínimo via PIX?"}'

curl -sN -X POST localhost:3000/v1/chat/stream \
  -H 'content-type: application/json' \
  -d '{"sessionId":"demo-1","question":"E o prazo para saques?"}'
```

### Example output

Real output from the production API (`/v1/chat`) on the sample corpus, using `llama3.2:3b`:

> **Q:** Qual o depósito mínimo via PIX?
> **A:** O depósito mínimo permitido na plataforma é de 20 reais via PIX. [Source 2]

Real output from the stage 17 stream (abbreviated):

```text
event: meta
data: {"sessionId":"raw-1","standaloneQuestion":"Quais regras existem para saques?","sources":[...]}

event: token
data: {"text":"Seg"}
...
event: done
```

## Evaluation

Evaluation runs 9 questions (`18-evaluation/dataset.json`) against three retrieval strategies, with K = 3. Each question lists the relevant documents (a corpus item, or a document and page).

**Deterministic metrics** (exact, computed from the labels):

| Strategy | Precision@3 | Recall@3 | MRR |
| --- | --- | --- | --- |
| vector | 0.407 | 0.778 | 0.778 |
| hybrid (vector + FTS, RRF) | 0.444 | 0.833 | 0.704 |
| hybrid + rerank | 0.519 | 0.889 | 0.833 |

**LLM-judged metrics** (estimates, binary 0/1 per question, judged by `llama3.2:3b` at temperature 0):

| Strategy | Context Relevance | Faithfulness | Answer Relevance |
| --- | --- | --- | --- |
| vector | 0.556 | 0.222 | 0.667 |
| hybrid | 0.778 | 0.333 | 0.667 |
| hybrid + rerank | 0.889 | 0.444 | 0.667 |

How to read these numbers:

- The dataset has only 9 questions. One question changes Recall@3 by about 0.11, so differences between strategies are **directional, not statistically significant**.
- The judge is a 3B model. Its scores are estimates and tend to be noisy; Faithfulness in particular should be checked by hand or with a stronger judge before drawing conclusions.
- Results are written to `18-evaluation/results/latest.json` (git-ignored).

## Known limitations

- **Small model.** `llama3.2:3b` is used for generation, reranking and judging. It sometimes answers "not found" even when the right chunk was retrieved (observed in the stage 16 example on a follow-up turn).
- **Retrieval misses.** Question `q01` (reactivation campaigns) is not in the top 3 for any strategy in the current evaluation.
- **Small corpus.** Scores and metrics are based on a few documents and 9 questions. No benchmark claims are made.
- **Reranker cost.** Reranking calls the LLM once per candidate, so latency grows with the candidate count.
- **Memory is in-process.** Session memory lives in the API process. Restarting it clears conversations, and it is not shared between replicas.
- **Local-only credentials.** The Docker Compose files use `rag` / `rag` for local development. Do not expose that database on a network.
- **PDF extraction.** Extraction works for the included sample PDFs; complex layouts (tables, multi-column pages, scanned images) are not handled.
- **Noisy PDF warnings.** `pdfjs-dist` prints non-fatal warnings about the optional `canvas` package. They do not affect extraction.
- **No authentication or rate limiting** in the production API. It is intended as a reference, not as a public service.

## Next steps

- Add a stronger judge model and compare its scores with human labels on a sample.
- Expand the dataset (more questions, paraphrases, negative questions with no answer in the corpus).
- Replace the in-memory session store with a table in PostgreSQL.
- Add authentication, rate limiting, and per-user session isolation to the API.
- Add OCR and table extraction for harder PDFs.

## Project structure

```text
.
├── 01-keyword-search/ ... 18-evaluation/   # one folder per stage, JavaScript
├── 19-production-rag/                      # TypeScript API, Dockerfile, compose
├── tests/                                  # node:test suites for stages 07–18
├── .env.example
├── package.json
└── README.md
```

## License

MIT. See [LICENSE](LICENSE).
