function dividirEmChunks(texto, tamanho = 500, overlap = 100) {
    if (tamanho <= 0) {
      throw new Error("O tamanho deve ser maior que zero");
    }
  
    if (overlap < 0 || overlap >= tamanho) {
      throw new Error("Overlap inválido");
    }
  
    if (!texto || !texto.trim()) {
      return [];
    }
  
    const chunks = [];
  
    const passo = tamanho - overlap;
  
    for (let inicio = 0; inicio < texto.length; inicio += passo) {
      const fim = Math.min(inicio + tamanho, texto.length);
  
      const trecho = texto.slice(inicio, fim).trim();
  
      if (trecho) {
        chunks.push({
          inicio,
          fim,
          texto: trecho
        });
      }
  
      if (fim === texto.length) {
        break;
      }
    }
  
    return chunks;
  }
  
function criarChunksDasPaginas(
  paginas,
  nomeDocumento = "faq-apostas.pdf",
  tamanho = 500,
  overlap = 100
) {
  const documentos = [];

  let contador = 1;

  for (const pagina of paginas) {
    const chunks = dividirEmChunks(
      pagina.texto,
      tamanho,
      overlap
    );

    for (const chunk of chunks) {
      documentos.push({
        id: contador++,
        documento: nomeDocumento,
        pagina: pagina.pagina,
        inicio: chunk.inicio,
        fim: chunk.fim,
        texto: chunk.texto
      });
    }
  }

  return documentos;
}
  
  module.exports = {
    dividirEmChunks,
    criarChunksDasPaginas
  };