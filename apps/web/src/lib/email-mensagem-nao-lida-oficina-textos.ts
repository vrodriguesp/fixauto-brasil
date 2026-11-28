import type { EmailLocale } from './email-i18n';

// Textos do e-mail "mensagem do cliente sem ler ha 15 min" a OFICINA (dono 28/11, ponto 5; migracao 120,
// lib/email-mensagem-nao-lida-oficina.ts), nos 6 idiomas dos e-mails. Mesmas regras do e-mail ao motorista (24/11):
// sem o texto da mensagem, sem nome/telefone do motorista, sem precos, sem promessa; link curto do pedido
// (bipfix.com/r/<numero>?o=<idioma>&m=1). ET com "sina" e RU com "вы", como os outros e-mails as oficinas.
// {nome} (nome de quem tem a conta da oficina), {numero} (numero do pedido), {carro} (marca e modelo).

export type TextosEmailNaoLida = {
  ola: string; olaSemNome: string;
  assunto: string; intro: string; introCarro: string; acao: string; botao: string; rodape: string;
};

export const TEXTOS_EMAIL_NAO_LIDA: Record<EmailLocale, TextosEmailNaoLida> = {
  et: {
    ola: 'Tere, {nome}!', olaSemNome: 'Tere!',
    assunto: 'Päring {numero}: kliendi sõnum on lugemata',
    intro: 'Klient kirjutas sulle BipFixis päringu {numero} kohta ja sõnum on veel lugemata.',
    introCarro: 'Klient kirjutas sulle BipFixis päringu {numero} ({carro}) kohta ja sõnum on veel lugemata.',
    acao: 'Ava vestlus, et sõnumit lugeda ja kliendile vastata.',
    botao: 'Ava vestlus',
    rodape: 'Saadame selle e-kirja, kui kliendi sõnum on 15 minutit lugemata. Sama vestluse kohta saadame uue e-kirja alles siis, kui oled vestluse avanud ja klient kirjutab uuesti. Vastus sellele e-kirjale kliendini ei jõua: vasta päringu vestluses.',
  },
  ru: {
    ola: 'Здравствуйте, {nome}!', olaSemNome: 'Здравствуйте!',
    assunto: 'Заявка {numero}: непрочитанное сообщение от клиента',
    intro: 'Клиент написал вам в BipFix по заявке {numero}, и сообщение ещё не прочитано.',
    introCarro: 'Клиент написал вам в BipFix по заявке {numero} ({carro}), и сообщение ещё не прочитано.',
    acao: 'Откройте диалог, чтобы прочитать сообщение и ответить клиенту.',
    botao: 'Открыть диалог',
    rodape: 'Мы отправляем это письмо, когда сообщение клиента 15 минут остаётся непрочитанным. По этому же диалогу новое письмо придёт только после того, как вы откроете диалог и клиент напишет снова. Ответ на это письмо до клиента не дойдёт: отвечайте в чате заявки.',
  },
  en: {
    ola: 'Hi {nome},', olaSemNome: 'Hi,',
    assunto: 'Request {numero}: unread message from a client',
    intro: 'A client wrote to you on BipFix about request {numero} and the message has not been read yet.',
    introCarro: 'A client wrote to you on BipFix about request {numero} ({carro}) and the message has not been read yet.',
    acao: 'Open the conversation to read the message and reply to the client.',
    botao: 'Open the conversation',
    rodape: 'We send this e-mail when a client\'s message stays unread for 15 minutes. For the same conversation we only send another one after you have opened it and the client writes again. Replies to this e-mail don\'t reach the client: please answer in the chat of the request.',
  },
  it: {
    ola: 'Ciao {nome},', olaSemNome: 'Ciao,',
    assunto: 'Richiesta {numero}: messaggio non letto di un cliente',
    intro: 'Un cliente ti ha scritto su BipFix per la richiesta {numero} e il messaggio non è ancora stato letto.',
    introCarro: 'Un cliente ti ha scritto su BipFix per la richiesta {numero} ({carro}) e il messaggio non è ancora stato letto.',
    acao: 'Apri la conversazione per leggere il messaggio e rispondere al cliente.',
    botao: 'Apri la conversazione',
    rodape: 'Ti inviamo questa email quando il messaggio di un cliente resta non letto per 15 minuti. Per la stessa conversazione ne inviamo un\'altra solo dopo che l\'hai aperta e il cliente scrive di nuovo. Le risposte a questa email non arrivano al cliente: rispondi nella chat della richiesta.',
  },
  pt: {
    ola: 'Olá, {nome}!', olaSemNome: 'Olá!',
    assunto: 'Pedido {numero}: mensagem do cliente não lida',
    intro: 'Um cliente escreveu para você na BipFix sobre o pedido {numero} e a mensagem ainda não foi lida.',
    introCarro: 'Um cliente escreveu para você na BipFix sobre o pedido {numero} ({carro}) e a mensagem ainda não foi lida.',
    acao: 'Abra a conversa para ler a mensagem e responder ao cliente.',
    botao: 'Abrir a conversa',
    rodape: 'Enviamos este e-mail quando a mensagem de um cliente fica 15 minutos sem ser lida. Para a mesma conversa, só enviamos outro depois que você abrir a conversa e o cliente escrever de novo. Respostas a este e-mail não chegam ao cliente: responda no chat do pedido.',
  },
  'pt-PT': {
    ola: 'Olá, {nome}!', olaSemNome: 'Olá!',
    assunto: 'Pedido {numero}: mensagem do cliente por ler',
    intro: 'Um cliente escreveu-lhe na BipFix sobre o pedido {numero} e a mensagem ainda não foi lida.',
    introCarro: 'Um cliente escreveu-lhe na BipFix sobre o pedido {numero} ({carro}) e a mensagem ainda não foi lida.',
    acao: 'Abra a conversa para ler a mensagem e responder ao cliente.',
    botao: 'Abrir a conversa',
    rodape: 'Enviamos este e-mail quando a mensagem de um cliente fica 15 minutos por ler. Para a mesma conversa, só enviamos outro depois de abrir a conversa e o cliente voltar a escrever. As respostas a este e-mail não chegam ao cliente: responda no chat do pedido.',
  },
};
