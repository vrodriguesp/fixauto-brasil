// Link curto do SMS bipfix.com/s/<chave> aberto pelo app (app/s/[chave].tsx, 07/12). Mesmos textos ja revisados
// da pagina "ver pedido" do site (apps/web/messages/<idioma>.json, verPedido). Mapa do pacote: so este pacote mexe
// aqui e em i18n/locales/linkSms/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote linkSms
export const DO_SITE = {
  verPedido: [
    'tituloSms', 'texto', 'ver', 'abrindo', 'invalidoTitulo', 'invalidoTextoSms', 'oficinaInvalidoTexto',
    'enviarCodigoPedido', 'codigoEnviado', 'codigoLabel', 'codigoEntrar', 'codigoErrado', 'codigoVencido', 'codigoReenviar',
    'entrar', 'oficinaTitulo', 'oficinaTexto', 'oficinaAbrir', 'oficinaJaOrcou', 'oficinaFechadoTitulo', 'oficinaFechadoTexto',
  ],
};

export const NOVAS = {};
