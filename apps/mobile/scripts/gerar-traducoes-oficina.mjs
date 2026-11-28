// Gera o grupo "oficina" (e push/auth) dos 6 idiomas do app a partir das traducoes JA REVISADAS do painel
// da oficina no site (apps/web/messages/<idioma>.oficina.json) + chaves novas do app. Rodado em 27/11;
// depois disso as chaves vivem nos locales do app como as outras (rodar de novo so repoe as mesmas).
//   node scripts/gerar-traducoes-oficina.mjs                      (grupo "oficina" nos locales principais, como antes)
//   node scripts/gerar-traducoes-oficina.mjs --pacote servico     (so i18n/locales/servico/<idioma>.json)
//   node scripts/gerar-traducoes-oficina.mjs --pacotes            (todos os scripts/traducoes/*.mjs)
// Pacotes do ciclo da oficina (P0, 28/11): cada pacote tem o mapa em scripts/traducoes/<ns>.mjs
//   export const DO_SITE = { <namespace do site>: ['chave', ['destino', 'origem'], ...] };  (apps/web/messages/<idioma>*.json)
//   export const NOVAS = { chave: { pt, 'pt-PT', en, et, it, ru } };                       (sem equivalente no site)
// e a saida vai SO para i18n/locales/<ns>/<idioma>.json (regerada inteira; os locales principais nao mudam).
// Sem ICU ({n, plural, ...}): o i18next do app nao entende - use NOVAS com a variante "_um" (tDias).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.resolve(RAIZ, '../web/messages');
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];

// oficina.<chave do app> <- <namespace do site>.<chave do site>  (par [destino, origem] quando o nome muda)
const DO_SITE = {
  oficinaPedidos: ['aba_responder', 'aba_respondidos', 'aba_encerrados', 'vazio_responder', 'vazio_respondidos', 'vazio_encerrados', 'cadastroEmAnalise', 'min', 'horasMin', 'horas', 'diasHoras', 'dias', 'acidente', 'fotos', 'semFotos', 'seguro', 'novo', 'clienteAceitou', 'chegaEm', 'manha', 'tarde', 'servicoEntregue', 'clienteRecusou', 'orcamentoVenceu', 'outraOficina', 'respondidoEm', 'clienteViu', 'clienteNaoDecidiu', 'fazerOrcamento', 'novoOrcamento', 'pedidoEm', 'orcamentoEm', 'naoTenhoInteresse', 'dispensarTitulo', 'dispensarAjuda', 'motivo_nao_faz', 'motivo_faz_parte', 'motivo_sem_agenda', 'motivo_longe', 'motivo_outro', 'comentarioOpcional', 'voceDispensou', 'convidada', 'recusaMotivos', ['voltarAtras', 'desfazerDispensa']],
  oficinaSolicitacaoDetalhe: [['pedidoNaoEncontrado', 'solicitacaoNaoEncontrada'], 'urgencia', 'mensagem', 'descricaoDoProblema', 'fotosCount', 'fotoNova', 'informacoesDoVeiculo', 'marca', 'modelo', 'ano', 'placa', 'cor', 'dadosVeiculoIndisponiveis', 'cliente', 'solicitadoEm', 'modificarOrcamento', 'seuOrcamento', 'prazoDias', 'statusOrcamento', 'orcamentoFechadoEntregue', 'ligarCliente', 'orcamentoVencidoTexto', 'convidadaTexto', 'nomeAposAceite', 'recusaMotivo'],
  oficinaEnviarOrcamento: ['orcamentoRevisado', 'orcamentoEnviado', 'clienteNotificadoAceite', 'enviarOrcamento', 'jaEnviouOrcamento', 'itensOrcamento', 'itemNumero', 'remover', 'placeholderDescricaoItem', ['tipoItem_mao_de_obra', 'maoDeObra'], ['tipoItem_peca', 'peca'], ['tipoItem_material', 'material'], ['tipoItem_outro', 'outro'], ['qtd', 'placeholderQtd'], 'adicionarItem', 'total', 'prazoTotalDias', 'validadeOrcamento', 'checkinJaRealizado', 'disponibilidadeCheckin', 'ofereceDatas', 'entregaAprox', 'erroDiaFechado', 'erroDiaFechadoEnvio', 'dicaMaisDatas', 'observacoesOpcional', 'placeholderObservacoes', 'atualizarOrcamento', 'semComissaoOrcamento', 'horarioPassado', 'garantia', ['semGarantia', 'garantiaSem'], 'verPedido', ['erroItemValor', 'itemSemValor'], 'erroEnvioOrcamento', 'erroSemCheckin', ['erroValidade_passado', 'validadePassadoErro'], ['erroValidade_vazia', 'validadeVaziaErro'], ['falta_valor', 'campo_valor'], ['falta_datas', 'campo_datas'], ['falta_validade', 'campo_validade'], ['validadeAjuda', 'validadeAutoDica']],
  oficinaConversas: ['semCarro', 'pagador', 'voce', ['semConversas', 'vazio']],
  oficinaNovasDatas: [['novasDatasPedidas', 'titulo']],
};

// chaves novas do app (sem equivalente no site), nos 6 idiomas
const NOVAS = {
  abaPedidos: { pt: 'Pedidos', 'pt-PT': 'Pedidos', en: 'Requests', et: 'Päringud', it: 'Richieste', ru: 'Заявки' },
  pedidoTitulo: { pt: 'Pedido', 'pt-PT': 'Pedido', en: 'Request', et: 'Päring', it: 'Richiesta', ru: 'Заявка' },
  orcamentoTitulo: { pt: 'Orçamento', 'pt-PT': 'Orçamento', en: 'Quote', et: 'Pakkumine', it: 'Preventivo', ru: 'Предложение' },
  dona: { pt: 'Dono(a) da oficina', 'pt-PT': 'Dono(a) da oficina', en: 'Workshop owner', et: 'Töökoja omanik', it: "Titolare dell'officina", ru: 'Владелец автосервиса' },
  cargo_admin: { pt: 'Administrador(a)', 'pt-PT': 'Administrador(a)', en: 'Administrator', et: 'Administraator', it: 'Amministratore', ru: 'Администратор' },
  cargo_mecanico: { pt: 'Mecânico(a)', 'pt-PT': 'Mecânico(a)', en: 'Mechanic', et: 'Mehaanik', it: 'Meccanico', ru: 'Механик' },
  dadosNoSite: { pt: 'Endereço, horário, serviços e fotos da oficina: edite no site bipfix.com.', 'pt-PT': 'Morada, horário, serviços e fotos da oficina: edite no site bipfix.com.', en: 'Workshop address, opening hours, services and photos: edit them on bipfix.com.', et: 'Töökoja aadress, lahtiolekuajad, teenused ja fotod: muuda neid veebis bipfix.com.', it: "Indirizzo, orari, servizi e foto dell'officina: modificali su bipfix.com.", ru: 'Адрес, часы работы, услуги и фото автосервиса: редактируйте на сайте bipfix.com.' },
  linkPedidoNaoEncontrado: { pt: 'Pedido não encontrado', 'pt-PT': 'Pedido não encontrado', en: 'Request not found', et: 'Päringut ei leitud', it: 'Richiesta non trovata', ru: 'Заявка не найдена' },
  linkPedidoNaoEncontradoTexto: { pt: 'Este link não corresponde a um pedido que esta conta possa ver. Veja a sua lista de pedidos.', 'pt-PT': 'Esta ligação não corresponde a um pedido que esta conta possa ver. Veja a sua lista de pedidos.', en: 'This link does not match a request this account can see. Check your request list.', et: 'See link ei vasta ühelegi päringule, mida see konto näeb. Vaata oma päringute loendit.', it: 'Questo link non corrisponde a una richiesta visibile a questo account. Controlla il tuo elenco di richieste.', ru: 'Эта ссылка не соответствует заявке, доступной этому аккаунту. Посмотрите свой список заявок.' },
  verPedidos: { pt: 'Ver pedidos', 'pt-PT': 'Ver pedidos', en: 'View requests', et: 'Vaata päringuid', it: 'Vedi richieste', ru: 'К заявкам' },
  novasDatasPedidasTexto: { pt: 'Toque em "Modificar orçamento" para oferecer datas novas, ou confirme no site uma das datas que o cliente sugeriu.', 'pt-PT': 'Toque em "Modificar orçamento" para oferecer datas novas, ou confirme no site uma das datas que o cliente sugeriu.', en: 'Tap "Modify quote" to offer new dates, or confirm one of the dates the client suggested on the website.', et: 'Vajuta "Muuda pakkumist", et pakkuda uusi kuupäevi, või kinnita veebis üks kliendi soovitatud kuupäevadest.', it: 'Tocca "Modifica preventivo" per proporre nuove date, oppure conferma sul sito una delle date suggerite dal cliente.', ru: 'Нажмите «Изменить предложение», чтобы предложить новые даты, или подтвердите на сайте одну из дат, предложенных клиентом.' },
  validadeAte: { pt: 'Válido até {data}', 'pt-PT': 'Válido até {data}', en: 'Valid until {data}', et: 'Kehtib kuni {data}', it: 'Valido fino al {data}', ru: 'Действует до {data}' },
  datasOferecidas: { pt: 'Datas oferecidas', 'pt-PT': 'Datas oferecidas', en: 'Offered dates', et: 'Pakutud kuupäevad', it: 'Date proposte', ru: 'Предложенные даты' },
  revisaoNoSite: { pt: 'Para propor uma revisão deste orçamento aceito, use o site bipfix.com.', 'pt-PT': 'Para propor uma revisão deste orçamento aceite, use o site bipfix.com.', en: 'To propose a revision of this accepted quote, use bipfix.com.', et: 'Vastuvõetud pakkumise muutmise ettepaneku tegemiseks kasuta veebi bipfix.com.', it: 'Per proporre una revisione di questo preventivo accettato usa bipfix.com.', ru: 'Чтобы предложить изменение принятого предложения, используйте сайт bipfix.com.' },
  preferenciaMotorista: { pt: 'Quando o motorista pode levar o carro', 'pt-PT': 'Quando o condutor pode levar o carro', en: 'When the driver can bring the car', et: 'Millal juht saab auto tuua', it: "Quando il conducente può portare l'auto", ru: 'Когда водитель может привезти машину' },
  prefUrgente: { pt: 'o quanto antes', 'pt-PT': 'o quanto antes', en: 'as soon as possible', et: 'võimalikult kiiresti', it: 'il prima possibile', ru: 'как можно скорее' },
  prefQualquerDia: { pt: 'qualquer dia útil', 'pt-PT': 'qualquer dia útil', en: 'any weekday', et: 'ükskõik milline tööpäev', it: 'qualsiasi giorno lavorativo', ru: 'любой будний день' },
  valorUnitario: { pt: 'Valor ({moeda})', 'pt-PT': 'Valor ({moeda})', en: 'Price ({moeda})', et: 'Hind ({moeda})', it: 'Prezzo ({moeda})', ru: 'Цена ({moeda})' },
  comissaoInfo: { pt: 'Comissão BipFix: {pct}% do total, paga no fim do serviço.', 'pt-PT': 'Comissão BipFix: {pct}% do total, paga no fim do serviço.', en: 'BipFix commission: {pct}% of the total, paid when the job is done.', et: 'BipFixi vahendustasu: {pct}% kogusummast, makstakse töö lõpus.', it: 'Commissione BipFix: {pct}% del totale, pagata a fine lavoro.', ru: 'Комиссия BipFix: {pct}% от суммы, оплачивается после завершения работы.' },
  dia_um: { pt: '1 dia', 'pt-PT': '1 dia', en: '1 day', et: '1 päev', it: '1 giorno', ru: '1 день' },
  ano_um: { pt: '1 ano', 'pt-PT': '1 ano', en: '1 year', et: '1 aasta', it: '1 anno', ru: '1 год' },
  anos: { pt: '{n} anos', 'pt-PT': '{n} anos', en: '{n} years', et: '{n} aastat', it: '{n} anni', ru: '{n} года' },
  escolhaDia: { pt: 'Escolha o dia', 'pt-PT': 'Escolha o dia', en: 'Choose the day', et: 'Vali päev', it: 'Scegli il giorno', ru: 'Выберите день' },
  escolhaPeriodo: { pt: 'Escolha o período de chegada', 'pt-PT': 'Escolha o período de chegada', en: 'Choose the arrival window', et: 'Vali saabumise ajavahemik', it: 'Scegli la fascia di arrivo', ru: 'Выберите время приезда' },
  diaCurto: { pt: 'dia', 'pt-PT': 'dia', en: 'day', et: 'päev', it: 'giorno', ru: 'день' },
  erroValidade_antes: { pt: 'A validade precisa ser pelo menos o último dia de check-in.', 'pt-PT': 'A validade tem de ser pelo menos o último dia de check-in.', en: 'The validity must be at least the last check-in day.', et: 'Kehtivus peab olema vähemalt viimane vastuvõtupäev.', it: "La validità deve arrivare almeno all'ultimo giorno di check-in.", ru: 'Срок действия должен быть не раньше последней даты приёма.' },
  faltam: { pt: 'Falta', 'pt-PT': 'Falta', en: 'Missing', et: 'Puudu', it: 'Manca', ru: 'Не хватает' },
  bloqueado_fechado: { pt: 'Este pedido está encerrado. O orçamento não pode mais ser alterado.', 'pt-PT': 'Este pedido está encerrado. O orçamento já não pode ser alterado.', en: 'This request is closed. The quote can no longer be changed.', et: 'See päring on lõpetatud. Pakkumist ei saa enam muuta.', it: 'Questa richiesta è chiusa. Il preventivo non può più essere modificato.', ru: 'Эта заявка закрыта. Предложение больше нельзя изменить.' },
  bloqueado_equipe: { pt: 'Só a conta do dono da oficina envia orçamentos pelo app (a equipe não tem essa permissão). Peça ao dono para orçar.', 'pt-PT': 'Só a conta do dono da oficina envia orçamentos pela app (a equipa não tem essa permissão). Peça ao dono para orçar.', en: "Only the workshop owner's account can send quotes in the app (staff accounts do not have this permission). Ask the owner to quote.", et: 'Pakkumisi saab rakenduses saata ainult töökoja omaniku konto (meeskonna kontodel seda õigust pole). Palu omanikul pakkumine teha.', it: "Solo l'account del titolare dell'officina può inviare preventivi nell'app (gli account del personale non hanno questo permesso). Chiedi al titolare di fare il preventivo.", ru: 'Отправлять предложения в приложении может только аккаунт владельца автосервиса (у сотрудников нет такого права). Попросите владельца составить предложение.' },
  // plural sem ICU (o i18next do app nao entende {dias, plural, ...}: "1 other {# päeva}}" na tela - A2); a tela usa tDias
  prazoDias: { pt: 'Prazo do conserto: {dias} dias', 'pt-PT': 'Prazo do conserto: {dias} dias', en: 'Repair time: {dias} days', et: 'Remondi kestus: {dias} päeva', it: 'Tempo di riparazione: {dias} giorni', ru: 'Срок ремонта: {dias} дн.' },
  prazoDias_um: { pt: 'Prazo do conserto: 1 dia', 'pt-PT': 'Prazo do conserto: 1 dia', en: 'Repair time: 1 day', et: 'Remondi kestus: 1 päev', it: 'Tempo di riparazione: 1 giorno', ru: 'Срок ремонта: 1 день' },
  semMudanca: { pt: 'Nada mudou no orçamento: o cliente não foi avisado de novo.', 'pt-PT': 'Nada mudou no orçamento: o cliente não foi avisado de novo.', en: 'Nothing changed in the quote: the client was not notified again.', et: 'Pakkumises ei muutunud midagi: klienti uuesti ei teavitatud.', it: 'Nulla è cambiato nel preventivo: il cliente non è stato avvisato di nuovo.', ru: 'В предложении ничего не изменилось: клиент повторно не уведомлён.' },
  avisoClienteFalhou: { pt: 'O orçamento foi gravado, mas NÃO conseguimos avisar o cliente agora ({codigo}). Ele vê o orçamento ao abrir o pedido; se quiser, mande uma mensagem.', 'pt-PT': 'O orçamento foi gravado, mas NÃO conseguimos avisar o cliente agora ({codigo}). Ele vê o orçamento ao abrir o pedido; se quiser, envie uma mensagem.', en: 'The quote was saved, but we could NOT notify the client right now ({codigo}). They will see it when they open the request; you can also send a message.', et: 'Pakkumine salvestati, aga klienti EI õnnestunud praegu teavitada ({codigo}). Ta näeb pakkumist päringut avades; soovi korral saada sõnum.', it: 'Il preventivo è stato salvato, ma NON siamo riusciti ad avvisare il cliente adesso ({codigo}). Lo vedrà aprendo la richiesta; puoi anche inviare un messaggio.', ru: 'Предложение сохранено, но уведомить клиента сейчас НЕ удалось ({codigo}). Он увидит его, открыв заявку; при желании отправьте сообщение.' },
  // limite de avisos por hora: o que saiu e o que nao saiu, sem mentir (re-revisao 28/11)
  avisoLimitadoPrimeiro: { pt: 'Orçamento enviado. O cliente vê o aviso no app/sino, mas o e-mail e o SMS desta vez não foram enviados (limite de avisos por hora).', 'pt-PT': 'Orçamento enviado. O cliente vê o aviso na app/sino, mas o e-mail e o SMS desta vez não foram enviados (limite de avisos por hora).', en: 'Quote sent. The client sees the notice in the app/bell, but the e-mail and SMS were not sent this time (hourly notice limit).', et: 'Pakkumine saadetud. Klient näeb teadet rakenduses/kellukesel, aga e-kirja ja SMS-i seekord ei saadetud (teadete tunnilimiit).', it: "Preventivo inviato. Il cliente vede l'avviso nell'app/campanella, ma e-mail e SMS questa volta non sono stati inviati (limite orario di avvisi).", ru: 'Предложение отправлено. Клиент видит уведомление в приложении/колокольчике, но e-mail и SMS в этот раз не отправлены (лимит уведомлений в час).' },
  avisoLimitadoRevisao: { pt: 'Alteração gravada e resumo enviado no chat, mas o cliente NÃO recebeu aviso/push desta vez (limite de 10 alterações por hora). Se for urgente, mande uma mensagem.', 'pt-PT': 'Alteração gravada e resumo enviado no chat, mas o cliente NÃO recebeu aviso/push desta vez (limite de 10 alterações por hora). Se for urgente, envie uma mensagem.', en: 'Change saved and the summary posted in the chat, but the client did NOT get a notice/push this time (limit of 10 changes per hour). If urgent, send a message.', et: 'Muudatus salvestatud ja kokkuvõte vestlusesse saadetud, aga klient EI saanud seekord teadet/pushi (10 muudatust tunnis). Kui kiire, saada sõnum.', it: 'Modifica salvata e riepilogo inviato in chat, ma il cliente NON ha ricevuto avviso/push questa volta (limite di 10 modifiche all\'ora). Se urgente, invia un messaggio.', ru: 'Изменение сохранено, сводка отправлена в чат, но клиент НЕ получил уведомление/push в этот раз (лимит 10 изменений в час). Если срочно, отправьте сообщение.' },
  valorInvalido: { pt: 'Valor inválido: use só números, por exemplo 120 ou 99,90.', 'pt-PT': 'Valor inválido: use só números, por exemplo 120 ou 99,90.', en: 'Invalid amount: digits only, e.g. 120 or 99.90.', et: 'Vigane summa: ainult numbrid, nt 120 või 99,90.', it: 'Importo non valido: solo numeri, ad es. 120 o 99,90.', ru: 'Неверная сумма: только цифры, например 120 или 99,90.' },
  descartarTitulo: { pt: 'Sair sem enviar?', 'pt-PT': 'Sair sem enviar?', en: 'Leave without sending?', et: 'Lahkud saatmata?', it: 'Uscire senza inviare?', ru: 'Выйти без отправки?' },
  descartarTexto: { pt: 'O que você preencheu neste orçamento será perdido.', 'pt-PT': 'O que preencheu neste orçamento será perdido.', en: 'What you filled in this quote will be lost.', et: 'Selles pakkumises täidetu läheb kaduma.', it: 'Quello che hai inserito in questo preventivo andrà perso.', ru: 'Заполненное в этом предложении будет потеряно.' },
  descartar: { pt: 'Sair e perder', 'pt-PT': 'Sair e perder', en: 'Leave and discard', et: 'Lahku ja loobu', it: 'Esci e scarta', ru: 'Выйти и отменить' },
  abrirNoSite: { pt: 'Abrir no site', 'pt-PT': 'Abrir no site', en: 'Open on the website', et: 'Ava veebis', it: 'Apri sul sito', ru: 'Открыть на сайте' },
  excluirContaTexto: { pt: 'A sua conta e a oficina saem do BipFix: não será mais possível entrar com este e-mail e a página pública da oficina some.', 'pt-PT': 'A sua conta e a oficina saem do BipFix: deixa de ser possível entrar com este e-mail e a página pública da oficina desaparece.', en: 'Your account and the workshop leave BipFix: you can no longer sign in with this e-mail and the public workshop page disappears.', et: 'Sinu konto ja töökoda lahkuvad BipFixist: selle e-postiga ei saa enam sisse logida ja töökoja avalik leht kaob.', it: "Il tuo account e l'officina escono da BipFix: non potrai più accedere con questa e-mail e la pagina pubblica dell'officina scompare.", ru: 'Ваш аккаунт и автосервис удаляются из BipFix: войти с этим e-mail больше нельзя, публичная страница автосервиса исчезает.' },
  excluirContaDetalhes: { pt: 'Os pedidos em aberto com orçamento seu são cancelados e os clientes avisados. O histórico de serviços já feitos fica anônimo (garantia e contabilidade dos clientes). Com um carro na oficina agora, exclua depois da entrega.', 'pt-PT': 'Os pedidos em aberto com orçamento seu são cancelados e os clientes avisados. O histórico de serviços já feitos fica anónimo (garantia e contabilidade dos clientes). Com um carro na oficina agora, elimine depois da entrega.', en: 'Open requests with your quote are cancelled and the clients notified. The history of completed jobs stays anonymous (warranty and bookkeeping for clients). With a car in the workshop now, delete after delivery.', et: 'Avatud päringud sinu pakkumisega tühistatakse ja kliente teavitatakse. Tehtud tööde ajalugu jääb anonüümsena alles (klientide garantii ja raamatupidamine). Kui auto on praegu töökojas, kustuta pärast üleandmist.', it: 'Le richieste aperte con un tuo preventivo vengono annullate e i clienti avvisati. Lo storico dei lavori fatti resta anonimo (garanzia e contabilità dei clienti). Con un\'auto in officina adesso, elimina dopo la consegna.', ru: 'Открытые заявки с вашим предложением отменяются, клиенты уведомляются. История выполненных работ остаётся анонимной (гарантия и учёт клиентов). Если машина сейчас в сервисе, удалите после выдачи.' },
  excluirContaAjuda: { pt: 'Não quer mais usar o BipFix?', 'pt-PT': 'Não quer mais usar o BipFix?', en: 'No longer want to use BipFix?', et: 'Ei soovi BipFixi enam kasutada?', it: 'Non vuoi più usare BipFix?', ru: 'Больше не хотите пользоваться BipFix?' },
  semRede: { pt: 'Sem conexão com a internet. Mostrando o que foi carregado por último.', 'pt-PT': 'Sem ligação à internet. A mostrar o que foi carregado por último.', en: 'No internet connection. Showing what was last loaded.', et: 'Internetiühendus puudub. Näitame viimati laaditut.', it: 'Nessuna connessione a internet. Mostriamo gli ultimi dati caricati.', ru: 'Нет подключения к интернету. Показаны последние загруженные данные.' },
  semRedeCurto: { pt: 'Sem conexão com a internet.', 'pt-PT': 'Sem ligação à internet.', en: 'No internet connection.', et: 'Internetiühendus puudub.', it: 'Nessuna connessione a internet.', ru: 'Нет подключения к интернету.' },
  erroCarregar: { pt: 'Não foi possível carregar os pedidos ({codigo}). Tente de novo; se continuar, avise a BipFix.', 'pt-PT': 'Não foi possível carregar os pedidos ({codigo}). Tente de novo; se continuar, avise a BipFix.', en: 'Could not load the requests ({codigo}). Try again; if it persists, tell BipFix.', et: 'Päringute laadimine ebaõnnestus ({codigo}). Proovi uuesti; kui viga püsib, teata BipFixile.', it: 'Impossibile caricare le richieste ({codigo}). Riprova; se continua, avvisa BipFix.', ru: 'Не удалось загрузить заявки ({codigo}). Попробуйте снова; если повторится, сообщите BipFix.' },
  tentarDeNovo: { pt: 'Tentar de novo', 'pt-PT': 'Tentar de novo', en: 'Try again', et: 'Proovi uuesti', it: 'Riprova', ru: 'Повторить' },
  bloqueado_mecanico: { pt: 'Só o dono ou um administrador da oficina envia orçamentos.', 'pt-PT': 'Só o dono ou um administrador da oficina envia orçamentos.', en: 'Only the workshop owner or an administrator can send quotes.', et: 'Pakkumisi saab saata ainult töökoja omanik või administraator.', it: "Solo il titolare o un amministratore dell'officina può inviare preventivi.", ru: 'Отправлять предложения может только владелец или администратор автосервиса.' },
};
const AUTH = {
  semOficina: { pt: 'Esta conta de oficina ainda não tem uma oficina ativa. Fale com o dono da oficina ou com a BipFix.', 'pt-PT': 'Esta conta de oficina ainda não tem uma oficina ativa. Fale com o dono da oficina ou com a BipFix.', en: 'This workshop account has no active workshop yet. Contact the workshop owner or BipFix.', et: 'Sellel töökoja kontol pole veel aktiivset töökoda. Võta ühendust töökoja omaniku või BipFixiga.', it: "Questo account officina non ha ancora un'officina attiva. Contatta il titolare dell'officina o BipFix.", ru: 'У этого аккаунта автосервиса пока нет активного автосервиса. Свяжитесь с владельцем автосервиса или BipFix.' },
  tipoNaoSuportado: { pt: 'Esta conta não pode usar o app. Lojas de peças e administradores entram pelo site bipfix.com.', 'pt-PT': 'Esta conta não pode usar a app. Lojas de peças e administradores entram pelo site bipfix.com.', en: 'This account cannot use the app. Parts shops and administrators sign in at bipfix.com.', et: 'See konto ei saa rakendust kasutada. Varuosapoed ja administraatorid logivad sisse veebis bipfix.com.', it: "Questo account non può usare l'app. Negozi di ricambi e amministratori accedono su bipfix.com.", ru: 'Этот аккаунт не может использовать приложение. Магазины запчастей и администраторы входят на сайте bipfix.com.' },
};
const PUSH = {
  canal_pedidos: { pt: 'Pedidos e orçamentos', 'pt-PT': 'Pedidos e orçamentos', en: 'Requests and quotes', et: 'Päringud ja pakkumised', it: 'Richieste e preventivi', ru: 'Заявки и предложения' },
  canal_mensagens: { pt: 'Mensagens', 'pt-PT': 'Mensagens', en: 'Messages', et: 'Sõnumid', it: 'Messaggi', ru: 'Сообщения' },
  canal_avisos: { pt: 'Outros avisos', 'pt-PT': 'Outros avisos', en: 'Other notifications', et: 'Muud teated', it: 'Altri avvisi', ru: 'Другие уведомления' },
};
const INTL = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };

// ---- modo pacote ----
const args = process.argv.slice(2);
if (args.includes('--pacote') || args.includes('--pacotes')) {
  const DIR = path.join(RAIZ, 'scripts/traducoes');
  const nomes = args.includes('--pacotes')
    ? fs.readdirSync(DIR).filter((f) => f.endsWith('.mjs')).map((f) => f.replace(/\.mjs$/, ''))
    : args.filter((a, i) => args[i - 1] === '--pacote');
  if (!nomes.length) throw new Error('uso: --pacote <ns> ou --pacotes');
  // todas as mensagens do site num objeto por idioma (<l>.json + <l>.<area>.json, como o next-intl junta)
  const siteTudo = (l) => fs.readdirSync(WEB).filter((f) => f === `${l}.json` || (f.startsWith(`${l}.`) && f.endsWith('.json')))
    .reduce((o, f) => ({ ...o, ...JSON.parse(fs.readFileSync(path.join(WEB, f), 'utf8')) }), {});
  const comIcu = (v) => (typeof v === 'string' ? /\{\w+,\s*(plural|select|selectordinal)/.test(v) : v && typeof v === 'object' ? Object.values(v).some(comIcu) : false);
  for (const ns of nomes) {
    const arqMapa = path.join(DIR, `${ns}.mjs`);
    if (!fs.existsSync(arqMapa)) throw new Error(`${arqMapa} nao existe`);
    if (!fs.existsSync(path.join(RAIZ, 'i18n/locales', ns))) throw new Error(`pasta i18n/locales/${ns} nao existe (criar e registrar em i18n/pacotes.ts)`);
    const { DO_SITE: mapaSite = {}, NOVAS: novas = {} } = await import(pathToFileURL(arqMapa).href);
    for (const l of IDIOMAS) {
      const site = siteTudo(l);
      const out = {};
      for (const [nsSite, chaves] of Object.entries(mapaSite)) for (const c of chaves) {
        const [destino, origem] = Array.isArray(c) ? c : [c, c];
        const v = site[nsSite]?.[origem];
        if (v === undefined) throw new Error(`${ns} ${l}: ${nsSite}.${origem} nao existe no site`);
        if (comIcu(v)) throw new Error(`${ns} ${l}: ${nsSite}.${origem} tem ICU (plural/select) - use NOVAS`);
        out[destino] = v;
      }
      for (const [k, v] of Object.entries(novas)) {
        if (v?.[l] === undefined) throw new Error(`${ns}: NOVAS.${k} sem ${l}`);
        out[k] = v[l];
      }
      fs.writeFileSync(path.join(RAIZ, 'i18n/locales', ns, `${l}.json`), JSON.stringify(out, null, 2) + '\n');
      console.log(ns, l, Object.keys(out).length, 'chaves');
    }
  }
  process.exit(0);
}

for (const l of IDIOMAS) {
  const arq = path.join(RAIZ, 'i18n/locales', `${l}.json`);
  const app = JSON.parse(fs.readFileSync(arq, 'utf8'));
  const site = JSON.parse(fs.readFileSync(path.join(WEB, `${l}.oficina.json`), 'utf8'));
  const siteBase = JSON.parse(fs.readFileSync(path.join(WEB, `${l}.json`), 'utf8'));
  const of = {};
  for (const [ns, chaves] of Object.entries(DO_SITE)) for (const c of chaves) {
    const [destino, origem] = Array.isArray(c) ? c : [c, c];
    if (site[ns]?.[origem] === undefined) throw new Error(`${l}: ${ns}.${origem} nao existe no site`);
    of[destino] = site[ns][origem];
  }
  for (const [k, v] of Object.entries(NOVAS)) of[k] = v[l];
  of.bloqueado_aceito = of.revisaoNoSite;
  // dias da semana curtos pelo Intl (segunda = 1 ... sabado = 6; 30/11/2026 e segunda)
  const fmt = new Intl.DateTimeFormat(INTL[l], { weekday: 'short', timeZone: 'UTC' });
  for (let d = 1; d <= 6; d++) of[`diaSemana_${d}`] = fmt.format(new Date(Date.UTC(2026, 10, 29 + d)));
  app.oficina = of;
  app.push = Object.fromEntries(Object.entries(PUSH).map(([k, v]) => [k, v[l]]));
  app.auth.semOficina = AUTH.semOficina[l];
  app.auth.tipoNaoSuportado = AUTH.tipoNaoSuportado[l];
  app.constants.tiposOcorrencia = siteBase.constants.tiposOcorrencia;
  // pedido vencido (072): o selo mostrava "expirada" cru (M4)
  app.constants.statusSolicitacao.expirada = { pt: 'Vencido', 'pt-PT': 'Expirado', en: 'Expired', et: 'Aegunud', it: 'Scaduta', ru: 'Истекла' }[l];
  fs.writeFileSync(arq, JSON.stringify(app, null, 2) + '\n');
  console.log(l, Object.keys(of).length, 'chaves em oficina');
}
