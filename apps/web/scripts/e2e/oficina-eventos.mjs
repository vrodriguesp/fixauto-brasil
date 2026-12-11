// E2E LOCAL do contador anonimo por oficina (dono 11/12; migracao 127, /api/oficina-evento).
//  A. API: lista fechada, uuid invalido, oficina inexistente/inativa/de teste, robo, sem User-Agent,
//     limite por IP (120/h), corpo text/plain (sendBeacon) e JSON -> so o valido conta; sempre 200 { ok: true }.
//  B. Visitante sem login (computador e celular): abre a pagina da oficina e toca cada botao (tel: e links
//     externos interceptados para a pagina nao sair) -> linhas exatas no banco; "Pedir orcamento" leva ?oficina=
//     e abre o formulario de sempre.
//  C. Motorista (kadri) no orcamento: Ver oficina, Mensagem, Aceitar (cancelado antes de confirmar), Outra data,
//     Recusar (e "pedir outra data" de dentro da recusa) -> contam so para a oficina daquele orcamento; nada aceito.
//  D. Nao contam: dono logado na propria pagina (meister), aparelho que abriu o admin, oficina de teste,
//     navegador "headless" (robo). Controle: a mesma pagina sem login conta.
//  E. Admin: quadro "Ultimos 30 dias" e coluna "Visitas / Ligar 30d".
//  F. Sem a migracao (tabela/funcoes renomeadas por instantes): rota 200, pagina e cliques funcionam, admin "Sem dados".
// Cria e apaga as proprias oficinas/contas/pedido (kadri, meister e admin vem do semear.mjs).
//   SITE=http://localhost:3100 node oficina-eventos.mjs ../../.env.local
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const reqLocal = createRequire(import.meta.url);
const { createClient } = reqLocal('@supabase/supabase-js');
const { chromium } = reqLocal('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(SITE)) throw new Error('SITE nao e local');
const RAIZ = 'C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/_teste_local';
const OUT = `${RAIZ}/resultados/oficina-eventos`;
fs.mkdirSync(OUT, { recursive: true });
const semear = fs.readFileSync(`${RAIZ}/ferramentas/semear.mjs`, 'utf8');
const senhaDe = (email) => (semear.match(new RegExp(`conta\\('${email.replace(/\./g, '\\.')}', '([^']+)'`)) || [])[1];
const KADRI = 'kadri.teste@bipfix.test', MEISTER = 'meister.teste@bipfix.test', ADMIN = 'admin.teste@bipfix.test';
for (const e of [KADRI, MEISTER, ADMIN]) if (!senhaDe(e)) throw new Error(`senha de ${e} nao achada no semear.mjs`);

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
let falhas = 0, oks = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; else oks++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${x && !c ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 300) : ''}`); };
const tag = crypto.randomBytes(3).toString('hex');
const senha = 'Med-' + crypto.randomBytes(6).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ipN = 1;
const ip = () => `10.88.${Math.floor(ipN / 250) % 250}.${(ipN++ % 250) + 1}`;
const hojeTallinn = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Tallinn' });
const dia = (n) => { const d = new Date(`${hojeTallinn()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const UA_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UA_CEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const psql = (sql) => execSync('docker exec -i supabase_db_bipfix-teste psql -U postgres -v ON_ERROR_STOP=1 -tA', { input: sql }).toString();

const contas = new Set(), oficinasCriadas = new Set(), sols = new Set(), veiculos = new Set();
async function conta(email, perfil) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.add(data.user.id);
  const { error: e2 } = await admin.from('profiles').upsert({ id: data.user.id, email, ...perfil });
  if (e2) throw new Error(e2.message);
  return data.user.id;
}
const TODO_DIA = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]));
async function novaOficina(nome, { teste = false, ativa = true, extra = {} } = {}) {
  const pid = await conta(`med-${nome.toLowerCase().replace(/\W/g, '')}-${tag}@example.test`, { tipo: 'oficina', nome, idioma: 'et', telefone: '+372 5123 4567', conta_teste: teste });
  const { data, error } = await admin.from('oficinas').insert({ profile_id: pid, nome_fantasia: `${nome} ${tag}`, endereco: 'Pärnu mnt 20', cidade: 'Tallinn', estado: 'Harjumaa', cep: '10141', pais: 'EE', latitude: 59.43, longitude: 24.745, raio_atendimento_km: 30, especialidades: ['mecanica', 'eletrica'], ativa, horario_funcionamento: TODO_DIA, ...extra }).select('id').single();
  if (error) throw new Error(error.message);
  oficinasCriadas.add(data.id);
  return data.id;
}

// contagem de uma oficina no banco: { evento: total }
const contagem = async (of) => { const { data, error } = await admin.from('oficina_eventos_contagem').select('evento, total, dia').eq('oficina_id', of); if (error) throw new Error(error.message); return Object.fromEntries((data || []).map((r) => [r.evento, r.total])); };
const igual = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const esperarContagem = async (of, esperado, ms = 8000) => { let c = {}; for (let t = 0; t < ms; t += 300) { c = await contagem(of); if (igual(c, esperado)) return c; await sleep(300); } return c; };
const zerar = async (of) => { await admin.from('oficina_eventos_contagem').delete().eq('oficina_id', of); };
const postar = async (corpo, { ua = UA_PC, tipo = 'text/plain', ipFixo } = {}) => {
  const h = { 'Content-Type': tipo, 'x-real-ip': ipFixo || ip() };
  h['User-Agent'] = ua; // '' = sem User-Agent (o fetch do Node poria "node")
  const r = await fetch(`${SITE}/api/oficina-evento`, { method: 'POST', headers: h, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });
  return { status: r.status, d: await r.json().catch(() => null) };
};

const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
const errosJs = [];
const contexto = async (largura, { ua } = {}) => {
  const cel = largura < 500;
  const c = await browser.newContext({ viewport: { width: largura, height: cel ? 844 : 900 }, deviceScaleFactor: cel ? 2 : 1, isMobile: cel, hasTouch: cel,
    locale: 'et-EE', extraHTTPHeaders: { 'x-real-ip': ip() }, ...(ua === null ? {} : { userAgent: ua || (cel ? UA_CEL : UA_PC) }) });
  await c.addInitScript(() => {
    try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {}
    // tel: e links de outra aba (Maps, foto) nao saem da pagina; guarda se o clique ja chegou "impedido" pelo site
    window.__cliques = [];
    window.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a') : null;
      if (!a) return;
      const h = a.getAttribute('href') || '';
      if (h.startsWith('tel:') || a.target === '_blank') { window.__cliques.push({ h, jaImpedido: e.defaultPrevented }); e.preventDefault(); }
    });
  });
  await c.route('**/api/traduzir', (r) => r.fulfill({ json: { traducoes: [] } }));
  await c.route(/google\.com\/maps/, (r) => r.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await c.route(/example\.invalid/, (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }));
  return c;
};
const pagina = async (ctx, nome) => {
  const p = await ctx.newPage();
  p.__envios = 0;
  p.on('pageerror', (e) => errosJs.push(`${nome}: ${e.message}`));
  p.on('request', (r) => { if (r.url().includes('/api/oficina-evento')) p.__envios++; });
  return p;
};
const entrar = async (ctx, email, s, nome) => {
  const p = await pagina(ctx, nome);
  await p.goto(`${SITE}/ee/et/login`, { waitUntil: 'networkidle' });
  await p.fill('input[type=email]', email); await p.fill('input[type=password]', s);
  await p.click('button[type=submit]'); await p.waitForTimeout(4000);
  return p;
};
const perfilUrl = (of) => `${SITE}/ee/et/tookojad/${of}`;
const abrirPerfil = async (p, of) => { await p.goto(perfilUrl(of), { waitUntil: 'domcontentloaded' }); await p.getByTestId('oficina-perfil').waitFor({ timeout: 30000 }); await p.waitForTimeout(1500); };
const cliques = (p) => p.evaluate(() => window.__cliques);

const INICIO = Date.now();
let renomeado = false;
try {
  // ---------------------------------------------------------------- dados
  const ofA = await novaOficina('Moodik Autoteenindus', { extra: { descricao: 'We repair all car brands quickly and fairly.', descricao_traducoes: { origem: 'en', et: 'Remondime kõiki automarke kiiresti ja ausalt.', ru: 'Ремонтируем все марки быстро и честно.' } } });
  await admin.from('oficina_fotos').insert({ oficina_id: ofA, foto_url: `https://example.invalid/foto-${tag}.png`, tipo: 'estrutura' }).then(({ error }) => { if (error) throw new Error(`foto: ${error.message}`); });
  const ofB = await novaOficina('Orc Oficina B');
  const ofC = await novaOficina('Orc Oficina C');
  const ofTeste = await novaOficina('Oficina De Teste', { teste: true });
  const ofInativa = await novaOficina('Oficina Inativa', { ativa: false });
  const ofLimite = await novaOficina('Oficina Limite');
  const kadriId = (await admin.from('profiles').select('id').eq('email', KADRI).single()).data.id;
  const meisterOf = (await admin.from('oficinas').select('id, profile:profiles!oficinas_profile_id_fkey(email, conta_teste)').eq('profile_id', (await admin.from('profiles').select('id').eq('email', MEISTER).single()).data.id).single()).data;
  ok('meister: oficina real (nao conta_teste) - o teste do dono vale', meisterOf && !meisterOf.profile?.conta_teste);
  const { data: v } = await admin.from('veiculos').insert({ profile_id: kadriId, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2019', placa: `MED${tag.slice(0, 3).toUpperCase()}` }).select('id').single();
  veiculos.add(v.id);
  const { data: sol, error: eSol } = await admin.from('solicitacoes').insert({ cliente_id: kadriId, veiculo_id: v.id, tipo: 'mecanica', descricao: `Medicao oficinas ${tag}`, urgencia: 'media', endereco: 'Pärnu mnt 10, Tallinn', latitude: 59.433, longitude: 24.746, status: 'em_orcamento' }).select('id').single();
  if (eSol) throw new Error(eSol.message);
  sols.add(sol.id);
  const orcs = {};
  for (const of of [ofB, ofC]) {
    const { data: o } = await admin.from('orcamentos').insert({ solicitacao_id: sol.id, oficina_id: of, valor_total: of === ofB ? 150 : 180, prazo_dias: 2, status: 'enviado', validade: dia(10) }).select('id').single();
    await admin.from('orcamento_disponibilidade').insert({ orcamento_id: o.id, data_checkin: dia(4), turno: 'manha', data_previsao_entrega: dia(5) });
    orcs[of] = o.id;
  }

  // ---------------------------------------------------------------- A. API
  console.log('\n== A. API');
  const todas = async () => Number(psql('select coalesce(sum(total),0) from oficina_eventos_contagem;').trim());
  const antes = await todas();
  const casos = [
    ['evento fora da lista', { oficina: ofA, evento: 'xyz' }],
    ['evento com 31+ letras', { oficina: ofA, evento: 'x'.repeat(40) }],
    ['uuid invalido', { oficina: 'nao-e-uuid', evento: 'ver' }],
    ['uuid de oficina que nao existe', { oficina: crypto.randomUUID(), evento: 'ver' }],
    ['oficina inativa', { oficina: ofInativa, evento: 'ver' }],
    ['oficina de conta de teste', { oficina: ofTeste, evento: 'ver' }],
    ['sem oficina', { evento: 'ver' }],
    ['corpo que nao e JSON', 'isto nao e json'],
  ];
  for (const [n, corpo] of casos) { const r = await postar(corpo); ok(`A: ${n} -> 200 { ok: true }`, r.status === 200 && r.d?.ok === true, JSON.stringify(r)); }
  for (const [n, ua] of [['Googlebot', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'], ['HeadlessChrome', 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 HeadlessChrome/131.0 Safari/537.36'], ['previa do Google Ads', 'Google'], ['sem User-Agent', '']]) {
    const r = await postar({ oficina: ofA, evento: 'ver' }, { ua });
    ok(`A: robo (${n}) -> 200 { ok: true }`, r.status === 200 && r.d?.ok === true, JSON.stringify(r));
  }
  await sleep(500);
  ok('A: nenhum dos casos acima gravou linha', (await todas()) === antes, `${antes} -> ${await todas()}`);
  const rTxt = await postar({ oficina: ofA, evento: 'ver' });
  const rJson = await postar({ oficina: ofA, evento: 'mapa' }, { tipo: 'application/json' });
  ok('A: validos (text/plain e JSON) -> 200', rTxt.status === 200 && rJson.status === 200);
  ok('A: validos gravam 1 cada (ver, mapa) no dia de Tallinn', igual(await esperarContagem(ofA, { ver: 1, mapa: 1 }), { ver: 1, mapa: 1 }), JSON.stringify(await contagem(ofA)));
  const diaGravado = (await admin.from('oficina_eventos_contagem').select('dia').eq('oficina_id', ofA).limit(1).single()).data?.dia;
  ok('A: dia = hoje em Tallinn', diaGravado === hojeTallinn(), diaGravado);
  const ipLimite = `10.89.${crypto.randomInt(1, 250)}.${crypto.randomInt(1, 250)}`;
  const resps = [];
  for (let i = 0; i < 125; i++) resps.push(await postar({ oficina: ofLimite, evento: 'ver' }, { ipFixo: ipLimite }));
  ok('A: limite por IP - todas as 125 respostas 200 { ok: true }', resps.every((r) => r.status === 200 && r.d?.ok === true));
  ok('A: limite por IP - so 120 contadas', (await contagem(ofLimite)).ver === 120, JSON.stringify(await contagem(ofLimite)));
  const rOutroIp = await postar({ oficina: ofLimite, evento: 'ver' });
  ok('A: outro IP continua contando (121)', rOutroIp.status === 200 && (await esperarContagem(ofLimite, { ver: 121 })).ver === 121);
  // papeis publicos nao leem nem chamam as funcoes (so o servidor)
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const lAnon = await anon.from('oficina_eventos_contagem').select('*').limit(1);
  ok('A: chave publica nao le a tabela', !!lAnon.error || (lAnon.data || []).length === 0, JSON.stringify(lAnon.error || lAnon.data));
  const fAnon = await anon.rpc('oficina_evento_incrementar', { p_oficina: ofA, p_evento: 'ver' });
  ok('A: chave publica nao chama oficina_evento_incrementar', !!fAnon.error, JSON.stringify(fAnon));
  const tAnon = await anon.rpc('oficina_eventos_totais', { p_oficinas: [ofA] });
  ok('A: chave publica nao chama oficina_eventos_totais', !!tAnon.error, JSON.stringify(tAnon));
  const kSess = await anon.auth.signInWithPassword({ email: KADRI, password: senhaDe(KADRI) });
  const logado = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${kSess.data.session.access_token}` } } });
  const lLog = await logado.from('oficina_eventos_contagem').select('*').limit(1);
  ok('A: usuario logado nao le a tabela', !!lLog.error || (lLog.data || []).length === 0, JSON.stringify(lLog.error || lLog.data));
  const fLog = await logado.rpc('oficina_evento_incrementar', { p_oficina: ofA, p_evento: 'ver' });
  ok('A: usuario logado nao chama oficina_evento_incrementar', !!fLog.error);
  const rAdm = await fetch(`${SITE}/api/admin/oficina-eventos?oficinas=${ofA}`, { headers: { Authorization: `Bearer ${kSess.data.session.access_token}` } });
  ok('A: /api/admin/oficina-eventos recusa quem nao e admin', rAdm.status === 403, rAdm.status);
  const rAdm2 = await fetch(`${SITE}/api/admin/oficina-eventos?oficinas=${ofA}`);
  ok('A: /api/admin/oficina-eventos sem login -> 401', rAdm2.status === 401, rAdm2.status);
  await zerar(ofA);

  // ---------------------------------------------------------------- B. visitante sem login
  for (const largura of [1280, 390]) {
    const cel = largura < 500;
    console.log(`\n== B. visitante sem login (${cel ? 'celular' : 'computador'})`);
    await zerar(ofA);
    const ctx = await contexto(largura);
    const p = await pagina(ctx, `B${largura}`);
    await abrirPerfil(p, ofA);
    ok('B: "ver" conta 1 ao abrir', igual(await esperarContagem(ofA, { ver: 1 }), { ver: 1 }), JSON.stringify(await contagem(ofA)));
    let esperado = { ver: 1 };
    const tocar = async (sel, evento) => {
      await sel.scrollIntoViewIfNeeded(); await sel.click();
      esperado = { ...esperado, [evento]: (esperado[evento] || 0) + 1 };
      const c = await esperarContagem(ofA, esperado);
      ok(`B: ${evento}`, igual(c, esperado), JSON.stringify(c));
    };
    if (cel) {
      const barra = p.getByTestId('cta-fixo');
      await tocar(barra.locator('a[href^="tel:"]'), 'ligar_barra');
      await tocar(p.getByTestId('cta-ligar'), 'ligar_topo');
    } else {
      ok('B: barra fixa escondida no computador', !(await p.getByTestId('cta-fixo').isVisible()));
      await tocar(p.getByTestId('cta-ligar'), 'ligar_topo');
    }
    await tocar(p.getByTestId('oficina-telefone'), 'ligar_contato');
    await tocar(p.getByTestId('link-google-maps'), 'mapa');
    await tocar(p.getByTestId('oficina-fotos').locator('a').first(), 'foto');
    await tocar(p.getByTestId('oficina-descricao-toggle'), 'descricao_original');
    ok('B: descricao mostra o original depois do toque', (await p.getByTestId('oficina-descricao').innerText()).includes('We repair all car brands'));
    await p.getByTestId('oficina-descricao-toggle').click(); await sleep(1500);
    ok('B: voltar para a traducao nao conta', igual(await contagem(ofA), esperado), JSON.stringify(await contagem(ofA)));
    const cs = await cliques(p);
    ok('B: tel:/Maps/foto chegaram ao navegador sem o site impedir', cs.length >= 4 && cs.every((c) => !c.jaImpedido), JSON.stringify(cs));
    ok('B: tel: leva o numero da oficina', cs.some((c) => c.h === 'tel:+37251234567'), JSON.stringify(cs.map((c) => c.h)));
    // Pedir orcamento: leva ?oficina=<id> e abre o formulario de sempre
    const pedir = cel ? p.getByTestId('cta-fixo').locator('a').first() : p.getByTestId('cta-pedir-orcamento');
    ok('B: link de Pedir leva ?oficina=', (await pedir.getAttribute('href')).includes(`oficina=${ofA}`), await pedir.getAttribute('href'));
    await pedir.click();
    await p.waitForURL(/\/paring/, { timeout: 15000 }).catch(() => {});
    esperado = { ...esperado, [cel ? 'pedir_barra' : 'pedir_topo']: 1 };
    const c2 = await esperarContagem(ofA, esperado);
    ok(`B: ${cel ? 'pedir_barra' : 'pedir_topo'}`, igual(c2, esperado), JSON.stringify(c2));
    ok('B: chegou ao /paring com ?oficina=', p.url().includes('/paring') && p.url().includes(`oficina=${ofA}`), p.url());
    await p.getByText('Samm 1/').first().waitFor({ timeout: 15000 }).catch(() => {});
    ok('B: formulario do pedido abriu normal (passo 1, cartoes de servico)', await p.getByText('Samm 1/').first().isVisible() && await p.getByText('Mehaanika').first().isVisible());
    await p.screenshot({ path: `${OUT}/B-pedido-${largura}.png` });
    ok('B: envios pelo navegador = toques + abertura', p.__envios === Object.values(esperado).reduce((a, b) => a + b, 0), `${p.__envios} vs ${JSON.stringify(esperado)}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- C. motorista no orcamento
  for (const largura of [1280, 390]) {
    const cel = largura < 500;
    console.log(`\n== C. motorista kadri no orcamento (${cel ? 'celular' : 'computador'})`);
    await zerar(ofB); await zerar(ofC);
    const ctx = await contexto(largura);
    const p = await entrar(ctx, KADRI, senhaDe(KADRI), `C${largura}`);
    const urlOrc = `${SITE}/ee/et/cliente/orcamentos/${sol.id}`;
    const abrirOrc = async () => { await p.goto(urlOrc, { waitUntil: 'domcontentloaded' }); await p.locator(`#orc-${orcs[ofB]}`).waitFor({ timeout: 30000 }); await p.waitForTimeout(800); };
    await abrirOrc();
    const card = () => p.locator(`#orc-${orcs[ofB]}`);
    await p.screenshot({ path: `${OUT}/C-orcamento-${largura}.png`, fullPage: true });
    let esperado = {};
    const conferir = async (n, extra) => { esperado = { ...esperado, ...extra }; const c = await esperarContagem(ofB, esperado); ok(`C: ${n}`, igual(c, esperado), JSON.stringify(c)); };
    // Ver oficina (link "Ver oficina") -> abre a pagina da oficina, que tambem conta "ver" (e uma abertura de verdade)
    await card().locator(`a[href*="${ofB}"]`).filter({ hasText: '›' }).first().click();
    await p.waitForURL(/tookojad/, { timeout: 15000 }).catch(() => {});
    await conferir('Ver oficina conta orc_ver_oficina (+ ver da pagina aberta)', { orc_ver_oficina: 1, ver: 1 });
    await abrirOrc();
    // nome da oficina (outro link para a mesma pagina)
    await card().locator('h3 a').first().click();
    await p.waitForURL(/tookojad/, { timeout: 15000 }).catch(() => {});
    await conferir('nome da oficina tambem conta orc_ver_oficina', { orc_ver_oficina: 2, ver: 2 });
    await abrirOrc();
    await card().locator('a[href*="/cliente/mensagens/"]').first().click();
    await p.waitForURL(/mensagens/, { timeout: 15000 }).catch(() => {});
    await conferir('Mensagem conta orc_mensagem', { orc_mensagem: 1 });
    await abrirOrc();
    await card().getByTestId('aceitar-agendar').click();
    await card().locator('button.btn-secondary.flex-1').first().waitFor({ timeout: 10000 });
    await p.screenshot({ path: `${OUT}/C-aceitar-aberto-${largura}.png` });
    await conferir('Aceitar (so abriu o horario) conta orc_aceitar', { orc_aceitar: 1 });
    await card().locator('button.btn-secondary.flex-1').first().click(); // Cancelar, antes de confirmar
    await sleep(800);
    await card().getByTestId('abrir-pedir-datas').click();
    await p.getByTestId('folha-outra-data').waitFor({ timeout: 10000 });
    await conferir('Outra data conta orc_outra_data', { orc_outra_data: 1 });
    await p.getByTestId('folha-outra-data').click({ position: { x: 5, y: 5 } }); await sleep(600); // fecha tocando fora
    await card().getByTestId('abrir-recusar').click();
    await p.getByTestId('folha-recusar').waitFor({ timeout: 10000 });
    await conferir('Recusar (so abriu) conta orc_recusar', { orc_recusar: 1 });
    await p.getByTestId('motivo-data').click(); await sleep(500); // motivo "a data nao serve" mostra "pedir outra data"
    ok('C: tocar num motivo da recusa nao conta nada', igual(await contagem(ofB), esperado), JSON.stringify(await contagem(ofB)));
    if (await p.getByTestId('recusar-pedir-data').isVisible().catch(() => false)) {
      await p.getByTestId('recusar-pedir-data').click();
      await conferir('"pedir outra data" de dentro da recusa conta orc_outra_data', { orc_outra_data: 2 });
      await p.getByTestId('folha-outra-data').waitFor({ timeout: 10000 }).catch(() => {});
      if (await p.getByTestId('folha-outra-data').isVisible().catch(() => false)) { await p.getByTestId('folha-outra-data').click({ position: { x: 5, y: 5 } }); await sleep(600); }
    } else {
      ok('C: "pedir outra data" aparece na recusa com o motivo data', false);
      await p.getByTestId('folha-recusar').click({ position: { x: 5, y: 5 } }); await sleep(600);
    }
    ok('C: oficina C (outro orcamento) sem nenhuma linha', igual(await contagem(ofC), {}), JSON.stringify(await contagem(ofC)));
    const { data: est } = await admin.from('orcamentos').select('id, status').eq('solicitacao_id', sol.id);
    ok('C: nada aceito nem recusado no banco (so toques)', (est || []).every((o) => o.status === 'enviado'), JSON.stringify(est));
    const { data: sEst } = await admin.from('solicitacoes').select('status').eq('id', sol.id).single();
    ok('C: pedido continua em_orcamento', sEst?.status === 'em_orcamento', sEst?.status);
    await ctx.close();
  }

  // ---------------------------------------------------------------- D. o que nao conta
  console.log('\n== D. nao contam');
  for (const largura of [1280, 390]) {
    const cel = largura < 500 ? 'celular' : 'computador';
    await zerar(meisterOf.id);
    // dono logado na propria pagina
    const ctxD = await contexto(largura);
    const pD = await entrar(ctxD, MEISTER, senhaDe(MEISTER), `Ddono${largura}`);
    await abrirPerfil(pD, meisterOf.id);
    await pD.getByTestId('cta-ligar').click().catch(() => {});
    await pD.getByTestId('link-google-maps').click().catch(() => {});
    await sleep(2500);
    ok(`D: dono (meister) na propria pagina - 0 linhas (${cel})`, igual(await contagem(meisterOf.id), {}), JSON.stringify(await contagem(meisterOf.id)));
    ok(`D: dono - o navegador nem manda (${cel})`, pD.__envios === 0, pD.__envios);
    // dono vendo OUTRA oficina conta normalmente
    await zerar(ofA);
    await abrirPerfil(pD, ofA);
    ok(`D: dono vendo outra oficina conta (${cel})`, igual(await esperarContagem(ofA, { ver: 1 }), { ver: 1 }), JSON.stringify(await contagem(ofA)));
    await ctxD.close();
    // controle: a pagina do meister sem login conta
    const ctxC = await contexto(largura);
    const pC = await pagina(ctxC, `Dcontrole${largura}`);
    await abrirPerfil(pC, meisterOf.id);
    await pC.getByTestId('cta-ligar').click().catch(() => {});
    ok(`D: controle - a mesma pagina sem login conta (${cel})`, igual(await esperarContagem(meisterOf.id, { ver: 1, ligar_topo: 1 }), { ver: 1, ligar_topo: 1 }), JSON.stringify(await contagem(meisterOf.id)));
    await ctxC.close();
    await zerar(meisterOf.id);

    // aparelho que abriu o admin (deslogado depois: continua sem contar)
    await zerar(ofA);
    const ctxA = await contexto(largura);
    const pA = await entrar(ctxA, ADMIN, senhaDe(ADMIN), `Dadmin${largura}`);
    await pA.goto(`${SITE}/admin/dashboard`, { waitUntil: 'domcontentloaded' }); await sleep(3000);
    ok(`D: admin marcou o aparelho (${cel})`, (await pA.evaluate(() => localStorage.getItem('bipfix_sem_clarity'))) === '1');
    await abrirPerfil(pA, ofA);
    await pA.getByTestId('cta-ligar').click().catch(() => {});
    await sleep(2500);
    ok(`D: aparelho do admin logado - 0 linhas (${cel})`, igual(await contagem(ofA), {}), JSON.stringify(await contagem(ofA)));
    await pA.evaluate(async () => { const k = Object.keys(localStorage).filter((x) => x.startsWith('sb-')); k.forEach((x) => localStorage.removeItem(x)); });
    await ctxA.clearCookies();
    await abrirPerfil(pA, ofA);
    await pA.getByTestId('link-google-maps').click().catch(() => {});
    await sleep(2500);
    ok(`D: aparelho do admin depois de sair - 0 linhas (${cel})`, igual(await contagem(ofA), {}), JSON.stringify(await contagem(ofA)));
    ok(`D: aparelho do admin - o navegador nem manda (${cel})`, pA.__envios === 0, pA.__envios);
    await ctxA.close();

    // oficina de teste
    const ctxT = await contexto(largura);
    const pT = await pagina(ctxT, `Dteste${largura}`);
    await abrirPerfil(pT, ofTeste);
    await pT.getByTestId('cta-ligar').click().catch(() => {});
    await sleep(2500);
    ok(`D: oficina de teste - 0 linhas (${cel})`, igual(await contagem(ofTeste), {}), JSON.stringify(await contagem(ofTeste)));
    ok(`D: oficina de teste - o navegador nem manda (${cel})`, pT.__envios === 0, pT.__envios);
    await ctxT.close();

    // navegador headless com o User-Agent de fabrica (robo)
    await zerar(ofA);
    const ctxR = await contexto(largura, { ua: null });
    const pR = await pagina(ctxR, `Drobo${largura}`);
    ok(`D: User-Agent de fabrica e "HeadlessChrome" (${cel})`, /HeadlessChrome/.test(await pR.evaluate(() => navigator.userAgent)));
    await abrirPerfil(pR, ofA);
    await pR.getByTestId('cta-ligar').click().catch(() => {});
    await sleep(2500);
    ok(`D: robo headless - envia mas nao conta (${cel})`, pR.__envios >= 1 && igual(await contagem(ofA), {}), `${pR.__envios} ${JSON.stringify(await contagem(ofA))}`);
    await ctxR.close();
  }

  // ---------------------------------------------------------------- E. admin
  console.log('\n== E. admin');
  await zerar(ofA);
  psql(`insert into oficina_eventos_contagem (dia, oficina_id, evento, total) values
    ('${dia(0)}', '${ofA}', 'ver', 5), ('${dia(-3)}', '${ofA}', 'ver', 2), ('${dia(-29)}', '${ofA}', 'ver', 1), ('${dia(-30)}', '${ofA}', 'ver', 100),
    ('${dia(0)}', '${ofA}', 'ligar_topo', 2), ('${dia(-1)}', '${ofA}', 'ligar_barra', 1), ('${dia(0)}', '${ofA}', 'orc_aceitar', 1);`);
  const ctxAd = await contexto(1280);
  const pAd = await entrar(ctxAd, ADMIN, senhaDe(ADMIN), 'Eadmin');
  await pAd.goto(`${SITE}/admin/oficinas/${ofA}`, { waitUntil: 'domcontentloaded' });
  await pAd.getByTestId('admin-evento-ver').waitFor({ timeout: 30000 }).catch(() => {});
  const txtVer = await pAd.getByTestId('admin-evento-ver').innerText().catch(() => '');
  ok('E: quadro - aberturas 30 dias = 8 (o dia 30 atras fica fora)', /Aberturas da página\s*8/.test(txtVer), txtVer);
  ok('E: quadro - Ligar (topo) 2', /Ligar \(topo\)\s*2/.test(await pAd.getByTestId('admin-evento-ligar_topo').innerText().catch(() => '')));
  ok('E: quadro - Ligar (barra) 1', /1/.test(await pAd.getByTestId('admin-evento-ligar_barra').innerText().catch(() => '')));
  ok('E: quadro - tocou em Aceitar 1', /Aceitar\s*1/.test(await pAd.getByTestId('admin-evento-orc_aceitar').innerText().catch(() => '')));
  ok('E: quadro - evento sem numero nao aparece', !(await pAd.getByTestId('admin-evento-mapa').count()));
  await pAd.getByTestId('admin-eventos-oficina').screenshot({ path: `${OUT}/E-quadro.png` });
  await pAd.goto(`${SITE}/admin/oficinas/${ofB}`, { waitUntil: 'domcontentloaded' });
  await zerar(ofB);
  await pAd.reload({ waitUntil: 'domcontentloaded' });
  await pAd.getByTestId('admin-eventos-vazio').waitFor({ timeout: 30000 }).catch(() => {});
  ok('E: oficina sem registros - "Nenhum registro"', await pAd.getByTestId('admin-eventos-vazio').isVisible());
  await pAd.goto(`${SITE}/admin/oficinas`, { waitUntil: 'domcontentloaded' });
  const linhaA = pAd.locator('tr', { hasText: `Moodik Autoteenindus ${tag}` });
  await linhaA.getByTestId('admin-visitas-30d').waitFor({ timeout: 30000 }).catch(() => {});
  await sleep(1500);
  const col = (await linhaA.getByTestId('admin-visitas-30d').innerText().catch(() => '')).trim();
  ok('E: lista - coluna Visitas / Ligar 30d = "8 / 3"', col === '8 / 3', col);
  const corte = await pAd.evaluate(() => { const t = document.querySelector('table'); const w = t?.parentElement; if (!t || !w) return null; const a = [...t.querySelectorAll('a')].find((x) => /Ver detalhes/.test(x.textContent || '')); const r = a?.getBoundingClientRect(); const rw = w.getBoundingClientRect(); return { tabela: Math.round(t.scrollWidth), caixa: Math.round(w.clientWidth), rola: getComputedStyle(w).overflowX, linkDentro: !!r && r.right <= rw.right + 1 }; });
  ok('E: lista 1280 - "Ver detalhes" inteiro dentro da caixa (ou a caixa rola de lado)', !!corte && (corte.linkDentro || corte.rola === 'auto'), JSON.stringify(corte));
  await pAd.screenshot({ path: `${OUT}/E-lista.png` });

  // ---------------------------------------------------------------- F. sem a migracao
  console.log('\n== F. site novo sem a migracao 127');
  psql(`ALTER TABLE oficina_eventos_contagem RENAME TO oficina_eventos_contagem_x; ALTER FUNCTION oficina_evento_incrementar(uuid, text) RENAME TO oficina_evento_incrementar_x; ALTER FUNCTION oficina_eventos_totais(uuid[], int) RENAME TO oficina_eventos_totais_x; NOTIFY pgrst, 'reload schema';`);
  renomeado = true;
  await sleep(2000);
  const rSem = await postar({ oficina: ofB, evento: 'ver' });
  ok('F: rota responde 200 { ok: true } sem a tabela', rSem.status === 200 && rSem.d?.ok === true, JSON.stringify(rSem));
  const ctxF = await contexto(390);
  const pF = await pagina(ctxF, 'F');
  await abrirPerfil(pF, ofB);
  ok('F: pagina da oficina abre', await pF.getByTestId('oficina-perfil').isVisible());
  await pF.getByTestId('cta-ligar').click();
  await pF.getByTestId('cta-fixo').locator('a').first().click();
  await pF.waitForURL(/\/paring/, { timeout: 15000 }).catch(() => {});
  ok('F: Pedir orcamento continua levando ao formulario', pF.url().includes('/paring'), pF.url());
  await ctxF.close();
  await pAd.goto(`${SITE}/admin/oficinas/${ofA}`, { waitUntil: 'domcontentloaded' });
  await pAd.getByText('Sem dados').waitFor({ timeout: 30000 }).catch(() => {});
  ok('F: admin mostra "Sem dados" (sem quebrar a pagina)', await pAd.getByText('Sem dados').isVisible() && await pAd.getByText('Informações').isVisible());
  await ctxAd.close();
} catch (e) {
  ok('suite ate o fim sem excecao', false, e?.stack || e);
} finally {
  if (renomeado) psql(`ALTER TABLE oficina_eventos_contagem_x RENAME TO oficina_eventos_contagem; ALTER FUNCTION oficina_evento_incrementar_x(uuid, text) RENAME TO oficina_evento_incrementar; ALTER FUNCTION oficina_eventos_totais_x(uuid[], int) RENAME TO oficina_eventos_totais; NOTIFY pgrst, 'reload schema';`);
  await browser.close();
  const outros = errosJs.filter((e) => !/Hydration|hydrat|Minified React error #4(18|23|25)/i.test(e));
  ok('sem erro de JavaScript nas paginas', outros.length === 0, outros.slice(0, 3).join(' | '));
  for (const id of sols) {
    await admin.from('orcamento_disponibilidade').delete().in('orcamento_id', Object.values(await (async () => (await admin.from('orcamentos').select('id').eq('solicitacao_id', id)).data?.map((o) => o.id) || [])()));
    for (const t of ['orcamento_pedido_datas', 'mensagens', 'orcamentos']) await admin.from(t).delete().eq('solicitacao_id', id);
    await admin.from('notificacoes').delete().eq('dados->>solicitacao_id', id);
    await admin.from('solicitacoes').delete().eq('id', id);
  }
  for (const id of veiculos) await admin.from('veiculos').delete().eq('id', id);
  for (const id of oficinasCriadas) { await admin.from('oficina_fotos').delete().eq('oficina_id', id); await admin.from('oficinas').delete().eq('id', id); }
  for (const id of contas) { await admin.from('notificacoes').delete().eq('profile_id', id); await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id).catch(() => {}); }
  console.log(`\n${oks} ok, ${falhas} falha(s) em ${Math.round((Date.now() - INICIO) / 1000)} s`);
  console.log(falhas ? `${falhas} FALHA(S)` : 'TUDO OK');
}
