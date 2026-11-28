const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const URL = `${OLLAMA_BASE_URL}/api/embed`;
const MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";

/**
 * Gera embeddings em lote via Ollama (/api/embed).
 * Utiliza o prefixo de tarefa `search_document:` esperado pelo nomic-embed-text.
 */
async function gerarEmbeddings(textos, options = {}) {
  const url = options.ollamaUrl ? `${options.ollamaUrl}/api/embed` : URL;
  const model = options.model || MODEL;

  if (!Array.isArray(textos) || textos.length === 0) {
    return [];
  }

  const resposta = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input: textos.map(t => `search_document: ${t}`)
    }),
    signal: options.signal
  });

  if (!resposta.ok) {
    throw new Error(`Erro Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();

  if (!Array.isArray(dados.embeddings) || dados.embeddings.length !== textos.length) {
    throw new Error("Quantidade de embeddings retornada pelo Ollama é inválida");
  }

  return dados.embeddings;
}

async function embedding(texto, options = {}) {
  const [vetor] = await gerarEmbeddings([texto], options);
  return vetor;
}

function similaridade(a, b) {
  if (!a || !b || a.length !== b.length) {
    throw new Error("Vetores com dimensões incompatíveis");
  }

  let produto = 0;
  let normaA = 0;
  let normaB = 0;

  for (let i = 0; i < a.length; i++) {
    produto += a[i] * b[i];
    normaA += a[i] ** 2;
    normaB += b[i] ** 2;
  }

  const divisor = Math.sqrt(normaA) * Math.sqrt(normaB);

  return divisor === 0 ? 0 : produto / divisor;
}

/**
 * Garante que nenhum segmento individual ultrapasse `maxChunkSize`.
 * Se ultrapassar, subdivide por sentenças e, em último caso, por palavras.
 */
function limitarTamanhoSegmento(texto, maxChunkSize) {
  if (!maxChunkSize || texto.length <= maxChunkSize) {
    return [texto];
  }

  const sentencas = texto
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);

  const partes = [];
  let atual = "";

  const empurrarPorPalavras = bloco => {
    const palavras = bloco.split(/\s+/);
    let linha = "";
    for (const palavra of palavras) {
      if ((linha + " " + palavra).trim().length > maxChunkSize) {
        if (linha) partes.push(linha.trim());
        linha = palavra.length > maxChunkSize ? palavra.slice(0, maxChunkSize) : palavra;
      } else {
        linha = (linha + " " + palavra).trim();
      }
    }
    if (linha) partes.push(linha.trim());
  };

  for (const sentenca of sentencas) {
    if (sentenca.length > maxChunkSize) {
      if (atual) {
        partes.push(atual);
        atual = "";
      }
      empurrarPorPalavras(sentenca);
      continue;
    }

    const candidato = atual ? `${atual} ${sentenca}` : sentenca;
    if (candidato.length > maxChunkSize) {
      if (atual) partes.push(atual);
      atual = sentenca;
    } else {
      atual = candidato;
    }
  }

  if (atual) partes.push(atual);

  return partes;
}

function segmentarTexto(texto, maxChunkSize, splitBy = "auto") {
  if (!texto || !texto.trim()) return [];

  let blocos;
  if (splitBy === "sentence") {
    blocos = texto.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  } else {
    blocos = texto.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    if (splitBy === "auto" && blocos.length === 1 && blocos[0].length > maxChunkSize) {
      blocos = texto.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
    }
  }

  return blocos.flatMap(bloco => limitarTamanhoSegmento(bloco, maxChunkSize));
}

/**
 * Versão detalhada com threshold configurável, limite máximo de tamanho e preservação de metadados.
 */
async function semanticChunkingDetalhado(entrada, opcoes = {}) {
  const texto = typeof entrada === "string" ? entrada : entrada?.texto || "";
  const metadataBase =
    typeof entrada === "object" && entrada !== null
      ? { ...(entrada.metadata || {}) }
      : {};

  if (typeof entrada === "object" && entrada !== null) {
    if (entrada.documento && !metadataBase.documento) metadataBase.documento = entrada.documento;
    if (entrada.source && !metadataBase.source) metadataBase.source = entrada.source;
    if (entrada.pagina !== undefined && metadataBase.pagina === undefined) {
      metadataBase.pagina = entrada.pagina;
    }
  }

  const threshold = opcoes.threshold ?? opcoes.limite ?? 0.65;
  const maxChunkSize = opcoes.maxChunkSize ?? 800;
  const splitBy = opcoes.splitBy ?? "auto";
  const embedFn = opcoes.embedBatch || (texts => gerarEmbeddings(texts, opcoes));

  if (threshold < -1 || threshold > 1) {
    throw new Error("Threshold deve estar entre -1 e 1");
  }
  if (maxChunkSize <= 0) {
    throw new Error("maxChunkSize deve ser maior que zero");
  }

  const segmentos = segmentarTexto(texto, maxChunkSize, splitBy);
  if (!segmentos.length) return [];

  const vetores = await embedFn(segmentos);

  const chunks = [];
  let atual = segmentos[0];
  let segmentosNoChunk = 1;
  let scoresInternos = [];
  let motivoInicio = "inicio";

  for (let i = 1; i < segmentos.length; i++) {
    const score = similaridade(vetores[i - 1], vetores[i]);
    const candidato = `${atual}\n\n${segmentos[i]}`;
    const excedeTamanho = candidato.length > maxChunkSize;
    const mudancaSemantica = score < threshold;

    if (mudancaSemantica || excedeTamanho) {
      chunks.push({
        index: chunks.length,
        texto: atual,
        tamanho: atual.length,
        segmentos: segmentosNoChunk,
        motivoInicio,
        motivoCorte: mudancaSemantica ? "mudanca_semantica" : "tamanho_maximo",
        similaridadeCorte: Number(score.toFixed(4)),
        similaridadeMediaInterna: scoresInternos.length
          ? Number((scoresInternos.reduce((a, b) => a + b, 0) / scoresInternos.length).toFixed(4))
          : null,
        metadata: {
          ...metadataBase,
          chunkIndex: chunks.length
        }
      });

      atual = segmentos[i];
      segmentosNoChunk = 1;
      scoresInternos = [];
      motivoInicio = mudancaSemantica ? "mudanca_semantica" : "tamanho_maximo";
    } else {
      atual = candidato;
      segmentosNoChunk++;
      scoresInternos.push(score);
    }
  }

  chunks.push({
    index: chunks.length,
    texto: atual,
    tamanho: atual.length,
    segmentos: segmentosNoChunk,
    motivoInicio,
    motivoCorte: "fim_documento",
    similaridadeCorte: null,
    similaridadeMediaInterna: scoresInternos.length
      ? Number((scoresInternos.reduce((a, b) => a + b, 0) / scoresInternos.length).toFixed(4))
      : null,
    metadata: {
      ...metadataBase,
      chunkIndex: chunks.length
    }
  });

  return chunks;
}

/**
 * Mantém a assinatura simples original de `semanticChunking(texto, limite = 0.65)`,
 * retornando array de strings, agora também aceitando opções extras como 2º argumento.
 */
async function semanticChunking(texto, limiteOuOpcoes = 0.65) {
  const opcoes =
    typeof limiteOuOpcoes === "number"
      ? { threshold: limiteOuOpcoes }
      : limiteOuOpcoes;

  const chunks = await semanticChunkingDetalhado(texto, opcoes);
  return chunks.map(chunk => chunk.texto);
}

// Teste executável preservado
async function main() {
  const texto = `
Clientes VIP recebem cashback de 10%.

Jogadores premium possuem benefícios exclusivos.

O depósito mínimo é de 20 reais.

Os saques são processados em até 24 horas.

Clientes inativos recebem campanhas de reativação.
`;

  const chunks = await semanticChunking(texto, {
    threshold: 0.65,
    maxChunkSize: 800
  });

  console.log(`\nChunks gerados: ${chunks.length}`);

  chunks.forEach((chunk, i) => {
    console.log(`\nCHUNK ${i + 1}`);
    console.log(chunk);
  });
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = {
  semanticChunking,
  semanticChunkingDetalhado,
  gerarEmbeddings,
  embedding,
  similaridade,
  segmentarTexto
};
