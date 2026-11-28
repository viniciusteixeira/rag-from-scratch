const fs = require("fs/promises");
const path = require("path");

const dataset = require("./dataset.json");
const { buscarVetorial, buscarHibrido } = require("../14-pgvector/buscar");
const { rerank } = require("../13-reranking/reranker");
const { buildAnswerPrompt } = require("../16-conversational-rag/rag");
const { generateText } = require("../16-conversational-rag/llm");
const { closePool } = require("../14-pgvector/db");
const {
  precisionAtK,
  recallAtK,
  reciprocalRank,
  mean
} = require("./metrics");
const {
  judgeContextRelevance,
  judgeFaithfulness,
  judgeAnswerRelevance
} = require("./judge");

const K = 3;
const RERANK_CANDIDATES = 5;

// Each strategy maps a question to a ranked list of chunks.
const STRATEGIES = {
  vector: question => buscarVetorial(question, K),
  hybrid: question => buscarHibrido(question, K),
  "hybrid+rerank": async question => {
    const candidates = await buscarHibrido(question, RERANK_CANDIDATES);
    return rerank(question, candidates, { topN: K });
  }
};

function withRefs(docs) {
  return docs.map((doc, index) => ({ ...doc, ref: index + 1 }));
}

function emptyAccumulator() {
  return {
    precision: [],
    recall: [],
    mrr: [],
    contextRelevance: [],
    faithfulness: [],
    answerRelevance: []
  };
}

async function evaluateItem(item, retrieved, useJudge, accumulator) {
  accumulator.precision.push(precisionAtK(retrieved, item.relevant, K));
  accumulator.recall.push(recallAtK(retrieved, item.relevant, K));
  accumulator.mrr.push(reciprocalRank(retrieved, item.relevant));

  if (!useJudge) return;

  const context = retrieved.map(doc => doc.texto).join("\n\n");
  const prompt = buildAnswerPrompt({
    question: item.question,
    standaloneQuestion: item.question,
    history: [],
    sources: withRefs(retrieved)
  });
  const answer = await generateText(prompt);

  accumulator.contextRelevance.push(await judgeContextRelevance(item.question, context));
  accumulator.faithfulness.push(await judgeFaithfulness(answer, context));
  accumulator.answerRelevance.push(
    await judgeAnswerRelevance(item.question, answer, item.expectedAnswer)
  );
}

function summarize(accumulator) {
  return {
    "Precision@3": mean(accumulator.precision),
    "Recall@3": mean(accumulator.recall),
    MRR: mean(accumulator.mrr)
  };
}

function summarizeJudge(accumulator) {
  return {
    "Context Relevance": mean(accumulator.contextRelevance),
    Faithfulness: mean(accumulator.faithfulness),
    "Answer Relevance": mean(accumulator.answerRelevance)
  };
}

const fmt = value => Number(value.toFixed(3));

async function main() {
  const useJudge = !process.argv.includes("--no-judge");
  const accumulators = Object.fromEntries(
    Object.keys(STRATEGIES).map(name => [name, emptyAccumulator()])
  );
  const perQuestion = [];

  console.log("\n==================================");
  console.log("        RAG EVALUATION");
  console.log("==================================");
  console.log(`Perguntas: ${dataset.length} | K = ${K} | LLM-juiz: ${useJudge ? "sim" : "não"}`);

  for (const item of dataset) {
    console.log(`\n- ${item.id}: ${item.question}`);

    for (const [name, retrieve] of Object.entries(STRATEGIES)) {
      const retrieved = await retrieve(item.question);
      await evaluateItem(item, retrieved, useJudge, accumulators[name]);

      const hit = retrieved.slice(0, K).some(doc =>
        item.relevant.some(r => doc.documento === r.source && (r.pagina == null || String(doc.pagina) === String(r.pagina)))
      );
      perQuestion.push({
        id: item.id,
        strategy: name,
        hitAtK: hit,
        top: retrieved.slice(0, K).map(doc => `${doc.documento}${doc.pagina ? ` p.${doc.pagina}` : ""}`)
      });
      console.log(`  ${name.padEnd(15)} ${hit ? "acertou" : "errou  "} top-${K}: ${perQuestion.at(-1).top.join(" | ")}`);
    }
  }

  const deterministic = {};
  const judged = {};
  for (const [name, accumulator] of Object.entries(accumulators)) {
    deterministic[name] = summarize(accumulator);
    if (useJudge) judged[name] = summarizeJudge(accumulator);
  }

  console.log("\n==================================");
  console.log("  MÉTRICAS DETERMINÍSTICAS (exatas)");
  console.log("==================================");
  console.table(
    Object.fromEntries(Object.entries(deterministic).map(([name, values]) => [name, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, fmt(v)]))]))
  );

  if (useJudge) {
    console.log("\n==================================");
    console.log("  LLM-JUIZ (estimativas, não exatas)");
    console.log("==================================");
    console.table(
      Object.fromEntries(Object.entries(judged).map(([name, values]) => [name, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, fmt(v)]))]))
    );
  }

  const outputDir = path.join(__dirname, "results");
  await fs.mkdir(outputDir, { recursive: true });
  const outputFile = path.join(outputDir, "latest.json");
  await fs.writeFile(
    outputFile,
    JSON.stringify({ generatedAt: new Date().toISOString(), k: K, useJudge, deterministic, judged, perQuestion }, null, 2)
  );
  console.log(`\nRelatório salvo em ${path.relative(process.cwd(), outputFile)}`);

  await closePool();
}

if (require.main === module) {
  main().catch(async err => {
    console.error("Erro na avaliação:", err.message);
    await closePool();
    process.exitCode = 1;
  });
}

module.exports = { STRATEGIES, K };
