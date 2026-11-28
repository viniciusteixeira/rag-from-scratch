/**
 * Deterministic retrieval metrics. Same input always gives the same output.
 *
 * A retrieved item is relevant when its (source, page) pair matches one of the
 * relevant entries in the dataset. Corpus items without a page use page "".
 */

function relevanceKey(source, pagina) {
  return `${source}#${pagina ?? ""}`;
}

function relevantKeys(relevant) {
  return new Set(relevant.map(r => relevanceKey(r.source, r.pagina)));
}

function isRelevant(doc, relevant) {
  return relevantKeys(relevant).has(relevanceKey(doc.documento, doc.pagina));
}

/** Share of the top-K results that are relevant (denominator is K). */
function precisionAtK(retrieved, relevant, k) {
  const topK = retrieved.slice(0, k);
  const hits = topK.filter(doc => isRelevant(doc, relevant)).length;
  return hits / k;
}

/** Share of the relevant items that appear in the top-K (counted per distinct source/page). */
function recallAtK(retrieved, relevant, k) {
  const totalRelevant = relevantKeys(relevant).size;
  if (totalRelevant === 0) return 0;

  const found = new Set(
    retrieved
      .slice(0, k)
      .filter(doc => isRelevant(doc, relevant))
      .map(doc => relevanceKey(doc.documento, doc.pagina))
  );

  return found.size / totalRelevant;
}

/** 1 / position of the first relevant item, or 0 when none is retrieved. */
function reciprocalRank(retrieved, relevant) {
  const index = retrieved.findIndex(doc => isRelevant(doc, relevant));
  return index === -1 ? 0 : 1 / (index + 1);
}

function mean(values) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

module.exports = {
  relevanceKey,
  isRelevant,
  precisionAtK,
  recallAtK,
  reciprocalRank,
  mean
};
