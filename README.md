# RAG From Scratch

Construindo um sistema de **Retrieval-Augmented Generation** do zero com JavaScript e Node.js, sem LangChain, sem LlamaIndex e sem banco vetorial pronto.

A ideia é entender o que acontece por dentro de cada etapa da recuperação antes de usar um framework. Cada pasta é um passo e acrescenta **uma** ideia nova em relação ao passo anterior. Assim, a evolução fica visível tanto no código quanto no histórico do Git.

> **Status:** etapas 01–06 concluídas (recuperação lexical → vetorial com índice persistente).
> Ainda não há geração de resposta com LLM, então isto ainda não é um pipeline RAG completo. Esse é o destino do projeto.

---

## A progressão

| # | Etapa | Ideia nova | Limitação que motiva a próxima |
|---|-------|-----------|-------------------------------|
| 01 | [Keyword search](01-keyword-search/rag.js) | Pontuar documentos pela contagem de palavras da pergunta | Todas as palavras valem o mesmo; busca por substring gera falsos positivos |
| 02 | [TF-IDF](02-tfidf/tfidf.js) | Palavras raras na coleção valem mais (IDF) | Repetir um termo aumenta o score linearmente |
| 03 | [BM25](03-bm25/bm25.js) | Saturação da frequência (`k1`) e normalização pelo tamanho do documento (`b`) | Continua lexical: não sabe que "premium" ≈ "VIP" |
| 04 | [Vetores manuais](04-embeddings/embeddings.js) | Representar significado como vetor e comparar com similaridade de cosseno | Os vetores foram inventados à mão |
| 05 | [Embeddings reais](05-real-embeddings/real-embeddings.js) | Gerar vetores com um modelo local (`nomic-embed-text` via Ollama) | Re-embeda todos os documentos a cada pergunta |
| 06 | [Índice vetorial persistente](06-vector-database/) | Separar **indexação** (uma vez) de **busca** (a cada pergunta) | Varredura linear; o ranking semântico ainda erra em alguns casos |
| 07 | Busca híbrida *(em andamento)* | BM25 + embeddings combinados com Reciprocal Rank Fusion | — |

### 01 · Busca por palavras-chave
Tokeniza a pergunta, remove stop words e conta quantos termos aparecem em cada documento. É o baseline mais simples possível. A busca usa `text.includes(word)`, então "vip" casaria com qualquer palavra que contenha "vip". Esse é o primeiro problema que a etapa seguinte resolve com tokenização no documento também.

### 02 · TF-IDF
```
TF-IDF(t, d) = TF(t, d) × [ ln((N + 1) / (DF(t) + 1)) + 1 ]
```
"clientes" aparece em quase todos os documentos e por isso recebe IDF baixo. "cashback" e "vip" passam a pesar mais. A consulta `"benefícios para jogadores especiais"` não retorna nada, o que mostra o limite da busca lexical.

### 03 · BM25
```
score(d, q) = Σ IDF(t) · tf·(k1 + 1) / (tf + k1·(1 − b + b·|d|/avgdl))      k1 = 1.5, b = 0.75
IDF(t)      = ln(1 + (N − df + 0.5) / (df + 0.5))
```
O corpus inclui de propósito um documento spam (`"VIP cashback cashback cashback cashback cashback"`). O BM25 não elimina o ganho da repetição, mas reduz o ganho marginal de cada repetição a mais, comparado ao TF-IDF.

### 04 · Vetores manuais e cosseno
Vetores de 3 dimensões criados à mão (`vip`, `premium`, `deposito`, `cashback`) para enxergar a matemática sem nenhum modelo no meio. Cosseno ≈ 1 significa mesma direção, ≈ 0 ortogonal e ≈ −1 oposto. **Similaridade não é probabilidade de acerto.**

### 05 · Embeddings reais com Ollama
Os mesmos documentos agora são embedados pelo `nomic-embed-text` (768 dimensões). Para a pergunta *"Quais vantagens existem para jogadores especiais?"*, o documento *"Jogadores premium possuem benefícios exclusivos"* ficou em 1º (cosseno ≈ 0,72), sem nenhuma palavra em comum relevante com a pergunta. É isso que a busca lexical não conseguia fazer.

### 06 · Índice vetorial persistente
- [`indexar.js`](06-vector-database/indexar.js) lê [`documentos.json`](06-vector-database/documentos.json), gera embeddings com o prefixo `search_document:` e grava `database.json`.
- [`buscar.js`](06-vector-database/buscar.js) carrega o índice, embeda **só a pergunta** (prefixo `search_query:`) e retorna o Top-K por cosseno.

O `nomic-embed-text` foi treinado com prefixos de tarefa diferentes para documento e consulta. Usar o prefixo certo em cada lado faz parte do contrato do modelo.

---

## Experimento: quando o ranking semântico erra

Consulta: *"Quero recuperar jogadores que pararam de apostar"*. Documento esperado: **ID 5**, *"Clientes inativos recebem campanhas de reativação"*.

| Posição | ID | Documento | Cosseno |
|--------|----|-----------|---------|
| 1 | 3 | Jogadores premium possuem benefícios exclusivos. | 0,6669 |
| 2 | **5** | **Clientes inativos recebem campanhas de reativação.** | 0,6233 |
| 3 | 1 | Clientes VIP recebem cashback de 10%. | 0,5437 |

**Recall@1 = 0, Recall@2 = 1.** O documento certo foi recuperado, mas não em primeiro. Provavelmente o modelo deu peso à palavra "jogadores", presente na pergunta e no ID 3, mais do que ao conceito "pararam de apostar ≈ inativos". Esse resultado motiva duas próximas etapas: **busca híbrida** (o sinal lexical ajuda a desempatar) e **avaliação com métricas**, em vez de só olhar exemplos.

> Os scores variam conforme versão do modelo e ambiente; os números acima são de uma execução real, não garantidos.

---

## Como rodar

**Pré-requisitos**
- Node.js 18+ (usa `fetch` nativo; sem dependências npm)
- [Ollama](https://ollama.com) rodando localmente, a partir da etapa 05

```bash
ollama pull nomic-embed-text

# Lexical (não precisam de Ollama)
node 01-keyword-search/rag.js
node 02-tfidf/tfidf.js
node 03-bm25/bm25.js
node 04-embeddings/embeddings.js

# Vetorial
node 05-real-embeddings/real-embeddings.js
node 06-vector-database/indexar.js        # gera database.json
node 06-vector-database/buscar.js "Quero recuperar jogadores que pararam de apostar"
```

---

## Roadmap

- [x] 01 · Keyword search
- [x] 02 · TF-IDF
- [x] 03 · BM25
- [x] 04 · Vetores manuais e similaridade de cosseno
- [x] 05 · Embeddings reais (Ollama + `nomic-embed-text`)
- [x] 06 · Índice vetorial persistente (indexação × busca)
- [ ] 07 · Busca híbrida: BM25 + embeddings com Reciprocal Rank Fusion (RRF)
- [ ] 08 · Avaliação: Recall@K, Precision@K e MRR sobre consultas rotuladas
- [ ] 09 · PostgreSQL + pgvector e índices aproximados (HNSW)
- [ ] 10 · Geração com LLM: prompt com contexto recuperado, citação de fontes e avaliação das respostas

## Decisões de projeto

- **Sem frameworks**: o objetivo é entender o mecanismo, não montar uma integração.
- **Um arquivo por etapa**, autocontido e executável isoladamente, mesmo que isso repita código (tokenizador, cosseno). A repetição é proposital: cada etapa pode ser lida sozinha.
- **Corpus pequeno e controlado**, em português, com casos construídos para expor a limitação de cada técnica (spam de termos no BM25, sinônimos na busca vetorial).
- **Modelo local** (Ollama), sem chave de API e sem custo, reproduzível por qualquer pessoa.

## Referências

- Robertson & Zaragoza, *The Probabilistic Relevance Framework: BM25 and Beyond* (2009)
- [nomic-embed-text](https://ollama.com/library/nomic-embed-text) e seus prefixos de tarefa
- Cormack, Clarke & Büttcher, *Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods* (2009)
- [pgvector](https://github.com/pgvector/pgvector)

## Licença

[MIT](LICENSE)
