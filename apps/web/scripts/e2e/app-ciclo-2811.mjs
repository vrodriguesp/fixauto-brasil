// E2E LOCAL das correcoes do teste do dono 28/11 (Documentos/Analises/app_oficina_2026-11-27/feedback_dono_2811.md),
// lado do SITE (o app tem os unitarios em apps/mobile/scripts/teste-oficina.ts):
//  7a) pagina do orcamento da oficina: "carregando" e o pedido buscado sozinho - nunca "Solicitacao nao encontrada"
//      enquanto carrega (pedido 100143);
//  7b) proposta de nova data cujo inicio ja passou: a oficina NAO fica presa em "aguardando o cliente" (aviso
//      "a data proposta passou" + escolha do que mudar), o resumo do pedido diz o mesmo, a rotina de hora em hora
//      grava "cancelada", e o cliente nao ve mais a proposta para decidir;
//   8) X em cada aviso do painel do motorista + "Limpar todos" (marca como lido, sem abrir);
//   4) preferencia do motorista no orcamento: faixa azul + ponto azul nos dias + legenda.
//   SITE=http://localhost:3100 node app-ciclo-2811.mjs <.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { abrirDia } from './ajuda-checkin.mjs';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../../../../..');
const OUT = path.join(RAIZ, 'resultados/app-ciclo-2811');
fs.mkdirSync(OUT, { recursive: true });
const WEBMSG = path.resolve(AQUI, '../../messages');
const msgWeb = (l) => {
  const base = JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.json`, 'utf8'));
  for (const area of ['cliente', 'oficina', 'misc', 'auth']) Object.assign(base, JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.${area}.json`, 'utf8')));
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], base) ?? `??${k}`).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
};
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const anonCli = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const semear = fs.readFileSync(path.join(RAIZ, 'ferramentas/semear.mjs'), 'utf8');
const W1_EMAIL = 'meister.teste@bipfix.test';
const W1_SENHA = (semear.match(/conta\('meister\.teste@bipfix\.test', '([^']+)'/) || [])[1];
if (!W1_SENHA) throw new Error('oficina de teste nao achada no semear.mjs');
const tag = crypto.randomBytes(3).toString('hex');
const senha = 'Cicl-' + crypto.randomBytes(6).toString('hex');
let falhas = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${x ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 220) : ''}`); };
const contas = new Set(); const sols = new Set();
const ip = () => `10.56.${crypto.randomInt(0, 250)}.${crypto.randomInt(1, 250)}`;
const dia = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
const post = async (rota, token, corpo, extra = {}) => { const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-real-ip': ip(), ...extra }, body: JSON.stringify(corpo) }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
async function conta(email, s, perfil) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: s, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.add(data.user.id);
  const { error: e2 } = await admin.from('profiles').upsert({ id: data.user.id, email, ...perfil });
  if (e2) throw new Error(e2.message);
  return data.user.id;
}
async function sessao(email, s) {
  const { data, error } = await anonCli().auth.signInWithPassword({ email, password: s });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return { token: data.session.access_token };
}
const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
const contexto = async (largura) => {
  const c = await browser.newContext({ viewport: { width: largura, height: largura < 500 ? 844 : 900 }, deviceScaleFactor: largura < 500 ? 2 : 1, isMobile: largura < 500, hasTouch: largura < 500, locale: 'et-EE', extraHTTPHeaders: { 'x-real-ip': ip() } });
  await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  await c.route('**/api/traduzir', (r) => r.fulfill({ json: { traducoes: [] } }));
  return c;
};
const entrarSite = async (ctx, email, s, rot = '/ee/et') => {
  const p = await ctx.newPage();
  await p.goto(`${SITE}${rot}/login`, { waitUntil: 'networkidle' });
  await p.fill('input[type=email]', email); await p.fill('input[type=password]', s);
  await p.click('button[type=submit]'); await p.waitForTimeout(4000);
  return p;
};

let perfilW1Antes = null;
try {
  const T = msgWeb('et');
  const w1Id = (await admin.from('profiles').select('id').eq('email', W1_EMAIL).single()).data.id;
  await admin.from('profiles').update({ idioma: 'et' }).eq('id', w1Id);
  const { data: of1 } = await admin.from('oficinas').select('id, horario_funcionamento, almoco_inicio, almoco_fim').eq('profile_id', w1Id).single();
  perfilW1Antes = { id: of1.id, horario_funcionamento: of1.horario_funcionamento, almoco_inicio: of1.almoco_inicio, almoco_fim: of1.almoco_fim };
  await admin.from('oficinas').update({ horario_funcionamento: Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }])), almoco_inicio: '12:00', almoco_fim: '13:00' }).eq('id', of1.id);

  const cEmail = `ciclo-cli-${tag}@example.test`;
  const cId = await conta(cEmail, senha, { tipo: 'cliente', nome: 'Ciclo Klient', telefone: '+372 5999 7001', idioma: 'et' });
  const cli = await sessao(cEmail, senha);
  const { data: v } = await admin.from('veiculos').insert({ profile_id: cId, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018', placa: `CY${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const novaSol = async (extra = {}) => {
    const { data: sol } = await admin.from('solicitacoes').insert({ cliente_id: cId, veiculo_id: v.id, tipo: 'mecanica', descricao: `Ciclo test ${tag}`, urgencia: 'media', endereco: 'Pärnu mnt 10, Tallinn', latitude: 59.433, longitude: 24.746, status: 'aberta', ...extra }).select('id, numero').single();
    sols.add(sol.id);
    return sol;
  };

  // ---------- 7) pedido aceito com proposta de nova data VENCIDA (caso 100143) ----------
  const sol = await novaSol();
  const o1 = (await admin.from('orcamentos').insert({ solicitacao_id: sol.id, oficina_id: of1.id, valor_total: 150, prazo_dias: 1, status: 'enviado', validade: dia(10) }).select('id').single()).data;
  await admin.from('orcamento_itens').insert({ orcamento_id: o1.id, descricao: 'Remont', tipo: 'mao_de_obra', valor_unitario: 150, quantidade: 1, valor_total: 150 });
  const s1 = (await admin.from('orcamento_disponibilidade').insert({ orcamento_id: o1.id, data_checkin: dia(3), turno: 'manha', data_previsao_entrega: dia(4) }).select('id').single()).data;
  const ra = await post('/api/aceitar-orcamento', cli.token, { orcamentoId: o1.id, slotId: s1.id });
  ok('preparo: cliente aceita o orcamento', ra.status === 200, JSON.stringify(ra.d));
  const { data: ag } = await admin.from('agenda').select('id, data_inicio, data_fim_prevista, checkin_ate').eq('solicitacao_id', sol.id).eq('oficina_id', of1.id).single();
  // proposta de 2 dias atras que ficou pendente (o "nao combinei isso" a devolveu para pendente, como no 100143)
  const { data: rev, error: eRev } = await admin.from('orcamento_revisoes').insert({
    tipo: 'data', status: 'pendente', orcamento_id: o1.id, solicitacao_id: sol.id, oficina_id: of1.id, numero: 2, valor_anterior: 150, valor_novo: 150, itens: [],
    nova_data_checkin: dia(-2), novo_turno: 'manha', nova_hora: '08:00', nova_hora_fim: '10:00', motivo: 'Testr test', criado_por: w1Id, data_atual_serve: true, combinado: false,
    data_anterior: ag.data_inicio, fim_anterior: ag.data_fim_prevista, checkin_ate_anterior: ag.checkin_ate,
  }).select('id').single();
  ok('preparo: proposta vencida gravada como pendente', !eRev && !!rev?.id, eRev?.message);

  {
    const ctx = await contexto(390);
    const p = await entrarSite(ctx, W1_EMAIL, W1_SENHA);
    // 7a: do primeiro quadro ate o formulario, nunca "Solicitacao nao encontrada"
    const naoAchada = T('oficinaEnviarOrcamento.solicitacaoNaoEncontrada');
    let viuNaoAchada = false, viuCarregando = false;
    p.goto(`${SITE}/ee/et/oficina/orcamento/${sol.id}`).catch(() => {});
    for (let i = 0; i < 120; i++) {
      const tx = await p.innerText('body').catch(() => '');
      if (tx.includes(naoAchada)) viuNaoAchada = true;
      if (await p.getByTestId('orcamento-carregando').count().catch(() => 0)) viuCarregando = true;
      if (await p.getByTestId('escolha-mudanca').count().catch(() => 0)) break;
      await p.waitForTimeout(100);
    }
    ok('7a: enquanto carrega, nunca "Solicitacao nao encontrada"', !viuNaoAchada);
    ok('7a: mostra "carregando" antes do formulario', viuCarregando);
    await p.waitForTimeout(1500);
    const tx = await p.innerText('body');
    ok('7b: proposta vencida -> aviso "a data proposta passou"', (await p.getByTestId('proposta-passou').count()) === 1 && tx.includes(T('agendaMudanca.propostaPassou')));
    ok('7b: oficina pode escolher o que mudar (nao fica presa em "aguardando")', (await p.getByTestId('escolha-mudanca').count()) === 1 && (await p.getByTestId('opcao-mudar-data').count()) === 1);
    const crua = tx.match(/\b(agendaMudanca|oficinaEnviarOrcamento)\.[a-zA-Z_]+/);
    ok('7b: sem chave sem traducao', !crua, crua?.[0]);
    await p.screenshot({ path: path.join(OUT, 'oficina_proposta_passou_390.png'), fullPage: true });
    // pedido inexistente: depois de carregar, ai sim "nao encontrada"
    await p.goto(`${SITE}/ee/et/oficina/orcamento/${crypto.randomUUID()}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
    ok('7a: pedido que nao existe -> "nao encontrada" depois de carregar', (await p.innerText('body')).includes(naoAchada));
    // resumo do agendamento no pedido
    await p.goto(`${SITE}/ee/et/oficina/pedidos/${sol.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
    ok('7b: resumo do pedido diz "a data proposta passou" (nao "nao confirmado")', (await p.getByTestId('resumo-proposta-passou').count()) === 1 && (await p.getByTestId('resumo-pendente').count()) === 0);
    await ctx.close();
  }
  {
    // cliente: nada a decidir numa proposta vencida
    const ctx = await contexto(390);
    const p = await entrarSite(ctx, cEmail, senha);
    await p.goto(`${SITE}/ee/et/cliente/orcamentos/${sol.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
    ok('7b: cliente nao ve a proposta vencida para aceitar', !(await p.innerText('body')).includes('Testr test'));
    await ctx.close();
  }
  if (env.TAREFAS_CHAVE) {
    const r = await post('/api/tarefas/limpar-pendentes', null, {}, { 'x-tarefa-chave': env.TAREFAS_CHAVE });
    const { data: depois } = await admin.from('orcamento_revisoes').select('status').eq('id', rev.id).single();
    ok('7b: rotina de hora em hora cancela a proposta vencida', r.status === 200 && (r.d?.mudancas?.vencidas ?? 0) >= 1 && depois?.status === 'cancelada', JSON.stringify(r.d?.mudancas));
    const { data: nCli } = await admin.from('notificacoes').select('id').eq('profile_id', cId).eq('tipo', 'revisao_orcamento');
    ok('7b: o cliente nao e avisado do vencimento', !(nCli || []).length);
  } else ok('7b: TAREFAS_CHAVE no .env.local (rotina nao testada)', false);

  // ---------- 8) X nos avisos do painel do motorista ----------
  {
    const avisos = Array.from({ length: 4 }, (_, i) => ({ profile_id: cId, tipo: 'novo_orcamento', titulo: `Teade ${i + 1} ${tag}`, mensagem: 'Uus hinnapakkumine', lida: false, dados: { solicitacao_id: sol.id } }));
    await admin.from('notificacoes').insert(avisos);
    const naoLidos = async () => (await admin.from('notificacoes').select('id', { count: 'exact', head: true }).eq('profile_id', cId).eq('lida', false)).count;
    const ctx = await contexto(390);
    const p = await entrarSite(ctx, cEmail, senha);
    await p.goto(`${SITE}/ee/et/cliente/dashboard`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
    ok('8: painel mostra 3 avisos, cada um com X', (await p.getByTestId('aviso-inicio').count()) === 3 && (await p.getByTestId('aviso-dispensar').count()) === 3);
    const antesUrl = p.url();
    await p.getByTestId('aviso-dispensar').first().click(); await p.waitForTimeout(1500);
    ok('8: X marca como lido e nao abre o aviso', (await naoLidos()) === 3 && p.url() === antesUrl, `${await naoLidos()} ${p.url()}`);
    ok('8: o proximo aviso sobe (continua 3 na tela)', (await p.getByTestId('aviso-inicio').count()) === 3);
    const alvo = await p.getByTestId('aviso-dispensar').first().boundingBox();
    ok('8: X com area de toque >= 36 px', !!alvo && alvo.width >= 36 && alvo.height >= 36, JSON.stringify(alvo));
    await p.getByTestId('avisos-limpar-todos').click(); await p.waitForTimeout(1500);
    ok('8: "Limpar todos" zera os nao lidos e some a faixa', (await naoLidos()) === 0 && (await p.getByTestId('aviso-inicio').count()) === 0);
    const sw = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok('8: sem rolagem lateral no celular', sw <= 1, String(sw));
    await ctx.close();
  }

  // ---------- 4) preferencia do motorista no orcamento da oficina ----------
  {
    const sol2 = await novaSol({ preferencia_horario: { v: 1, dias: [2, 4], partes: ['tarde'], opcao: null } });
    const ctx = await contexto(390);
    const p = await entrarSite(ctx, W1_EMAIL, W1_SENHA);
    await p.goto(`${SITE}/ee/et/oficina/orcamento/${sol2.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
    ok('4: faixa azul "Preferencia do cliente" no orcamento', (await p.getByTestId('preferencia-motorista').count()) >= 1);
    await abrirDia(p, { pre: 'ck', dia: dia(8) });
    const pref = await p.locator('[data-testid^="ck-dia-"][data-preferido]').evaluateAll((els) => els.map((e) => new Date(`${e.getAttribute('data-testid').replace('ck-dia-', '')}T12:00:00Z`).getUTCDay()));
    ok('4: so terca e quinta com o ponto azul', pref.length > 0 && pref.every((d) => d === 2 || d === 4), JSON.stringify(pref));
    ok('4: legenda do ponto azul', (await p.getByTestId('ck-legenda-preferido').count()) === 1 && (await p.getByTestId('ck-legenda-preferido').innerText()).includes(T('seletorCheckin.legendaPreferido')));
    await p.screenshot({ path: path.join(OUT, 'oficina_preferencia_390.png'), fullPage: false });
    await ctx.close();
  }
} catch (e) {
  falhas++;
  console.log('FALHA excecao', (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
  if (perfilW1Antes) { const { id, ...resto } = perfilW1Antes; await admin.from('oficinas').update(resto).eq('id', id); }
  for (const id of sols) {
    const { data: orcs } = await admin.from('orcamentos').select('id').eq('solicitacao_id', id);
    for (const o of orcs || []) { await admin.from('orcamento_disponibilidade').delete().eq('orcamento_id', o.id); await admin.from('orcamento_itens').delete().eq('orcamento_id', o.id); }
    const { data: ags } = await admin.from('agenda').select('id').eq('solicitacao_id', id);
    for (const a of ags || []) { await admin.from('agenda_historico').delete().eq('agenda_id', a.id); await admin.from('manutencao_etapas').delete().eq('agenda_id', a.id); }
    for (const t of ['orcamento_revisoes', 'agenda', 'mensagens', 'solicitacao_fotos', 'orcamentos']) await admin.from(t).delete().eq('solicitacao_id', id);
    await admin.from('notificacoes').delete().eq('dados->>solicitacao_id', id);
    await admin.from('solicitacoes').delete().eq('id', id);
  }
  for (const id of contas) { await admin.from('veiculos').delete().eq('profile_id', id); await admin.from('notificacoes').delete().eq('profile_id', id); await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id).catch(() => {}); }
  console.log(falhas ? `${falhas} FALHA(S)` : 'TUDO OK');
}
