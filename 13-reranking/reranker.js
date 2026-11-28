/**
 * Etapa 13 — Reranking (Stage 2 Retrieval)
 *
 * Por que Reranking?
 * - Stage 1 (BM25 + Embeddings / Bi-Encoder): rápido para recuperar Top-K candidatos,
 *   mas compara vetores gerados separadamente (pergunta isolada vs documento isolado),
 *   perdendo interações finas entre termos da pergunta e do trecho.
 * - Stage 2 (Reranker): recebe o par (pergunta, documento) juntos, permitindo atenção
 *   cruzada completa para julgar relevância real.
 *
 * Custos e Limitações desta abordagem (LLM-as-Reranker local):
 * 1. Latência O(K): exige 1 chamada ao LLM por candidato; inviável rodar sobre toda a base.
 * 2. Custo computacional: muito maior que cosseno ou BM25 em memória.
 * 3. Sensibilidade de prompt/modelo: LLMs pequenos (3B) podem variar com formato do prompt;
 *    em produção com alto volume, prefira cross-encoders dedicados (ex.: bge-reranker-v2-m3)
 *    ou APIs especializadas (ex.: Cohere Rerank).
 * 4. Desacoplamento: nunca reutilizamos o score da etapa 1 como pontuação do reranker.
 */

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const URL = `${OLLAMA_BASE_URL}/api/generate`;
const MODEL = process.env.OLLAMA_CHAT_MODEL || "llama3.2:3b";

function extrairAvaliacao(textoResposta) {
  const limpo = (textoResposta || "").trim();

  // Tenta extrair objeto JSON diretamente
  const matchJson = limpo.match(/\{[\s\S]*?\}/);
  if (matchJson) {
    try {
      const parsed = JSON.parse(matchJson[0]);
      const scoreBruto = Number(parsed.score);
      if (Number.isFinite(scoreBruto)) {
        return {
          score: Math.max(0, Math.min(10, scoreBruto)),
          motivo: typeof parsed.motivo === "string" ? parsed.motivo.trim() : ""
        };
      }
    } catch {
      // Fallback para regex abaixo
    }
  }

  // Fallback: procura nota numérica explícita (0..10)
  const matchNota = limpo.match(/\b(10(?:\.0+)?|[0-9](?:[.,][0-9]+)?)\b/);
  const score = matchNota ? Number(matchNota[1].replace(",", ".")) : 0;

  return {
    score: Number.isFinite(score) ? Math.max(0, Math.min(10, score)) : 0,
    motivo: limpo.slice(0, 120)
  };
}

/**
 * Avalia independentemente a relevância de um único candidato para a pergunta.
 */
async function avaliarRelevancia(pergunta, candidato, opcoes = {}) {
  const url = opcoes.ollamaUrl ? `${opcoes.ollamaUrl}/api/generate` : URL;
  const model = opcoes.model || MODEL;
  const texto = candidato.texto ?? candidato.content ?? candidato.text ?? "";

  const prompt = `
Você é um avaliador de relevância para sistemas de busca (reranker).
Avalie o quanto o TRECHO abaixo responde ou é diretamente útil para a PERGUNTA.

Escala de pontuação (0 a 10):
- 0 a 2: Sem relação ou assunto diferente.
- 3 a 5: Menciona palavras parecidas ou tema amplo, mas não responde à pergunta.
- 6 a 8: Parcialmente relevante ou relacionado ao mesmo conceito.
- 9 a 10: Responde diretamente à pergunta ou trata exatamente do mesmo conceito/sinônimo (ex: "pararam de apostar" = "clientes inativos / reativação").

PERGUNTA:
${pergunta}

TRECHO:
${texto}

Responda APENAS com um JSON válido no formato:
{"score": <numero de 0 a 10>, "motivo": "<explicacao curta em ate 15 palavras>"}
`.trim();

  const timeoutMs = opcoes.timeoutMs ?? 20000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const signal = opcoes.signal
    ? AbortSignal.any([opcoes.signal, controller.signal])
    : controller.signal;

  try {
    const resposta = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: "json",
        options: {
          temperature: 0,
          num_predict: 100
        }
      }),
      signal
    });

    if (!resposta.ok) {
      throw new Error(`Erro Ollama no reranker: ${resposta.status}`);
    }

    const dados = await resposta.json();
    return extrairAvaliacao(dados.response);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reordena candidatos do Stage 1 usando avaliação independente de relevância.
 * @param {string} pergunta
 * @param {Array} candidatos
 * @param {Object} opcoes
 */
async function rerank(pergunta, candidatos, opcoes = {}) {
  if (!Array.isArray(candidatos) || candidatos.length === 0) {
    return [];
  }

  const topN = opcoes.topN ?? candidatos.length;
  const scoreFn = opcoes.scoreFn || ((q, doc) => avaliarRelevancia(q, doc, opcoes));

  const avaliados = [];

  for (let i = 0; i < candidatos.length; i++) {
    const doc = candidatos[i];
    const inicioMs = Date.now();
    const avaliacao = await scoreFn(pergunta, doc);

    avaliados.push({
      ...doc,
      initialRank: i + 1,
      initialScore: doc.score ?? null,
      rerankScore: Number(avaliacao.score.toFixed(2)),
      rerankReason: avaliacao.motivo,
      rerankLatencyMs: Date.now() - inicioMs
    });
  }

  // Em caso de empate exato no rerankScore, preserva a ordem do Stage 1
  avaliados.sort((a, b) => {
    if (b.rerankScore !== a.rerankScore) {
      return b.rerankScore - a.rerankScore;
    }
    return a.initialRank - b.initialRank;
  });

  return avaliados.slice(0, topN).map((doc, idx) => ({
    ...doc,
    rerankRank: idx + 1,
    rankDelta: doc.initialRank - (idx + 1)
  }));
}

function compararRankings(antes, depois) {
  return depois.map(item => ({
    id: item.id,
    antesPos: item.initialRank,
    depoisPos: item.rerankRank,
    delta: item.rankDelta > 0 ? `+${item.rankDelta}` : `${item.rankDelta}`,
    scoreStage1: item.initialScore !== null ? Number(item.initialScore.toFixed(5)) : null,
    rerankScore: item.rerankScore,
    texto: (item.texto ?? item.content ?? "").slice(0, 55),
    motivo: item.rerankReason.slice(0, 45)
  }));
}

module.exports = {
  rerank,
  avaliarRelevancia,
  extrairAvaliacao,
  compararRankings
};
