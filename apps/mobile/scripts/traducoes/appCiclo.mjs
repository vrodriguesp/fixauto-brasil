// app-ciclo (28/11) - correcoes do teste do dono no celular (Documentos/Analises/app_oficina_2026-11-27/feedback_dono_2811.md):
// "Preciso de outra data" sempre no app do motorista, proposta de data vencida, X nos avisos do inicio, preferencia
// do motorista no orcamento do app. Mapa do pacote: so este pacote mexe aqui e em i18n/locales/appCiclo/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote appCiclo
export const DO_SITE = {
  novasDatas: ['botaoSempre', 'enviarSempre', 'enquantoResponde', 'originalContinua'],
  agendaMudanca: ['propostaPassou'],
  seletorCheckin: ['diaPreferido', 'legendaPreferido'],
  clienteDashboard: [['limparAvisos', 'limparAvisos'], ['dispensarAviso', 'dispensarAviso']],
  // B1 (dono 28/11): mudar o endereco do pedido so ate o 1o orcamento - mesmos textos do site
  editarPedido: [['endereco', 'endereco'], ['alterarEndereco', 'alterarEndereco'], ['enderecoDica', 'enderecoDica'], ['manterEndereco', 'manterEndereco']],
  erros: ['ENDERECO_COM_ORCAMENTO', 'ENDERECO_NAO_PERMITIDO', 'ENDERECO_INVALIDO'],
};
export const NOVAS = {
  propostaAguardando: {
    pt: 'Nova data proposta, aguardando o cliente: {quando}',
    'pt-PT': 'Nova data proposta, a aguardar o cliente: {quando}',
    en: 'New date proposed, waiting for the customer: {quando}',
    et: 'Uus aeg pakutud, ootab kliendi vastust: {quando}',
    it: 'Nuova data proposta, in attesa del cliente: {quando}',
    ru: 'Предложена новая дата, ждём ответа клиента: {quando}',
  },
  chegadaPassou: {
    pt: 'A data de chegada já passou e o carro ainda não chegou. Combine uma nova data com o cliente.',
    'pt-PT': 'A data de chegada já passou e o carro ainda não chegou. Combine uma nova data com o cliente.',
    en: 'The arrival date has passed and the car has not arrived yet. Agree a new date with the customer.',
    et: 'Saabumisaeg on möödas ja autot pole veel toodud. Lepi kliendiga kokku uus aeg.',
    it: "La data di arrivo è passata e l'auto non è ancora arrivata. Concorda una nuova data con il cliente.",
    ru: 'Дата приезда прошла, а машину ещё не привезли. Договоритесь с клиентом о новой дате.',
  },
};
