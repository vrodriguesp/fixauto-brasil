// E2E LOCAL dos links com chave dos SMS (dono 07/12; opcao B + E da revisao do Fable):
//  Motorista: SMS manual do admin "chegou orcamento" -> bipfix.com/s/<chave de 10> (1 SMS) -> abrir nao gasta ->
//    pagina sem o nome do cliente -> toque "Vaata pakkumist" -> "crie a sua senha" -> pedido com o orcamento;
//    segundo aparelho / link gasto -> "Saada kood minu e-postile" (sem digitar e-mail) -> codigo -> pedido;
//    vencido -> 410 com podeCodigo; formato errado / chave inexistente; limpeza guarda a linha do SMS 30 dias.
//  Oficina: SMS do admin "uus paring" -> /s/<chave> -> pagina da oficina -> "Ava paring" -> pagina de orcar logada;
//    link gasto noutro aparelho -> codigo para o e-mail da oficina.
// Nenhum SMS de verdade: SMS_PASTA_TESTE sem chaves da Twilio (o SMS vira arquivo). Apaga tudo no fim.
//   SITE=http://localhost:3100 node links-sms.mjs <.env.local>
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const reqLocal = createRequire(import.meta.url);
const { createClient } = reqLocal('@supabase/supabase-js');
const { chromium } = reqLocal('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(SITE)) throw new Error('SITE nao e local');
const PASTA = env.SMS_PASTA_TESTE;
if (!PASTA) throw new Error('SMS_PASTA_TESTE nao configurado: o teste nao pode mandar SMS de verdade');
if (env.TWILIO_ACCOUNT_SID || env.TWILIO_AUTH_TOKEN) throw new Error('Twilio configurada no .env.local: parado para nao mandar SMS de verdade');
const EMAILS = env.EMAIL_PASTA_TESTE;
const OUT = 'C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/_teste_local/resultados';
const MSG = new URL('../../messages/', import.meta.url);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const anon = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
let falhas = 0, oks = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; else oks++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${x && !c ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 300) : ''}`); };
const tag = crypto.randomBytes(3).toString('hex');
const senha = 'Sms-' + crypto.randomBytes(6).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ipN = 1;
const ip = () => `10.77.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;
const contas = new Set(); const oficinas = new Set();
const msgs = (l) => ({ ...JSON.parse(fs.readFileSync(new URL(`${l}.json`, MSG), 'utf8')), ...JSON.parse(fs.readFileSync(new URL(`${l}.auth.json`, MSG), 'utf8')) });
const m = msgs('et');
const T = (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], m) ?? `??${k}`).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const post = async (rota, corpo, token) => { const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': ip(), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(corpo) }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
const emailsDe = (email, depois = 0) => fs.readdirSync(EMAILS).filter((f) => f.endsWith(`_${email}.html`) && Number(f.split('_')[0]) >= depois).sort().map((f) => fs.readFileSync(path.join(EMAILS, f), 'utf8'));
const esperarEmail = async (email, depois, filtro = () => true) => { for (let i = 0; i < 40; i++) { const e = emailsDe(email, depois).filter(filtro).at(-1); if (e) return e; await sleep(300); } return null; };
const codigoDe = (html) => (html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').match(/(?<![\d#])\d{6}(?!\d)/) || [])[0];
const smsPara = (num) => (fs.existsSync(PASTA) ? fs.readdirSync(PASTA) : []).filter((f) => f.endsWith(`_${num}.json`)).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(PASTA, f), 'utf8')));
const CHAVE = /\/s\/([2-9A-HJ-NP-Za-hjkmnp-z]{10})$/;
const chaveDe = (texto) => (String(texto || '').match(CHAVE) || [])[1] || null;
const hashSms = (k) => crypto.createHash('sha256').update(`sms:${k}`).digest('hex');
const linha = async (k) => (await admin.from('links_acesso').select('user_id, solicitacao_id, oficina_id, finalidade, canal, token_hash, usado_em, expira_em').eq('token_hash', hashSms(k)).maybeSingle()).data;
const partes = (t) => { const c = Array.from(t); const gsm = c.every((x) => /[\x20-\x7EäöüÄÖÜõ]/.test(x) && x !== 'õ'); return c.length <= (gsm ? 160 : 70) ? 1 : 2; };
const dia = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
const chaveAleat = () => Array.from({ length: 10 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz'[crypto.randomInt(55)]).join('');
const telAleat = () => `5${String(crypto.randomInt(1000000, 9999999))}`; // estoniano de 8 digitos

const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
const contexto = async (largura = 390) => {
  const c = await browser.newContext({ viewport: { width: largura, height: largura < 500 ? 844 : 900 }, deviceScaleFactor: largura < 500 ? 2 : 1, isMobile: largura < 500, hasTouch: largura < 500, locale: 'et-EE', extraHTTPHeaders: { 'x-real-ip': ip() } });
  await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  return c;
};
const novaConta = async (tipo, extra = {}, comSenha = true) => {
  const email = `smslink-${tipo}-${tag}-${contas.size}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, ...(comSenha ? { password: senha } : { user_metadata: { sem_senha: true } }), email_confirm: true });
  if (error) throw new Error(error.message);
  contas.add(data.user.id);
  const { error: e2 } = await admin.from('profiles').insert({ id: data.user.id, tipo, email, idioma: 'et', ...extra });
  if (e2) throw new Error(e2.message);
  return { id: data.user.id, email };
};
const tokenDe = async (email) => { const r = await anon().auth.signInWithPassword({ email, password: senha }); if (r.error) throw new Error(r.error.message); return r.data.session.access_token; };

try {
  const telCli = telAleat(), telOf = telAleat();
  const adm = await novaConta('admin', { nome: 'Admin SMS', idioma: 'pt' });
  const dono = await novaConta('oficina', { nome: 'Oficina SMS', telefone: telOf });
  const { data: of } = await admin.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `SMS Töökoda ${tag}`, endereco: 'Pärnu mnt 20', cidade: 'Tallinn', estado: 'Harjumaa', cep: '10141', pais: 'EE', latitude: 59.43, longitude: 24.745, raio_atendimento_km: 30, especialidades: ['mecanica'], ativa: true }).select('id').single();
  oficinas.add(of.id);
  // oficina que vai orcar (outra), para o pedido ter um orcamento
  const dono2 = await novaConta('oficina', { nome: 'Oficina Orca' });
  const { data: of2 } = await admin.from('oficinas').insert({ profile_id: dono2.id, nome_fantasia: `Orca Töökoda ${tag}`, endereco: 'Pärnu mnt 22', cidade: 'Tallinn', estado: 'Harjumaa', cep: '10141', pais: 'EE', latitude: 59.43, longitude: 24.745, raio_atendimento_km: 30, especialidades: ['mecanica'], ativa: true }).select('id').single();
  oficinas.add(of2.id);
  // cliente SEM senha (pedido so com e-mail), com telefone; nome que NAO pode aparecer antes do toque
  const cli = await novaConta('cliente', { nome: `Salajane Nimi ${tag}`, telefone: `+372 ${telCli}`, senha_definida: false, termos_aceitos_em: new Date().toISOString() }, false);
  const { data: v } = await admin.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018', placa: `SL${tag.slice(0, 3).toUpperCase()}` }).select('id').single();
  const { data: sol, error: eSol } = await admin.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: v.id, tipo: 'mecanica', descricao: `SMS link ${tag}`, urgencia: 'media', endereco: 'Pärnu mnt 10, Tallinn', pais: 'EE', latitude: 59.433, longitude: 24.746, status: 'aberta' }).select('id, numero').single();
  if (eSol) throw new Error(eSol.message);
  const { data: orc } = await admin.from('orcamentos').insert({ solicitacao_id: sol.id, oficina_id: of2.id, valor_total: 150, prazo_dias: 1, status: 'enviado', validade: dia(10) }).select('id').single();
  await admin.from('orcamento_itens').insert({ orcamento_id: orc.id, descricao: 'Remont', tipo: 'mao_de_obra', valor_unitario: 150, quantidade: 1, valor_total: 150 });
  const tkAdm = await tokenDe(adm.email);

  // ================= MOTORISTA =================
  const s1 = await post('/api/admin/sms', { numero: sol.numero }, tkAdm);
  ok('admin: SMS manual "chegou orcamento" -> enviado (pasta de teste)', s1.status === 200 && s1.d.status === 'enviado', JSON.stringify(s1.d));
  const sms1 = smsPara(`372${telCli}`).at(-1);
  const k1 = chaveDe(sms1?.texto);
  ok('SMS ET com link bipfix/s/<chave de 10>', !!k1 && sms1.texto.startsWith('BipFix: sinu päringule saabus uus hinnapakkumine. Vaata ja vali: ') && !/\/r\/|cliente|orcamento|\?k=/.test(sms1.texto), sms1?.texto);
  ok('SMS em 1 parte', !!sms1 && partes(sms1.texto) === 1, sms1?.texto.length);
  ok('SMS nao leva o numero do pedido nem o nome', !!sms1 && !sms1.texto.includes(String(sol.numero)) && !sms1.texto.includes('Salajane'), sms1?.texto);
  const l1 = k1 && await linha(k1);
  ok('links_acesso: canal sms, cliente, pedido, sem oficina, nao usado', !!l1 && l1.canal === 'sms' && l1.finalidade === 'cliente' && l1.user_id === cli.id && l1.solicitacao_id === sol.id && !l1.oficina_id && !l1.usado_em, JSON.stringify(l1));
  ok('links_acesso: validade de 72 h', !!l1 && Math.abs((new Date(l1.expira_em) - Date.now()) / 3600e3 - 72) < 0.2, l1?.expira_em);
  ok('chave em claro nao esta no banco', !(await admin.from('links_acesso').select('id').eq('token_hash', k1).maybeSingle()).data && !(await admin.from('links_acesso').select('id').ilike('token_hash', `%${k1}%`).maybeSingle()).data);

  // abrir nao gasta (pre-visualizacao do iMessage/WhatsApp, antivirus)
  const r302 = await fetch(`${SITE}/s/${k1}`, { redirect: 'manual', headers: { 'x-real-ip': ip() } });
  const destino = r302.headers.get('location') || '';
  ok('/s/<chave> -> 302 para /ee/et/vaata-paringut?k=<chave> (fora do middleware de idioma)', r302.status === 302 && destino.endsWith(`/ee/et/vaata-paringut?k=${k1}`), `${r302.status} ${destino}`);
  const pg = await fetch(destino, { headers: { 'x-real-ip': ip() } });
  ok('pagina abre (200) e fora dos buscadores', pg.status === 200 && /noindex/.test(await pg.text()));
  ok('abrir o link nao gasta a chave', !(await linha(k1)).usado_em);
  const ver = await post('/api/link-acesso', { k: k1, acao: 'ver' });
  ok('"ver" do SMS: numero e carro, SEM o nome do cliente', ver.status === 200 && ver.d.canal === 'sms' && String(ver.d.numero) === String(sol.numero) && ver.d.carro === 'Toyota Corolla' && !('nome' in ver.d) && !JSON.stringify(ver.d).includes('Salajane'), JSON.stringify(ver.d));
  const rLixo = await fetch(`${SITE}/s/abc'--`, { redirect: 'manual' });
  ok('/s/ com formato errado -> pagina "ver pedido" sem chave (nunca 404/500)', rLixo.status === 302 && /\/ee\/et\/vaata-paringut$/.test(rLixo.headers.get('location') || ''), `${rLixo.status} ${rLixo.headers.get('location')}`);
  const rFalsa = await fetch(`${SITE}/s/AbCdEfGh23`, { redirect: 'manual', headers: { 'accept-language': 'ru-RU,ru' } });
  ok('/s/ chave inexistente -> pagina no idioma do navegador (ru)', rFalsa.status === 302 && (rFalsa.headers.get('location') || '').includes('/ee/ru/') && (rFalsa.headers.get('location') || '').endsWith('?k=AbCdEfGh23'), rFalsa.headers.get('location'));
  const rEt = await fetch(`${SITE}/s/AbCdEfGh23`, { redirect: 'manual' });
  ok('/s/ resposta uniforme: chave existente e inexistente -> mesmo formato (nao consulta o banco)', (rEt.headers.get('location') || '').replace('AbCdEfGh23', 'K') === destino.replace(k1, 'K'), `${rEt.headers.get('location')} | ${destino}`);
  // navegador em russo, perfil em estoniano: a pagina troca para o idioma do perfil (telemovel 360x640)
  const cRu = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ru-RU', extraHTTPHeaders: { 'x-real-ip': ip() } });
  const pRu = await cRu.newPage();
  await pRu.goto(`${SITE}/s/${k1}`, { waitUntil: 'networkidle' });
  await pRu.getByTestId('ver-pedido-ola').waitFor({ timeout: 20000 }).catch(() => {});
  await pRu.waitForTimeout(500);
  ok('navegador ru + perfil et: pagina troca para /ee/et, sem chave na barra, sem gastar (360x640)', pRu.url().includes('/ee/et/vaata-paringut') && !pRu.url().includes('k=') && (await pRu.innerText('body')).includes(T('verPedido.tituloSms')) && !(await linha(k1)).usado_em, pRu.url());
  await pRu.screenshot({ path: `${OUT}/links-sms-ola-troca-idioma-360.png`, fullPage: true });
  await cRu.close();
  const vFalsa = await post('/api/link-acesso', { k: 'AbCdEfGh23', acao: 'ver' });
  ok('chave inexistente: 410 sem podeCodigo', vFalsa.status === 410 && !vFalsa.d.podeCodigo, JSON.stringify(vFalsa.d));
  ok('chave inexistente: "codigo" -> 410 (nao manda nada)', (await post('/api/link-acesso', { k: 'AbCdEfGh23', acao: 'codigo' })).status === 410);
  const rMid = await fetch(`${SITE}/s/${k1}`, { redirect: 'manual', headers: { 'x-real-ip': ip(), cookie: 'NEXT_LOCALE=ru' } });
  ok('middleware nao reescreve /s/ (mesmo destino com cookie de idioma)', (rMid.headers.get('location') || '') === destino, rMid.headers.get('location'));

  // toque: entra, "crie a sua senha", pedido com o orcamento
  const ctx = await contexto(390);
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto(`${SITE}/s/${k1}`, { waitUntil: 'networkidle' });
  await page.getByTestId('ver-pedido-ola').waitFor({ timeout: 20000 });
  const t1 = await page.innerText('body');
  ok('pagina: "Tere!" + numero + carro, sem o nome', t1.includes(T('verPedido.tituloSms')) && t1.includes(T('verPedido.texto', { numero: sol.numero })) && t1.includes('Toyota Corolla') && !t1.includes('Salajane'), t1.slice(0, 200));
  ok('chave sai da barra de endereco', !page.url().includes('k='), page.url());
  await page.screenshot({ path: `${OUT}/links-sms-ola-et-390.png`, fullPage: true });
  await page.getByTestId('ver-pedido-entrar').click();
  const criar = await page.getByTestId('criar-senha').waitFor({ timeout: 30000 }).then(() => true, () => false);
  ok('toque -> entra e mostra "crie a sua senha" (conta sem senha)', criar && page.url().includes('/ee/et/loo-parool'), page.url());
  ok('toque gastou a chave', !!(await linha(k1)).usado_em);
  await page.getByTestId('criar-senha-agora-nao').click();
  await page.waitForURL(new RegExp(sol.id), { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  ok('"agora nao" -> pedido com o orcamento, sem login', page.url().includes(sol.id) && !page.url().includes('login') && (await page.innerText('body')).includes(`Orca Töökoda ${tag}`), page.url());
  await page.screenshot({ path: `${OUT}/links-sms-pedido-et-390.png`, fullPage: true });
  ok('"entrar" de novo com a chave gasta (sem sessao) -> 410 com podeCodigo', await post('/api/link-acesso', { k: k1, acao: 'entrar' }).then((r) => r.status === 410 && r.d.podeCodigo === true));
  // mesmo telefone, sessao guardada: o mesmo SMS entra direto
  await page.goto(`${SITE}/s/${k1}`, { waitUntil: 'networkidle' });
  await page.waitForURL(new RegExp(sol.id), { timeout: 20000 }).catch(() => {});
  ok('mesmo aparelho (logado): SMS de novo vai direto ao pedido', page.url().includes(sol.id) && (await page.getByTestId('ver-pedido-invalido').count()) === 0, page.url());
  // Voltar xN depois de entrar (regra 18/11): nunca o cartao "link usado", nunca preso numa pagina partida
  const visitadas = [];
  for (let i = 0; i < 4; i++) { await page.goBack({ waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(600); visitadas.push(page.url()); }
  const invalidoNaVolta = await page.getByTestId('ver-pedido-invalido').count();
  ok('Voltar x4 depois de entrar: sem cartao "link usado"/erro, sai para a pagina anterior', invalidoNaVolta === 0 && visitadas.every((u) => u === 'about:blank' || u.includes(sol.id) || /loo-parool/.test(u)), visitadas.join(' > '));
  await page.goto(`${SITE}/s/${k1}`, { waitUntil: 'networkidle' });
  await page.waitForURL(new RegExp(sol.id), { timeout: 20000 }).catch(() => {});
  ok('depois do Voltar, o SMS ainda entra direto (sessao guardada)', page.url().includes(sol.id), page.url());
  ok('sem erro de pagina', !erros.length, erros.join(' | '));
  await ctx.close();

  // segunda vez noutro aparelho: "Saada kood minu e-postile" (rede de seguranca E)
  const ctx2 = await contexto(390);
  const p2 = await ctx2.newPage();
  await p2.goto(`${SITE}/s/${k1}`, { waitUntil: 'networkidle' });
  await p2.getByTestId('ver-pedido-invalido').waitFor({ timeout: 20000 });
  const t2 = await p2.innerText('body');
  ok('link gasto: titulo + texto do SMS (3 dias) + botao do codigo', t2.includes(T('verPedido.invalidoTitulo')) && t2.includes(T('verPedido.invalidoTextoSms')) && await p2.getByTestId('ver-pedido-enviar-codigo').isVisible(), t2.slice(0, 300));
  ok('link gasto: continua com a saida pelo login ("Logi sisse", sem dois botoes de codigo)', await p2.getByTestId('ver-pedido-codigo').isVisible() && (await p2.getByTestId('ver-pedido-codigo').innerText()).includes(T('verPedido.entrar')) && !t2.includes(T('verPedido.receberCodigo')));
  await p2.screenshot({ path: `${OUT}/links-sms-usado-et-390.png`, fullPage: true });
  let t0 = Date.now();
  await p2.getByTestId('ver-pedido-enviar-codigo').click();
  await p2.getByTestId('ver-pedido-codigo-digitar').waitFor({ timeout: 20000 });
  const t3 = await p2.innerText('body');
  ok('codigo enviado: mostra o e-mail mascarado, nunca inteiro', t3.includes('s•••@e•••.test') && !t3.includes(cli.email), t3.slice(0, 300));
  const mailCod = await esperarEmail(cli.email, t0, (h) => /sisselogimiskood/i.test(h));
  const cod = mailCod && codigoDe(mailCod);
  ok('codigo de login chegou ao e-mail da conta (estoniano)', !!cod);
  ok('pedir outro codigo logo a seguir -> 429 (1 por e-mail por minuto)', (await post('/api/link-acesso', { k: k1, acao: 'codigo' })).status === 429);
  await p2.locator('#ver-pedido-codigo-campo').fill('000000' === cod ? '111111' : '000000');
  await p2.getByTestId('ver-pedido-codigo-entrar').click();
  await p2.getByText(T('verPedido.codigoErrado')).waitFor({ timeout: 10000 }).catch(() => {});
  ok('codigo errado: aviso e continua na pagina', (await p2.innerText('body')).includes(T('verPedido.codigoErrado')));
  await p2.locator('#ver-pedido-codigo-campo').fill(cod || '');
  await p2.getByTestId('ver-pedido-codigo-entrar').click();
  const criar2 = await p2.getByTestId('criar-senha').waitFor({ timeout: 30000 }).then(() => true, () => false);
  ok('codigo certo -> entra ("crie a sua senha", ainda sem senha)', criar2, p2.url());
  await p2.getByTestId('criar-senha-agora-nao').click().catch(() => {});
  await p2.waitForURL(new RegExp(sol.id), { timeout: 30000 }).catch(() => {});
  ok('-> pedido do link', p2.url().includes(sol.id) && !p2.url().includes('login'), p2.url());
  await p2.screenshot({ path: `${OUT}/links-sms-codigo-pedido-et-390.png`, fullPage: true });
  await ctx2.close();

  // dois toques ao mesmo tempo na mesma chave: so um entra (UPDATE ... RETURNING num passo so)
  await sleep(1000);
  await post('/api/admin/sms', { numero: sol.numero }, tkAdm);
  const k3 = chaveDe(smsPara(`372${telCli}`).at(-1)?.texto);
  const [e1, e2] = await Promise.all([post('/api/link-acesso', { k: k3, acao: 'entrar' }), post('/api/link-acesso', { k: k3, acao: 'entrar' })]);
  ok('dois toques em paralelo na mesma chave: so um entra, o outro 410', !!k3 && [e1, e2].filter((r) => r.status === 200 && r.d.tokenHash).length === 1 && [e1, e2].filter((r) => r.status === 410).length === 1, JSON.stringify([e1.status, e2.status]));

  // vencido: novo SMS (chave nova), validade no passado
  await sleep(1000);
  const s2 = await post('/api/admin/sms', { numero: sol.numero }, tkAdm);
  const k2 = chaveDe(smsPara(`372${telCli}`).at(-1)?.texto);
  ok('cada SMS tem chave propria', s2.status === 200 && !!k2 && k2 !== k1, `${k1} ${k2}`);
  await admin.from('links_acesso').update({ expira_em: new Date(Date.now() - 60000).toISOString() }).eq('token_hash', hashSms(k2));
  const v2 = await post('/api/link-acesso', { k: k2, acao: 'ver' });
  ok('vencido: "ver" -> 410 com podeCodigo e o pedido', v2.status === 410 && v2.d.podeCodigo === true && v2.d.solicitacaoId === sol.id, JSON.stringify(v2.d));
  ok('vencido: "entrar" -> 410 e nao marca usado', (await post('/api/link-acesso', { k: k2, acao: 'entrar' })).status === 410 && !(await linha(k2)).usado_em);
  const ctx3 = await contexto(1280);
  const p3 = await ctx3.newPage();
  await p3.goto(`${SITE}/s/${k2}`, { waitUntil: 'networkidle' });
  ok('vencido: pagina com o codigo por e-mail (1280)', await p3.getByTestId('ver-pedido-enviar-codigo').isVisible().catch(() => false));
  await p3.screenshot({ path: `${OUT}/links-sms-vencido-et-1280.png`, fullPage: true });
  await ctx3.close();
  // limpeza de hora em hora: SMS vencido ha 2 dias fica (o link velho ainda oferece o codigo); ha 31 dias sai
  await admin.from('links_acesso').update({ expira_em: new Date(Date.now() - 2 * 86400e3).toISOString() }).eq('token_hash', hashSms(k2));
  let cron = await fetch(`${SITE}/api/tarefas/limpar-pendentes`, { method: 'POST', headers: { 'x-tarefa-chave': env.TAREFAS_CHAVE } });
  ok('limpeza: chave do SMS vencida ha 2 dias continua (30 dias de guarda)', cron.ok && !!(await linha(k2)), String(cron.status));
  await admin.from('links_acesso').update({ expira_em: new Date(Date.now() - 31 * 86400e3).toISOString() }).eq('token_hash', hashSms(k2));
  cron = await fetch(`${SITE}/api/tarefas/limpar-pendentes`, { method: 'POST', headers: { 'x-tarefa-chave': env.TAREFAS_CHAVE } });
  ok('limpeza: vencida ha 31 dias sai', cron.ok && !(await linha(k2)), String(cron.status));

  // ================= OFICINA =================
  await admin.from('notificacoes').insert({ profile_id: dono.id, tipo: 'nova_solicitacao', titulo: 'Uus päring', mensagem: 'teste', dados: { solicitacao_id: sol.id } });
  const so = await post(`/api/admin/solicitacoes/${sol.id}/sms-oficinas`, { modo: 'uma', oficinaIds: [of.id] }, tkAdm);
  ok('admin: SMS "uus paring" para a oficina -> enviado', so.status === 200 && so.d.resultados?.[0]?.status === 'enviado', JSON.stringify(so.d));
  const smsO = smsPara(`372${telOf}`).at(-1);
  const kO = chaveDe(smsO?.texto);
  ok('SMS da oficina: texto ET + /s/<chave>, 1 parte', !!kO && smsO.texto.startsWith('BipFix: uus päring ootab teie hinnapakkumist: ') && partes(smsO.texto) === 1, smsO?.texto);
  const lO = kO && await linha(kO);
  ok('links_acesso: canal sms, finalidade oficina, dono e oficina certos', !!lO && lO.canal === 'sms' && lO.finalidade === 'oficina' && lO.user_id === dono.id && lO.oficina_id === of.id && Math.abs((new Date(lO.expira_em) - Date.now()) / 3600e3 - 72) < 0.2, JSON.stringify(lO));
  const rO = await fetch(`${SITE}/s/${kO}`, { redirect: 'manual' });
  ok('/s/<chave> da oficina -> ver-pedido com a chave (o modo oficina vem da API)', rO.status === 302 && (rO.headers.get('location') || '').endsWith(`/ee/et/vaata-paringut?k=${kO}`), rO.headers.get('location'));
  const ctx4 = await contexto(390);
  const p4 = await ctx4.newPage();
  await p4.goto(`${SITE}/s/${kO}`, { waitUntil: 'networkidle' });
  await p4.getByTestId('ver-pedido-oficina').waitFor({ timeout: 20000 });
  ok('oficina: "Tere, <oficina>!" e o pedido', (await p4.innerText('body')).includes(`SMS Töökoda ${tag}`));
  ok('oficina: abrir nao gasta', !(await linha(kO)).usado_em);
  await p4.getByTestId('ver-pedido-entrar').click();
  await p4.waitForURL(new RegExp(sol.id), { timeout: 30000 }).catch(() => {});
  await p4.waitForTimeout(1500);
  ok('oficina: toque -> pagina de orcar do pedido, logada (sem login)', p4.url().includes(sol.id) && !/login|sisselogimine/.test(p4.url()) && (await p4.locator('form, [data-testid]').count()) > 0, p4.url());
  ok('oficina: chave gasta', !!(await linha(kO)).usado_em);
  await p4.screenshot({ path: `${OUT}/links-sms-oficina-orcar-et-390.png`, fullPage: true });
  await ctx4.close();
  const ctx5 = await contexto(390);
  const p5 = await ctx5.newPage();
  await p5.goto(`${SITE}/s/${kO}`, { waitUntil: 'networkidle' });
  await p5.getByTestId('ver-pedido-invalido').waitFor({ timeout: 20000 });
  ok('oficina, link gasto noutro aparelho: codigo por e-mail + "Logi sisse"', await p5.getByTestId('ver-pedido-enviar-codigo').isVisible() && (await p5.getByTestId('ver-pedido-codigo').innerText()).includes(T('verPedido.entrar')));
  t0 = Date.now();
  await p5.getByTestId('ver-pedido-enviar-codigo').click();
  await p5.getByTestId('ver-pedido-codigo-digitar').waitFor({ timeout: 20000 });
  const codO = codigoDe(await esperarEmail(dono.email, t0, (h) => /sisselogimiskood/i.test(h)) || '');
  ok('oficina: codigo chegou ao e-mail do dono', !!codO);
  await p5.locator('#ver-pedido-codigo-campo').fill(codO || '');
  await p5.getByTestId('ver-pedido-codigo-entrar').click();
  await p5.waitForURL(new RegExp(sol.id), { timeout: 30000 }).catch(() => {});
  ok('oficina: codigo -> pagina de orcar do pedido', p5.url().includes(sol.id) && !/login/.test(p5.url()), p5.url());
  await ctx5.close();

  // ================= CONTA ADMIN (revisao Fable I-1) =================
  const telAdm = telAleat();
  await admin.from('profiles').update({ telefone: `+372 ${telAdm}` }).eq('id', adm.id);
  const { data: vA } = await admin.from('veiculos').insert({ profile_id: adm.id, fipe_tipo: 'cars', fipe_marca: 'Audi', fipe_modelo: 'A4', fipe_ano: '2016', placa: `AD${tag.slice(0, 3).toUpperCase()}` }).select('id').single();
  const { data: solA } = await admin.from('solicitacoes').insert({ cliente_id: adm.id, veiculo_id: vA.id, tipo: 'mecanica', descricao: `SMS admin ${tag}`, urgencia: 'media', endereco: 'Pärnu mnt 10, Tallinn', pais: 'EE', latitude: 59.433, longitude: 24.746, status: 'aberta' }).select('id, numero').single();
  await admin.from('orcamentos').insert({ solicitacao_id: solA.id, oficina_id: of2.id, valor_total: 90, prazo_dias: 1, status: 'enviado', validade: dia(10) });
  const sA = await post('/api/admin/sms', { numero: solA.numero }, tkAdm);
  const smsA = smsPara(`372${telAdm}`).at(-1);
  ok('pedido de conta admin: SMS sai com o link antigo /r/<n>, sem chave', sA.status === 200 && !!smsA && smsA.texto.endsWith(`/r/${solA.numero}`) && !chaveDe(smsA.texto), smsA?.texto);
  ok('pedido de conta admin: nenhuma linha em links_acesso', !((await admin.from('links_acesso').select('id').eq('user_id', adm.id)).data || []).length);
  // linha forjada para a conta admin (como um link antigo): ver / entrar / codigo recusados
  const kA = chaveAleat();
  await admin.from('links_acesso').insert({ user_id: adm.id, solicitacao_id: solA.id, token_hash: hashSms(kA), canal: 'sms', expira_em: new Date(Date.now() + 3600e3).toISOString() });
  const vAd = await post('/api/link-acesso', { k: kA, acao: 'ver' });
  ok('conta admin: "ver" -> 410 (sem dados)', vAd.status === 410 && !vAd.d.numero, JSON.stringify(vAd.d));
  const eAd = await post('/api/link-acesso', { k: kA, acao: 'entrar' });
  ok('conta admin: "entrar" -> 403 sem login', eAd.status === 403 && !eAd.d.tokenHash, JSON.stringify(eAd));
  const cAd = await post('/api/link-acesso', { k: kA, acao: 'codigo' });
  ok('conta admin: "codigo" -> 403 (nenhum e-mail)', cAd.status === 403 && !emailsDe(adm.email, 0).some((h) => /kood|код|code/i.test(h)), JSON.stringify(cAd));

  // ================= LINK DE E-MAIL + coluna canal =================
  const tokE = crypto.randomBytes(32).toString('base64url');
  await admin.from('links_acesso').insert({ user_id: cli.id, solicitacao_id: sol.id, token_hash: crypto.createHash('sha256').update(`acesso:${tokE}`).digest('hex'), expira_em: new Date(Date.now() + 86400e3).toISOString() });
  const lE = (await admin.from('links_acesso').select('canal').eq('token_hash', crypto.createHash('sha256').update(`acesso:${tokE}`).digest('hex')).maybeSingle()).data;
  ok('linha gravada sem canal (como o codigo dos e-mails) fica canal=email (default da 126)', lE?.canal === 'email', JSON.stringify(lE));
  ok('acao "codigo" com chave de e-mail -> 410 (so link de SMS)', (await post('/api/link-acesso', { k: tokE, acao: 'codigo' })).status === 410);
  // revisao Fable I-2: deploy fora de ordem (coluna canal ausente) nao derruba os links de e-mail. So no banco LOCAL.
  const MIG = new URL('../../../../supabase/migrations/126_links_acesso_canal_sms.sql', import.meta.url);
  const psql = (sql) => execSync('docker exec -i supabase_db_bipfix-teste psql -U postgres -v ON_ERROR_STOP=1 -q', { input: sql });
  let semColuna = null;
  try {
    psql("ALTER TABLE links_acesso DROP COLUMN canal; NOTIFY pgrst, 'reload schema';");
    await sleep(3000);
    semColuna = await post('/api/link-acesso', { k: tokE, acao: 'ver' });
  } finally {
    psql(fs.readFileSync(MIG, 'utf8'));
    psql("NOTIFY pgrst, 'reload schema';");
    await sleep(3000);
  }
  ok('sem a coluna canal: link do e-mail continua a abrir com o nome (I-2)', semColuna?.status === 200 && semColuna.d.nome === `Salajane Nimi ${tag}`, JSON.stringify(semColuna));
  ok('coluna canal reposta pela 126 (idempotente)', (await admin.from('links_acesso').select('canal').eq('token_hash', crypto.createHash('sha256').update(`acesso:${tokE}`).digest('hex')).maybeSingle()).data?.canal === 'email');
} catch (e) {
  falhas++;
  console.log('FALHA excecao', e.stack || e.message);
} finally {
  await browser.close();
  for (const id of contas) {
    const { data: sols } = await admin.from('solicitacoes').select('id').eq('cliente_id', id);
    for (const s of sols || []) {
      await admin.from('notificacoes').delete().eq('dados->>solicitacao_id', s.id);
      await admin.from('sms_envios').delete().eq('solicitacao_id', s.id);
      await admin.from('orcamentos').delete().eq('solicitacao_id', s.id);
    }
    await admin.from('links_acesso').delete().eq('user_id', id);
    await admin.from('codigos_login').delete().eq('user_id', id);
    await admin.from('solicitacoes').delete().eq('cliente_id', id);
    await admin.from('veiculos').delete().eq('profile_id', id);
  }
  for (const id of oficinas) await admin.from('oficinas').delete().eq('id', id);
  for (const id of contas) {
    await admin.from('notificacoes').delete().eq('profile_id', id);
    await admin.from('admin_auditoria').delete().eq('admin_id', id).then(() => {}, () => {});
    await admin.from('profiles').delete().eq('id', id);
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
  console.log(falhas ? `\n${oks} ok, ${falhas} FALHA(S)` : `\nTUDO OK (${oks})`);
  process.exit(falhas ? 1 : 0);
}
