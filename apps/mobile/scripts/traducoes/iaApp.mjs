// Botoes de IA no app (28/11, dono: "o botao do IA nao tinha no app, isto tem que ter!"): Analise IA do pedido,
// leitura do orcamento por foto, perguntas sugeridas no chat da oficina e transcricao do audio. Os textos sao os do
// site (ja revisados); so este pacote mexe aqui e em i18n/locales/iaApp/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote iaApp
// Prefixos: da_ = damageAnalysis, orc_ = oficinaEnviarOrcamento, au_ = audioMessage, msg_ = oficinaMensagemDetalhe.
export const DO_SITE = {
  damageAnalysis: [
    'tituloInicial', 'descricaoInicial', 'analisando', 'tentarNovamente', 'analisarComIA', 'titulo', 'estimativaCusto',
    'pecasAfetadas', 'ocultarChecklist', 'checklistInspecao', 'confianca', 'severidadeLeve', 'severidadeModerado',
    'severidadeGrave', 'severidadeSevero', 'erroIaOcupada', 'erroSemFotos', 'erroGenerico', 'erroFotoInvalida',
    'estimativaPecas', 'estimativaMaoObra', 'estimativaHoras', 'estimativaAviso', 'semEstimativa', 'observacoes',
    'perguntasCliente', 'perguntasDica', 'atualizando',
  ].map((k) => [`da_${k}`, k]),
  oficinaEnviarOrcamento: [
    'analiseIA', 'importarTitulo', 'importarLendo', 'importarConfira', 'importarErro', 'importarOcupada', 'importarGrande', 'importarFoto',
  ].map((k) => [`orc_${k}`, k]),
  audioMessage: ['transcribe', 'transcribing', 'errorRetry', 'showTranscription', 'hideTranscription'].map((k) => [`au_${k}`, k]),
  oficinaMensagemDetalhe: [['msg_perguntasSugeridasIA', 'perguntasSugeridasIA']],
};

// sem equivalente no site: o app nao escolhe PDF (sem seletor de documentos no binario atual; so foto/galeria)
export const NOVAS = {
  orc_importarTextoApp: {
    pt: 'Se quiser, tire uma foto do orçamento ou escolha uma da galeria e a IA preenche os itens abaixo (confira antes de enviar). Não é obrigatório: pode preencher à mão. Orçamento em PDF: envie pelo site bipfix.com.',
    'pt-PT': 'Se quiser, tire uma foto do orçamento ou escolha uma da galeria e a IA preenche os itens abaixo (confira antes de enviar). Não é obrigatório: pode preencher à mão. Orçamento em PDF: envie pelo site bipfix.com.',
    en: 'If you like, take a photo of the quote or pick one from the gallery and the AI fills in the items below (check before sending). Not required: you can type the items yourself. Quote in PDF: upload it on bipfix.com.',
    et: 'Soovi korral pildista pakkumist või vali foto galeriist ja tehisintellekt täidab allolevad read (kontrolli enne saatmist). See ei ole kohustuslik: võid read ise sisestada. PDF-pakkumise saad üles laadida veebis bipfix.com.',
    it: 'Se vuoi, scatta una foto del preventivo o scegline una dalla galleria e l’IA compila le voci qui sotto (controlla prima di inviare). Non è obbligatorio: puoi inserire le voci a mano. Preventivo in PDF: caricalo su bipfix.com.',
    ru: 'Если хотите, сфотографируйте смету или выберите фото из галереи — ИИ заполнит позиции ниже (проверьте перед отправкой). Это не обязательно: позиции можно ввести вручную. Смету в PDF загрузите на сайте bipfix.com.',
  },
  orc_importarGaleria: { pt: 'Escolher da galeria', 'pt-PT': 'Escolher da galeria', en: 'Choose from gallery', et: 'Vali galeriist', it: 'Scegli dalla galleria', ru: 'Выбрать из галереи' },
};
