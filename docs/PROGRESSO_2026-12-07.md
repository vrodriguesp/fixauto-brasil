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
