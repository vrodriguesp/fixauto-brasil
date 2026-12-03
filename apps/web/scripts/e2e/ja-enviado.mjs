// E2E LOCAL "pedido ja enviado" (03/12, 100178/100179): o motorista confirmou pelo link do
// e-mail e depois digitou o codigo na aba do pedido -> antes 410 "nao espera mais" e ele
// mandou de novo (pedido duplicado). Agora confirmar/reenviar devolvem { jaEnviado,
// solicitacaoId, numero } e a pagina mostra "ja enviado" com o numero e o botao para o pedido.
// API: codigo depois do link, link depois do codigo, reenviar depois do link (sem e-mail novo),
// dois toques ao mesmo tempo (1 pedido, mesma resposta), uuid desconhecido e pendente vencido
// (>24 h) continuam 410. Telas (6 idiomas; 390 e 1280): rascunho no passo do codigo, link
// confirma noutra aba, codigo digitado -> tela nova, sem "novo pedido", sem chave sem traducao.
//   SITE=http://localhost:3201 node ja-enviado.mjs <.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const req = createRequire('C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/apps/web/package.json');
const { createClient } = req('@supabase/supabase-js');
const { chromium } = createRequire(import.meta.url)('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
const EMAILS = env.EMAIL_PASTA_TESTE;
const OUT = 'C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/_teste_local/resultados/ja-enviado';
fs.mkdirSync(OUT, { recursive: true });
const WEBMSG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../messages');
const msgWeb = (l) => {
  const base = JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.json`, 'utf8'));
  for (const area of ['cliente', 'misc', 'auth']) Object.assign(base, JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.${area}.json`, 'utf8')));
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], base) ?? `??${k}`).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
};
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const LOCS = ['et', 'ru', 'en', 'it', 'pt-PT', 'pt'];
const PREFIX = { et: '/ee/et', ru: '/ee/ru', en: '/ee/en', it: '/it/it', 'pt-PT': '/pt/pt', pt: '/br/pt' };
const SLUG = { et: '/paring', ru: '/zayavka', en: '/request', it: '/richiesta', 'pt-PT': '/pedido', pt: '/pedido' };
const tag = crypto.randomBytes(3).toString('hex');
const senha = 'Jaen-' + crypto.randomBytes(6).toString('hex');
let falhas = 0, total = 0;
const ok = (n, c, x = '') => { total++; if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${x ? ' - ' + String(x).slice(0, 240) : ''}`); };
const contas = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ip = () => `10.98.${crypto.randomInt(0, 250)}.${crypto.randomInt(1, 250)}`;
const emailsDe = (email, depois = 0) => fs.readdirSync(EMAILS).filter((f) => f.endsWith(`_${email}.html`) && Number(f.split('_')[0]) >= depois).sort()
  .map((f) => fs.readFileSync(path.join(EMAILS, f), 'utf8'));
const esperarEmail = async (email, depois) => { for (let i = 0; i < 30; i++) { const m = emailsDe(email, depois); if (m.length) return m.at(-1); await sleep(300); } return ''; };
const codigoDe = (html) => html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').match(/(?<![\d#])\d{6}(?!\d)/)?.[0];
const linksDo = (html) => [...html.matchAll(/href="([^"]+\?p=[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&').replace(/^https?:\/\/[^/]+/, SITE));
const idT = (u) => ({ id: u.searchParams.get('p'), t: new URLSearchParams(u.hash.slice(1)).get('t'), o: u.searchParams.get('o') || undefined });
const post = async (rota, body) => { const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': ip() }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
const retomar = (u, acao) => post('/api/pedido-sem-conta/retomar', { ...idT(u), acao });
// pedido sem conta pela API (como o site): devolve id do pendente, user, codigo e os 2 links do e-mail
const pedir = async (l, email, extra = {}) => {
  const form = new FormData();
  form.append('dados', JSON.stringify({ origem: 'site', idioma: l, nome: `Jaenviado ${l}`, email, telefone: '+372 5123 4567', aceitouTermos: true,
    tipo: 'mecanica', descricao: `Rua Secreta 99 descricao ${l}`, urgencia: 'media', endereco: 'Rua Secreta 99, Tallinn', latitude: 59.437, longitude: 24.745, pais: 'EE',
    veiculo: { tipo: 'cars', marca: 'Toyota', modelo: 'Corolla', ano: '2018', codigo: null, placa: 'JAE' + l.slice(0, 2).toUpperCase() }, ...extra }));
  const t0 = Date.now();
  const r = await fetch(`${SITE}/api/pedido-sem-conta`, { method: 'POST', body: form, headers: { 'x-real-ip': ip() } });
  const d = await r.json();
  if (!d.pendenteId) throw new Error(`pedir ${l}: ${r.status} ${JSON.stringify(d)}`);
  const p = (await admin.from('pedidos_pendentes').select('id, user_id').eq('id', d.pendenteId).maybeSingle()).data;
  if (p) contas.add(p.user_id);
  const html = await esperarEmail(email, t0);
  const links = linksDo(html).map((x) => new URL(x));
  return { id: d.pendenteId, user: p?.user_id, codigo: codigoDe(html), links, email };
};
const confirmarCodigo = (p) => post('/api/pedido-sem-conta/confirmar', { id: p.id, codigo: p.codigo });
const solDe = async (user) => (await admin.from('solicitacoes').select('id, pendente_id, status').eq('cliente_id', user).maybeSingle()).data;
const nSols = async (user) => (await admin.from('solicitacoes').select('id', { count: 'exact', head: true }).eq('cliente_id', user)).count;
const nAvisos = async (solId) => (await admin.from('notificacoes').select('id', { count: 'exact', head: true }).eq('tipo', 'nova_solicitacao').eq('dados->>solicitacao_id', solId)).count;
const uuidAleatorio = () => crypto.randomUUID();
const reenviar = (p, extra = { aceitaJaEnviado: true }) => post('/api/pedido-sem-conta/reenviar', { id: p.id, ...extra });
const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
const esperarUrl = (page, fn, ms = 30000) => page.waitForURL(fn, { timeout: ms }).then(() => true, () => false);

try {
  // ---------------- API ----------------
  {
    const p = await pedir('et', `jaen-a-${tag}@example.test`);
    const rl = await retomar(p.links[0], 'confirmar');
    const sol = await solDe(p.user);
    ok('api: link confirma e cria o pedido', rl.status === 200 && !!sol && sol.pendente_id === p.id, JSON.stringify(rl));
    const avisos0 = await nAvisos(sol.id);
    const c = await confirmarCodigo(p);
    ok('api: codigo depois do link -> 200 jaEnviado com o mesmo pedido', c.status === 200 && c.d.jaEnviado === true && c.d.solicitacaoId === sol.id, JSON.stringify(c));
    const numero = (await admin.from('solicitacoes').select('numero').eq('id', sol.id).single()).data.numero;
    ok('api: devolve o numero do pedido', c.d.numero === numero, `${c.d.numero} x ${numero}`);
    ok('api: sem login nem dados do pedido na resposta', Object.keys(c.d).sort().join() === 'jaEnviado,numero,solicitacaoId', Object.keys(c.d).join());
    const errado = await post('/api/pedido-sem-conta/confirmar', { id: p.id, codigo: '000000' });
    ok('api: qualquer codigo depois do link -> jaEnviado (nao ha mais codigo a conferir)', errado.status === 200 && errado.d.jaEnviado === true);
    const t0 = Date.now();
    const re = await reenviar(p);
    await sleep(1500);
    ok('api: reenviar depois do link -> jaEnviado, sem e-mail novo', re.status === 200 && re.d.jaEnviado === true && re.d.solicitacaoId === sol.id && emailsDe(p.email, t0).length === 0, JSON.stringify(re));
    const app = await reenviar(p, {});
    ok('api: reenviar sem aceitaJaEnviado (app publicado) -> 410 como antes', app.status === 410 && app.d.codigo === 'CODIGO_EXPIRADO', JSON.stringify(app));
    ok('api: 1 pedido so e oficinas avisadas 1 vez', (await nSols(p.user)) === 1 && (await nAvisos(sol.id)) === avisos0);
  }
  {
    const p = await pedir('ru', `jaen-b-${tag}@example.test`);
    const c = await confirmarCodigo(p);
    const sol = await solDe(p.user);
    ok('api: codigo confirma normal (com login)', c.status === 200 && c.d.solicitacaoId === sol?.id && !c.d.jaEnviado, JSON.stringify(c).slice(0, 200));
    const rl = await retomar(p.links[0], 'confirmar');
    ok('api: link depois do codigo -> jaEnviado', rl.status === 200 && rl.d.jaEnviado === true && rl.d.solicitacaoId === sol.id, JSON.stringify(rl));
    const c2 = await confirmarCodigo(p);
    ok('api: codigo de novo depois do codigo -> jaEnviado', c2.status === 200 && c2.d.jaEnviado === true && c2.d.solicitacaoId === sol.id);
    ok('api: 1 pedido so', (await nSols(p.user)) === 1);
  }
  {
    const p = await pedir('en', `jaen-c-${tag}@example.test`);
    const [a, b] = await Promise.all([confirmarCodigo(p), confirmarCodigo(p)]);
    const sol = await solDe(p.user);
    ok('api: dois toques ao mesmo tempo -> 1 pedido', (await nSols(p.user)) === 1);
    ok('api: os dois toques recebem o mesmo pedido', a.status === 200 && b.status === 200 && a.d.solicitacaoId === sol.id && b.d.solicitacaoId === sol.id, `${a.status} ${b.status} ${JSON.stringify(a.d).slice(0, 80)} ${JSON.stringify(b.d).slice(0, 80)}`);
    ok('api: so um dos toques faz login (o outro e jaEnviado)', [a, b].filter((x) => x.d.jaEnviado).length === 1);
  }
  {
    const p = await pedir('pt-PT', `jaen-e-${tag}@example.test`);
    const [cd, lk] = await Promise.all([confirmarCodigo(p), retomar(p.links[0], 'confirmar')]);
    const sol = await solDe(p.user);
    ok('api: codigo e link ao mesmo tempo -> 1 pedido', (await nSols(p.user)) === 1);
    ok('api: codigo e link ao mesmo tempo -> os dois levam ao mesmo pedido', cd.status === 200 && lk.status === 200 && cd.d.solicitacaoId === sol.id && lk.d.solicitacaoId === sol.id, `${cd.status} ${lk.status}`);
  }
  {
    const ua = uuidAleatorio();
    const c = await post('/api/pedido-sem-conta/confirmar', { id: ua, codigo: '123456' });
    ok('api: uuid desconhecido -> 410 CODIGO_EXPIRADO', c.status === 410 && c.d.codigo === 'CODIGO_EXPIRADO');
    const r = await post('/api/pedido-sem-conta/reenviar', { id: ua, aceitaJaEnviado: true });
    ok('api: reenviar uuid desconhecido -> 410', r.status === 410 && r.d.codigo === 'CODIGO_EXPIRADO');
    const p = await pedir('it', `jaen-d-${tag}@example.test`);
    await admin.from('pedidos_pendentes').update({ created_at: new Date(Date.now() - 25 * 3600e3).toISOString() }).eq('id', p.id);
    const v = await confirmarCodigo(p);
    ok('api: pendente vencido (>24 h) -> 410, sem pedido', v.status === 410 && v.d.codigo === 'CODIGO_EXPIRADO' && (await nSols(p.user)) === 0, JSON.stringify(v));
  }

  // ---------------- telas ----------------
  for (const l of LOCS) {
    for (const largura of [390, 1280]) {
      if ((l === 'it' || l === 'pt') && largura === 1280) continue;
      const T = msgWeb(l);
      const nm = `${l} ${largura}`;
      const email = `jaen-ui-${l.replace('-', '').toLowerCase()}-${largura}-${tag}@example.test`;
      const p = await pedir(l, email);
      const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 500 ? 844 : 900 }, isMobile: largura < 500, hasTouch: largura < 500 });
      await ctx.addInitScript(([pid, em, lc]) => {
        try {
          localStorage.setItem('bipfix_cookie_consent', 'denied');
          if (!sessionStorage.getItem('jaen_init')) {
            sessionStorage.setItem('jaen_init', '1');
            localStorage.setItem('bipfix_pedido_rascunho', JSON.stringify({ em: Date.now(), etapa: 'codigo', tipo: 'mecanica', servicos: [], descricao: 'Teste ' + lc, fotosPuladas: true, carro: null, placa: '', endereco: 'Tallinn', coords: null, pais: 'EE', nome: 'Teste', email: em, querSms: false, telefone: '', termos: true, pendente: { id: pid, email: em }, qtdFotos: 0 }));
          }
        } catch {}
      }, [p.id, email, l]);
      const page = await ctx.newPage();
      await page.goto(`${SITE}${PREFIX[l]}${SLUG[l]}`, { waitUntil: 'domcontentloaded' });
      const passo = await page.getByTestId('passo-codigo').waitFor({ timeout: 30000 }).then(() => true, () => false);
      ok(`${nm}: rascunho abre no passo do codigo`, passo);
      if (!passo) { await page.screenshot({ path: `${OUT}/${l}-${largura}-falha.png` }); await ctx.close(); continue; }
      // a pessoa confirma pelo link do e-mail (outro aparelho/aba) e volta a esta aba
      const rl = await retomar(p.links[0], 'confirmar');
      const sol = await solDe(p.user);
      await page.locator('#pedido-codigo').fill(p.codigo);
      await page.getByTestId('confirmar-codigo').click();
      const viu = await page.getByTestId('pedido-ja-enviado').waitFor({ timeout: 20000 }).then(() => true, () => false);
      await page.screenshot({ path: `${OUT}/${l}-${largura}.png`, fullPage: true });
      ok(`${nm}: tela "ja enviado" (link confirmou antes)`, rl.status === 200 && viu);
      if (!viu) { await ctx.close(); continue; }
      const txt = await page.innerText('body');
      const numero = (await admin.from('solicitacoes').select('numero').eq('id', sol.id).single()).data.numero;
      ok(`${nm}: titulo, numero e texto no idioma`, txt.includes(T('pedidoSemConta.jaEnviadoTitulo')) && txt.includes(T('pedidoSemConta.jaEnviadoNumero', { numero })) && txt.includes(T('pedidoSemConta.jaEnviadoTexto')));
      ok(`${nm}: sem "nao espera mais"/"novo pedido"`, !txt.includes(T('pedidoSemConta.jaConfirmouTitulo')) && !txt.includes(T('pedidoSemConta.retomarNovo')));
      ok(`${nm}: sem chave sem traducao`, !/\b(pedidoSemConta|constants|erros)\.[a-zA-Z_]+/.test(txt) && !txt.includes('??'));
      ok(`${nm}: sem rolagem lateral`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      const ver = page.getByTestId('ja-enviado-ver');
      const href = await ver.getAttribute('href');
      ok(`${nm}: botao "ver o pedido" leva ao pedido no idioma`, (await ver.innerText()).trim() === T('pedidoSemConta.jaEnviadoVer') && href.endsWith(`/cliente/orcamentos/${sol.id}`) && href.startsWith(PREFIX[l]), href);
      ok(`${nm}: rascunho apagado`, await page.evaluate(() => !localStorage.getItem('bipfix_pedido_rascunho')));
      await ver.click();
      ok(`${nm}: abre o pedido ou o login com volta ao pedido`, await esperarUrl(page, (u) => u.pathname.includes(sol.id) || decodeURIComponent(u.search).includes(sol.id), 20000), page.url());
      ok(`${nm}: 1 pedido so`, (await nSols(p.user)) === 1);
      await ctx.close();
    }
  }
} catch (e) {
  ok('execucao sem excecao', false, e?.stack || e);
} finally {
  await browser.close().catch(() => {});
  for (const id of contas) {
    const { data: sols } = await admin.from('solicitacoes').select('id').eq('cliente_id', id);
    for (const s of sols || []) { await admin.from('notificacoes').delete().eq('dados->>solicitacao_id', s.id); await admin.from('solicitacoes').delete().eq('id', s.id); }
    await admin.from('pedidos_pendentes').delete().eq('user_id', id);
    await admin.from('profiles').delete().eq('id', id);
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
  console.log(`\n${total - falhas}/${total} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
