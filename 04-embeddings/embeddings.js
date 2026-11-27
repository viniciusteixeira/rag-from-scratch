const vetores = {
    vip: [0.9, 0.8, 0.1],
    premium: [0.8, 0.9, 0.1],
    deposito: [0.1, 0.2, 0.9],
    cashback: [0.7, 0.8, 0.2]
  };
  
  function similaridadeCosseno(a, b) {
    let produto = 0;
    let normaA = 0;
    let normaB = 0;
  
    for (let i = 0; i < a.length; i++) {
      produto += a[i] * b[i];
  
      normaA += a[i] ** 2;
      normaB += b[i] ** 2;
    }
  
    return produto / (
      Math.sqrt(normaA) * Math.sqrt(normaB)
    );
  }
  
  //busca por similaridade vetorial!

  function buscarMaisSimilar(palavra) {
    const vetor = vetores[palavra];
  
    if (!vetor) {
      return "Palavra não encontrada";
    }
  
    const resultados = Object.entries(vetores)
      .filter(([nome]) => nome !== palavra)
      .map(([nome, outroVetor]) => {
        return {
          palavra: nome,
          score: similaridadeCosseno(vetor, outroVetor)
        };
      })
      .sort((a, b) => b.score - a.score);
  
    return resultados[0];
}

  console.log(buscarMaisSimilar("vip"));
