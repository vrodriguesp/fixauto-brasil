# Revisão Fable — "pedido já enviado" (commit e806a3ca, branch fix-ja-enviado, 03/12)

Diff revisado: `9f5e26e3..e806a3ca` (9f5e26e3 = produção). Ficheiros lidos na íntegra: as 3 rotas
`api/pedido-sem-conta/{confirmar,retomar,reenviar}`, `lib/pedido-sem-conta.ts`, `PedidoSemConta.tsx`,
`RetomarPedido.tsx`, `apps/mobile/app/pedido.tsx` (confirmar/reenviar), `scripts/e2e/ja-enviado.mjs`,
`site-pedido-sem-conta.mjs`, migração 100, middleware (`voltar=`), login (`voltar`).

## Veredicto: **APROVADO**

Sem alteração obrigatória. Três notas opcionais no fim (podem ir num commit seguinte, não travam o deploy).

## Conferido

**1. Segurança / privacidade**
- O único segredo continua a ser o UUID do pendente (v4, chega só por e-mail `?p=` e localStorage da aba).
  `retomar` já devolvia `{ jaEnviado, solicitacaoId }` só com o UUID desde 19/11 (produção); o novo é só o
  `numero`. Sem UUID não se chega a nada; com UUID + número não se abre nada: `/cliente/orcamentos/<id>`
  passa pelo middleware (`isProtected` → `/login?voltar=…`) e a API de cancelar/ver confere `cliente_id`.
- Nenhuma sessão: `confirmar/route.ts:27-29, 44-47, 56-60` devolvem `pedidoJaEnviado()` puro, sem `loginPorToken`.
  O teste `ja-enviado.mjs` confirma `Object.keys === jaEnviado,numero,solicitacaoId` e
  `site-pedido-sem-conta.mjs:149` confirma `!tokenHash`.
- Rate limits intactos (confirmar 40/h/IP, retomar 30/h, reenviar 15/h) — são a 1ª linha das 3 rotas.
  Custo novo por UUID desconhecido: até 5 s × ~17 selects leves (índice parcial `solicitacoes_pendente_id_idx`);
  `await setTimeout` não bloqueia o event loop. Aceitável com os limites por IP.

**2. Corretude / corridas**
- Dois toques no código: reserva por `delete … select` continua; quem perde espera o outro gravar e devolve o
  mesmo pedido (`confirmar/route.ts:55-60`). Código + link no mesmo instante: idem em `retomar/route.ts:67-71`.
  O teste cobre as duas corridas com `Promise.all` e checa 1 solicitação e 1 login só.
- Se `ativarEPublicar` falhar depois da reserva, o pendente é reinserido (catch existente); quem esperava recebe
  410 após 5 s e a pessoa pode tentar de novo — comportamento correto.
- Pedido cancelado/expirado depois de criado: `pedidoJaEnviado` não filtra `status`, logo continua a dizer
  "já enviado". **É o certo**: o objetivo é nunca gerar duplicado por engano; o botão leva à página do pedido,
  que mostra cancelado/expirado (com "reabrir" quando cabe). Só um 24 h+ sem solicitação (limpo por
  `limparPendentes`) ou UUID desconhecido caem no 410 → tela antiga com "novo pedido", que aí é a ação certa.
- O site não faz polling de 5 s; a espera é só no servidor (uma vez por chamada). Com o botão `disabled={enviando}`
  não há duplo POST da mesma aba.

**3. "Vaata päringut"**
- `Link` de `@/i18n/navigation` → `/<pais>/<idioma>/cliente/orcamentos/<id>` (teste checa prefixo);
  deslogado: middleware → `/login?voltar=<caminho>` e o login respeita `voltar` (`login/page.tsx:15-18, 73-76`).
  Mesmo caminho que `RetomarPedido.irParaPedido` usa desde 19/11. Nunca morto; o teste clica e espera URL com o id.

**4. Textos (et/ru/en/it/pt/pt-PT)** — curtos, mesmo tom de `jaConfirmou*`; sem "várias ofertas", sem prazo,
sem "sem conta". `{numero}` como argumento simples do ICU é `String(valor)` (não formata "100 178") — igual ao
`notificacoes.texto` já existente, e o teste compara com o número cru.

**5. Fluxos existentes**
- Código normal / link normal: caminho feliz intocado (reserva → `ativarEPublicar` → `loginPorToken`).
- App publicado: `confirmar` 200 sem `tokenHash` → `signInComToken` não roda → `setEtapa('enviado')` ("enviado,
  entre com o código") e rascunho apagado — sem duplicado. `reenviar` sem `aceitaJaEnviado` → 410 como antes
  (teste "app publicado -> 410"). OK; o app só ganha a tela nova num OTA futuro.
- `reenviar` depois do link no site: 200 `jaEnviado` e **nenhum e-mail novo** (teste confere a pasta de e-mails).

**6. Testes**
- `ja-enviado.mjs` cobre: código após link, link após código, código 2× após código, reenviar após link (sem
  e-mail), reenviar sem flag (app), dois toques, código+link simultâneos, UUID aleatório → 410, pendente >24 h →
  410 sem pedido, telas nos 6 idiomas (390/1280): título+número+texto, sem "novo pedido", sem chave crua, sem
  rolagem lateral, href do botão, rascunho apagado, clique → login/pedido, 1 pedido só. Limpa contas no fim e
  recusa banco não-local. Cobertura real do incidente.
- `site-pedido-sem-conta.mjs:147-149`: a asserção "mesmo código → 410" virou "→ jaEnviado, mesmo pedido, sem
  tokenHash" — legítima, é exatamente o novo contrato.

## Notas opcionais (não bloqueiam)

1. `retomar/route.ts:34`: a espera de 5 s vale também para `acao: 'ver'` e `'cancelar'` num link realmente
   vencido (>24 h, limpo): a página do link fica 5 s em "carregando" antes de "link inválido". Trocar por
   `acao === 'confirmar' ? 5000 : 1000` reduz isso sem perder a proteção na corrida que importa.
2. `reenviar/route.ts:25`: usa `pedidoJaEnviado(b.id)` sem espera; se a pessoa clicar "reenviar" no exato segundo
   em que o link está a gravar o pedido, recebe 410 e a tela antiga com "novo pedido". Janela de ~1–2 s, muito
   rara; `pedidoJaEnviado(b.id, 5000)` (só quando `aceitaJaEnviado`) fecharia.
3. `pt.json` "as oficinas já o veem" é mais PT-PT; em PT-BR soa melhor "as oficinas já estão vendo". Cosmético.
4. Este ficheiro de revisão está na raiz do repositório (público). Não tem dados pessoais (só números de pedido),
   mas as outras revisões vivem em `Documentos/Analises/…`; mover antes do commit final se quiser manter o padrão.
