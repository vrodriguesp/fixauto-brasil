// fix-ciclo-app (28/11) - correcoes do app depois do reteste completo do app-ciclo
// (Documentos/Analises/app_ciclo_2026-11-28/AUDITORIA.md). Mapa do pacote: so este pacote mexe aqui e em
// i18n/locales/fixApp/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote fixApp
// Regras de texto: motorista sem promessa de tempo, sem "sem conta", nada prometido em nome da oficina; nada de
// nome do mecanico para o motorista (decisao C).
export const DO_SITE = {
  // ponto 5 do dono (29/11): chat de suporte "Kirjuta BipFixile" no app - mesmos textos do site (components/suporte/ChatSuporte.tsx)
  suporte: [['sup_titulo', 'titulo'], ['sup_vazio', 'vazio'], ['sup_placeholder', 'placeholder'], ['sup_enviar', 'enviar'], ['sup_erro', 'erro'], ['sup_traduzida', 'traduzida']],
  // B09 / ponto 4 do dono: "Quando voce pode levar o carro?" (mesmos textos do site, components/cliente/PreferenciaHorario.tsx)
  preferencia: [
    ['pref_titulo', 'titulo'], ['pref_opcional', 'opcional'], ['pref_texto', 'texto'], ['pref_diasTitulo', 'diasTitulo'], ['pref_partesTitulo', 'partesTitulo'],
    ['pref_manha', 'manha'], ['pref_tarde', 'tarde'], ['pref_manhaCurto', 'manhaCurto'], ['pref_tardeCurto', 'tardeCurto'], ['pref_qualquer', 'qualquer'],
    ['pref_urgente', 'urgente'], ['pref_guardar', 'guardar'], ['pref_guardando', 'guardando'], ['pref_continuar', 'continuar'], ['pref_agoraNao', 'agoraNao'],
    ['pref_guardado', 'guardado'], ['pref_suaPreferencia', 'suaPreferencia'], ['pref_mudar', 'mudar'],
  ],
};

export const NOVAS = {
  // B02: 4a mudanca de endereco em 24 h (429 MUITAS_TENTATIVAS)
  enderecoLimite: {
    pt: 'Você já mudou o endereço deste pedido 3 vezes hoje. Tente amanhã ou escreva à oficina.',
    'pt-PT': 'Já alterou a morada deste pedido 3 vezes hoje. Tente amanhã ou escreva à oficina.',
    en: 'You have already changed the address of this request 3 times today. Try again tomorrow or write to the workshop.',
    et: 'Oled selle päringu aadressi täna juba 3 korda muutnud. Proovi homme uuesti või kirjuta töökojale.',
    it: "Hai già cambiato l'indirizzo di questa richiesta 3 volte oggi. Riprova domani o scrivi all'officina.",
    ru: 'Вы уже трижды меняли адрес этой заявки сегодня. Попробуйте завтра или напишите автосервису.',
  },
  // H11: com orcamento o campo de endereco sumia sem explicacao (decisao B1: so ate o 1o orcamento)
  enderecoSoAntes: {
    pt: 'O endereço só pode ser mudado antes do primeiro orçamento. Se ele mudou, escreva à oficina.',
    'pt-PT': 'A morada só pode ser alterada antes do primeiro orçamento. Se mudou, escreva à oficina.',
    en: 'The address can only be changed before the first quote. If it has changed, write to the workshop.',
    et: 'Aadressi saab muuta ainult enne esimest hinnapakkumist. Kui aadress muutus, kirjuta töökojale.',
    it: "L'indirizzo si può cambiare solo prima del primo preventivo. Se è cambiato, scrivi all'officina.",
    ru: 'Адрес можно изменить только до первой сметы. Если адрес изменился, напишите автосервису.',
  },
  // H10/B20: regra do dono - nenhuma nota antes de 3 avaliacoes
  poucasAvaliacoes: {
    pt: 'Ainda poucas avaliações', 'pt-PT': 'Ainda poucas avaliações', en: 'Only a few reviews so far',
    et: 'Hinnanguid on veel vähe', it: 'Ancora poche recensioni', ru: 'Пока мало отзывов',
  },
  // 494: "Peida kõik" pergunta antes
  limparAvisosTitulo: {
    pt: 'Limpar todos os avisos?', 'pt-PT': 'Limpar todos os avisos?', en: 'Clear all notices?',
    et: 'Peida kõik teated?', it: 'Nascondere tutti gli avvisi?', ru: 'Скрыть все уведомления?',
  },
  limparAvisosTexto: {
    pt: 'Eles saem do início, mas continuam no sino.', 'pt-PT': 'Saem do início, mas continuam no sino.', en: 'They leave the home screen but stay under the bell.',
    et: 'Need kaovad avalehelt, aga jäävad kellukese alla alles.', it: 'Spariscono dalla schermata iniziale ma restano sotto la campanella.', ru: 'Они исчезнут с главного экрана, но останутся под колокольчиком.',
  },
  // I-191: sessao vencida numa acao
  sessaoExpirada: {
    pt: 'Sua sessão terminou. Entre de novo para continuar.', 'pt-PT': 'A sua sessão terminou. Inicie sessão de novo para continuar.', en: 'Your session has ended. Sign in again to continue.',
    et: 'Sinu seanss on lõppenud. Jätkamiseks logi uuesti sisse.', it: 'La sessione è scaduta. Accedi di nuovo per continuare.', ru: 'Сеанс завершён. Войдите снова, чтобы продолжить.',
  },
  // B08: entrega dupla
  jaEntregue: {
    pt: 'Este carro já foi entregue ao cliente.', 'pt-PT': 'Este carro já foi entregue ao cliente.', en: 'This car has already been handed over to the customer.',
    et: 'See auto on kliendile juba üle antud.', it: "Quest'auto è già stata consegnata al cliente.", ru: 'Эта машина уже выдана клиенту.',
  },
  // H16: sem garantia no orcamento, nao dizer "a garantia comeca"
  confirmarEntregaSemGarantia: {
    pt: 'Entregar o carro ao cliente? O serviço é fechado e o cliente é convidado a avaliar.',
    'pt-PT': 'Entregar o carro ao cliente? O serviço é fechado e o cliente é convidado a avaliar.',
    en: 'Hand the car over to the customer? The job is closed and the customer is asked to rate.',
    et: 'Anda auto kliendile üle? Töö suletakse ja kliendil palutakse hinnata.',
    it: "Consegnare l'auto al cliente? Il lavoro viene chiuso e al cliente viene chiesto di valutare.",
    ru: 'Выдать автомобиль клиенту? Работа закрывается, клиента попросят оценить.',
  },
  // I-11/I-12: tela da oficina aberta com a conta de motorista
  soOficinaTitulo: {
    pt: 'Esta tela é da oficina', 'pt-PT': 'Este ecrã é da oficina', en: 'This screen is for workshops',
    et: 'See vaade on töökojale', it: "Questa schermata è per l'officina", ru: 'Этот экран для автосервиса',
  },
  soOficinaTexto: {
    pt: 'Você entrou com uma conta de motorista. Os seus pedidos estão no início.', 'pt-PT': 'Entrou com uma conta de condutor. Os seus pedidos estão no início.',
    en: 'You are signed in with a driver account. Your requests are on the home screen.',
    et: 'Oled sisse logitud juhi kontoga. Sinu päringud on avalehel.', it: 'Hai effettuato l’accesso con un account conducente. Le tue richieste sono nella schermata iniziale.',
    ru: 'Вы вошли с аккаунтом водителя. Ваши заявки — на главном экране.',
  },
  irInicio: { pt: 'Ir para o início', 'pt-PT': 'Ir para o início', en: 'Go to home', et: 'Mine avalehele', it: 'Vai alla home', ru: 'На главную' },
  // I-9: funcionario desativado pela dona
  equipeDesativada: {
    pt: 'O seu acesso à oficina foi desligado pelo dono da oficina. Peça ao dono para ligá-lo de novo.',
    'pt-PT': 'O seu acesso à oficina foi desligado pelo dono da oficina. Peça ao dono para o ligar de novo.',
    en: 'Your access to the workshop was switched off by the workshop owner. Ask the owner to switch it on again.',
    et: 'Töökoja omanik lülitas sinu ligipääsu töökojale välja. Palu omanikul see uuesti sisse lülitada.',
    it: "Il titolare dell'officina ha disattivato il tuo accesso. Chiedi al titolare di riattivarlo.",
    ru: 'Владелец автосервиса отключил ваш доступ. Попросите владельца включить его снова.',
  },
  // H3: duracoes com as unidades do idioma (antes "5 h 03", "2 d" com letras latinas no russo)
  dur_min: { pt: '{m} min', 'pt-PT': '{m} min', en: '{m} min', et: '{m} min', it: '{m} min', ru: '{m} мин' },
  dur_h: { pt: '{h} h', 'pt-PT': '{h} h', en: '{h} h', et: '{h} t', it: '{h} h', ru: '{h} ч' },
  dur_hm: { pt: '{h} h {m} min', 'pt-PT': '{h} h {m} min', en: '{h} h {m} min', et: '{h} t {m} min', it: '{h} h {m} min', ru: '{h} ч {m} мин' },
  dur_d: { pt: '{d} d', 'pt-PT': '{d} d', en: '{d} d', et: '{d} p', it: '{d} g', ru: '{d} дн.' },
  dur_dh: { pt: '{d} d {h} h', 'pt-PT': '{d} d {h} h', en: '{d} d {h} h', et: '{d} p {h} t', it: '{d} g {h} h', ru: '{d} дн. {h} ч' },
  // B07/H19: o texto da revisao prometia 3 saidas e "salvo no seu perfil"; o motorista so tem confirmar ou recusar e levar o
  // carro. Recusar = fim do servico com ESTA oficina e o pedido reabre (decisao do dono 29/11, igual ao 457 do site)
  revisaoTexto: {
    pt: 'O orçamento já foi aceito. Mude as linhas e explique o motivo. O cliente confirma o novo valor, ou recusa e leva o carro embora (o serviço com a sua oficina termina e o pedido volta a ficar aberto para outras oficinas). O valor só muda quando o cliente confirma. Tudo fica no histórico deste pedido.',
    'pt-PT': 'O orçamento já foi aceite. Altere as linhas e explique o motivo. O cliente confirma o novo valor, ou recusa e leva o carro (o serviço com a sua oficina termina e o pedido volta a ficar aberto para outras oficinas). O valor só muda quando o cliente confirma. Tudo fica no histórico deste pedido.',
    en: 'The quote is already accepted. Change the lines and explain why. The customer either confirms the new amount, or refuses and takes the car away (the job with your workshop ends and the request reopens for other workshops). The amount only changes when the customer confirms. Everything stays in this request’s history.',
    et: 'Hinnapakkumine on juba kinnitatud. Muuda ridu ja selgita põhjust. Klient kas kinnitab uue summa või keeldub ja viib auto ära (töö sinu töökojaga lõpeb ja päring avatakse uuesti teistele töökodadele). Summa muutub ainult kliendi kinnitusel. Kõik muudatused jäävad selle päringu ajalukku.',
    it: "Il preventivo è già stato accettato. Modifica le righe e spiega il motivo. Il cliente conferma il nuovo importo oppure rifiuta e ritira l'auto (il lavoro con la tua officina si chiude e la richiesta torna aperta per altre officine). L'importo cambia solo con la conferma del cliente. Tutto resta nella cronologia di questa richiesta.",
    ru: 'Предложение уже принято. Измените строки и объясните причину. Клиент либо подтверждает новую сумму, либо отказывается и забирает машину (работа с вашим автосервисом завершается, и заявка снова открывается для других автосервисов). Сумма меняется только после подтверждения клиента. Все изменения сохраняются в истории заявки.',
  },
  // H18: revisao de valor pendente na tela do pedido
  revisaoAguardando: {
    pt: 'Mudança de valor {de} → {para}, aguardando a resposta do cliente', 'pt-PT': 'Alteração de valor {de} → {para}, a aguardar a resposta do cliente',
    en: 'Price change {de} → {para}, waiting for the customer’s answer', et: 'Hinnamuudatus {de} → {para} ootab kliendi vastust',
    it: 'Modifica del prezzo {de} → {para}, in attesa della risposta del cliente', ru: 'Изменение цены {de} → {para} ждёт ответа клиента',
  },
  // PB04: cotacao criada, aviso as lojas falhou (sem rede)
  fornecedoresNaoAvisados: {
    pt: 'A cotação foi criada, mas as lojas ainda não foram avisadas (sem conexão).', 'pt-PT': 'A cotação foi criada, mas as lojas ainda não foram avisadas (sem ligação).',
    en: 'The quote request was created, but the shops have not been notified yet (no connection).', et: 'Hinnapäring on loodud, aga poode pole veel teavitatud (ühendus puudub).',
    it: 'La richiesta è stata creata, ma i negozi non sono ancora stati avvisati (nessuna connessione).', ru: 'Запрос создан, но магазины ещё не оповещены (нет соединения).',
  },
  avisarFornecedores: { pt: 'Avisar as lojas agora', 'pt-PT': 'Avisar as lojas agora', en: 'Notify the shops now', et: 'Teavita poode kohe', it: 'Avvisa i negozi ora', ru: 'Оповестить магазины сейчас' },
  // PB11: linha do P-7 de pedido cancelado
  p7LinhaCancelado: { pt: '{peca} - {fornecedor} (cancelado em {data})', 'pt-PT': '{peca} - {fornecedor} (cancelado em {data})', en: '{peca} - {fornecedor} (cancelled on {data})', et: '{peca} - {fornecedor} (tühistatud {data})', it: '{peca} - {fornecedor} (annullato il {data})', ru: '{peca} - {fornecedor} (отменён {data})' },
  // B5: orcamento aceito - a mudanca e pela revisao no app
  aceitoRevisaoNoApp: {
    pt: 'O cliente já aceitou este orçamento. Para mudar valor ou itens, proponha uma mudança: o cliente decide.', 'pt-PT': 'O cliente já aceitou este orçamento. Para alterar valor ou itens, proponha uma alteração: o cliente decide.',
    en: 'The customer has already accepted this quote. To change the price or lines, propose a change: the customer decides.', et: 'Klient on selle pakkumise juba vastu võtnud. Hinna või ridade muutmiseks paku muudatust: klient otsustab.',
    it: 'Il cliente ha già accettato questo preventivo. Per cambiare prezzo o righe, proponi una modifica: decide il cliente.', ru: 'Клиент уже принял это предложение. Чтобы изменить цену или строки, предложите изменение: решает клиент.',
  },
  // H2/B18: posto com outro carro agora
  postoOcupado: { pt: '{nome} · ocupado', 'pt-PT': '{nome} · ocupado', en: '{nome} · occupied', et: '{nome} · hõivatud', it: '{nome} · occupato', ru: '{nome} · занято' },
  // H17: data de chegada que ja passou; hora da entrega
  deviaChegar: { pt: 'Devia chegar {dia}, {janela}', 'pt-PT': 'Devia chegar {dia}, {janela}', en: 'Was due {dia}, {janela}', et: 'Pidi saabuma {dia}, {janela}', it: 'Doveva arrivare {dia}, {janela}', ru: 'Должен был приехать {dia}, {janela}' },
  entregueEm: { pt: 'Entregue {dia} às {hora}', 'pt-PT': 'Entregue {dia} às {hora}', en: 'Handed over {dia} at {hora}', et: 'Üle antud {dia} kell {hora}', it: 'Consegnata {dia} alle {hora}', ru: 'Выдан {dia} в {hora}' },
  // H22: codigo do cliente com nome claro
  codigoCliente: { pt: 'Código do cliente {codigo}', 'pt-PT': 'Código do cliente {codigo}', en: 'Customer code {codigo}', et: 'Kliendikood {codigo}', it: 'Codice cliente {codigo}', ru: 'Код клиента {codigo}' },
  // B14 (ciclo): agendamento cancelado pela propria oficina
  voceCancelouAgendamento: { pt: 'Você cancelou o agendamento', 'pt-PT': 'Cancelou a marcação', en: 'You cancelled the booking', et: 'Sa tühistasid broneeringu', it: 'Hai annullato la prenotazione', ru: 'Вы отменили запись' },
  // I-4: link desconhecido
  naoEncontradaTitulo: { pt: 'Página não encontrada', 'pt-PT': 'Página não encontrada', en: 'Page not found', et: 'Lehte ei leitud', it: 'Pagina non trovata', ru: 'Страница не найдена' },
  naoEncontradaTexto: {
    pt: 'Este link não existe ou mudou. Continue pelo início do app.', 'pt-PT': 'Esta ligação não existe ou mudou. Continue pelo início da app.', en: 'This link does not exist or has changed. Continue from the app home screen.',
    et: 'Seda linki pole või see on muutunud. Jätka rakenduse avalehelt.', it: "Questo link non esiste o è cambiato. Continua dalla schermata iniziale dell'app.", ru: 'Этой ссылки нет или она изменилась. Продолжите с главного экрана приложения.',
  },
  // B5 (teste Safari 29/11): estrelas da avaliacao para o leitor de tela
  estrelas: { pt: '{n} de 5 estrelas', 'pt-PT': '{n} de 5 estrelas', en: '{n} of 5 stars', et: '{n} tärni 5-st', it: '{n} stelle su 5', ru: '{n} из 5 звёзд' },
  // B2 (teste Safari 29/11): o que falta no novo pedido
  faltaPreencher: { pt: 'Falta preencher: {campos}', 'pt-PT': 'Falta preencher: {campos}', en: 'Still missing: {campos}', et: 'Puudu: {campos}', it: 'Manca ancora: {campos}', ru: 'Не заполнено: {campos}' },
  // ponto 1 do dono (29/11, pedido 100164): servidor sem a rota (404) ou fora do ar
  enderecoIndisponivel: {
    pt: 'Não foi possível mudar o endereço agora. Tente novamente mais tarde.', 'pt-PT': 'Não foi possível alterar a morada agora. Tente novamente mais tarde.',
    en: 'The address cannot be changed right now. Please try again later.', et: 'Aadressi ei saa praegu muuta. Proovi hiljem uuesti.',
    it: "Al momento non è possibile cambiare l'indirizzo. Riprova più tardi.", ru: 'Сейчас адрес изменить нельзя. Попробуйте позже.',
  },
  // ponto 2 do dono (29/11): fechar o teclado nos campos de varias linhas
  valmis: { pt: 'Pronto', 'pt-PT': 'Concluído', en: 'Done', et: 'Valmis', it: 'Fine', ru: 'Готово' },
  fecharTeclado: { pt: 'Fechar o teclado', 'pt-PT': 'Fechar o teclado', en: 'Close the keyboard', et: 'Sulge klaviatuur', it: 'Chiudi la tastiera', ru: 'Закрыть клавиатуру' },
  // ponto 7 do dono (29/11, os dois lados): o motorista, ao sugerir datas, sabe que a confirmacao da oficina ja aceita o orcamento
  avisoAceitaNaHora: {"pt":"Se a oficina confirmar uma das datas que você sugeriu, o orçamento é aceito na hora.","pt-PT":"Se a oficina confirmar uma das datas que sugeriu, o orçamento fica aceite de imediato.","en":"If the repair shop confirms one of your suggested dates, the quote is accepted immediately.","et":"Kui töökoda kinnitab ühe sinu pakutud aegadest, võetakse hinnapakkumine kohe vastu.","it":"Se l’officina conferma una delle date che hai proposto, il preventivo viene accettato subito.","ru":"Если автосервис подтвердит одну из предложенных вами дат, смета будет сразу принята."},
  // ponto 9 do dono (29/11): "esqueci a senha" - mesmo pedido repetido, limite e pasta de spam
  senhaJaEnviada: {"pt":"Acabamos de enviar um link para este endereço. Veja a caixa de entrada e a pasta de spam. Você pode pedir um novo link daqui a pouco.","pt-PT":"Acabámos de enviar uma ligação para este endereço. Veja a caixa de entrada e a pasta de spam. Pode pedir uma nova ligação daqui a pouco.","en":"We just sent a link to this address. Check your inbox and spam folder. You can request a new link a little later.","et":"Saatsime sellele aadressile lingi just äsja. Vaata postkasti ja ka rämpsposti kausta. Uue lingi saad küsida veidi hiljem.","it":"Abbiamo appena inviato un link a questo indirizzo. Controlla la posta in arrivo e la cartella spam. Potrai richiedere un nuovo link tra poco.","ru":"Мы только что отправили ссылку на этот адрес. Проверьте входящие и папку «Спам». Новую ссылку можно запросить чуть позже."},
  senhaLimite: {"pt":"Muitas tentativas. Tente novamente mais tarde.","pt-PT":"Demasiadas tentativas. Tente novamente mais tarde.","en":"Too many attempts. Please try again later.","et":"Liiga palju katseid. Proovi hiljem uuesti.","it":"Troppi tentativi. Riprova più tardi.","ru":"Слишком много попыток. Попробуйте позже."},
  senhaSpam: {"pt":"Se o e-mail não chegar, veja a pasta de spam.","pt-PT":"Se o e-mail não chegar, veja a pasta de spam.","en":"If you don't see the e-mail, check your spam folder.","et":"Kui e-kirja ei ole, vaata rämpsposti kausta.","it":"Se non vedi l'e-mail, controlla la cartella spam.","ru":"Если письма нет, проверьте папку «Спам»."},
};
