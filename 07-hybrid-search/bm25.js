const stopWords = [
    "o", "a", "os", "as", "de", "do",
    "da", "dos", "das", "qual", "é",
    "um", "uma", "que", "para"
  ];
  
  function tokenizar(texto) {
    return (texto.toLowerCase().match(/\p{L}+/gu) || [])
      .filter(palavra => !stopWords.includes(palavra));
  }
  
  function calcularBM25(pergunta, documentos) {
    const k1 = 1.5;
    const b = 0.75;
  
    const N = documentos.length;
  
    if (N === 0) return [];
  
  const documentosTokenizados = documentos.map(doc => ({
    ...doc,
    palavras: tokenizar(doc.texto ?? doc.text ?? "")
  }));

  const tamanhoMedio = documentosTokenizados.reduce(
    (total, doc) => total + doc.palavras.length,
    0
  ) / N;

  if (tamanhoMedio === 0) {
    return documentos.map(doc => ({ id: doc.id, score: 0 }));
  }
  
    const palavrasBusca = [...new Set(tokenizar(pergunta))];
  
    return documentosTokenizados.map(doc => {
      let score = 0;
  
      for (const palavra of palavrasBusca) {
        const tf = doc.palavras.filter(
          p => p === palavra
        ).length;
  
        if (tf === 0) continue;
  
        const df = documentosTokenizados.filter(
          d => d.palavras.includes(palavra)
        ).length;
  
        const idf = Math.log(
          1 + (N - df + 0.5) / (df + 0.5)
        );
  
        const numerador = tf * (k1 + 1);
  
        const denominador = tf + k1 * (
          1 - b + b * (doc.palavras.length / tamanhoMedio)
        );
  
        score += idf * (numerador / denominador);
      }
  
      return {
        id: doc.id,
        score
      };
    });
  }
  
  module.exports = { calcularBM25 };