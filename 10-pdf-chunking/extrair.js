const fs = require("fs");
const path = require("path");

const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");

async function extrairPDF(caminhoArquivo) {
  const buffer = fs.readFileSync(caminhoArquivo);

  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    verbosity: 0
  }).promise;

  const paginas = [];

  for (let numero = 1; numero <= pdf.numPages; numero++) {
    const pagina = await pdf.getPage(numero);
    const conteudo = await pagina.getTextContent();

    let texto = "";
    let linha = "";
    let linhaY = null;
    let ultimaLinhaY = null;
    let fimAnteriorX = null;

    const fecharLinha = () => {
      const conteudoLinha = linha.trim();
      if (conteudoLinha) {
        if (texto) {
          const salto =
            ultimaLinhaY !== null && linhaY !== null
              ? ultimaLinhaY - linhaY
              : 0;
          texto += (salto > 20 ? "\n\n" : "\n") + conteudoLinha;
        } else {
          texto = conteudoLinha;
        }
        ultimaLinhaY = linhaY;
      }
      linha = "";
      linhaY = null;
      fimAnteriorX = null;
    };

    for (const item of conteudo.items) {
      const str = item.str || "";
      const x = item.transform ? item.transform[4] : 0;
      const y = item.transform ? item.transform[5] : 0;
      const width = item.width || 0;

      if (str) {
        if (linhaY !== null && Math.abs(y - linhaY) > 3) {
          fecharLinha();
        }

        if (linhaY === null) {
          linhaY = y;
        }

        if (
          fimAnteriorX !== null &&
          x - fimAnteriorX > 2 &&
          !linha.endsWith(" ") &&
          !str.startsWith(" ")
        ) {
          linha += " ";
        }

        linha += str;
        fimAnteriorX = x + width;
      }

      if (item.hasEOL) {
        fecharLinha();
      }
    }

    fecharLinha();

    paginas.push({
      pagina: numero,
      texto: texto
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    });
  }

  return paginas;
}

async function main() {
  const arquivo = path.join(
    __dirname,
    "documentos",
    "faq-apostas.pdf"
  );

  const paginas = await extrairPDF(arquivo);

  console.log(`\nTotal de páginas: ${paginas.length}`);

  for (const pagina of paginas) {
    console.log(`\n===== PÁGINA ${pagina.pagina} =====`);
    console.log(pagina.texto.slice(0, 500));
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = {
  extrairPDF
};
