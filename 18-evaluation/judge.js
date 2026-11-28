const { generateText } = require("../16-conversational-rag/llm");

/**
 * LLM-as-judge metrics.
 *
 * IMPORTANT: these are model estimates, not exact measurements. They depend on the
 * judge model, the prompt and the sampling. Use them as a qualitative signal and
 * report them separately from the deterministic retrieval metrics.
 * Each judge returns a binary score (0 or 1) to reduce noise from fine-grained scales.
 */

const JUDGE_OPTIONS = { temperature: 0, num_predict: 40 };

function parseScore(raw) {
  const match = raw.match(/\{[\s\S]*?\}/);
  if (!match) return null;

  try {
    const score = Number(JSON.parse(match[0]).score);
    return score === 0 || score === 1 ? score : null;
  } catch {
    return null;
  }
}

async function runJudge(prompt, signal) {
  const raw = await generateText(prompt, {
    signal,
    format: "json",
    options: JUDGE_OPTIONS
  });

  const score = parseScore(raw);
  if (score === null) {
    throw new Error(`Juiz não retornou score válido: ${raw.slice(0, 120)}`);
  }
  return score;
}

/** Does the retrieved context contain what is needed to answer the question? */
function judgeContextRelevance(question, context, signal) {
  return runJudge(
    `You evaluate retrieval quality.
Does the CONTEXT contain the information needed to answer the QUESTION?
Reply only with JSON: {"score": 1} if yes, {"score": 0} if no.

QUESTION: ${question}

CONTEXT:
${context}`,
    signal
  );
}

/** Is every factual claim in the answer supported by the context? */
function judgeFaithfulness(answer, context, signal) {
  return runJudge(
    `You evaluate faithfulness.
Is every factual claim in the ANSWER supported by the CONTEXT?
Reply only with JSON: {"score": 1} if fully supported, {"score": 0} otherwise.

CONTEXT:
${context}

ANSWER:
${answer}`,
    signal
  );
}

/** Does the answer address the question, consistently with the reference answer? */
function judgeAnswerRelevance(question, answer, expectedAnswer, signal) {
  return runJudge(
    `You evaluate answer relevance.
Does the ANSWER address the QUESTION, consistently with the REFERENCE answer?
Reply only with JSON: {"score": 1} if yes, {"score": 0} if no.

QUESTION: ${question}

REFERENCE ANSWER: ${expectedAnswer}

ANSWER:
${answer}`,
    signal
  );
}

module.exports = {
  parseScore,
  judgeContextRelevance,
  judgeFaithfulness,
  judgeAnswerRelevance
};
