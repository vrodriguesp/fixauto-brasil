// P1 - Hoje + servico do carro (check-in, etapas, pronto, entrega). Namespaces do site: oficinaHoje, notasInternas,
// agendaMudanca, erros. Mapa do pacote: so este pacote mexe aqui e em i18n/locales/servico/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote servico
// Reaproveitar textos ja revisados do site (DO_SITE); chave nova so sem equivalente, nos 6 idiomas (NOVAS).
export const DO_SITE = {
  oficinaHoje: [
    'titulo', 'diaAnterior', 'proximoDia', 'voltarHoje', 'resumoAgora', 'vazioHoje', 'vazioDia', 'verPedidos',
    'bloco_atrasados', 'bloco_prontos', 'bloco_chegam', 'bloco_naOficina', 'bloco_saem', 'bloco_proximos', 'bloco_entregues', 'bloco_naoVieram',
    'bloco_chegaram', 'bloco_chegamDia', 'bloco_saemDia', 'bloco_entreguesDia',
    'naoChegouDesde', 'prazoEra', 'mecanicoNome', 'ha', 'entregueAs', 'carroSemPedidoRotulo',
    'chegou', 'entregar', 'ligar', 'etapa', 'verPedido', 'mensagem', 'naoVeio', 'mandarNovasDatas', 'naOficinaHa', 'maisOpcoes', 'verNoQuadro',
    'folha_chegou', 'folha_etapa', 'folha_entregar', 'folha_naoVeio', 'fechar', 'chegouAntes', 'simChegouHoje', 'quemVaiFazer', 'ninguemAinda',
    'ondeVaiFicar', 'semLugar', 'confirmarChegou', 'confirmarPronto', 'simEstaPronto', 'confirmarEntrega', 'simEntregar', 'confirmarNaoVeio', 'simNaoVeio',
    'observacaoOpcional', 'salvando', 'erroSalvar', 'postoOcupado',
    'etapa_recebido', 'etapa_diagnostico', 'etapa_em_execucao', 'etapa_aguardando_pecas', 'etapa_pausa_cliente', 'etapa_pausa_geral', 'etapa_teste_final', 'etapa_concluido', 'etapa_entregue',
    'painelDia', 'pedidosEsperando', 'verTudo', 'chegaJanela',
  ],
  notasInternas: [['notasTitulo', 'titulo'], ['notasCarregando', 'carregando'], ['notasVazio', 'vazio'], ['notasEquipe', 'equipe'], ['notasPlaceholder', 'placeholder'], ['notasEnviar', 'enviar']],
  agendaMudanca: ['naoConfirmado'],
  erros: [['erroJanela', 'JANELA_NAO_ACABOU']],
};

export const NOVAS = {
  // H15 (reteste 28/11): no site "pausa por falta de peca" tem o MESMO nome de "aguardando pecas" - na folha Etapa
  // ("Mais opcoes") aparecia "Ootan varuosa" duas vezes. No app, nome proprio:
  etapa_pausa_pecas: { pt: 'Pausado: falta peça', 'pt-PT': 'Em pausa: falta peça', en: 'Paused: part missing', et: 'Peatatud: varuosa puudub', it: 'In pausa: manca il pezzo', ru: 'Пауза: нет запчасти' },
  estado_agendado: { pt: 'Agendado', 'pt-PT': 'Marcado', en: 'Booked', et: 'Broneeritud', it: 'Prenotato', ru: 'Записан' },
  estado_atrasado: { pt: 'Ainda não chegou', 'pt-PT': 'Ainda não chegou', en: 'Not arrived yet', et: 'Pole veel saabunud', it: 'Non ancora arrivato', ru: 'Ещё не приехал' },
  estado_naOficina: { pt: 'Na oficina', 'pt-PT': 'Na oficina', en: 'In the workshop', et: 'Töökojas', it: 'In officina', ru: 'В автосервисе' },
  estado_pronto: { pt: 'Pronto para entregar', 'pt-PT': 'Pronto para entregar', en: 'Ready for pickup', et: 'Valmis üleandmiseks', it: 'Pronto per la consegna', ru: 'Готов к выдаче' },
  estado_entregue: { pt: 'Entregue', 'pt-PT': 'Entregue', en: 'Delivered', et: 'Üle antud', it: 'Consegnato', ru: 'Выдан' },
  estado_naoVeio: { pt: 'O cliente não veio', 'pt-PT': 'O cliente não veio', en: 'The client did not come', et: 'Klient ei tulnud', it: 'Il cliente non è venuto', ru: 'Клиент не приехал' },
  estado_cancelado: { pt: 'Agendamento cancelado', 'pt-PT': 'Marcação cancelada', en: 'Booking cancelled', et: 'Broneering tühistatud', it: 'Prenotazione annullata', ru: 'Запись отменена' },
  historico: { pt: 'Etapas', 'pt-PT': 'Etapas', en: 'Stages', et: 'Etapid', it: 'Fasi', ru: 'Этапы' },
  mecanicoTitulo: { pt: 'Mecânico', 'pt-PT': 'Mecânico', en: 'Mechanic', et: 'Mehaanik', it: 'Meccanico', ru: 'Механик' },
  semMecanico: { pt: 'Nenhum mecânico definido', 'pt-PT': 'Nenhum mecânico definido', en: 'No mechanic assigned', et: 'Mehaanikut pole määratud', it: 'Nessun meccanico assegnato', ru: 'Механик не назначен' },
  trocarMecanico: { pt: 'Trocar mecânico', 'pt-PT': 'Trocar mecânico', en: 'Change mechanic', et: 'Vaheta mehaanikut', it: 'Cambia meccanico', ru: 'Сменить механика' },
  lugar: { pt: 'Lugar: {nome}', 'pt-PT': 'Lugar: {nome}', en: 'Place: {nome}', et: 'Koht: {nome}', it: 'Posto: {nome}', ru: 'Место: {nome}' },
  chegouEm: { pt: 'Chegou {dia} às {hora}', 'pt-PT': 'Chegou {dia} às {hora}', en: 'Arrived {dia} at {hora}', et: 'Saabus {dia} kell {hora}', it: 'Arrivato {dia} alle {hora}', ru: 'Приехал {dia} в {hora}' },
  entregaPrevista: { pt: 'Entrega prevista: {dia}', 'pt-PT': 'Entrega prevista: {dia}', en: 'Planned delivery: {dia}', et: 'Planeeritud üleandmine: {dia}', it: 'Consegna prevista: {dia}', ru: 'Плановая выдача: {dia}' },
  por: { pt: 'por {nome}', 'pt-PT': 'por {nome}', en: 'by {nome}', et: 'tegi {nome}', it: 'da {nome}', ru: '{nome}' },
  verServico: { pt: 'Ver serviço', 'pt-PT': 'Ver serviço', en: 'View service', et: 'Vaata teenindust', it: 'Vedi servizio', ru: 'Открыть обслуживание' },
  servicoNaoEncontrado: { pt: 'Serviço não encontrado', 'pt-PT': 'Serviço não encontrado', en: 'Service not found', et: 'Teenindust ei leitud', it: 'Servizio non trovato', ru: 'Обслуживание не найдено' },
  servicoNaoEncontradoTexto: { pt: 'Este carro não está na agenda que esta conta pode ver.', 'pt-PT': 'Este carro não está na agenda que esta conta pode ver.', en: 'This car is not in the schedule this account can see.', et: 'Seda autot pole graafikus, mida see konto näeb.', it: "Quest'auto non è nell'agenda visibile a questo account.", ru: 'Этой машины нет в графике, доступном этому аккаунту.' },
};
