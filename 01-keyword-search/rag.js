const documents = [
    {
      id: 1,
      text: "Clientes VIP recebem cashback de 10%."
    },
    {
      id: 2,
      text: "O saque pode levar até 24 horas."
    },
    {
      id: 3,
      text: "Clientes inativos recebem campanhas de reativação."
    },
    {
      id: 4,
      text: "O depósito mínimo é de 20 reais."
    },
    {
      id: 5,
      text: "O programa de fidelidade oferece pontos por apostas."
    }
  ];
  
  function search(query) {
    const stopWords = ["o", "a", "os", "as", "qual", "de", "do", "da"];
    const words = query
      .toLowerCase()
      .match(/\p{L}+/gu).filter(word => !stopWords.includes(word)) || [];
  
    return documents
      .map(doc => {
        const text = doc.text.toLowerCase();
  
        const score = words.filter(
          word => text.includes(word)
        ).length;
  
        return { ...doc, score };
      })
      .filter(doc => doc.score > 0)
      .sort((a, b) => b.score - a.score);
  }
  
  console.log(search("Qual o cashback VIP?"));
