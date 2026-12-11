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

## Lote SEO + emergencia (11/12)

Base: `Documentos/Analises/FABLE_analise_site_SEO_2026-12-11.md` (itens 2, 3 e 9 parcial) + bug do `/api/emergencia`.
Branch `seo-guias-1112`. So o site; sem migracao (a contagem usa a `funil_contagem` da 073). Nada no app.

**1. `/api/emergencia` dava 500 para login pendente.** Quem fez um pedido sem conta e ainda nao digitou o codigo tem
conta so no auth (sem perfil). O acidente com o mesmo e-mail caia no `createUser` -> "already registered" -> 500 "Erro ao
registrar o acidente". Agora `garantirContaCliente` reconhece o "ja existe" pelo codigo do GoTrue (`email_exists` /
`user_already_exists`; o texto da mensagem so como reserva) e lanca `ContaSoNoAuth`; a rota da emergencia responde
**409 `CONTA_EXISTENTE`**, igual a conta com perfil (a tela do site e o app ja mostram "Entre na sua conta"; o site guarda o
rascunho do acidente).
- Outro chamador: `avisarOutroMotorista` (`/api/emergencia/[id]/outro-veiculo`, e-mail do outro motorista). Com login
  pendente ele tambem falhava (antes `Error`, agora `ContaSoNoAuth`, que e um `Error`): a rota ja engole o erro (`.catch` +
  log), entao o comportamento nao muda - o outro motorista com login pendente fica sem o aviso por e-mail/WhatsApp e sem o
  acesso ligado. Nao mexido (fora do pedido).
- Atencao: a pessoa com login pendente nao tem senha nem perfil, entao "entrar" so funciona depois de confirmar o codigo do
  pedido (o login por codigo procura o perfil). Antes era 500; agora a mensagem e a mesma da conta existente.

**2. Convite do assunto logo depois da 1a parte de cada guia** (`guias/[slug]/page.tsx`, `components/guias/GuiaCtaMeio.tsx`,
`lib/guia-cta.ts`, campo `ctaMeio` nos `content/guias/*.json`; textos genericos em `guias.ctaMeio` dos 6 `*.misc.json`).
Leva ao pedido ja no tipo certo, como os anuncios: inspecao -> `/paring?servico=mecanica&tema=ulevaatus` (com a dica do
tema), pneus -> `?servico=pneu`, seguro -> `?servico=colisao`, precos/comparar/escolher -> `/paring`, acidente -> `/emergencia`.
O caixa de sempre no fim continua. Toque contado em `/api/funil` (funil `guia_site`, etapa `cta_<chave>_<idioma>`, lista
fechada; robos e aparelho do admin nao contam). Relatorio:
```sql
SELECT dia, etapa, total FROM funil_contagem WHERE funil = 'guia_site' ORDER BY dia DESC, etapa;
```
Textos (sem "gratis", sem prazos, sem "varias propostas", sem selos):
- Inspecao: et "Ülevaatus ei läinud läbi?" / "Kirjelda, mida ülevaatusel leiti, ja küsi hinda Tallinna töökodadelt." / "Küsi remondi hinda";
  ru "Не прошли техосмотр?" / "Опишите, что нашли на техосмотре, и запросите цену у автосервисов Таллинна." / "Узнать цену ремонта";
  en "Failed the inspection?" / "Describe what the inspection found and ask Tallinn repair shops for a price." / "Ask for a repair price".
- Pneus: et "Vaja rehve vahetada?" / "Kirjelda, mida vaja on, ja küsi hinda Tallinna töökodadelt." / "Küsi rehvivahetuse hinda";
  ru "Нужно поменять шины?" / "Опишите, что нужно, и запросите цену у автосервисов Таллинна." / "Узнать цену шиномонтажа";
  en "Need your tyres changed?" / "Say what you need and ask Tallinn repair shops for a price." / "Ask for a tyre change price".
- Acidente, seguro e precos: textos proprios (ver os JSON); comparar e escolher: o generico
  (et "Vajad autole remonti?" / "Kirjelda muret ja küsi hinda Tallinna töökodadelt." / "Küsi hinnapakkumist";
  ru "Нужен ремонт машины?" / "Опишите проблему и запросите цену у автосервисов Таллинна." / "Узнать цену";
  en "Need a car repair?" / "Describe the problem and ask Tallinn repair shops for a price." / "Ask for a price"; pt/pt-PT/it sem "Tallinn").

**3. Guia de pneus (so et):** `tituloSeo` "Talverehvide kohustus 2026/27: kuupäevad, erandid ja trahv" e description
"Talverehvid on kohustuslikud 1.12.2026–1.03.2027. Kas lamellrehv sobib, mis saab kaskost vale rehviga ja millal tuleb
naastrehvid alt võtta? Kuupäevad ühes tabelis." Conferido com o texto: datas 1.12.2026–1.3.2027 (resumo, 1a secao, FAQ),
lamellrehv/3PMSF (secao 4 + FAQ M+S), kasko com rehv errado (secao 7 + FAQ), quando tirar os pregos (31.3 / ate 30.4 com
tempo de inverno, secao 3), erandid (pregos 1.10–30.4, POR, O1, moto), trahv (secao 6), "kuupäevad ühes tabelis" = 1a secao
(e uma lista por data, nao uma tabela HTML). Nada a ajustar. O h1 e a data "atualizado" (09/10) nao mudaram. A description
tem ~170 caracteres: o Google pode cortar o fim ("Kuupäevad ühes tabelis.").

**4. Lista de oficinas e Таллинн no russo:** title da lista (o layout poe " | BipFix"): et "Autoremonditöökojad Tallinnas:
teenused ja hinnapakkumine", ru "Автосервисы в Таллинне: услуги, адреса и смета онлайн", en "Car repair shops in Tallinn:
services and quotes" (h1 e description nao mudaram). `cidadeNoIdioma()` em `lib/seo-utils.ts` (ru: Tallinn->Таллинн, Tartu,
Pärnu, Narva, Maardu, Saue, Loo, Keila, Viljandi, Rakvere, Haapsalu, Sillamäe, Kohtla-Järve; nominativo e preposicional) so
para exibir: cartoes e filtro da lista, title/description/texto do perfil, title da lista por cidade ("Автосервисы:
Таллинн"). URL, valor do filtro (`?cidade=tallinn`), canonical, sitemap, banco, link do Maps e dados estruturados
(`addressLocality`) continuam com "Tallinn". **Nao feito:** paragrafo de 80-120 palavras no topo da lista; lista "Tallinn"
apontando a geral (aguarda resposta do dono); a regiao no russo continua "Harjumaa" em letras latinas (fora do pedido).

**Testes (local, banco Docker + site do worktree em :3100 com `TRADUCAO_FAKE=1`)**
- `npx tsc --noEmit` limpo; `next build` OK; `checar-traducoes.mjs`: completas nos 6 idiomas.
- `scripts/e2e/seo-guias-emergencia-1112.mjs` (novo): **189 ok, 0 falha** - emergencia (login pendente do pedido sem conta
  -> 409 CONTA_EXISTENTE, sem acidente nem perfil gravado, pedido pendente intacto, tambem com e-mail em maiusculas; e-mail
  novo -> 200 com conta criada; perfil existente -> 409); guias pneus/inspecao/acidente/comparar em et/ru/en, 390 e 1280
  (convite entre o 1o e o 2o titulo, textos, destino, botao inteiro >= 44 px e branco, sem transbordo, sem erro de JS, toque
  leva ao destino e soma +1 na etapa certa; headless e aparelho do admin nao contam; etapa fora da lista nao grava; title e
  description do guia de pneus); titles da lista et/ru/en; ru: Таллинн nos cartoes, no filtro (valor tallinn), na lista por
  cidade (canonical inalterado) e no perfil (title, description, texto), JSON-LD com "Tallinn"; perfil et com "Tallinn".
- Regressao: `paginas-publicas.mjs` **391 ok** (expectativa da cidade no russo ajustada para "Таллинн, Harjumaa");
  `site-pedido-sem-conta.mjs` **TUDO OK (154 ok)**.

**Deploy:** sem migracao; build + restart. Conferir depois: um guia em ru no celular e a consulta do funil acima.

**DEPLOY 11/12 19:10 Tallinn (17:10 UTC)** - OK do dono por e-mail 17:34 PC ("faca a correcao sugerida pelo fable... deploy aconselhado pelo fable"); revisao Fable APROVADO sem ajustes (Documentos/Analises/FABLE_REVISAO_seo_guias_emergencia_2026-12-11.md). Site vazio (so um painel de oficina aberto consultando o banco a cada 2 min, nenhuma navegacao em 20 min). Branch seo-guias-1112 @ 093ffb0e no servidor; sem migracao; build YjvSbpW2g_XI3EBbOmF4X + pm2 restart (deploy-hotfix.sh). Pos-deploy: titles et/ru/en das listas ok; /ee/ru/avtoservisy?cidade=tallinn = "Автосервисы: Таллинн" com canonical ?cidade=tallinn; perfil ru "CARVEX OÜ — автосервис, Таллинн" com addressLocality "Tallinn"; guia ru de pneus com o convite; prod-publico TUDO OK; prod-release-2111 TUDO OK; 0 5xx; PM2 sem erro novo. Pendente: primeiro toque real no convite (funil guia_site).

## Canonical da lista Tallinn (11/12)

Base: `Documentos/Analises/FABLE_analise_site_SEO_2026-12-11.md` secao 3.2 e item 9 (OK do dono: "enquanto quase todas
as oficinas estao em Tallinn, a lista de Tallinn aponta para a lista geral"). Branch `canonical-tallinn-1112` (a partir de
`seo-guias-1112`). So o site; sem migracao.

**O que mudou.** `?cidade=tallinn` (qualquer caixa: `Tallinn`, `TALLINN`) era quase a mesma pagina que a lista geral
(13 x 14 oficinas) e o Google nao indexava nenhuma das duas. Agora:
- canonical de `/ee/<idioma>/<lista>?cidade=tallinn` = lista geral do mesmo idioma (sem query); hreflang e `og:url` iguais
  aos da lista geral (nunca hreflang para uma URL cujo canonical aponta para outra);
- `?cidade=tallinn` saiu do sitemap; as outras cidades (Loo, decisao do dono 24/11) seguem com canonical, hreflang e
  sitemap proprios;
- a pagina continua funcionando: filtro, title ("Autoremonditöökojad: Tallinn", "Автосервисы: Таллинн"), `index, follow`.
- Regra num lugar so: `CIDADES_NA_LISTA_GERAL = ['tallinn']` em `lib/seo-utils.ts` (`caminhoListaCidade`,
  `cidadeTemListaPropria`), usada pela pagina e pelo sitemap. Rever quando outras cidades tiverem oficinas proprias.

**Arquivos:** `apps/web/src/lib/seo-utils.ts`, `apps/web/src/app/[locale]/oficinas/page.tsx`, `apps/web/src/app/sitemap.ts`,
`apps/web/scripts/e2e/seo-guias-emergencia-1112.mjs` (expectativa antiga "canonical continua ?cidade=tallinn" trocada por
"canonical = lista geral"). `paginas-publicas.mjs` nao tinha expectativa de canonical de Tallinn: sem mudanca.

**Links internos para `?cidade=tallinn`:** nenhum link explicito no codigo, nas mensagens ou nos guias. O unico caminho e o
filtro (formulario GET com `select name="cidade"`) da propria lista - continua funcionando.

**Testes (local, banco Docker + site do worktree em :3100 com `TRADUCAO_FAKE=1`)**
- `npx tsc --noEmit` limpo; `next build` OK.
- curl et/ru/en: lista geral com canonical inalterado; `?cidade=tallinn` e `?cidade=Tallinn` -> canonical e hreflang da
  lista geral, title de cidade, `index, follow`; `?cidade=TALLINN&servico=funilaria` -> canonical lista geral, noindex
  (filtro de servico, como antes); `?cidade=tartu` inalterado. Loo: o banco local nao tem oficina em Loo - uma oficina de
  teste local foi posta em "Loo" so durante a checagem e voltou para "Tartu": `?cidade=loo` com title "...: Loo"/"Лоо",
  canonical `?cidade=loo`, hreflang `?cidade=loo`, 3 URLs de Loo no sitemap.
- Sitemap local: antes 103 `<loc>` (3 de `cidade=tallinn`, 18 ocorrencias contando hreflang); depois 100 `<loc>`, 0 de
  `cidade=tallinn`; demais cidades (kuressaare, tartu, maardu) inalteradas.
- `paginas-publicas.mjs` **391 ok, 0 falha**; `seo-guias-emergencia-1112.mjs` **189 ok, 0 falha**.

**Deploy:** nao feito (aguarda OK). Sem migracao; build + restart. Conferir depois: canonical de
`/ee/ru/avtoservisy?cidade=tallinn` = `/ee/ru/avtoservisy`, Loo inalterado, sitemap sem `cidade=tallinn`.

**DEPLOY 11/12 19:28 Tallinn (17:28 UTC)** - canonical da lista Tallinn. "Sim" do dono por e-mail 17:57 PC; Fable APROVADO sem ajustes (Documentos/Analises/FABLE_REVISAO_canonical_tallinn_2026-12-11.md). Site vazio (0 requisicoes humanas em 15 min). Branch canonical-tallinn-1112 @ ae1f3bd3; build XMFZ-eqivKdq025tjDhLH + restart. Pos-deploy: sitemap 0 cidade=tallinn e 3 cidade=loo; ?cidade=tallinn (et/en) e ?cidade=TALLINN (ru) com canonical da lista geral e index,follow; com servico = noindex,follow; ?cidade=loo com canonical proprio; lista geral igual; prod-publico TUDO OK; 0 5xx; PM2 sem erro novo.
- DEPLOY 11/12 22:15 Tallinn: conversao-1112 @ 677e293f (pergunta 'Ja resolveu o carro?' no e-mail venceram + cancelamento, tabela pedido_resolveu (migracao 128 aplicada antes do restart), matricula opcional sem travar + funil carro_matricula, linha na privacidade). Fable APROVADO (re-verificacao). Build B0j2lLyuaK76Rvv5SmN6x. Pos-deploy: paginas 200, prod-publico + prod-release-2111 TUDO OK, 0 5xx, PM2 limpo, /api/resolveu token invalido 410. Seguimento: R1/R2 da revisao Fable (apagar em 'bloqueado'; apagarEmail so automatica=true).
