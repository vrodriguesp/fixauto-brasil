# Progresso 07/12/2026 – links dos SMS entram direto (opção B + E)

Aprovação do dono por e-mail (07/12 14:29: "1 sim, 2 sim, 3 ok") à revisão do Fable
`Documentos/Analises/FABLE_REVISAO_links_sms_2026-12-07.md`. Ramo `links-sms-0712` (a partir de `ajustes-0512`),
**não publicado, sem push, sem deploy, banco de produção intocado**. Login por código SMS (opção C) **não** foi feito.

## O que mudou
- **Chave curta do SMS** (`lib/chave-sms.ts`): 10 caracteres do alfabeto sem ambiguidades
  `23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz` (55 símbolos, ~58 bits), gerada com `crypto.randomInt`.
  No banco só `sha256('sms:'+chave)` em `links_acesso`, com `canal = 'sms'`, validade **72 h**, **uso único**
  (a mesma função `link_acesso_usar` do e-mail).
- **Link** `bipfix.com/s/<chave>` (`app/s/[c]/route.ts`): só redireciona para `/<idioma>/ver-pedido?k=<chave>`
  (motorista: idioma do perfil; oficina: et/ru/en do SMS + `&o=1`). Abrir não gasta nada; só o toque em
  "Vaata pakkumist" / "Ava päring" gasta (POST `/api/link-acesso`), igual ao e-mail. Chave com formato errado ou
  inexistente também cai na página (nunca 404). `middleware.ts`: matcher exclui `s/` como `r/` e `v/`
  (nginx de produção: só `^~ /v/` está tomado; `/s/` livre, segundo a revisão).
- **Quem usa o link novo**: SMS "chegou orçamento" (automático e manual do admin, `lib/sms.ts`), SMS de lembrete
  "vencem" (`lib/lembrar-clientes.ts`) e SMS "uus päring" do admin às oficinas (`lib/sms-oficinas.ts`).
  Funções `linkPedidoSms` / `linkOficinaSms` em `lib/link-acesso.ts`. Sem utilizador, oficina inativa ou erro no
  banco → volta o link antigo `/r/<numero>` (pede login). Links antigos `/r/...` continuam iguais.
- **Página "ver pedido"** (`components/pedido/VerPedido.tsx`, `api/link-acesso/route.ts`): aceita os dois formatos de
  chave. Motorista pelo SMS **não vê o nome** antes do toque (telefone não verificado): "Tere!" + nº do pedido + carro.
- **Rede de segurança (E)**: link SMS gasto ou vencido → "See link on juba kasutatud või aegunud" + botão
  **"Saada kood minu e-postile"**: ação nova `codigo` manda o código de 6 dígitos (o mesmo do login, `codigos_login`)
  para o e-mail da **conta do link**, sem digitar e-mail; a página mostra o e-mail mascarado (`k•••@g•••.com`), o
  código é digitado ali e entra (`/api/conta/codigo-login/confirmar`). Botão secundário "Logi sisse" (login normal
  com volta ao pedido). Mesmos limites do login por código (10/h por IP, 1/min por e-mail, mesmas chaves); admin e
  conta desativada nunca recebem.
- **Limpeza** de hora em hora: linhas de e-mail como antes (1 dia após vencer); linhas de SMS ficam **30 dias**
  após vencer, para o link velho ainda saber a conta e oferecer o código.
- **Teste local**: `avisarOrcamentoPorSms` aceita `SMS_PASTA_TESTE` sem chaves Twilio (como o lembrete e o SMS das
  oficinas já faziam). Produção tem as chaves: nada muda lá.

## Tamanho dos SMS (link de produção `https://bipfix.com/s/<10>`, 31 car.)
| Texto | et | ru (limite 70) | en |
|---|---|---|---|
| Motorista "chegou orçamento" | 96 → 1 | 68 → 1 | 86 → 1 |
| Oficina "uus päring" | 77 → 1 | 69 → 1 | 80 → 1 |
| Lembrete "vencem" | 89 → 1 | 83 → 2 (já eram 2 antes: 79) | 88 → 1 |

## Ficheiros
- Novos: `apps/web/src/lib/chave-sms.ts`, `apps/web/src/app/s/[c]/route.ts`,
  `supabase/migrations/126_links_acesso_canal_sms.sql`, `apps/web/scripts/teste-links-sms.ts`,
  `apps/web/scripts/e2e/links-sms.mjs`.
- Alterados: `lib/link-acesso.ts`, `app/api/link-acesso/route.ts`, `components/pedido/VerPedido.tsx`,
  `lib/sms.ts`, `lib/sms-oficinas.ts`, `lib/lembrar-clientes.ts`, `lib/notifications.ts` (param `url`),
  `middleware.ts`, `messages/{et,ru,en,it,pt,pt-PT}.json` (9 chaves novas em `verPedido`),
  testes antigos ajustados ao link novo: `scripts/teste-sms-banco.ts`, `scripts/e2e/admin-sms-oficinas.mjs`,
  `scripts/e2e/lembretes-clientes.mjs`.

## Migração 126
`ALTER TABLE links_acesso ADD COLUMN IF NOT EXISTS canal text NOT NULL DEFAULT 'email'` + CHECK `('email','sms')`.
Aditiva, idempotente, sem FK/embed novo. Aplicar com `psql -v ON_ERROR_STOP=1 -1` **antes** do restart do site
(o código novo grava `canal`). Aplicada só no banco local (duas vezes, para conferir a idempotência).

## Como testar (local)
Worktree `Documentos/_teste_local/site-links-sms` (node_modules = junção para `site-outro-especialistas`,
`.env.local` copiado do local + `SMS_PASTA_TESTE=.../_teste_local/sms/links-sms`). Docker Supabase local +
`npx next build && npx next start -p 3100`, depois:
- `npx tsx scripts/teste-links-sms.ts`
- `SITE=http://localhost:3100 node scripts/e2e/links-sms.mjs .env.local`

## Resultados (07/12)
- `teste-links-sms.ts` 33/33 · `teste-sms-regras.ts` 46/46 · `teste-lembretes-clientes.ts` 137/137 ·
  `checar-traducoes.mjs` completas nos 6 idiomas · `tsc --noEmit` ok · `next build` ok.
- e2e `links-sms.mjs` **50/50** (motorista: SMS → toque → "crie a sua senha" → pedido com orçamento; mesmo
  aparelho logado volta direto; outro aparelho → código por e-mail → pedido; vencido; limpeza 2 d/31 d;
  oficina: SMS → "Ava päring" → página de orçar logada; link gasto → código → página de orçar).
- Regressão e2e: `site-link-acesso.mjs` TUDO OK · `admin-sms-oficinas.mjs` 57/0 · `lembretes-clientes.mjs` 54/0 ·
  `acesso-oficinas.mjs` 173/0.
- **Não corrido**: `scripts/teste-sms-banco.ts` (o modo automático recusou a execução: o script lê o `.env.local`
  de `Documentos/_teste_local/site` por caminho relativo e mexe em `plataforma_config` do banco local). As duas
  asserções alteradas nele são só o formato do link; correr à mão antes do deploy.
- Prints: `Documentos/_teste_local/resultados/links-sms-*.png`.

## Decisões tomadas (sem perguntar, registadas aqui)
1. Alfabeto com maiúsculas e minúsculas (55 símbolos) para ~58 bits em 10 caracteres (como a revisão previa, ~10^17).
2. Opção E **só no link do SMS**; o link do e-mail usado/vencido fica exatamente como estava (regra "não mexer no que funciona").
3. Linha do SMS guardada 30 dias após vencer (sem isso a rede de segurança só valeria 1 dia).
4. Lembrete "vencem" também leva a chave (é SMS ao cliente com link do pedido; em russo já eram 2 partes, não piora).
5. Chave criada só no momento do envio (depois das travas de conta de teste/telefone); SMS que falha na Twilio deixa
   uma linha não usada que vence sozinha.
6. Prévia do texto no admin (bloco "Oficinas avisadas") continua a mostrar o link `/r/<n>?o=<idioma>`; o SMS enviado
   leva `/s/<chave>` (mesmo tamanho). Não mudei para não gerar chaves só para pré-visualizar.

## Pontos para a revisão do Fable
1. Segurança da ação `codigo` e da página: o código só vai ao e-mail da conta do link, 410 de chave inexistente
   sem `podeCodigo`, motorista SMS sem nome antes do toque; e-mail mascarado (`emailMascarado`) – suficiente?
2. `/s/` no nginx de produção e no middleware (matcher) + ordem do deploy: migração 126 **obrigatoriamente antes**
   do restart – sem a coluna, o `select ... canal` de `/api/link-acesso` falha e **todos** os links de e-mail
   ficariam "inválidos"; o insert do SMS cairia no link antigo e a limpeza não apagaria nada.
3. Métrica: `links_acesso` por `canal` (`usado_em`), e a prévia do admin ainda com o link antigo (decisão 6).

## Correções após revisão Fable (07/12, `Documentos/Analises/FABLE_REVISAO_links_sms_impl_2026-12-07.md`)
Veredicto: aprovado com ajustes. Feito no mesmo ramo (commits c19c5206, 442a2091, 6597ec12, 1351bf39):
- **I-1** `api/link-acesso`: `ver` e `entrar` recusam conta `tipo='admin'` (410 / 403, sem login), além de `ativo=false`;
  `linkPedidoSms` não cria chave para admin (o SMS sai com o link antigo `/r/<n>`).
- **I-2** `api/link-acesso`: se o `select` falhar por falta da coluna `canal`, repete sem ela e trata a linha como
  `'email'` (links de e-mail continuam a abrir mesmo com o deploy fora de ordem); `limparLinksAcesso` volta ao filtro
  antigo nesse caso. A ordem "migração 126 antes do restart" continua a ser a correta.
- **M-1/M-10** `app/s/[c]`: já não consulta o banco – resposta igual para chave existente ou não
  (`/<idioma do navegador>/ver-pedido?k=<chave>`, sem `&o=1`); limite 120/h por IP (acima disso, a página sem
  chave). O idioma certo vem da API `ver` (campo `idioma`, só canal SMS: perfil do motorista / et-ru-en da
  oficina) e a página troca de idioma sozinha (com o limite de 30/h da API). Comentário corrigido.
- **M-2** ação `codigo` só aceita chaves de canal `'sms'` (chave de e-mail → 410).
- **M-6** prévia no admin mostra `https://bipfix.com/s/••••••••••` (mesmo tamanho do link real, sem gerar chave)
  + nota "o link real leva uma chave própria… não copie o texto para enviar à mão".
- **M-3/M-4/M-5** testes: conta admin (SMS sem chave; `ver` 410, `entrar` 403, `codigo` 403 sem e-mail), dois
  "entrar" em paralelo (1×200 + 1×410), Voltar×4 depois de entrar, ecrã 360×640 com navegador em russo e perfil em
  estoniano (troca para /ee/et), resposta uniforme do `/s/`, coluna `canal` ausente (DROP + 126 de novo, só no
  banco local), default `'email'` (no lugar da asserção sempre verdadeira), `teste-sms-banco.ts` usa `baseLinkSms()`.
- **Ponto 4 (produção sem `SMS_LINK_BASE`)**: confirmado no código – `baseLinkSms()` = `SMS_LINK_BASE` ou
  `NEXT_PUBLIC_SITE_URL` sem `www` (default `https://bipfix.com`), igual ao `SMS_LINK_BASE` de `notifications.ts`.
  Teste unitário com a base default: motorista RU 68 car. e oficina RU 69 car. → 1 SMS. Se o
  `NEXT_PUBLIC_SITE_URL` de produção tiver outro domínio, o RU pode passar a 2 partes.
- Fora (decisão/menor): I-3 (app instalado não abre por `/s/`; recomendação do Fable: aceitar por agora – decisão
  do dono), M-7 (texto da oficina com link vencido), M-8, M-9 (`pedido_dispensas.origem` só aceita painel/email),
  M-11 (chave nos logs do nginx, como `?k=`), teto diário de códigos por conta (pré-existente).

### Resultados após as correções
`tsc` ok · `next build` ok · `teste-links-sms.ts` 37/37 · `teste-sms-regras.ts` 46/46 ·
`teste-lembretes-clientes.ts` 137/137 · traduções completas (6 idiomas) · e2e `links-sms.mjs` **63/63** ·
`site-link-acesso.mjs` 34/0 · `admin-sms-oficinas.mjs` 57/0 · `lembretes-clientes.mjs` 54/0 ·
`acesso-oficinas.mjs` 173/0 (na 1.ª volta 1 falha de WebKit "access control checks" no prefetch de
`/ee/en/sign-up`, sem relação com esta mudança; passou na repetição). `teste-sms-banco.ts`: **não corrido**
(fica para correr à mão).

## App abre /s/ (ramo `app-links-s-0712`, a partir de `links-sms-0712`)

Pedido do dono (07/12, chat): "quem tem o app abre o SMS no app". Até aqui o app só abria `bipfix.com/r/<numero>`;
o novo link dos SMS `bipfix.com/s/<chave>` caía sempre no site.

**O que muda**
- Site `api/app-links` (AASA do iPhone): `CAMINHOS` ganha `'/s/*'`. Sem exclusões (o site nunca põe query no `/s/`);
  as exclusões dos parâmetros só-site do `/r/` continuam antes. assetlinks (Android) não muda (vale para o domínio).
- App `app.json`: intent filter Android `https://bipfix.com` + `pathPrefix "/s/"` (ao lado do `/r/`).
- App nova tela `app/s/[chave].tsx` + regras puras `lib/link-sms.ts` — o mesmo fluxo da página "ver pedido" do site:
  - abrir **não gasta** a chave: chama `POST /api/link-acesso` acção `ver` (com `Authorization: Bearer` se houver login).
    Já logado como o dono do link → direto ao pedido (motorista `/solicitacao/<id>`, oficina `/orcamento/<id>`).
  - motorista: "Tere!" + "Sinu päringus N on uudiseid." + carro, **sem nome**; botão "Vaata pakkumist".
    Oficina: "Tere, <oficina>!" + número + tipo · carro · cidade; botão "Ava päring ja saada pakkumine"; pedido fechado → cartão "suletud" + "Logi sisse".
  - toque → acção `entrar` (gasta a chave, uso único no banco) → `signInComToken(tokenHash)` (o mesmo login de uso
    único do código por e-mail / pedido sem conta: `verifyOtp` + perfil) → `router.replace` para o pedido
    (sem senha ainda: `/criar-senha?voltar=<pedido>`). Outra conta aberta no aparelho sai antes (`signOut`, o push dela deixa de vir para cá).
  - chave usada/vencida (410 com `podeCodigo`): "Saada kood minu e-postile" (acção `codigo`) → campo do código →
    `/api/conta/codigo-login/confirmar` → entra e abre o pedido. Sem `podeCodigo` (chave inexistente/formato errado): só "Logi sisse"
    (login com volta ao pedido via `destino-pendente`). Sem rede: aviso + "Proovi uuesti". Nunca tela morta.
  - Diferença do site: o app **não troca de idioma** pelo perfil (fica no idioma do app); não tem "Pole huvitatud" na tela do link (a oficina usa a do pedido).
- Textos: pacote `linkSms` (`i18n/locales/linkSms/<6 idiomas>.json`, gerado por `scripts/gerar-traducoes-oficina.mjs --pacote linkSms`
  a partir de `verPedido` do site — nenhum texto novo).

**OTA vs build nativo**
- Precisa de **build nativo** (nova versão nas lojas): Android — o intent filter `/s/` está no manifesto; sem build novo, o Android
  abre `/s/` no navegador (como hoje). iOS — **não** precisa de build: `applinks:bipfix.com` já existe; basta o deploy do site com o
  AASA novo (o iOS relê o AASA via CDN da Apple, pode levar até ~1 dia, ou na reinstalação/atualização do app).
- Vai por **OTA** (JS): a tela `app/s/[chave].tsx`, `lib/link-sms.ts`, os textos. Atenção: no iPhone, depois do deploy do AASA,
  um app **sem** o OTA abriria `/s/` no app e cairia em "Unmatched Route" → publicar o OTA **antes** (ou junto) do deploy do site.
  Ordem segura: 1) OTA (com o env de produção, ver memória OTA) 2) deploy do site 3) build Android quando houver.

**Como verificar no telemóvel**
1. Site: `curl -s https://bipfix.com/.well-known/apple-app-site-association | grep '/s/\*'` (depois do deploy).
2. iPhone com o app (OTA aplicado; fechar e abrir 2×): pedir um SMS de teste (conta de teste), tocar o link `/s/...` no app Mensagens →
   abre o app no cartão "Tere!" (número + carro); tocar "Vaata pakkumist" → abre o pedido já logado. Tocar o mesmo link de novo →
   já logado vai direto; deslogado → "link kasutatud" + "Saada kood minu e-postile" → código do e-mail → abre o pedido.
3. Android (só com o build novo): `adb shell pm get-app-links com.bipfix.cliente` (bipfix.com `verified`) e
   `adb shell am start -a android.intent.action.VIEW -d "https://bipfix.com/s/<chave>"` → abre a tela do app; repetir os passos do iPhone.
4. Pré-visualização do link no Mensagens/WhatsApp não gasta a chave (o `ver` não gasta): confirmar que o 1.º toque ainda entra.
5. Oficina: SMS de pedido novo → cartão "Tere, <oficina>!" → "Ava päring…" → formulário do orçamento.

**Testes (07/12)**: `cd apps/web && npx tsx scripts/teste-app-links.ts` 15/15 · `npx tsx ../mobile/scripts/teste-link-sms.ts` 56/56
(estados `ver`/`entrar`, regex igual ao do site, intent filter, textos 6 idiomas) · restantes `apps/mobile/scripts/teste-*.ts` todos OK ·
`node scripts/checar-traducoes.mjs` OK · `tsc --noEmit` do app limpo. **Não testado** em aparelho/emulador (sem build, sem servidor local nesta tarefa).

## Deploy 07/12 (OK do dono no chat: "web, app and android")

Ordem seguida: OTA primeiro, depois o site (o AASA com /s/* só depois do app saber abrir /s/), por fim o Android nativo.

- **OTA ~20:05 PC:** grupo `0688ea98-ad37-4660-806f-9ae4c9d94002`, runtime 1.1.0, commit 0d7e96fb, canal production. Publicado do worktree `site-outro-especialistas` (o `site-app-links` tem node_modules por junção e o Metro falha no export). Bundles conferidos: contêm `https://supabase.bipfix.com`.
- **Site ~20:10 PC, com o site vazio:** migração 126 (`links_acesso.canal`) aplicada antes do restart; build `GSYVs5_DMixX5QT4SI0PY`; PM2 online. Fumaça: /ee/et 200, /s/<chave> 302 para vaata-paringut, /r/100184 302, /v/ 200, AASA com /s/*, assetlinks 200, link-acesso com chave inválida = LINK_INVALIDO. `prod-publico.mjs`: TUDO OK. Sem 5xx nem erros novos no log depois.
- **Android 1.1.0 (versionCode 7):** build EAS `5b670afb-81c3-4972-a471-3a69931c815b` (intent filter com pathPrefix /s/ conferido no manifest do .aab). Sem chave de conta de serviço da Play (a de `~/.bipfix-segredos` é do Firebase), por isso enviado à mão no Play Console: .aab de 82 MB em 10 partes, remontado na página, SHA-256 igual ao original. Release de produção "7 (1.1.0)", 100%, notas en-GB/et/ru-RU. Enviado para revisão do Google às ~21:35 PC; publicação gerenciada desligada, então entra no ar sozinho quando aprovado. Aviso inofensivo: sem arquivo de desofuscação. Cópia do .aab em `Documentos/App_Android/BipFix-1.1.0-vc7.aab` (fora do git).
- Worktree `site-outro-especialistas` voltou para `fix-outro-especialistas`.
