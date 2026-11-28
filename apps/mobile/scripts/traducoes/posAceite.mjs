// P2 - depois do aceite: revisao de valor, mudar data, cancelar, novas datas (28/11).
// Mapa do pacote: so este pacote mexe aqui e em i18n/locales/posAceite/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote posAceite
// Textos do site ja revisados (prefixos para nao colidir: md_ = agendaMudanca, nd_ = oficinaNovasDatas,
// rv_ = oficinaEnviarOrcamento (revisao do aceito), ck_ = seletorCheckin, erro_ = erros do site que o app ainda
// nao tinha). Chave nova so sem equivalente no site (NOVAS), nos 6 idiomas.
// Interpolacao do app = {x} (i18n/index.ts), igual ao site.
export const DO_SITE = {
  agendaMudanca: [
    'escolhaTitulo', 'escolhaTexto', 'opcaoData', 'opcaoDataTexto', 'opcaoValor', 'opcaoValorTexto', 'escolherOutra',
    'itemNovo', 'itemAlterado', 'itemRemovido', 'itensRemovidos', 'antes',
    'propostaTitulo', 'propostaTexto', 'dataAtual', 'novaData', 'previsao', 'motivo', 'motivoPlaceholder', 'enviarProposta',
    'propostaPendente', 'motivoCurto', 'mudarData', 'cancelarAgendamento', 'cancelarTexto', 'voltar', 'feitoCancelado',
    'dataAtualServe', 'simServe', 'naoServe', 'escolhaServe', 'combinado', 'combinadoAjuda', 'pedirAjuda', 'mesmoDia',
    'enviarCombinado', 'feitoCombinado', 'feitoPedido', 'erroSemNovaData', 'propostaPassou', 'abrirConversa', 'fechar',
  ].map((k) => [`md_${k}`, k]),
  oficinaNovasDatas: [
    'titulo', 'pedidoEm', 'texto', 'sugestoesTitulo', 'semSugestoes', 'mensagemCliente', 'confirmar', 'confirmando', 'jaPassou',
    'confirmarAviso', 'outrasTitulo', 'previsao', 'enviar', 'enviando', 'semMudarPreco', 'feitoConfirmado', 'feitoEnviadas',
    'erroSemData', 'vencidoTexto', 'vencidoRevisar', 'tituloOutraData', 'textoOutraData', 'padraoTitulo', 'manha', 'tarde',
    'qualquerParte', 'diaFechado', 'naoPosso', 'naoPossoTexto', 'naoPossoTextoPassou', 'naoPossoRecado', 'naoPossoPlaceholder',
    'naoPossoConfirmar', 'naoPossoVoltar', 'feitoNaoPosso',
  ].map((k) => [`nd_${k}`, k]),
  oficinaEnviarOrcamento: [
    'proporRevisaoTitulo', 'proporRevisaoTexto', 'motivoRevisao', 'motivoRevisaoPlaceholder', 'motivoRevisaoObrigatorio', 'enviarRevisao',
    'revisaoEnviadaTitulo', 'revisaoEnviadaTexto', 'revisaoAguardandoCliente', 'orcamentoFechadoEntregue', 'orcamentoFechadoCancelado',
    'orcamentoFechadoExpirado', 'clienteRespondeuData', 'prazoTotalDias',
  ].map((k) => [`rv_${k}`, k]),
  seletorCheckin: [['ck_diaPreferido', 'diaPreferido'], ['ck_legendaPreferido', 'legendaPreferido']],
  erros: [
    'SERVICO_ENCERRADO', 'MESMO_DIA_SO_COMBINADO', 'DATA_IGUAL_ATUAL', 'PREVISAO_ANTES_DA_DATA', 'DIA_FECHADO', 'PEDIDO_DATAS_RESPONDIDO',
    'ORCAMENTO_MUDOU', 'SUGESTAO_INVALIDA', 'REVISAO_PENDENTE', 'NAO_EM_SERVICO', 'REVISAO_SEM_MUDANCA', 'NAO_AGENDADO', 'HORARIO_VENCIDO',
    'ORCAMENTO_INDISPONIVEL', 'ORCAMENTO_VENCIDO', 'SUGESTAO_VENCIDA', 'REVISAO_DECIDIDA',
  ].map((k) => [`erro_${k}`, k]),
};

export const NOVAS = {
  responder: { pt: 'Responder ao cliente', 'pt-PT': 'Responder ao cliente', en: 'Reply to the customer', et: 'Vasta kliendile', it: 'Rispondi al cliente', ru: 'Ответить клиенту' },
  responderTexto: {
    pt: 'Confirme uma data que o cliente sugeriu, mande outras datas ou diga que não pode.',
    'pt-PT': 'Confirme uma data que o cliente sugeriu, envie outras datas ou diga que não pode.',
    en: 'Confirm a date the customer suggested, send other dates or say you cannot.',
    et: 'Kinnita kliendi soovitatud aeg, saada muud ajad või ütle, et ei saa.',
    it: 'Conferma una data suggerita dal cliente, invia altre date o di’ che non puoi.',
    ru: 'Подтвердите дату, которую предложил клиент, отправьте другие даты или ответьте, что не можете.',
  },
  confirmarCancelarTitulo: { pt: 'Cancelar o agendamento?', 'pt-PT': 'Cancelar o agendamento?', en: 'Cancel the booking?', et: 'Tühistada broneering?', it: 'Annullare la prenotazione?', ru: 'Отменить запись?' },
  outrasVoltaram: {
    pt: 'Os orçamentos de outras oficinas que o cliente tinha recebido voltaram a valer para ele.',
    'pt-PT': 'Os orçamentos de outras oficinas que o cliente tinha recebido voltaram a valer para ele.',
    en: 'Quotes from other workshops that the customer had received are valid for them again.',
    et: 'Teiste töökodade pakkumised, mille klient oli saanud, kehtivad talle jälle.',
    it: 'I preventivi di altre officine che il cliente aveva ricevuto tornano validi per lui.',
    ru: 'Предложения других автосервисов, которые получил клиент, снова действуют для него.',
  },
  semPrevisao: { pt: 'Sem previsão', 'pt-PT': 'Sem previsão', en: 'No estimate', et: 'Hinnanguta', it: 'Senza previsione', ru: 'Без прогноза' },
  ultimaAprovada: {
    pt: 'Última revisão ({de} → {para}): aprovada pelo cliente.',
    'pt-PT': 'Última revisão ({de} → {para}): aprovada pelo cliente.',
    en: 'Last revision ({de} → {para}): approved by the customer.',
    et: 'Viimane muudatus ({de} → {para}): klient kinnitas.',
    it: 'Ultima revisione ({de} → {para}): approvata dal cliente.',
    ru: 'Последнее изменение ({de} → {para}): клиент одобрил.',
  },
  totalDePara: { pt: 'Total: {de} → {para}', 'pt-PT': 'Total: {de} → {para}', en: 'Total: {de} → {para}', et: 'Kokku: {de} → {para}', it: 'Totale: {de} → {para}', ru: 'Итого: {de} → {para}' },
  semPermissao: {
    pt: 'Só o dono ou um administrador da oficina pode fazer isso.',
    'pt-PT': 'Só o dono ou um administrador da oficina pode fazer isso.',
    en: 'Only the workshop owner or an administrator can do this.',
    et: 'Seda saab teha ainult töökoja omanik või administraator.',
    it: "Solo il titolare o un amministratore dell'officina può farlo.",
    ru: 'Это может сделать только владелец или администратор автосервиса.',
  },
  voltarPedido: { pt: 'Voltar ao pedido', 'pt-PT': 'Voltar ao pedido', en: 'Back to the request', et: 'Tagasi päringu juurde', it: 'Torna alla richiesta', ru: 'Назад к заявке' },
  descartarTitulo: { pt: 'Sair sem enviar?', 'pt-PT': 'Sair sem enviar?', en: 'Leave without sending?', et: 'Lahkud saatmata?', it: 'Uscire senza inviare?', ru: 'Выйти без отправки?' },
  descartarTexto: {
    pt: 'O que você preencheu será perdido.', 'pt-PT': 'O que preencheu será perdido.', en: 'What you filled in will be lost.',
    et: 'Täidetu läheb kaduma.', it: 'Quello che hai inserito andrà perso.', ru: 'Заполненное будет потеряно.',
  },
  quantidade: { pt: 'Qtd.', 'pt-PT': 'Qtd.', en: 'Qty', et: 'Kogus', it: 'Q.tà', ru: 'Кол-во' },
};
