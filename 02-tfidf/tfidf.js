const documentos = [
    { id: 1, texto: "Clientes VIP recebem cashback de 10%." },
    { id: 2, texto: "Clientes VIP possuem atendimento exclusivo." },
    { id: 3, texto: "Clientes podem realizar saques diariamente." },
    { id: 4, texto: "O cashback é liberado após o depósito." },
    { id: 5, texto: "Clientes recebem bônus de fidelidade." }
  ];
  
  const stopWords = [
    "o", "a", "os", "as", "de", "do",
    "da", "dos", "das", "qual", "é",
    "um", "uma"
  ];
  
  function tokenizar(texto) {
    return (texto.toLowerCase().match(/\p{L}+/gu) || [])
      .filter(palavra => !stopWords.includes(palavra));
  }

  function calcularIDF(palavra){
    const totalDocumentos = documentos.length;
    const documentosComPalavra = documentos.filter(doc =>{
        const palavras = tokenizar(doc.texto);
        return palavras.includes(palavra);
    }).length;

    return Math.log((totalDocumentos + 1) / (documentosComPalavra + 1)) + 1;
  }

  function buscar(pergunta, limit = 10) {
    const palavrasBusca = tokenizar(pergunta);
  
    const resultados = documentos.map(doc => {
      const palavrasDocumento = tokenizar(doc.texto);
  
      let score = 0;
  
      for (const palavra of palavrasBusca) {
        const tf = palavrasDocumento.filter(
          p => p === palavra
        ).length;
  
        const idf = calcularIDF(palavra);
  
        score += tf * idf;
      }
  
      return {
        id: doc.id,
        texto: doc.texto,
        score: Number(score.toFixed(2))
      };
    });
  
    return resultados
      .filter(doc => doc.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
  }
  
//   console.table(buscar("Qual o cashback dos clientes VIP?"));
//   console.log("Clientes:", calcularIDF("clientes"));
//   console.log("VIP:", calcularIDF("vip"));
//   console.log("Cashback:", calcularIDF("cashback"));
console.table(buscar("cashback vip",2));

console.table(buscar("atendimento exclusivo"));

console.table(buscar("benefícios para jogadores especiais"));