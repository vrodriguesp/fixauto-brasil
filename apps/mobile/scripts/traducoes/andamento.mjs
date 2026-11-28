// P3 - andamento para o motorista (barra de passos, check-in/entrega, retirada). Base: clienteAcompanhamento do site.
// Mapa do pacote: so este pacote mexe aqui e em i18n/locales/andamento/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote andamento
// Reaproveita textos ja revisados do site (DO_SITE; e, para chaves ANINHADAS do site, doSite() abaixo, que le
// apps/web/messages direto). Chave nova so sem equivalente, nos 6 idiomas (NOVAS).
// Regras de texto para motorista: sem promessa de tempo (a previsao e SEMPRE "da oficina"), sem "sem conta/cadastro",
// sem prometer nada em nome da oficina.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../web/messages');
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const site = (l) => fs.readdirSync(WEB).filter((f) => f === `${l}.json` || (f.startsWith(`${l}.`) && f.endsWith('.json')))
  .reduce((o, f) => ({ ...o, ...JSON.parse(fs.readFileSync(path.join(WEB, f), 'utf8')) }), {});
// texto do site num caminho aninhado ('constants.statusManutencao.recebidoDesc'), nos 6 idiomas
const doSite = (caminho) => Object.fromEntries(IDIOMAS.map((l) => {
  const v = caminho.split('.').reduce((o, p) => o?.[p], site(l));
  if (typeof v !== 'string') throw new Error(`andamento: ${l} ${caminho} nao existe no site`);
  return [l, v];
}));

// sem 'mechanicResponsible'/'byMechanic': o motorista nao ve o nome do mecanico (decisao C do dono 28/11)
export const DO_SITE = {
  clienteAcompanhamento: [
    'progressRecebido', 'progressDiagnostico', 'progressEmExecucao', 'progressTesteFinal', 'progressConcluido', 'progressEntregue',
    'progressTitle', 'detailedHistoryTitle', 'awaitingServiceStart', 'realtimeUpdateActive',
    'awaitingNextUpdate',
  ],
};

const DESC = { recebido: 'recebidoDesc', diagnostico: 'diagnosticoDesc', aguardando_pecas: 'aguardandoPecasDesc', em_execucao: 'emExecucaoDesc', pausa_cliente: 'pausaClienteDesc', pausa_pecas: 'pausaPecasDesc', pausa_geral: 'pausaGeralDesc', teste_final: 'testeFinalDesc', concluido: 'concluidoDesc', entregue: 'entregueDesc' };

export const NOVAS = {
  // H7 (reteste 28/11): o site diz "Check-in" (ingles) no estoniano; para o motorista, palavra simples
  checkin: { pt: 'Chegou na oficina', 'pt-PT': 'Chegou à oficina', en: 'Arrived at the workshop', et: 'Saabus töökotta', it: "Arrivata in officina", ru: 'Приёмка в сервис' },
  // descricao de cada estado (a mesma do cartao de situacao do site)
  ...Object.fromEntries(Object.entries(DESC).map(([st, k]) => [`desc_${st}`, doSite(`constants.statusManutencao.${k}`)])),
  pagaDireto: doSite('paraMotoristas.vantagens.3'),
  garantiaComeca: doSite('docsCliente.secoes.7.intro'),
  passoDe: { pt: 'passo {n} de {total}', 'pt-PT': 'passo {n} de {total}', en: 'step {n} of {total}', et: 'samm {n}/{total}', it: 'passo {n} di {total}', ru: 'шаг {n} из {total}' },
  previsaoOficina: { pt: 'Previsão da oficina para a entrega', 'pt-PT': 'Previsão da oficina para a entrega', en: "Workshop's estimated completion", et: 'Töökoja hinnanguline valmimisaeg', it: "Previsione dell'officina per la consegna", ru: 'Прогноз автосервиса по готовности' },
  previsaoNota: { pt: 'Data informada pela oficina. Pode mudar durante o serviço.', 'pt-PT': 'Data indicada pela oficina. Pode mudar durante o serviço.', en: 'Date given by the workshop. It may change during the job.', et: 'Kuupäeva andis töökoda. See võib töö käigus muutuda.', it: "Data indicata dall'officina. Può cambiare durante il lavoro.", ru: 'Дату указал автосервис. Она может измениться в ходе работ.' },
  entregueEm: { pt: 'Entregue em', 'pt-PT': 'Entregue em', en: 'Delivered on', et: 'Üle antud', it: 'Consegnata il', ru: 'Выдан' },
  // cartao de retirada (carro pronto): onde, como chegar, contato e o que fazer
  retiradaTitulo: { pt: 'Seu carro está pronto para retirar', 'pt-PT': 'O seu carro está pronto para levantar', en: 'Your car is ready to collect', et: 'Sinu auto on valmis äraviimiseks', it: "La tua auto è pronta per il ritiro", ru: 'Ваш автомобиль готов к выдаче' },
  ligarOficina: { pt: 'Ligar para a oficina', 'pt-PT': 'Ligar para a oficina', en: 'Call the workshop', et: 'Helista töökojale', it: "Chiama l'officina", ru: 'Позвонить в автосервис' },
  naRetiradaTitulo: { pt: 'Na retirada', 'pt-PT': 'No levantamento', en: 'When you collect the car', et: 'Auto äraviimisel', it: "Al ritiro dell'auto", ru: 'При получении автомобиля' },
  naRetirada1: { pt: 'Combine com a oficina, pela conversa ou por telefone, quando vai buscar o carro.', 'pt-PT': 'Combine com a oficina, pela conversa ou por telefone, quando vai buscar o carro.', en: 'Agree with the workshop, in the chat or by phone, when you will pick up the car.', et: 'Lepi töökojaga vestluses või telefonis kokku, millal auto järele tuled.', it: "Accordati con l'officina, in chat o al telefono, su quando passerai a prendere l'auto.", ru: 'Договоритесь с автосервисом в чате или по телефону, когда вы заберёте автомобиль.' },
  naRetirada2: { pt: 'Leve um documento de identificação.', 'pt-PT': 'Leve um documento de identificação.', en: 'Bring an identity document.', et: 'Võta kaasa isikut tõendav dokument.', it: "Porta un documento d'identità.", ru: 'Возьмите с собой документ, удостоверяющий личность.' },
  naRetirada3: { pt: 'Antes de pagar, confira com a oficina o que foi feito e o valor final.', 'pt-PT': 'Antes de pagar, confirme com a oficina o que foi feito e o valor final.', en: 'Before paying, go over the work done and the final price with the workshop.', et: 'Enne maksmist vaata koos töökojaga üle tehtud tööd ja lõplik hind.', it: "Prima di pagare, controlla con l'officina il lavoro fatto e il prezzo finale.", ru: 'Перед оплатой сверьте с автосервисом выполненные работы и итоговую сумму.' },
  naRetirada4: { pt: 'Peça a fatura ou o recibo do serviço e guarde.', 'pt-PT': 'Peça a fatura ou o recibo do serviço e guarde-o.', en: 'Ask for the invoice or receipt for the job and keep it.', et: 'Küsi tehtud töö kohta arve või kviitung ja hoia see alles.', it: 'Chiedi la fattura o la ricevuta del lavoro e conservala.', ru: 'Попросите счёт или чек за работу и сохраните его.' },
  naEntrega: { pt: 'Quando você retirar o carro, a oficina marca a entrega aqui. Depois disso você pode avaliar o serviço.', 'pt-PT': 'Quando levantar o carro, a oficina marca a entrega aqui. Depois disso pode avaliar o serviço.', en: 'When you collect the car, the workshop marks the delivery here. After that you can review the job.', et: 'Kui auto ära viid, märgib töökoda siin üleandmise. Pärast seda saad tööd hinnata.', it: "Quando ritiri l'auto, l'officina segna qui la consegna. Dopo puoi valutare il lavoro.", ru: 'Когда вы заберёте автомобиль, автосервис отметит выдачу здесь. После этого вы сможете оценить работу.' },
};
