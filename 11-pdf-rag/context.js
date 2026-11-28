function construirContexto(documentos) {
    if (!documentos.length) {
      return "";
    }
  
    return documentos
      .map(doc => {
        return [
          `[Fonte ${doc.id}]`,
          `Documento: ${doc.documento}`,
          `Página: ${doc.pagina}`,
          `Conteúdo: ${doc.texto}`
        ].join("\n");
      })
      .join("\n\n---\n\n");
  }
  
  module.exports = {
    construirContexto
  };