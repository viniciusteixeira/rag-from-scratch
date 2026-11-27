const OLLAMA_URL = "http://localhost:11434/api/embed";
const MODEL = "nomic-embed-text";

async function gerarEmbedding(texto) {
  const resposta = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: MODEL,
      input: texto
    })
  });

  if (!resposta.ok) {
    throw new Error(`Erro Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();

  return dados.embeddings[0];
}

function similaridadeCosseno(a, b) {
    let produto = 0;
    let normaA = 0;
    let normaB = 0;
  
    for (let i = 0; i < a.length; i++) {
      produto += a[i] * b[i];
      normaA += a[i] ** 2;
      normaB += b[i] ** 2;
    }
  
    const denominador = Math.sqrt(normaA) * Math.sqrt(normaB);
  
    return denominador === 0 ? 0 : produto / denominador;
  }

  async function main() {
    const documentos = [
      {
        id: 1,
        texto: "Clientes VIP recebem cashback de 10%."
      },
      {
        id: 2,
        texto: "O depósito mínimo é de 20 reais."
      },
      {
        id: 3,
        texto: "Jogadores premium possuem benefícios exclusivos."
      },
      {
        id: 4,
        texto: "Os saques são processados em até 24 horas."
      }
    ];
  
    const pergunta = "Quais vantagens existem para jogadores especiais?";
  
    console.log("Gerando embeddings dos documentos...");
  
    const textos = documentos.map(doc => doc.texto);
  
    const resposta = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        input: [...textos, pergunta]
      })
    });
  
    if (!resposta.ok) {
      throw new Error(`Erro Ollama: ${resposta.status}`);
    }
  
    const dados = await resposta.json();
  
    const vetores = dados.embeddings;
    const vetorPergunta = vetores[vetores.length - 1];
  
    const resultados = documentos.map((doc, index) => {
      const score = similaridadeCosseno(
        vetorPergunta,
        vetores[index]
      );
  
      return {
        id: doc.id,
        texto: doc.texto,
        score: Number(score.toFixed(4))
      };
    });
  
    resultados.sort((a, b) => b.score - a.score);
  
    console.log("\nPergunta:", pergunta);
    console.table(resultados);
  }
main().catch(console.error);