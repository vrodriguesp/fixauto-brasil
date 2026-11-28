// P4 (28/11) - pecas no app da oficina (comprar e vender, como a v3 do site). Mapa do pacote: so o P4 mexe aqui e em
// i18n/locales/pecasApp/. Gerar:  node scripts/gerar-traducoes-oficina.mjs --pacote pecasApp
// Reaproveita os textos ja revisados do site (oficinaPecas, pecas, chatCotacaoPeca, conversas). Os textos que no
// site sao ICU (plural) em alguma lingua viram objetos { one, few, many, other } lidos do proprio site (pluralDoSite);
// a tela escolhe a forma com Intl.PluralRules (lib/pecas.ts categoriaPlural). Chave nova so sem equivalente (NOVAS).
// Nada do Shop (regra do dono): de pecasL5 so as etiquetas da cotacao de um fornecedor so.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../web/messages');
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const site = (l) => fs.readdirSync(WEB).filter((f) => f === `${l}.json` || (f.startsWith(`${l}.`) && f.endsWith('.json')))
  .reduce((o, f) => ({ ...o, ...JSON.parse(fs.readFileSync(path.join(WEB, f), 'utf8')) }), {});

// texto com UM plural ICU dentro ('Prazo: {dias, plural, one {# dia} other {# dias}}') -> { one, few, many, other }, cada forma
// com o plural trocado pelo texto dela e '#' -> {variavel}; sem ICU = o mesmo texto nas 4 formas; forma ausente = other
function formasIcu(texto, caminho) {
  const s = String(texto);
  const m = /\{(\w+),\s*plural,/.exec(s);
  if (!m) return { one: s, few: s, many: s, other: s };
  let fim = m.index, prof = 0;
  for (; fim < s.length; fim++) { if (s[fim] === '{') prof++; else if (s[fim] === '}' && --prof === 0) break; }
  const dentro = s.slice(m.index + m[0].length, fim);
  const formas = {};
  const re = /(zero|one|two|few|many|other|=\d+)\s*\{([^{}]*)\}/g;
  let x;
  while ((x = re.exec(dentro))) formas[x[1]] = x[2].replace(/#/g, '{' + m[1] + '}');
  if (!formas.other) throw new Error('pecasApp: ' + caminho + " sem 'other'");
  const com = (f) => s.slice(0, m.index) + f + s.slice(fim + 1);
  return { one: com(formas.one ?? formas.other), few: com(formas.few ?? formas.other), many: com(formas.many ?? formas.other), other: com(formas.other) };
}
const pluralDoSite = (ns, chave) => Object.fromEntries(IDIOMAS.map((l) => {
  const v = site(l)[ns]?.[chave];
  if (typeof v !== 'string') throw new Error('pecasApp: ' + l + ' ' + ns + '.' + chave + ' nao existe no site');
  return [l, formasIcu(v, l + ' ' + ns + '.' + chave)];
}));

export const DO_SITE = {
  oficinaPecas: [
    'fornecedorFallback', 'confirmarPedido', 'titulo', 'subtitulo', 'tabComprar', 'tabVenderExcedente', 'novaCotacao', 'solicitarCotacaoPeca',
    'oQueVocePrecisa', 'placeholderFarol', 'marca', 'modelo', 'ano', 'quantidade', 'cancelar', 'enviando', 'enviarCotacao', 'nenhumaCotacaoAinda',
    'qtd', 'aguardandoRespostas', 'respondida', 'pedidoConfirmado', 'cancelada', 'oficinaTag', 'conversar', 'confirmando',
    'confirmarPedidoBtn', 'venderPecasExcedentes', 'ativeParaReceberAvisos', 'ativeOpcaoAcima', 'meusPedidosComoFornecedora', 'entregue',
    'confirmado', 'marcando', 'marcarEntregue', 'nenhumaCotacaoAbertaVizinhas', 'veiculoLabel', 'quantidadeLabel', 'oficinaFallback',
    'tirarDuvida', 'precoReais', 'prazoDiasLabel', 'placeholderObservacaoOpcional', 'enviarResposta', 'responderCotacao',
    'detalhesLabel', 'detalhesPlaceholder', 'fotosLabel', 'fotosAjuda', 'editarPedido', 'cancelarPedido', 'confirmarCancelarPedido',
    'simCancelar', 'naoManter', 'salvarPedido', 'pedidoJaFechado', 'erroConfirmarPedido', 'ofertaEscolhida', 'contatoFornecedor',
    'telefoneLabel', 'enderecoLabel', 'perguntasFornecedores', 'abrirConversa',
  ],
  pecas: [
    'tipo', 'tipoCarro', 'tipoSemCarro', 'semCarro', 'unidade', 'unidades', 'unidadesNome', 'placa', 'placaDica', 'placaInvalida',
    'ocultarPlaca', 'ocultarPlacaAjuda', 'enviarA', 'alvoTodos', 'alvoSoLojas', 'vale7Dias', 'expirada', 'reabrir', 'reabrindo',
    'reabrirTeto', 'erroReabrir', 'erroCriar', 'urgencia', 'urgencias', 'pedirPeca', 'naoTenho', 'naoTenhoMotivo', 'naoTenhoMotivos',
    'naoTenhoConfirmar', 'quantidadeOfertada', 'ofertaParcial', 'pecaUsada', 'semIva', 'ivaNaoAplicavel', 'ivaMargem', 'ivaCompletePerfil',
    'respostaErro', 'recebi', 'recebeuPeca', 'problema', 'problemas', 'problemaEnviar', 'problemaTexto', 'cancelarPedidoPeca',
    'cancelarEnviar', 'cancelarTexto', 'motivosCancelamento', 'canceladoPor', 'canceladoPorQuem', 'faltaAvaliar', 'avaliacao',
    'posCancelamento', 'p7', 'notaFornecedor', 'noPrazoPct', 'novoNoBipfix', 'verAvaliacoes', 'fechar', 'recebidoEm', 'problemaInfo',
    'suaNotaFornecedora', 'responderAvaliacao', 'denunciarAvaliacao', 'respostaFornecedor', 'respostaTexto', 'respostaEnviar',
    'denunciaMotivo', 'denunciaEnviar', 'denunciada', 'erroAcao', 'semAvaliacoes', 'condicoes', 'condicao',
  ],
  chatCotacaoPeca: [['chatNenhuma', 'nenhuma'], ['chatDica', 'dica'], ['chatEnviandoFoto', 'enviandoFoto'], ['chatPlaceholder', 'placeholder'], ['chatFotoEnviada', 'fotoEnviada'], ['chatEnviarFoto', 'enviarFoto']],
  oficinaPecasConversaDetalhe: ['carregandoConversa', 'conversaNaoEncontrada', 'lojaDePecasFallback', 'oficinaFornecedoraFallback', 'conversaInvalida'],
  oficinaPecasConversaNova: ['subtituloComPeca', 'subtituloSemPeca'],
  pecasL5: ['etiquetaPedidoDireto', 'etiquetaPedirDeNovo', 'precoCatalogo'],
};

const T = (pt, ptPT, en, et, it, ru) => ({ pt, 'pt-PT': ptPT, en, et, it, ru });

export const NOVAS = {
  // plurais do site (ICU) como objetos por forma
  expiraEmP: pluralDoSite('pecas', 'expiraEm'),
  naoTemContagemP: pluralDoSite('pecas', 'naoTemContagem'),
  mensagensNaoLidasP: pluralDoSite('oficinaPecas', 'mensagensNaoLidas'),
  prazoDiasP: pluralDoSite('oficinaPecas', 'prazoDias'),
  vocesRespondeuP: pluralDoSite('oficinaPecas', 'vocesRespondeu'),
  // cartao da lista: quantas ofertas chegaram
  ofertasP: T(
    { one: '{n} oferta', few: '{n} ofertas', many: '{n} ofertas', other: '{n} ofertas' },
    { one: '{n} oferta', few: '{n} ofertas', many: '{n} ofertas', other: '{n} ofertas' },
    { one: '{n} offer', few: '{n} offers', many: '{n} offers', other: '{n} offers' },
    { one: '{n} pakkumine', few: '{n} pakkumist', many: '{n} pakkumist', other: '{n} pakkumist' },
    { one: '{n} offerta', few: '{n} offerte', many: '{n} offerte', other: '{n} offerte' },
    { one: '{n} предложение', few: '{n} предложения', many: '{n} предложений', other: '{n} предложения' },
  ),
  // RLS 093: so a dona cria cotacao (a equipe que chegar a tela por um link ve isto)
  soDonaCria: T('Só a conta do dono da oficina pede peças.', 'Só a conta do dono da oficina pede peças.', "Only the workshop owner's account can request parts.", 'Varuosi saab küsida ainult töökoja omaniku konto.', "Solo l'account del titolare dell'officina può richiedere ricambi.", 'Запрашивать запчасти может только аккаунт владельца автосервиса.'),
  cotacaoNaoEncontrada: T('Cotação não encontrada.', 'Cotação não encontrada.', 'Quote request not found.', 'Hinnapäringut ei leitud.', 'Richiesta non trovata.', 'Запрос не найден.'),
  fotoAdicionar: T('Adicionar foto', 'Adicionar foto', 'Add photo', 'Lisa foto', 'Aggiungi foto', 'Добавить фото'),
  fotoErro: T('Não foi possível enviar a foto. Tente de novo.', 'Não foi possível enviar a foto. Tente de novo.', 'The photo could not be sent. Please try again.', 'Fotot ei õnnestunud saata. Proovi uuesti.', 'Non è stato possibile inviare la foto. Riprova.', 'Не удалось отправить фото. Попробуйте ещё раз.'),
  fotoErroTipo: T('Formato de foto não aceito. Use JPEG ou PNG.', 'Formato de foto não aceite. Use JPEG ou PNG.', 'Photo format not accepted. Use JPEG or PNG.', 'Seda fotovormingut ei toetata. Kasuta JPEG- või PNG-faili.', 'Formato della foto non accettato. Usa JPEG o PNG.', 'Формат фото не поддерживается. Используйте JPEG или PNG.'),
  fotoErroTamanho: T('A foto é maior que 10 MB.', 'A foto é maior que 10 MB.', 'The photo is larger than 10 MB.', 'Foto on suurem kui 10 MB.', 'La foto supera i 10 MB.', 'Фото больше 10 МБ.'),
  fotoErroMax: T('Esta cotação já tem 4 fotos.', 'Esta cotação já tem 4 fotos.', 'This request already has 4 photos.', 'Sellel hinnapäringul on juba 4 fotot.', 'Questa richiesta ha già 4 foto.', 'В этом запросе уже 4 фото.'),
  fotosParcial: T('A cotação foi enviada, mas algumas fotos não subiram.', 'A cotação foi enviada, mas algumas fotos não foram carregadas.', 'The request was sent, but some photos were not uploaded.', 'Hinnapäring saadeti, aga osa fotosid jäi üles laadimata.', 'La richiesta è stata inviata, ma alcune foto non sono state caricate.', 'Запрос отправлен, но часть фото не загрузилась.'),
  cameraNegada: T('Permita a câmera nos Ajustes do aparelho ou escolha uma foto da galeria.', 'Permita a câmara nas Definições do aparelho ou escolha uma foto da galeria.', 'Allow the camera in the device settings, or choose a photo from the gallery.', 'Luba kaamera seadme seadetes või vali foto galeriist.', "Consenti la fotocamera nelle impostazioni del dispositivo o scegli una foto dalla galleria.", 'Разрешите доступ к камере в настройках устройства или выберите фото из галереи.'),
};
