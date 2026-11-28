function construirContexto(documentos) {
    if (!documentos || documentos.length === 0) {
      return "";
    }
  
    return documentos
      .map(doc => {
        return `[Fonte ${doc.id}]\n${doc.texto}`;
      })
      .join("\n\n");
  }
  
  module.exports = {
    construirContexto
  };