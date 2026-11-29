// E2E LOCAL da passagem APP -> SITE ja logado (dono 29/11, botao "Ver no quadro"; migracao 122).
//  A) API: dona/admin/mecanico pedem (Bearer); motorista, sem Bearer, destino fora de /oficina/*, funcionario
//     desativado = recusado; so o hash no banco; usar 1x (2a = 410); vencido = 410; desativado entre o pedido e o
//     uso = 410; o login gravado nos cookies e do DONO do token (nao de quem esta logado no navegador); mecanico vai
//     ao que o cargo permite; limite por usuario.
//  B) Navegador: /<pais>/<idioma>/entrar-app#t=..&d=.. -> /oficina/agenda?vista=quadro ja logado, sem o token na
//     URL nem no historico; token usado/vencido -> login com volta para a mesma pagina (link nunca morre).
// So banco LOCAL. Contas de AMBIENTE.md. Desativa e REATIVA a Liis Admin (finally).
//   SITE=http://localhost:3102 node sessao-site-app.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local');
const SITE = process.env.SITE || 'http://localhost:3102';
if (!/localhost|127.0.0.1/.test(SITE)) throw new Error('TESTE LOCAL: SITE nao e local');
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

let ok = 0, falhas = 0;
const confere = (nome, cond, extra = '') => { if (cond) ok++; else falhas++; console.log(`${cond ? 'ok   ' : 'FALHA'} ${nome}${extra && !cond ? ' - ' + String(extra).slice(0, 200) : ''}`); };
const hash = (t) => crypto.createHash('sha256').update(`sessao-site:${t}`).digest('hex');
async function bearer(email, senha) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return { token: data.session.access_token, id: data.user.id };
}
// cada chamada com um IP proprio (o limite por IP nao atrapalha os outros casos; o limite por usuario e testado no fim)
let ipN = 10;
const pedir = async (tk, destino, extra = {}) => {
  const r = await fetch(`${SITE}/api/sessao-site`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.9.0.${ipN++}`, ...(tk ? { Authorization: `Bearer ${tk}` } : {}), ...extra }, body: JSON.stringify({ destino }) });
  return { status: r.status, d: await r.json().catch(() => ({})) };
};
const usar = async (t, cookie = '') => {
  const r = await fetch(`${SITE}/api/sessao-site/usar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.9.1.${ipN++}`, ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ t }) });
  return { status: r.status, d: await r.json().catch(() => ({})), cookies: r.headers.getSetCookie?.() || [], cache: r.headers.get('cache-control') || '', ref: r.headers.get('referrer-policy') || '' };
};
// id do usuario dentro do cookie de sessao do Supabase (base64-<json>, em pedacos .0 .1 ...)
function usuarioDoCookie(setCookies) {
  const partes = setCookies.map((c) => c.split(';')[0]).filter((c) => /^sb-.*-auth-token(\.\d+)?=/.test(c))
    .sort().map((c) => decodeURIComponent(c.slice(c.indexOf('=') + 1)));
  if (!partes.length) return null;
  let v = partes.join('');
  if (v.startsWith('base64-')) v = Buffer.from(v.slice(7), 'base64url').toString('utf8');
  try { return JSON.parse(v)?.user?.id || null; } catch { return null; }
}

const QUADRO = '/oficina/agenda?vista=quadro';
const { data: liis } = await sb.from('profiles').select('id').eq('email', 'equipe-admin.teste@bipfix.test').single();
const { data: fLiis } = await sb.from('funcionarios').select('id, ativo').eq('profile_id', liis.id).eq('ativo', true).single();
const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });

try {
  const dona = await bearer('meister.teste@bipfix.test', 'MeisterTeste2026');
  const admin = await bearer('equipe-admin.teste@bipfix.test', 'EquipeAdmin2026');
  const mec = await bearer('mecanico.teste@bipfix.test', 'MecanicoTeste2026');
  const kadri = await bearer('kadri.teste@bipfix.test', 'KadriTeste2026');

  // ---------- A) API ----------
  const p1 = await pedir(dona.token, QUADRO);
  confere('A1 dona pede: 200 + token de 43 letras', p1.status === 200 && /^[A-Za-z0-9_-]{43}$/.test(p1.d.token || ''), JSON.stringify(p1));
  const { data: linha } = await sb.from('sessoes_site_app').select('user_id, token_hash, destino, expira_em, usado_em').eq('token_hash', hash(p1.d.token)).maybeSingle();
  confere('A2 banco: so o hash, preso a dona e ao destino, ~60 s', !!linha && linha.user_id === dona.id && linha.destino === QUADRO && !linha.usado_em
    && Math.abs(Date.parse(linha.expira_em) - Date.now() - 60000) < 15000, JSON.stringify(linha));
  const { count: comToken } = await sb.from('sessoes_site_app').select('id', { count: 'exact', head: true }).or(`token_hash.eq.${p1.d.token},destino.ilike.%${p1.d.token}%`);
  confere('A3 o token em claro nao esta no banco', comToken === 0);

  const u1 = await usar(p1.d.token);
  confere('A4 usar: 200, destino do quadro', u1.status === 200 && u1.d.destino === QUADRO, JSON.stringify(u1.d));
  confere('A5 o login gravado nos cookies e o da dona', usuarioDoCookie(u1.cookies) === dona.id, usuarioDoCookie(u1.cookies));
  confere('A6 resposta sem cache e sem Referer', /no-store/.test(u1.cache) && u1.ref === 'no-referrer', `${u1.cache} ${u1.ref}`);
  const u2 = await usar(p1.d.token);
  confere('A7 2o uso do mesmo token: 410 PASSAGEM_INVALIDA', u2.status === 410 && u2.d.codigo === 'PASSAGEM_INVALIDA' && !u2.cookies.some((c) => c.startsWith('sb-')));

  const p2 = await pedir(dona.token, QUADRO);
  await sb.from('sessoes_site_app').update({ expira_em: new Date(Date.now() - 1000).toISOString() }).eq('token_hash', hash(p2.d.token));
  const u3 = await usar(p2.d.token);
  confere('A8 token vencido: 410', u3.status === 410);

  const falso = crypto.randomBytes(32).toString('base64url');
  confere('A9 token inventado: 410', (await usar(falso)).status === 410);
  confere('A10 token mal formado: 410', (await usar('abc')).status === 410 && (await usar(`${falso}x`)).status === 410);

  // outro usuario: com o navegador logado como a kadri, o token da dona entra como a DONA (o token e da conta que pediu)
  const p3 = await pedir(dona.token, QUADRO);
  const cKadri = await usar(p3.d.token, '');
  confere('A11 token preso ao usuario que pediu (sessao gravada = dona)', usuarioDoCookie(cKadri.cookies) === dona.id);
  const pK = await pedir(kadri.token, QUADRO);
  confere('A12 motorista pede: 403 SEM_ACESSO', pK.status === 403 && pK.d.codigo === 'SEM_ACESSO', JSON.stringify(pK));
  const sem = await pedir('', QUADRO);
  confere('A13 sem Bearer: 401', sem.status === 401);
  const lixo = await pedir('eyJ.invalido.x', QUADRO);
  confere('A14 Bearer invalido: 401', lixo.status === 401);
  for (const d of ['/admin', '/cliente/dashboard', 'https://evil.com/oficina', '//evil.com/oficina', '/oficina/../admin', '/ee/et/oficina/agenda', '/oficina/agenda#t']) {
    const r = await pedir(mec.token, d); // outra conta: a cota da dona (10/10 min) fica para os casos do navegador
    confere(`A15 destino fora da lista recusado: ${d}`, r.status === 400 && r.d.codigo === 'DESTINO_INVALIDO');
  }
  const { error: eCheck } = await sb.from('sessoes_site_app').insert({ user_id: dona.id, token_hash: `x${Date.now()}`, destino: '/admin', expira_em: new Date().toISOString() });
  confere('A16 o banco tambem recusa destino fora de /oficina (CHECK)', !!eCheck);

  const pA = await pedir(admin.token, '/oficina/pecas');
  confere('A17 admin pede: 200', pA.status === 200);
  const uA = await usar(pA.d.token);
  confere('A18 admin entra no destino pedido', uA.status === 200 && uA.d.destino === '/oficina/pecas' && usuarioDoCookie(uA.cookies) === admin.id);
  const pM = await pedir(mec.token, '/oficina/pedidos/123');
  const { data: lM } = await sb.from('sessoes_site_app').select('destino').eq('token_hash', hash(pM.d.token)).maybeSingle();
  confere('A19 mecanico: destino fora do cargo vira /oficina/hoje (no banco)', pM.status === 200 && lM?.destino === '/oficina/hoje', JSON.stringify(lM));
  const pM2 = await pedir(mec.token, QUADRO);
  const uM2 = await usar(pM2.d.token);
  confere('A20 mecanico: o quadro (agenda) fica e ele entra como ele mesmo', uM2.status === 200 && uM2.d.destino === QUADRO && usuarioDoCookie(uM2.cookies) === mec.id);

  // funcionario desativado: nao pede; e quem foi desativado entre pedir e usar nao entra
  const pL = await pedir(admin.token, QUADRO);
  await sb.from('funcionarios').update({ ativo: false }).eq('id', fLiis.id);
  const uL = await usar(pL.d.token);
  confere('A21 desativado entre pedir e usar: 410 (nao entra)', uL.status === 410 && !uL.cookies.some((c) => c.startsWith('sb-')));
  const pL2 = await pedir(admin.token, QUADRO);
  confere('A22 funcionario desativado pede: 403', pL2.status === 403, JSON.stringify(pL2));
  await sb.from('funcionarios').update({ ativo: true }).eq('id', fLiis.id);

  // ---------- B) navegador ----------
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'et-EE' });
  const pg = await ctx.newPage();
  const vistos = [];
  pg.on('request', (r) => vistos.push({ url: r.url(), ref: r.headers()['referer'] || '' }));
  const pB = await pedir(dona.token, QUADRO);
  await pg.goto(`${SITE}/ee/et/entrar-app#t=${pB.d.token}&d=${encodeURIComponent(QUADRO)}`);
  await pg.waitForURL(/\/oficina\/agenda/, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(4000);
  const urlFinal = pg.url();
  confere('B1 entrar-app leva ao quadro do site JA logado (sem pagina de login)', /\/ee\/et\/oficina\/agenda\?vista=quadro/.test(urlFinal) && !/login|sisse/i.test(urlFinal), urlFinal);
  confere('B2 o token nao fica na URL final', !urlFinal.includes(pB.d.token));
  confere('B3 o token nunca foi a uma URL de pedido nem num Referer', vistos.every((v) => !v.url.includes(pB.d.token) && !v.ref.includes(pB.d.token)));
  const hist = await pg.evaluate(() => window.history.length);
  await pg.goBack().catch(() => {}); await pg.waitForTimeout(1500);
  confere('B4 Voltar nao reabre a URL com o token', !pg.url().includes(pB.d.token), `${pg.url()} hist=${hist}`);
  // link ja usado: em outro navegador (sem login) -> login com volta para o quadro
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'et-EE' });
  const pg2 = await ctx2.newPage();
  await pg2.goto(`${SITE}/ee/et/entrar-app#t=${pB.d.token}&d=${encodeURIComponent(QUADRO)}`);
  await pg2.waitForTimeout(6000);
  const u2b = pg2.url();
  confere('B5 token usado: cai no LOGIN com volta para o quadro (nao pagina de erro)', /login|logi-sisse|sisse/i.test(u2b) && decodeURIComponent(u2b).includes('/oficina/agenda?vista=quadro'), u2b);
  // vencido
  const pV = await pedir(dona.token, QUADRO);
  await sb.from('sessoes_site_app').update({ expira_em: new Date(Date.now() - 1000).toISOString() }).eq('token_hash', hash(pV.d.token));
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'et-EE' });
  const pg3 = await ctx3.newPage();
  await pg3.goto(`${SITE}/ee/et/entrar-app#t=${pV.d.token}&d=${encodeURIComponent(QUADRO)}`);
  await pg3.waitForTimeout(6000);
  confere('B6 token vencido: login com volta para o quadro', /login|sisse/i.test(pg3.url()) && decodeURIComponent(pg3.url()).includes('/oficina/agenda?vista=quadro'), pg3.url());
  // destino trocado no fragmento por algo fora da lista: nao segue
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'et-EE' });
  const pg4 = await ctx4.newPage();
  await pg4.goto(`${SITE}/ee/et/entrar-app#t=${falso}&d=${encodeURIComponent('https://evil.com/x')}`);
  await pg4.waitForTimeout(5000);
  confere('B7 destino fora da lista no fragmento: fica no site (painel/login), nunca outro dominio', pg4.url().startsWith(SITE) && !pg4.url().includes('evil.com'), pg4.url());
  await Promise.all([ctx.close(), ctx2.close(), ctx3.close(), ctx4.close()]);

  // ---------- limite por usuario (por ultimo: gasta a cota da dona) ----------
  let bloqueou = false;
  for (let i = 0; i < 12 && !bloqueou; i++) { const r = await pedir(dona.token, QUADRO); if (r.status === 429) bloqueou = true; }
  confere('A23 limite: muitos pedidos da mesma conta -> 429', bloqueou);
} catch (e) {
  falhas++; console.log('FALHA execucao', e?.message || e);
} finally {
  await sb.from('funcionarios').update({ ativo: true }).eq('id', fLiis.id);
  await browser.close();
}
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
