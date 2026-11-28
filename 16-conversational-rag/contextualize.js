const { generateText } = require("./llm");

const MAX_MESSAGE_CHARS = 400;

function formatHistory(history) {
  return history
    .map(message => {
      const speaker = message.role === "user" ? "User" : "Assistant";
      return `${speaker}: ${message.content.slice(0, MAX_MESSAGE_CHARS)}`;
    })
    .join("\n");
}

/**
 * Builds the prompt that turns a follow-up question into a standalone search query.
 * Example: history about "saques", follow-up "E o prazo?" -> "Qual o prazo para saques?"
 */
function buildContextualizationPrompt(question, history) {
  return `You rewrite follow-up questions into standalone search queries.

Rules:
- Use the conversation history only to resolve references (pronouns, "e o prazo?", "eles", "isso").
- Keep the user's intent. Do not answer the question.
- Write the query in Portuguese, in one line, without explanations.
- If the question is already standalone, return it unchanged.

Conversation history:
${formatHistory(history)}

Follow-up question: ${question}
Standalone query:`;
}

/**
 * Returns a standalone question. Without history there is nothing to resolve,
 * so we skip the LLM call entirely.
 */
async function contextualizeQuestion(question, history, options = {}) {
  if (!history.length) {
    return question;
  }

  const rewritten = await generateText(
    buildContextualizationPrompt(question, history),
    options
  );

  const firstLine = rewritten.split("\n")[0] || "";
  const cleaned = firstLine.replace(/^["']|["']$/g, "").trim();

  return cleaned || question;
}

module.exports = {
  contextualizeQuestion,
  buildContextualizationPrompt
};
