# Progresso 11/12/2026

## Contador anônimo por oficina (OK do dono 11/12)

Base: `Documentos/Analises/Medicao_paginas_oficinas_2026-12-11.md` (sec. 4). Branch `medir-oficinas-1112` (de `app-links-s-0712`).
Só o site; o app (apps/mobile) não muda.

**O que conta** (por oficina e por dia de Tallinn; só números somados, sem IP, sem cookie, sem usuário):
- Página pública da oficina (`OficinaPerfilClient`): `ver` (1 por abertura), `pedir_topo`, `pedir_barra`, `ligar_topo`,
  `ligar_contato`, `ligar_barra`, `mapa`, `foto`, `descricao_original`.
- Página do orçamento do motorista (`cliente/orcamentos/[id]`), para a oficina daquele orçamento: `orc_ver_oficina` (nome ou
  "Ver oficina"), `orc_mensagem`, `orc_aceitar` (o toque que abre o horário, antes de confirmar), `orc_outra_data` (também o
  "pedir outra data" de dentro da recusa), `orc_recusar` (abriu a folha).
- Envio com `navigator.sendBeacon` (texto simples; sem ele, `fetch` keepalive): o toque em Ligar (tel:) e Maps conta mesmo com
  a página saindo. Erro nunca atrapalha o clique.
- **Não conta:** aparelho que abriu o admin (o mesmo sinal do Clarity, `bipfix_sem_clarity`), admin logado, dono/equipe logados
  na própria oficina, oficina de conta de teste (no navegador e no servidor), robôs (`lib/robo.ts`, inclui HeadlessChrome),
  oficina inexistente/inativa, evento fora da lista, mais de 120 envios/h por IP.
- "Pedir orçamento" da página da oficina leva `?oficina=<id>` (`/paring?oficina=...`) **só como informação** no endereço: o
  `/pedido` não lê esse parâmetro, o pedido continua indo para todas as oficinas da zona. Guardar a origem no pedido precisaria
  de mais esquema: não feito.

**Peças**
- Migração `127_oficina_eventos_contagem.sql`: tabela `oficina_eventos_contagem(dia, oficina_id → oficinas ON DELETE CASCADE,
  evento ≤ 30, total)`, RLS ligada sem política (anon/authenticated sem acesso); funções `oficina_evento_incrementar` e
  `oficina_eventos_totais(uuid[], dias)` só para service_role. Uma FK só (oficinas) - nada novo entre oficinas e profiles.
  Aditiva e idempotente (aplicada 2× no local sem erro).
- `POST /api/oficina-evento` (rota própria em vez de `/api/funil`: leva a oficina, confere no banco e grava noutra tabela; o
  funil fica intocado). Resposta sempre `{ ok: true }`. Oficina válida guardada 10 min em memória.
- `lib/oficina-eventos.ts`: lista fechada, rótulos PT do admin, envio pelo navegador.
- Admin: quadro "Últimos 30 dias" em `/admin/oficinas/[id]` e coluna "30d vis./ligar" na lista (`GET /api/admin/oficina-eventos`,
  só admin, soma no banco).

**Ordem do deploy (revisão Fable 11/12: APROVADO COM AJUSTES, ajuste feito):** 0) backup; 1) migração 127 no banco (`psql -v ON_ERROR_STOP=1 -1 -f 127_oficina_eventos_contagem.sql`) **antes** do
restart - a 127 termina com `NOTIFY pgrst, 'reload schema'` (sem isso o rpc() falha calado e nada conta); 2) varredura de embeds em produção; 3) build + restart do site; 4) conferência: toque real em "Ligar" numa oficina real (aparelho que nunca abriu o admin) + consulta abaixo mostra ver/ligar_* de hoje + quadro no admin; prod-publico.mjs + prod-release-2111.mjs. Compatível nos dois sentidos: o site antigo não usa a tabela; o site novo sem a tabela só
deixa de contar (rota 200, admin mostra "Sem dados") - testado.

**Relatório de hora em hora** (consulta só de leitura):
```sql
SELECT o.nome_fantasia, c.evento, c.total
FROM oficina_eventos_contagem c JOIN oficinas o ON o.id = c.oficina_id
WHERE c.dia = (now() AT TIME ZONE 'Europe/Tallinn')::date
ORDER BY o.nome_fantasia, c.evento;
```

**Testes (local, banco Docker + site do worktree em :3100)**
- `scripts/e2e/oficina-eventos.mjs` (novo): API (lista, uuid, oficina inexistente/inativa/teste, robôs, sem User-Agent, limite
  120/h por IP, text/plain e JSON, chave pública e usuário logado sem acesso à tabela e às funções, rota do admin 401/403);
  visitante sem login em 1280 e 390 tocando cada botão (tel:/Maps/foto interceptados) com contagem exata no banco; "Pedir"
  chega ao `/paring?oficina=` com o formulário normal; motorista kadri no orçamento (1280 e 390): Ver oficina, nome, Mensagem,
  Aceitar → Cancelar, Outra data, Recusar → motivo data → pedir outra data, nada aceito/recusado no banco, a outra oficina sem
  linha; dono (meister) na própria página = 0, aparelho do admin (logado e depois de sair) = 0, oficina de teste = 0,
  headless = 0, com controles que contam; quadro e coluna do admin (janela de 30 dias); sem a migração (tabela renomeada por
  instantes) a página, os cliques e o admin continuam.
- Regressão: ver a seção "Resultados" abaixo.

**Resultados (11/12, local)**
- `oficina-eventos.mjs`: 118 ok, 0 falha.
- Varredura dos embeds (todo `.from().select()` com embed de apps/web/src + apps/mobile contra o banco local), antes e depois
  da 127: 200 selects, 1 não-200 nos dois - o falso positivo conhecido de `pedido-datas.ts` (select concatenado). Nada novo.
- Oficina logada (meister), 1280 e 390: lista de pedidos (43), um detalhe, painel, agenda e mensagens sem nenhuma resposta
  REST >= 300 e sem erro de JS.
- Regressão: `paginas-publicas.mjs` 391 ok (com `TRADUCAO_FAKE=1`, como o teste pede); `site-pedido-sem-conta.mjs` TUDO OK;
  `e2e-cadastro.mjs` TUDO OK; `cancelar-pedido.mjs` 16 ok e `navegacao-voltar.mjs` 34 ok (WebKit; na 1a rodada falharam por
  limite de login/corrida de navegação, 2a rodada limpa); `novas-datas.mjs` 138 ok + 2 falhas só da parte do app web
  (precisa do build do app em :8090, fora deste lote).
- `npx tsc --noEmit` limpo; `next build` OK (rotas `/api/oficina-evento` e `/api/admin/oficina-eventos` no build).
- Lista de oficinas do admin: a tabela já passava da caixa em 1280 px antes desta mudança (1119 px em 958; "Ações" cortado);
  agora a caixa rola de lado.

**DEPLOY 11/12 12:26 Tallinn (10:26 UTC)** - site vazio (ultimo humano 10:08 UTC); backup /root/schema-antes-127-20261211.sql; branch medir-oficinas-1112 @ 25196396 no servidor; migracao 127 ok (com NOTIFY); varredura prod 200 selects, so o falso positivo pedido-datas.ts; build ok + pm2 restart na hora. Pos-deploy: paginas 200, prod-publico TUDO OK, prod-release-2111 TUDO OK, 0 5xx, PM2 sem erro novo, rpc oficina_eventos_totais 200 (service) / 42501 (anon), admin ficha "Ultimos 30 dias" e coluna da lista ok. Pendente: toque real em Ligar pelo dono (celular sem admin).
