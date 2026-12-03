# Revisão — "pedido já enviado" (03/12, branch fix-ja-enviado)

## Problema (prod 03/12, pedidos 100178/100179)
Motorista mandou o pedido sem conta (19:40 Tallinn), confirmou pelo **link do e-mail** (19:41 → 100178 criado),
voltou à aba do pedido e digitou o **código** (19:46). `/api/pedido-sem-conta/confirmar` não achou mais o
pendente → 410 `CODIGO_EXPIRADO` → a página mostrou "Päring ei oota enam kinnitust… kui kinnitasid e-kirjast…
Logi sisse / Alusta uut päringut". Ele apertou "novo pedido" e mandou de novo (100179). 12 oficinas avisadas 2×.

## Mudança
- `lib/pedido-sem-conta.ts`: `pedidoJaEnviado(pendenteId, esperarMs)` — acha a solicitação pela coluna
  `pendente_id` (já existe, migração 100, gravada em `criarPedido`) e devolve só `{ jaEnviado, solicitacaoId, numero }`.
  Espera até `esperarMs` (5 s) porque o outro toque/link pode estar gravando o pedido naquele instante.
- `confirmar`: nos 3 pontos em que o pendente sumiu (leitura, tentativa, reserva) → 200 `jaEnviado` em vez de 410.
  Sem login (sem `tokenHash`): só o UUID do pendente não deve abrir sessão.
- `retomar` (link): mesma espera nos 2 pontos; resposta continua só `{ jaEnviado, solicitacaoId }` (contrato do
  teste hotfix-link-pedido / Fable 19/11: o link não devolve dados).
- `reenviar`: `jaEnviado` **só** com `aceitaJaEnviado: true` (o site manda). O app publicado não manda e continua
  a receber 410 como antes (ele leria 200 como "código reenviado").
- `PedidoSemConta.tsx`: tela nova `pedido-ja-enviado` (✓ verde, "Päring on juba saadetud", "Päringu number: N",
  texto, botão "Vaata päringut" → `/cliente/orcamentos/<id>`, que pede login e volta). Sem o botão "novo pedido".
  A tela antiga (`pedido-ja-confirmado`) fica para vencido/cancelado de verdade.
- Textos nos 6 idiomas (`pedidoSemConta.jaEnviado*`), sem promessas.
- Sem migração. Sem mudança no app (o app, no `confirmar`, recebe 200 sem token e cai na tela "enviado" dele).

## Testes (Docker local, build `next start` :3201; :3100/:8090 intocados)
- `scripts/e2e/ja-enviado.mjs` (novo): API + telas 6 idiomas 390/1280.
- `hotfix-link-pedido.mjs` (link), `site-pedido-sem-conta.mjs` (1 asserção atualizada: código de novo → jaEnviado),
  `app-pedido-sem-conta.mjs`, `cancelar-pedido.mjs`. Contagens no relatório do fork / PROGRESSO.
- `pedido-lembrete.mjs` falha **igual no build de produção atual (:3100, 9f5e26e3)** — pré-existente, fora deste escopo.

## Revisão
Revisão do Fable **pendente**: este trabalho foi feito por um fork que não pode abrir outro agente.
Autorrevisão: ver relatório. O pai deve pedir a revisão do Fable antes do deploy.
