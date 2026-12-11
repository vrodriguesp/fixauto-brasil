// E2E LOCAL da pergunta "Ja resolveu o carro?" (migracao 128) e da matricula opcional no pedido (proposta 5),
// dono 11/12 (Documentos/Analises/Conversao_agendamento_2026-12-10.md, F1b e F5). Banco local + site local.
//  R1 link do e-mail "venceram": /r/<n>?s=<token>&l=et&q=ainda_nao -> 302 -> /ee/et/vastus (token so no fragmento);
//     abrir grava "ainda_nao" (origem email) e agradece; token sai da barra; trocar para "so_preco" -> a ultima vale (1 linha)
//  R2 RU: /r/<n>?...&l=ru&q=oficina_bipfix -> /ee/ru/otvet, texto em russo; prints 390 px ET/RU
//  R1b (revisao Fable M1) verificador de e-mail que roda JavaScript: abre os 4 links em seguida -> a 2.a resposta diferente
//     apaga a do e-mail e bloqueia as automaticas do token; a pagina mostra as opcoes sem "obrigado"; o TOQUE grava
//     (automatica=false); UA de robo (HeadlessChrome) nao grava; falha de rede -> opcoes + aviso de erro (N1)
//  R3 API: token de outro lembrete (vencem) 410; numero trocado 410; resposta desconhecida 410; token desconhecido 410;
//     q desconhecido no link -> pagina "parar lembretes" de sempre; admin sem login 401/403; anon nao le a tabela (RLS)
//  P1 pedido sem conta (ET e RU, 390 px): passo do carro com a dica nova da matricula; matricula ERRADA nao trava o Edasi;
//     matricula certa conta 'carro_matricula' no funil (1 vez por pedido)
//   SITE=http://localhost:3107 node scripts/e2e/resolveu-carro.mjs <.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const req = createRequire('C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/apps/web/package.json');
const { createClient } = req('@supabase/supabase-js');
const { chromium } = createRequire(import.meta.url)('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado');
const SITE = process.env.SITE || 'http://localhost:3107';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(SITE)) throw new Error('SITE nao e local');
const OUT = process.env.TELAS || 'C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/_teste_local/resultados/resolveu-carro';
fs.mkdirSync(OUT, { recursive: true });
const MSG = new URL('../../messages/', import.meta.url);
const ler = (l) => Object.assign({}, ...['', '.cliente', '.misc'].map((a) => JSON.parse(fs.readFileSync(new URL(`${l}${a}.json`, MSG), 'utf8'))));
const M = { et: ler('et'), ru: ler('ru') };
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const tag = crypto.randomBytes(3).toString('hex');
let falhas = 0, oks = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; else oks++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${x && !c ? ' - ' + String(typeof x === 'string' ? x : JSON.stringify(x)).replace(/\s+/g, ' ').slice(0, 300) : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hashLembrete = (t) => crypto.createHash('sha256').update(`lembrete:${t}`).digest('hex');
const tok = () => crypto.randomBytes(32).toString('base64url');
let ipN = 1;
const ip = () => `10.91.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;
const postResolveu = async (corpo) => { const r = await fetch(`${SITE}/api/resolveu`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': ip() }, body: JSON.stringify(corpo) }); return { s: r.status, d: await r.json().catch(() => ({})) }; };
// o site local redireciona para NEXT_PUBLIC_SITE_URL do build (pode ser outra porta): segue o 302 aqui e abre o destino neste SITE
const abrirLink = async (p, url) => {
  const r = await fetch(url, { redirect: 'manual' });
  const destino = new URL(r.headers.get('location') || '/', SITE); const alvo = new URL(SITE);
  destino.protocol = alvo.protocol; destino.host = alvo.host;
  await p.goto(destino.toString(), { waitUntil: 'networkidle' });
};
const linha = async (solId) => (await admin.from('pedido_resolveu').select('resposta, origem').eq('solicitacao_id', solId)).data || [];
const auto = async (solId) => (await admin.from('pedido_resolveu').select('automatica').eq('solicitacao_id', solId).maybeSingle()).data?.automatica;
const contas = []; const sols = [];
const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
const ctxNovo = async (locale) => {
  // UA de celular comum: o /api/funil ignora navegador "headless" (lib/robo.ts)
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
  await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  return c;
};

async function pedidoComLembrete(nome, idioma) {
  const email = `rc-${nome}-${tag}@example.test`;
  const { data: u, error } = await admin.auth.admin.createUser({ email, password: 'Rc-' + crypto.randomBytes(8).toString('hex'), email_confirm: true });
  if (error) throw new Error(error.message);
  contas.push(u.user.id);
  await admin.from('profiles').upsert({ id: u.user.id, email, tipo: 'cliente', nome: `Cliente ${nome}`, idioma });
  const { data: v } = await admin.from('veiculos').insert({ profile_id: u.user.id, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018' }).select('id').single();
  const { data: sol, error: e2 } = await admin.from('solicitacoes').insert({ cliente_id: u.user.id, veiculo_id: v.id, tipo: 'mecanica', descricao: `Resolveu ${nome} ${tag}`, urgencia: 'media', endereco: 'Tallinn', latitude: 59.433, longitude: 24.746, status: 'em_orcamento', pais: 'EE' }).select('id, numero').single();
  if (e2) throw new Error(e2.message);
  sols.push(sol.id);
  // as linhas do e-mail "venceram" e do "vencem" do mesmo pedido, como o cron grava (lib/lembrar-clientes.ts)
  const kV = tok(), kVencem = tok();
  const { error: e3 } = await admin.from('lembretes_cliente').insert([
    { solicitacao_id: sol.id, profile_id: u.user.id, tipo: 'venceram', canal: 'email', status: 'enviado', orcamento_ids: [], token_hash: hashLembrete(kV), enviado_em: new Date().toISOString() },
    { solicitacao_id: sol.id, profile_id: u.user.id, tipo: 'vencem', canal: 'email', status: 'enviado', orcamento_ids: [], token_hash: hashLembrete(kVencem), enviado_em: new Date().toISOString() },
  ]);
  if (e3) throw new Error(e3.message);
  return { sol, kV, kVencem };
}

try {
  // ---------- R1 ET ----------
  const A = await pedidoComLembrete('et', 'et');
  {
    const r = await fetch(`${SITE}/r/${A.sol.numero}?s=${A.kV}&l=et&q=ainda_nao`, { redirect: 'manual' });
    const loc = r.headers.get('location') || '';
    ok('R1: link do e-mail -> 302 para /ee/et/vastus com o token so no fragmento', r.status === 302 && /\/ee\/et\/vastus#k=/.test(loc) && loc.includes(`&n=${A.sol.numero}&q=ainda_nao`) && !loc.split('#')[0].includes(A.kV), `${r.status} ${loc}`);
    ok('R1: abrir o redirect nao grava nada (so a pagina grava)', (await linha(A.sol.id)).length === 0);
    const ctx = await ctxNovo('et-EE'); const p = await ctx.newPage();
    const erros = []; p.on('pageerror', (e) => erros.push(e.message));
    await abrirLink(p, `${SITE}/r/${A.sol.numero}?s=${A.kV}&l=et&q=ainda_nao`);
    await p.getByTestId('resolveu-obrigado').waitFor({ timeout: 15000 }).catch(() => {});
    const t = M.et.resolveuCarro;
    ok(`R1: pagina agradece "${t.obrigado}"`, (await p.getByTestId('resolveu-obrigado').innerText().catch(() => '')) === t.obrigado);
    ok('R1: token fora da barra de endereco', !p.url().includes(A.kV) && !p.url().includes('#'), p.url());
    ok('R1: resposta tocada marcada', (await p.getByTestId('resolveu-ainda_nao').getAttribute('aria-pressed')) === 'true');
    ok('R1: banco: ainda_nao, origem email', JSON.stringify(await linha(A.sol.id)) === JSON.stringify([{ resposta: 'ainda_nao', origem: 'email' }]), await linha(A.sol.id));
    ok('R1: gravada ao abrir -> automatica=true', (await auto(A.sol.id)) === true);
    const tela = await p.innerText('body');
    ok('R1: 4 respostas em estoniano na tela', Object.values(t.respostas).every((x) => tela.includes(x)), tela.slice(0, 300));
    await p.screenshot({ path: path.join(OUT, 'obrigado_et_390.png'), fullPage: true });
    await p.getByTestId('resolveu-so_preco').click(); await sleep(1500);
    ok('R1: trocar -> a ultima vale (1 linha, so_preco)', JSON.stringify(await linha(A.sol.id)) === JSON.stringify([{ resposta: 'so_preco', origem: 'email' }]), await linha(A.sol.id));
    ok('R1: a nova resposta fica marcada', (await p.getByTestId('resolveu-so_preco').getAttribute('aria-pressed')) === 'true' && (await p.getByTestId('resolveu-ainda_nao').getAttribute('aria-pressed')) === 'false');
    ok('R1: tocada na pagina -> automatica=false', (await auto(A.sol.id)) === false);
    ok('R1: sem erro de JavaScript', erros.length === 0, erros.join(' | '));
    await ctx.close();
  }
  // ---------- R2 RU ----------
  const B = await pedidoComLembrete('ru', 'ru');
  {
    const ctx = await ctxNovo('ru-RU'); const p = await ctx.newPage();
    await abrirLink(p, `${SITE}/r/${B.sol.numero}?s=${B.kV}&l=ru&q=oficina_bipfix`);
    await p.getByTestId('resolveu-obrigado').waitFor({ timeout: 15000 }).catch(() => {});
    ok('R2: /ee/ru/otvet', /\/ee\/ru\/otvet$/.test(p.url()), p.url());
    ok(`R2: texto em russo "${M.ru.resolveuCarro.pergunta}"`, (await p.locator('h1').innerText()) === M.ru.resolveuCarro.pergunta && (await p.getByTestId('resolveu-obrigado').innerText()) === M.ru.resolveuCarro.obrigado);
    ok('R2: banco oficina_bipfix', (await linha(B.sol.id))[0]?.resposta === 'oficina_bipfix');
    await p.screenshot({ path: path.join(OUT, 'obrigado_ru_390.png'), fullPage: true });
    await ctx.close();
  }
  // ---------- R1b verificador / robo / rede ----------
  {
    const C = await pedidoComLembrete('scan', 'et');
    const ctx = await ctxNovo('et-EE'); let p;
    // cada link numa aba nova, como o verificador (na mesma aba so o # mudaria e a pagina nao recarrega)
    for (const q of ['oficina_bipfix', 'outra_oficina', 'ainda_nao', 'so_preco']) { p = await ctx.newPage(); await abrirLink(p, `${SITE}/r/${C.sol.numero}?s=${C.kV}&l=et&q=${q}`); await sleep(900); }
    ok('R1b: verificador abriu os 4 links -> nenhuma resposta fica gravada', (await linha(C.sol.id)).length === 0, await linha(C.sol.id));
    ok('R1b: a pagina mostra as opcoes, sem "obrigado"', (await p.getByTestId('resolveu-obrigado').count()) === 0 && (await p.getByTestId('resolveu-ainda_nao').isVisible()));
    p = await ctx.newPage(); await abrirLink(p, `${SITE}/r/${C.sol.numero}?s=${C.kV}&l=et&q=ainda_nao`); await sleep(1200);
    ok('R1b: a pessoa abre depois o link -> automatica recusada (token bloqueado), so opcoes', (await linha(C.sol.id)).length === 0 && (await p.getByTestId('resolveu-obrigado').count()) === 0);
    await p.getByTestId('resolveu-ainda_nao').click(); await sleep(1500);
    ok('R1b: o toque na pagina grava (automatica=false) e agradece', (await linha(C.sol.id))[0]?.resposta === 'ainda_nao' && (await auto(C.sol.id)) === false && (await p.getByTestId('resolveu-obrigado').isVisible()), await linha(C.sol.id));
    await p.screenshot({ path: path.join(OUT, 'verificador_et_390.png'), fullPage: true });
    await ctx.close();
    // robo pela user-agent
    const D = await pedidoComLembrete('robo', 'et');
    const rr = await fetch(`${SITE}/api/resolveu`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': ip(), 'user-agent': 'Mozilla/5.0 HeadlessChrome/131.0' }, body: JSON.stringify({ k: D.kV, n: String(D.sol.numero), r: 'ainda_nao', a: 1 }) });
    ok('R1b: UA de robo -> 200 sem gravar', rr.status === 200 && (await linha(D.sol.id)).length === 0, rr.status);
    // falha de rede ao abrir: opcoes + erro, nao "link ja nao funciona"
    const c2 = await ctxNovo('et-EE'); const p2 = await c2.newPage();
    await p2.route('**/api/resolveu', (r) => r.abort('internetdisconnected'));
    await abrirLink(p2, `${SITE}/r/${D.sol.numero}?s=${D.kV}&l=et&q=ainda_nao`); await sleep(1200);
    ok('R1b: sem rede -> opcoes + aviso de erro (nao "invalido")', (await p2.getByTestId('resolveu-invalido').count()) === 0 && (await p2.getByTestId('resolveu-ainda_nao').isVisible()) && (await p2.locator('p[role=alert]').innerText().catch(() => '')) === M.et.resolveuCarro.erro);
    await c2.close();
  }
  // ---------- R3 API e regras ----------
  {
    const r1 = await postResolveu({ k: A.kVencem, n: String(A.sol.numero), r: 'ainda_nao' });
    ok('R3: token do e-mail "vencem" (sem a pergunta) -> 410', r1.s === 410 && r1.d.codigo === 'LINK_INVALIDO', r1);
    const r2 = await postResolveu({ k: A.kV, n: String(B.sol.numero), r: 'ainda_nao' });
    ok('R3: numero de outro pedido -> 410', r2.s === 410, r2);
    const r3 = await postResolveu({ k: A.kV, n: String(A.sol.numero), r: 'resolvido' });
    ok('R3: resposta desconhecida -> 410', r3.s === 410, r3);
    const r4 = await postResolveu({ k: tok(), r: 'ainda_nao' });
    ok('R3: token desconhecido -> 410', r4.s === 410, r4);
    ok('R3: nada mudou no pedido A', (await linha(A.sol.id))[0]?.resposta === 'so_preco');
    const r5 = await postResolveu({ k: A.kV, n: String(A.sol.numero) });
    ok('R3: so ver -> devolve a resposta atual sem gravar', r5.s === 200 && r5.d.resposta === 'so_preco' && String(r5.d.numero) === String(A.sol.numero), r5);
    const r6 = await fetch(`${SITE}/r/${A.sol.numero}?s=${A.kV}&l=et&q=xyz`, { redirect: 'manual' });
    ok('R3: q desconhecido -> pagina "parar lembretes" de sempre', r6.status === 302 && /\/ee\/et\/meeldetuletused#k=/.test(r6.headers.get('location') || ''), r6.headers.get('location'));
    const r7 = await fetch(`${SITE}/api/admin/resolveu`);
    ok('R3: contagem do admin sem login -> 401/403', [401, 403].includes(r7.status), r7.status);
    const { data: an, error: ea } = await anon.from('pedido_resolveu').select('*').limit(1);
    ok('R3: anon nao le a tabela (RLS/REVOKE)', !!ea || (an || []).length === 0, JSON.stringify([an, ea?.message]));
    const { error: ei } = await anon.from('pedido_resolveu').insert({ solicitacao_id: A.sol.id, resposta: 'ainda_nao', origem: 'email' });
    ok('R3: anon nao grava na tabela', !!ei, ei?.message);
  }
  // ---------- P1 matricula opcional no pedido ----------
  const funil = async (etapa) => (await admin.from('funil_contagem').select('total').eq('funil', 'pedido_site').eq('etapa', etapa)).data?.reduce((a, x) => a + x.total, 0) || 0;
  for (const [l, caminho] of [['et', '/ee/et/paring'], ['ru', '/ee/ru/zayavka']]) {
    const ps = M[l].pedidoSemConta;
    const ctx = await ctxNovo(l === 'et' ? 'et-EE' : 'ru-RU');
    // rascunho no passo do carro (como quem ja passou pelos passos 1-3; o caminho todo e o pedido-v2-telas.mjs)
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('rc-semeado')) { sessionStorage.setItem('rc-semeado', '1'); localStorage.setItem('bipfix_pedido_rascunho', JSON.stringify({ em: Date.now(), etapa: 'carro', tipo: 'mecanica', servicos: [], descricao: 'Kriuksub pidurdamisel', fotosPuladas: true, carro: { tipo: 'cars', marca: 'Toyota', modelo: 'Corolla', ano: '', codigo: '' }, placa: '', endereco: '', coords: null, pais: null, nome: '', email: '', querSms: false, telefone: '', termos: false, pendente: null, qtdFotos: 0 })); } } catch {} });
    const p = await ctx.newPage();
    const erros = []; p.on('pageerror', (e) => erros.push(e.message));
    const enviados = [];
    await p.route('**/api/funil', async (r) => { try { enviados.push(JSON.parse(r.request().postData() || '{}').etapa); } catch {} await r.continue({ headers: { ...r.request().headers(), 'x-real-ip': ip() } }); });
    await p.goto(`${SITE}${caminho}`, { waitUntil: 'networkidle' }); await sleep(1200);
    await p.getByTestId('passo-carro').waitFor({ state: 'visible', timeout: 15000 });
    // marca/modelo vindos do rascunho; se o catalogo limpou, escolhe de novo
    if (!(await p.locator('#cbbe3-101').inputValue())) {
      for (const [id, nome, re] of [['cbbe3-101', 'Toyota'], ['cbbe3-102', 'Corolla', /Corolla/]]) {
        const el = p.locator('#' + id); await el.click(); await el.fill(nome.slice(0, 4));
        const op = p.getByTestId(id + '-lista').getByRole('option', { name: re || nome, exact: !re }); await op.first().waitFor({ timeout: 20000 }); await op.first().click();
      }
    }
    ok(`P1 ${l}: campo da matricula opcional "${ps.placaRotulo}"`, (await p.locator('label[for=pedido-placa]').innerText()).trim() === ps.placaRotulo);
    ok(`P1 ${l}: dica nova "${ps.placaAjuda}"`, (await p.locator('#pedido-placa-ajuda').innerText()).trim() === ps.placaAjuda);
    await p.screenshot({ path: path.join(OUT, `pedido_carro_${l}_390.png`), fullPage: true });
    const antes = await funil('carro_matricula');
    // matricula errada: aviso ao lado, mas o Edasi segue (nunca trava o pedido)
    await p.locator('#pedido-placa').fill('12€!');
    ok(`P1 ${l}: matricula errada -> aviso ao lado do campo, diz que nao segue no pedido`, await p.getByTestId('placa-invalida').isVisible() && (await p.getByTestId('placa-invalida').innerText()).includes(ps.placaNaoVai));
    await p.getByTestId('passo-carro').getByTestId('edasi').click(); await sleep(800);
    ok(`P1 ${l}: matricula errada NAO trava: foi para o passo do local`, await p.getByTestId('passo-local').isVisible().catch(() => false), await p.locator('.pedido-pagina').getAttribute('data-etapa').catch(() => ''));
    await sleep(800);
    ok(`P1 ${l}: matricula errada nao conta carro_matricula`, (await funil('carro_matricula')) === antes);
    // volta, escreve certa, Edasi -> conta 1 vez
    await p.goBack(); // voltar do navegador = passo anterior
    await p.getByTestId('passo-carro').waitFor({ state: 'visible', timeout: 10000 });
    await p.locator('#pedido-placa').fill('123ABC');
    ok(`P1 ${l}: matricula certa -> sem aviso`, (await p.getByTestId('placa-invalida').count()) === 0);
    await p.getByTestId('passo-carro').getByTestId('edasi').click(); await sleep(1500);
    ok(`P1 ${l}: matricula certa conta carro_matricula (+1)`, (await funil('carro_matricula')) === antes + 1, `${antes} -> ${await funil('carro_matricula')}`);
    await p.goBack(); await p.getByTestId('passo-carro').waitFor({ state: 'visible', timeout: 10000 });
    await p.getByTestId('passo-carro').getByTestId('edasi').click(); await sleep(1500);
    ok(`P1 ${l}: ir e voltar nao conta de novo`, (await funil('carro_matricula')) === antes + 1 && enviados.filter((x) => x === 'carro_matricula').length === 1, enviados);
    ok(`P1 ${l}: sem erro de JavaScript`, erros.length === 0, erros.join(' | '));
    await ctx.close();
  }
} catch (e) {
  falhas++; console.log('FALHA excecao', (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
  for (const id of sols) {
    await admin.from('lembretes_cliente').delete().eq('solicitacao_id', id);
    await admin.from('solicitacoes').delete().eq('id', id); // pedido_resolveu cai junto (ON DELETE CASCADE)
  }
  for (const id of contas) { await admin.from('veiculos').delete().eq('profile_id', id); await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id).catch(() => {}); }
  console.log(`\n${oks} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
