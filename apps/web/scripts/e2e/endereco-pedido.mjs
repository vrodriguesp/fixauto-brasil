// E2E LOCAL da decisao B1 do dono (28/11): o motorista muda o endereco do pedido so ate o 1o orcamento.
//  - rota POST /api/solicitacoes/[id]/endereco: dono do pedido, coordenadas validas, sem orcamento;
//  - depois da mudanca: oficinas do raio NOVO recebem o pedido (aviso nova_solicitacao, como na criacao);
//    quem ja tinha recebido (aviso ou "sem interesse") e ficou fora do raio continua vendo (pedido_convites
//    'endereco_alterado'), SEM aviso novo; o endereco completo vai para solicitacoes_privado, a linha fica com a area;
//  - com orcamento: a rota recusa (ENDERECO_COM_ORCAMENTO) e o banco tambem recusa a gravacao direta do motorista
//    (gatilho da migracao 119); a descricao continua editavel;
//  - site (1280 e 390): "Alterar endereco" no Editar pedido com as sugestoes, grava e mostra o endereco novo;
//    some quando ja ha orcamento.
// Nada de SMS: na criacao a oficina nao recebe SMS automatico (so manual no admin), entao aqui tambem nao.
//   SITE=http://localhost:3100 node endereco-pedido.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
if (!/localhost|127.0.0.1/.test(SITE)) throw new Error('TESTE LOCAL: SITE precisa ser local');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../../../../..');
const OUT = path.join(RAIZ, 'resultados/endereco-pedido');
fs.mkdirSync(OUT, { recursive: true });
const WEBMSG = path.resolve(AQUI, '../../messages');
const msgWeb = (l) => {
  const base = JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.json`, 'utf8'));
  for (const area of ['cliente', 'oficina', 'misc', 'auth']) Object.assign(base, JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.${area}.json`, 'utf8')));
  return (k) => String(k.split('.').reduce((o, p) => o?.[p], base) ?? `??${k}`);
};
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const anonCli = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const tag = crypto.randomBytes(3).toString('hex');
const senha = 'Ender-' + crypto.randomBytes(6).toString('hex') + 'A1';
let falhas = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${x ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 220) : ''}`); };
const contas = new Set(); const sols = new Set(); const oficinas = new Set();
const ip = () => `10.58.${crypto.randomInt(0, 250)}.${crypto.randomInt(1, 250)}`;
const post = async (rota, token, corpo) => { const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-real-ip': ip() }, body: JSON.stringify(corpo) }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]));
// longe de Tallinn/Tartu (onde estao as oficinas semeadas): Parnu -> Kuressaare (~120 km)
const PARNU = { lat: 58.3859, lon: 24.4971, endereco: 'Rüütli 10, Pärnu' };
const KURESSAARE = { lat: 58.2528, lon: 22.4869, endereco: 'Lossi 5, Kuressaare' };

async function conta(email, perfil) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.add(data.user.id);
  const { error: e2 } = await admin.from('profiles').upsert({ id: data.user.id, email, telefone: '+372 5999 7101', idioma: 'et', termos_aceitos_em: new Date().toISOString(), ...perfil });
  if (e2) throw new Error(e2.message);
  return data.user.id;
}
async function sessao(email) {
  const c = anonCli();
  const { data, error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return { token: data.session.access_token, sb: c };
}
async function oficina(apelido, lugar, raio = 20) {
  const email = `ender-of-${apelido}-${tag}@example.test`;
  const pid = await conta(email, { tipo: 'oficina', nome: `ENDER ${apelido}` });
  const { data, error } = await admin.from('oficinas').insert({ profile_id: pid, nome_fantasia: `ENDER ${apelido} ${tag}`, endereco: 'Tee 1', cidade: 'Test', estado: '', cep: '00000', pais: 'EE', latitude: lugar.lat + 0.01, longitude: lugar.lon + 0.01, raio_atendimento_km: raio, especialidades: ['mecanica'], ativa: true, seguradoras_convencionadas: [], horario_funcionamento: HORARIO }).select('id').single();
  if (error) throw new Error(`oficina ${apelido}: ${error.message}`);
  oficinas.add(data.id);
  return { id: data.id, profile_id: pid, email };
}
const avisosDe = async (profileId, solId) => (await admin.from('notificacoes').select('id, tipo').eq('profile_id', profileId).eq('dados->>solicitacao_id', solId).eq('tipo', 'nova_solicitacao')).data || [];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
try {
  const T = msgWeb('et');
  const cEmail = `ender-cli-${tag}@example.test`;
  const cId = await conta(cEmail, { tipo: 'cliente', nome: 'Ender Klient' });
  const cli = await sessao(cEmail);
  const outroEmail = `ender-outro-${tag}@example.test`;
  await conta(outroEmail, { tipo: 'cliente', nome: 'Ender Teine' });
  const outro = await sessao(outroEmail);
  const { data: v } = await admin.from('veiculos').insert({ profile_id: cId, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018', placa: `EN${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const A = await oficina('A', PARNU);   // recebe na criacao, fica fora do raio novo
  const D = await oficina('D', PARNU);   // recebe na criacao e diz "sem interesse"
  const B = await oficina('B', KURESSAARE); // perto do endereco novo
  const novaSol = async () => {
    const { data: sol, error } = await cli.sb.from('solicitacoes').insert({ cliente_id: cId, veiculo_id: v.id, tipo: 'mecanica', descricao: `Ender test ${tag}`, urgencia: 'media', endereco: PARNU.endereco, latitude: PARNU.lat, longitude: PARNU.lon, pais: 'EE', status: 'aberta' }).select('id, numero').single();
    if (error) throw new Error(`pedido: ${error.message}`);
    sols.add(sol.id);
    return sol;
  };

  // ---------- 1) criacao: A e D recebem, B nao ----------
  const sol = await novaSol();
  const rc = await post('/api/pedido-criado', cli.token, { solicitacaoId: sol.id });
  ok('criacao: /api/pedido-criado 200', rc.status === 200, JSON.stringify(rc.d));
  ok('criacao: A e D avisadas, B nao', (await avisosDe(A.profile_id, sol.id)).length === 1 && (await avisosDe(D.profile_id, sol.id)).length === 1 && (await avisosDe(B.profile_id, sol.id)).length === 0);
  await admin.from('pedido_dispensas').insert({ solicitacao_id: sol.id, oficina_id: D.id, motivo: 'longe' });

  // ---------- 2) validacoes da rota ----------
  const rota = `/api/solicitacoes/${sol.id}/endereco`;
  const corpo = { endereco: KURESSAARE.endereco, latitude: KURESSAARE.lat, longitude: KURESSAARE.lon };
  ok('sem login -> 401', (await post(rota, null, corpo)).status === 401);
  ok('outro motorista -> 403', (await post(rota, outro.token, corpo)).status === 403);
  const rInv = await post(rota, cli.token, { endereco: 'xx', latitude: 0, longitude: 0 });
  ok('coordenadas invalidas -> 400 ENDERECO_INVALIDO', rInv.status === 400 && rInv.d.codigo === 'ENDERECO_INVALIDO', JSON.stringify(rInv.d));

  // ---------- 3) mudanca: B recebe, A e D continuam vendo sem aviso novo ----------
  const r = await post(rota, cli.token, corpo);
  ok('mudanca: 200 { ok } (sem dizer quem foi avisado)', r.status === 200 && r.d.ok === true && !('avisadas' in r.d), JSON.stringify(r.d));
  const { data: priv } = await admin.from('solicitacoes_privado').select('endereco, latitude, longitude').eq('solicitacao_id', sol.id).single();
  ok('endereco completo em solicitacoes_privado', priv?.endereco === KURESSAARE.endereco && Math.abs(priv.latitude - KURESSAARE.lat) < 1e-9, JSON.stringify(priv));
  const { data: linha } = await admin.from('solicitacoes').select('endereco, area, latitude, longitude').eq('id', sol.id).single();
  ok('na linha: so a area e ~1 km (sem a rua)', !String(linha.endereco).includes('Lossi') && linha.latitude === Math.round(KURESSAARE.lat * 100) / 100, JSON.stringify(linha));
  await espera(500);
  ok('B (raio novo) recebe o aviso de pedido novo', (await avisosDe(B.profile_id, sol.id)).length === 1);
  ok('A e D sem aviso novo', (await avisosDe(A.profile_id, sol.id)).length === 1 && (await avisosDe(D.profile_id, sol.id)).length === 1);
  const { data: convs } = await admin.from('pedido_convites').select('oficina_id, origem').eq('solicitacao_id', sol.id);
  ok('A e D com acesso mantido (endereco_alterado), B sem convite', ['A', 'D'].every((k) => (convs || []).some((c) => c.oficina_id === ({ A, D })[k].id && c.origem === 'endereco_alterado')) && !(convs || []).some((c) => c.oficina_id === B.id), JSON.stringify(convs));
  for (const [nome, of] of [['A (fora do raio, ja tinha recebido)', A], ['B (raio novo)', B]]) {
    const s = await sessao(of.email);
    const { data } = await s.sb.from('solicitacoes').select('id').eq('id', sol.id);
    ok(`oficina ${nome} ve o pedido (RLS)`, (data || []).length === 1);
  }
  const rIgual = await post(rota, cli.token, corpo);
  ok('mesmo endereco de novo: ok sem avisar ninguem', rIgual.status === 200 && rIgual.d.igual === true && (await avisosDe(B.profile_id, sol.id)).length === 1);

  // ---------- 4) com orcamento: rota e banco recusam ----------
  await admin.from('orcamentos').insert({ solicitacao_id: sol.id, oficina_id: B.id, valor_total: 120, prazo_dias: 1, status: 'enviado', validade: new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10) });
  const rOrc = await post(rota, cli.token, { endereco: PARNU.endereco, latitude: PARNU.lat, longitude: PARNU.lon });
  ok('com orcamento -> 409 ENDERECO_COM_ORCAMENTO', rOrc.status === 409 && rOrc.d.codigo === 'ENDERECO_COM_ORCAMENTO', JSON.stringify(rOrc.d));
  const { error: eDireto } = await cli.sb.from('solicitacoes').update({ endereco: PARNU.endereco, latitude: PARNU.lat, longitude: PARNU.lon }).eq('id', sol.id);
  ok('banco recusa a gravacao direta do motorista (gatilho 119)', !!eDireto && /ENDERECO_COM_ORCAMENTO/.test(eDireto.message), eDireto?.message);
  const { error: eDesc } = await cli.sb.from('solicitacoes').update({ descricao: `Ender test ${tag} 2` }).eq('id', sol.id);
  ok('descricao continua editavel com orcamento', !eDesc, eDesc?.message);
  const { data: priv2 } = await admin.from('solicitacoes_privado').select('endereco').eq('solicitacao_id', sol.id).single();
  ok('endereco nao mudou depois das recusas', priv2?.endereco === KURESSAARE.endereco);
  ok('texto do erro nos 6 idiomas do site', ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'].every((l) => !msgWeb(l)('erros.ENDERECO_COM_ORCAMENTO').startsWith('??') && !msgWeb(l)('editarPedido.alterarEndereco').startsWith('??')));

  // ---------- 5) site: "Alterar endereco" no Editar pedido (computador e celular) ----------
  for (const largura of [1280, 390]) {
    const s2 = await novaSol();
    const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 500 ? 844 : 900 }, isMobile: largura < 500, hasTouch: largura < 500, locale: 'et-EE', extraHTTPHeaders: { 'x-real-ip': ip() } });
    await ctx.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
    await ctx.route('**/api/traduzir', (rr) => rr.fulfill({ json: { traducoes: [] } }));
    // sugestoes do endereco fixas (sem servico externo no teste)
    await ctx.route('**/api/endereco/sugestoes**', (rr) => rr.fulfill({ json: [{ rotulo: KURESSAARE.endereco, endereco: 'Lossi 5', cidade: 'Kuressaare', estado: 'Saare maakond', cep: '93815', paisCodigo: 'EE', latitude: KURESSAARE.lat, longitude: KURESSAARE.lon }] }));
    const p = await ctx.newPage();
    await p.goto(`${SITE}/ee/et/login`, { waitUntil: 'networkidle' });
    await p.fill('input[type=email]', cEmail); await p.fill('input[type=password]', senha);
    await p.click('button[type=submit]'); await p.waitForTimeout(4000);
    await p.goto(`${SITE}/ee/et/cliente/orcamentos/${s2.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
    await p.getByRole('button', { name: T('editarPedido.editar') }).first().click();
    await p.waitForTimeout(400);
    ok(`site ${largura}: bloco do endereco com o endereco atual`, (await p.getByTestId('editar-endereco').count()) === 1 && (await p.getByTestId('endereco-atual').innerText()).includes('Pärnu'));
    await p.getByTestId('alterar-endereco').click();
    await p.fill('#ep-endereco', 'Lossi 5');
    await p.getByText(KURESSAARE.endereco).first().click({ timeout: 8000 });
    ok(`site ${largura}: dica "ate o 1o orcamento"`, (await p.innerText('body')).includes(T('editarPedido.enderecoDica')));
    await p.screenshot({ path: path.join(OUT, `site_alterar_endereco_${largura}.png`), fullPage: largura < 500 });
    await p.locator('form button[type=submit]', { hasText: T('editarPedido.salvar') }).click();
    let gravado = null;
    for (let i = 0; i < 40 && !gravado; i++) { await p.waitForTimeout(250); const { data } = await admin.from('solicitacoes_privado').select('endereco').eq('solicitacao_id', s2.id).maybeSingle(); if (data?.endereco === KURESSAARE.endereco) gravado = data; }
    ok(`site ${largura}: grava o endereco novo`, !!gravado);
    await p.waitForTimeout(800);
    ok(`site ${largura}: B recebe o pedido mudado pelo site`, (await avisosDe(B.profile_id, s2.id)).length === 1);
    // com orcamento: o bloco some
    await admin.from('orcamentos').insert({ solicitacao_id: s2.id, oficina_id: B.id, valor_total: 99, prazo_dias: 1, status: 'enviado', validade: new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10) });
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
    const btn = p.getByRole('button', { name: T('editarPedido.editar') }).first();
    if (await btn.count()) { await btn.click(); await p.waitForTimeout(300); }
    ok(`site ${largura}: com orcamento, sem "Alterar endereco"`, (await p.getByTestId('editar-endereco').count()) === 0);
    const crua = (await p.innerText('body')).match(/\b(editarPedido|erros)\.[a-zA-Z_]+/);
    ok(`site ${largura}: sem chave sem traducao`, !crua, crua?.[0]);
    await ctx.close();
  }
} catch (e) {
  falhas++;
  console.log('FALHA excecao', (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
  for (const id of sols) {
    for (const t of ['orcamentos', 'pedido_convites', 'pedido_dispensas', 'pedido_vistos', 'links_acesso', 'solicitacao_fotos', 'mensagens']) await admin.from(t).delete().eq('solicitacao_id', id);
    await admin.from('notificacoes').delete().eq('dados->>solicitacao_id', id);
    await admin.from('solicitacoes').delete().eq('id', id);
  }
  for (const id of oficinas) await admin.from('oficinas').delete().eq('id', id);
  for (const id of contas) { await admin.from('veiculos').delete().eq('profile_id', id); await admin.from('notificacoes').delete().eq('profile_id', id); await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id).catch(() => {}); }
  console.log(falhas ? `${falhas} FALHA(S)` : 'TUDO OK');
}
