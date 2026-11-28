const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const URL = `${OLLAMA_BASE_URL}/api/generate`;
const MODEL = process.env.OLLAMA_CHAT_MODEL || "llama3.2:3b";

// 1. Reescrever a pergunta usando um LLM
async function reescreverPergunta(pergunta) {
  const prompt = `
Você é um mecanismo de reformulação de consultas para busca documental.

Domínio: CRM, retenção e plataformas de apostas.

Sua tarefa é transformar a pergunta em uma consulta curta,
utilizando terminologia do domínio quando apropriado.

Regras:
- Preserve a intenção original.
- Utilize termos técnicos e sinônimos relevantes.
- Não invente informações.
- Não adicione períodos ou condições não mencionados.
- Não responda à pergunta.
- Não explique o que está fazendo.
- Retorne somente a consulta reformulada.
- Escreva em português.
- Utilize apenas uma linha.

Exemplos:

Entrada: Quero trazer de volta usuários que não jogam mais
Saída: Reativação de clientes inativos e retenção de jogadores

Entrada: Quais vantagens os jogadores especiais recebem?
Saída: Benefícios exclusivos para clientes VIP e premium

Entrada: Quanto tempo demora para retirar meu dinheiro?
Saída: Prazo de processamento de saques

Entrada: Qual é o menor valor que posso colocar na conta?
Saída: Valor mínimo de depósito

Entrada: ${pergunta}
Saída:
`;

  const resposta = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: MODEL,
      prompt,
      stream: false,
      options: {
        temperature: 0,
        num_predict: 60,
        stop: ["\n"]
      }
    })
  });

  if (!resposta.ok) {
    throw new Error(`Erro Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();

  // 2. Limpar a resposta do modelo
  let perguntaReescrita = (dados.response || "")
    .trim()
    .replace(/^(Saída|Resposta|Consulta otimizada):\s*/i, "")
    .replace(/^["']|["']$/g, "")
    .trim();

  // 3. Caso o modelo não retorne nada, usar a pergunta original
  if (!perguntaReescrita) {
    return pergunta;
  }

  return perguntaReescrita;
}

// 4. Executar diretamente pelo terminal
async function main() {
  const pergunta =
    process.argv.slice(2).join(" ") ||
    "Quero recuperar jogadores que pararam de apostar";

  console.log("\n==================================");
  console.log("       QUERY REWRITING ENGINE");
  console.log("==================================");

  console.log("\nPERGUNTA ORIGINAL:");
  console.log(pergunta);

  const reescrita = await reescreverPergunta(pergunta);

  console.log("\nPERGUNTA REESCRITA:");
  console.log(reescrita);
}

// 5. Executar somente quando chamado diretamente
if (require.main === module) {
  main().catch(console.error);
}

// 6. Exportar para outros módulos
module.exports = {
  reescreverPergunta
};