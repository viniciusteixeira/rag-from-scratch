const crypto = require("crypto");

/**
 * Limpa e normaliza texto extraído de PDFs ou documentos brutos.
 * Remove caracteres de controle, normaliza Unicode (NFC) e padroniza espaços/quebras.
 */
function limparTexto(texto) {
  if (!texto || typeof texto !== "string") {
    return "";
  }

  return texto
    .normalize("NFC")
    // Remove caracteres de controle invisíveis preservando \n e \t
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    // Remove hifenização no fim de linha comum em PDFs (ex: "regula-\nmentação")
    .replace(/(\p{L})-\n(\p{L})/gu, "$1$2")
    // Padroniza múltiplas quebras de linha e espaços horizontais
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function limparPaginas(paginas) {
  if (!Array.isArray(paginas)) return [];

  return paginas
    .map(p => ({
      pagina: p.pagina,
      texto: limparTexto(p.texto)
    }))
    .filter(p => p.texto.length > 0);
}

function hashConteudo(texto) {
  return crypto.createHash("sha256").update(texto || "", "utf8").digest("hex");
}

module.exports = {
  limparTexto,
  limparPaginas,
  hashConteudo
};
