// E2E LOCAL das correcoes do SITE depois do reteste app-ciclo de 28/11 (branch fix-ciclo-site;
// Documentos/Analises/app_ciclo_2026-11-28/AUDITORIA.md). Contas e pedidos proprios (*@example.test), apagados no fim.
//  422/B03  /oficina/pedidos/<id> em rede lenta (3G simulado) nunca mostra "Paringut ei leitud" antes do pedido
//           (amostra a cada 40 ms, 1280 et e 390 ru); id falso mostra a mensagem DEPOIS de carregar
//  B06      nota e selo "Kvaliteet" so com >= 3 avaliacoes (2 = nada; 3 = nota + selo)
//  B04/H7/H8 acompanhamento: "Saabus töökotta" com a hora real, previsao DA OFICINA (data_fim_prevista); carro pronto
//           = cartao de retirada (acompanhamento e pagina do pedido) e a pagina do pedido nao diz "Töös"
//  PRONTO   e-mail ao motorista quando a oficina marca pronto (dono 29/11), 1 por agendamento
//  B05/B8   e-mail da entrega: texto de "entregue" e link /r/<numero> (sem caminho em portugues)
//  B9       e-mail de aceite a oficina: /r/<numero>?o=et&p=1, que abre /ee/et/oficina/pedidos/<id>
//  463      /oficina/hoje com carro atrasado sem rolagem lateral a 360 (et) e 390 (ru)
//  B10      endereco digitado sem sugestao ("Tatari 25 Tallinn"): area nao fica vazia (precisa de internet: Nominatim)
//   SITE=http://localhost:3103 node fix-ciclo-site.mjs <apps/web/.env.local>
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
const OUT = path.resolve(AQUI, '../../../../resultados/fix-ciclo-site');
fs.mkdirSync(OUT, { recursive: true });
const WEBMSG = path.resolve(AQUI, '../../messages');
const msgWeb = (l) => {
  const base = JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.json`, 'utf8'));
  for (const area of ['cliente', 'oficina', 'misc', 'auth']) Object.assign(base, JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.${area}.json`, 'utf8')));
  return (k) => String(k.split('.').reduce((o, p) => o?.[p], base) ?? `??${k}`);
};
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const tag = crypto.randomBytes(3).toString('hex');
const senha = 'FixSite-' + crypto.randomBytes(5).toString('hex') + 'A1';
let falhas = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${!c && x ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 260) : ''}`); };
const contas = new Set(); const sols = new Set(); const oficinas = new Set();
const ip = () => `10.59.${crypto.randomInt(0, 250)}.${crypto.randomInt(1, 250)}`;
const post = async (rota, token, corpo) => { const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-real-ip': ip() }, body: JSON.stringify(corpo) }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]));
const PASTA = env.EMAIL_PASTA_TESTE;

async function conta(email, perfil) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.add(data.user.id);
  const { error: e2 } = await admin.from('profiles').upsert({ id: data.user.id, email, telefone: '+372 5999 7109', idioma: 'et', termos_aceitos_em: new Date().toISOString(), ...perfil });
  if (e2) throw new Error(e2.message);
  return data.user.id;
}
async function token(email) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return data.session.access_token;
}
const emailsPara = (email, desde) => {
  if (!PASTA || !fs.existsSync(PASTA)) return [];
  const chave = email.replace(/[^a-z0-9@._-]/gi, '_');
  return fs.readdirSync(PASTA).filter((f) => f.endsWith(`_${chave}.html`) && Number(f.split('_')[0]) >= desde).map((f) => fs.readFileSync(path.join(PASTA, f), 'utf8'));
};
async function contexto(browser, largura, locale = 'et-EE') {
  const c = await browser.newContext({ viewport: { width: largura, height: largura < 500 ? 800 : 900 }, isMobile: largura < 500, hasTouch: largura < 500, locale });
  await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  return c;
}
async function entrar(ctx, email, pre = '/ee/et') {
  const p = await ctx.newPage();
  await p.goto(`${SITE}${pre}/login`, { waitUntil: 'networkidle' });
  await p.fill('input[type=email]', email); await p.fill('input[type=password]', senha);
  await p.click('button[type=submit]'); await p.waitForTimeout(4500);
  return p;
}

const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
try {
  const T = msgWeb('et'); const TR = msgWeb('ru');
  // ---------- montagem ----------
  const cEmail = `fixsite-cli-${tag}@example.test`;
  const cId = await conta(cEmail, { tipo: 'cliente', nome: 'Fix Klient' });
  const oEmail = `fixsite-of-${tag}@example.test`;
  const oPid = await conta(oEmail, { tipo: 'oficina', nome: 'Fix Töökoda', telefone: '+372 5111 2233' });
  const { data: of, error: eOf } = await admin.from('oficinas').insert({ profile_id: oPid, nome_fantasia: `FIX Töökoda ${tag}`, endereco: 'Tartu mnt 50', cidade: 'Tallinn', estado: 'Harju', cep: '10115', pais: 'EE', latitude: 59.43, longitude: 24.77, raio_atendimento_km: 30, especialidades: ['mecanica'], ativa: true, horario_funcionamento: HORARIO, total_avaliacoes: 2, avaliacao_media: 4.5 }).select('id').single();
  if (eOf) throw new Error(eOf.message);
  oficinas.add(of.id);
  const { data: v } = await admin.from('veiculos').insert({ profile_id: cId, fipe_tipo: 'cars', fipe_marca: 'Škoda', fipe_modelo: 'Octavia', fipe_ano: '2018', placa: `FX${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const pedido = async (extra = {}) => {
    const { data, error } = await admin.from('solicitacoes').insert({ cliente_id: cId, veiculo_id: v.id, tipo: 'mecanica', descricao: `Fix site ${tag}`, urgencia: 'media', endereco: 'Tartu mnt 10, Tallinn', latitude: 59.43, longitude: 24.76, pais: 'EE', status: 'aberta', ...extra }).select('id, numero').single();
    if (error) throw new Error(error.message);
    sols.add(data.id); return data;
  };
  const dia = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
  const tCli = await token(cEmail); const tOf = await token(oEmail);

  // S1: orcamento enviado (B06 e 422)
  const s1 = await pedido();
  const { data: o1 } = await admin.from('orcamentos').insert({ solicitacao_id: s1.id, oficina_id: of.id, valor_total: 240, prazo_dias: 2, status: 'enviado', validade: dia(10) }).select('id').single();
  await admin.from('orcamento_disponibilidade').insert({ orcamento_id: o1.id, data_checkin: dia(2), turno: 'manha', data_previsao_entrega: dia(4) });
  await admin.from('solicitacoes').update({ status: 'em_orcamento' }).eq('id', s1.id);

  // ---------- 422/B03: sem "nao encontrado" piscando ----------
  for (const [largura, lg] of [[1280, 'et'], [390, 'ru']]) {
    const ctx = await contexto(browser, largura, lg === 'ru' ? 'ru-RU' : 'et-EE');
    const p = await entrar(ctx, oEmail, `/ee/${lg}`);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8 });
    const nao = (lg === 'ru' ? TR : T)('oficinaSolicitacaoDetalhe.solicitacaoNaoEncontrada');
    await p.goto(`${SITE}/ee/${lg}/oficina/pedidos/${s1.id}`, { waitUntil: 'commit' });
    let viuNao = false, viuPedido = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 30000 && !viuPedido) {
      const txt = await p.evaluate(() => document.body?.innerText || '').catch(() => '');
      if (txt.includes(nao)) viuNao = true;
      if (txt.includes(`Fix site ${tag}`)) viuPedido = true;
      await espera(40);
    }
    ok(`422 ${largura} ${lg}: pedido aparece (3G)`, viuPedido);
    ok(`422 ${largura} ${lg}: "${nao}" nunca aparece antes do pedido`, !viuNao);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await p.goto(`${SITE}/ee/${lg}/oficina/pedidos/00000000-0000-4000-8000-000000000000`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
    ok(`422 ${largura} ${lg}: id falso mostra a mensagem depois de carregar`, (await p.innerText('body')).includes(nao));
    await ctx.close();
  }

  // ---------- B06: nota e selo so com >= 3 avaliacoes ----------
  {
    const ctx = await contexto(browser, 390);
    const p = await entrar(ctx, cEmail);
    await p.goto(`${SITE}/ee/et/cliente/orcamentos/${s1.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    let t = await p.innerText('body');
    ok('B06 2 avaliacoes: sem selo "Kvaliteet"', !t.includes(T('clienteOrcamentoDetalhe.qualitySeal')) && !t.includes('🏆'), t.slice(0, 300));
    ok('B06 2 avaliacoes: sem nota "4.5"', !/4[.,]5/.test(t));
    ok('B06 2 avaliacoes: sem "Uus BipFixis" (nao e nova)', (await p.getByTestId('oficina-nova').count()) === 0);
    await admin.from('oficinas').update({ total_avaliacoes: 3 }).eq('id', of.id);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    t = await p.innerText('body');
    ok('B06 3 avaliacoes: nota e selo aparecem', t.includes('🏆') && /4[.,]5/.test(t), t.slice(0, 300));
    await admin.from('oficinas').update({ total_avaliacoes: 0, avaliacao_media: 0 }).eq('id', of.id);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    ok('B06 0 avaliacoes: "Uus BipFixis"', (await p.getByTestId('oficina-nova').count()) === 1);
    await ctx.close();
  }

  // ---------- B9: aceite -> e-mail da oficina com /r/<n>?o=et&p=1 ----------
  const antesAceite = Date.now();
  const { data: slots } = await admin.from('orcamento_disponibilidade').select('id').eq('orcamento_id', o1.id);
  let r = await post('/api/aceitar-orcamento', tCli, { orcamentoId: o1.id, slotId: slots[0].id });
  ok('aceite do orcamento', r.status === 200, JSON.stringify(r.d));
  await espera(2500);
  const mAceite = emailsPara(oEmail, antesAceite).find((h) => /Hinnapakkumine kinnitatud/.test(h)) || '';
  const linkAceite = [...mAceite.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).find((h) => /\/r\//.test(h)) || '';
  ok('B9 e-mail de aceite da oficina com /r/<numero>?o=et&p=1', new RegExp(`/r/${s1.numero}\\?o=et&(amp;)?p=1$`).test(linkAceite), linkAceite || '(sem e-mail na pasta)');
  if (linkAceite) {
    const rr = await fetch(linkAceite.replace(/^https?:\/\/[^/]+/, SITE).replace(/&amp;/g, '&'), { redirect: 'manual' });
    const destino = rr.headers.get('location') || '';
    ok('B9 o link abre o pedido da oficina em /ee/et (nunca /br/pt)', /\/ee\/et\/oficina\/pedidos\//.test(destino) && !/\/br\//.test(destino), destino);
  }

  // ---------- B04/H7/H8: andamento ----------
  const { data: ag } = await admin.from('agenda').select('id, data_fim, data_fim_prevista').eq('solicitacao_id', s1.id).single();
  // a oficina estica o fim no quadro (data_fim) - a previsao para o motorista continua a DELA (data_fim_prevista)
  const prevista = new Date(Date.now() + 3 * 86400e3); prevista.setUTCHours(12, 0, 0, 0);
  const esticado = new Date(Date.now() + 6 * 86400e3); esticado.setUTCHours(12, 0, 0, 0);
  r = await post('/api/servico', tOf, { acao: 'checkin', eventoId: ag.id, antecipar: true });
  ok('check-in', r.status === 200, JSON.stringify(r.d));
  await admin.from('agenda').update({ data_fim_prevista: prevista.toISOString(), data_fim: esticado.toISOString() }).eq('id', ag.id);
  const fmt = (d) => d.toLocaleDateString('et', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
  {
    const ctx = await contexto(browser, 390);
    const p = await entrar(ctx, cEmail);
    await p.goto(`${SITE}/ee/et/cliente/acompanhamento/${s1.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    let t = await p.innerText('body');
    ok('H7 "Saabus töökotta" com a hora (sem "Check-in")', t.includes(T('clienteAcompanhamento.chegouEm')) && !/Check-in/i.test(t), t.slice(0, 400));
    ok('H8 previsao rotulada como da oficina + nota', t.includes(T('clienteAcompanhamento.previsaoOficina')) && t.includes(T('clienteAcompanhamento.previsaoNota')));
    ok('H8 previsao = data_fim_prevista (a da oficina), nao o fim esticado do quadro', t.includes(fmt(prevista)) && !t.includes(fmt(esticado)), `${fmt(prevista)} / ${fmt(esticado)}`);
    ok('B04 sem cartao de retirada antes de pronto', (await p.getByTestId('cartao-retirada').count()) === 0);
    const antesPronto = Date.now();
    r = await post('/api/servico', tOf, { acao: 'etapa', eventoId: ag.id, status: 'concluido' });
    ok('etapa pronto', r.status === 200, JSON.stringify(r.d));
    // dono 29/11: e-mail tambem no "pronto" (1 por agendamento), link /r/<numero>
    const mPronto = emailsPara(cEmail, antesPronto).filter((h) => /äraviimiseks valmis/.test(h));
    ok('PRONTO e-mail ao motorista (et) com /r/<numero>', mPronto.length === 1 && new RegExp(`href="[^"]*/r/${s1.numero}"`).test(mPronto[0]), mPronto.length);
    await post('/api/servico', tOf, { acao: 'etapa', eventoId: ag.id, status: 'em_execucao' });
    r = await post('/api/servico', tOf, { acao: 'etapa', eventoId: ag.id, status: 'concluido' });
    ok('PRONTO de novo: sem 2o e-mail', r.status === 200 && emailsPara(cEmail, antesPronto).filter((h) => /äraviimiseks valmis/.test(h)).length === 1);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    t = await p.innerText('body');
    ok('B04 acompanhamento: cartao de retirada com endereco, mapa, ligar e conversar', (await p.getByTestId('cartao-retirada').count()) === 1 && t.includes('Tartu mnt 50') && (await p.getByTestId('retirada-mapa').count()) === 1 && (await p.getByTestId('retirada-ligar').count()) === 1 && (await p.getByTestId('retirada-conversar').count()) === 1, t.slice(0, 400));
    ok('B04 previsao some quando pronto', !t.includes(T('clienteAcompanhamento.previsaoOficina')));
    ok('acompanhamento 390 sem rolagem lateral', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await p.screenshot({ path: path.join(OUT, 'acompanhamento-pronto-390-et.png'), fullPage: true });
    await p.goto(`${SITE}/ee/et/cliente/orcamentos/${s1.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
    t = await p.innerText('body');
    ok('B04 pagina do pedido: cartao de retirada', (await p.getByTestId('cartao-retirada').count()) === 1);
    ok('B04 pagina do pedido: nao diz "töös" com o carro pronto', !t.includes(T('clienteOrcamentoDetalhe.vehicleBeingServiced')) && !t.includes(T('clienteOrcamentoDetalhe.vehicleBeingServicedChat')), t.slice(0, 300));
    await p.screenshot({ path: path.join(OUT, 'pedido-pronto-390-et.png'), fullPage: true });
    await ctx.close();
  }

  // ---------- B05/B8: e-mail da entrega ----------
  const antesEntrega = Date.now();
  r = await post('/api/confirmar-entrega', tOf, { eventoId: ag.id });
  ok('entrega', r.status === 200, JSON.stringify(r.d));
  await espera(2500);
  const mEntrega = emailsPara(cEmail, antesEntrega).find((h) => /üle antud/i.test(h)) || '';
  const linksEntrega = [...mEntrega.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const linkEntrega = linksEntrega.find((h) => /\/r\//.test(h)) || linksEntrega.join(' ');
  ok('B05 e-mail da entrega diz "üle antud" (nao "valmis ja ootab kättesaamist")', !!mEntrega && !/ootab kättesaamist/.test(mEntrega), mEntrega.slice(0, 200) || '(sem e-mail na pasta)');
  ok('B8 link da entrega = /r/<numero> (nenhum link com /cliente/acompanhamento)', new RegExp(`/r/${s1.numero}$`).test(linkEntrega) && !linksEntrega.some((h) => /acompanhamento|\/cliente\//.test(h)), linksEntrega.join(' '));
  {
    const ctx = await contexto(browser, 1280);
    const p = await entrar(ctx, cEmail);
    await p.goto(`${SITE}/ee/et/cliente/acompanhamento/${s1.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    const t = await p.innerText('body');
    ok('entregue: "Üle antud" com a hora, sem cartao de retirada', t.includes(T('clienteAcompanhamento.entregueEm')) && (await p.getByTestId('cartao-retirada').count()) === 0);
    await ctx.close();
  }

  // ---------- 463: Hoje sem rolagem lateral com carro atrasado ----------
  const s2 = await pedido({ status: 'aceita' });
  const { data: o2 } = await admin.from('orcamentos').insert({ solicitacao_id: s2.id, oficina_id: of.id, valor_total: 100, prazo_dias: 1, status: 'aceito', validade: dia(10) }).select('id').single();
  const ontem = new Date(Date.now() - 2 * 86400e3);
  await admin.from('agenda').insert({ oficina_id: of.id, solicitacao_id: s2.id, titulo: `Škoda Octavia ${tag}`, data_inicio: ontem.toISOString(), checkin_ate: new Date(ontem.getTime() + 2 * 3600e3).toISOString(), data_fim: new Date(ontem.getTime() + 86400e3).toISOString(), tipo: 'plataforma', status: 'agendado' });
  for (const [largura, lg] of [[360, 'et'], [390, 'ru'], [390, 'it']]) {
    const ctx = await contexto(browser, largura, lg === 'ru' ? 'ru-RU' : lg === 'it' ? 'it-IT' : 'et-EE');
    const pre = lg === 'it' ? '/it/it' : `/ee/${lg}`;
    const p = await entrar(ctx, oEmail, pre);
    await p.goto(`${SITE}${pre}/oficina/hoje`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
    const temAtraso = (await p.getByTestId('etiqueta-atraso').count()) > 0;
    const larg = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`463 Hoje ${largura} ${lg}: etiqueta de atraso e sem rolagem lateral`, temAtraso && larg <= 1, `atraso=${temAtraso} sobra=${larg}px`);
    if (lg === 'ru') {
      const tt = await p.innerText('body');
      ok('H3 ru: duracoes sem "h"/"d" latinos', !/\d+ h( \d+)?\b|\d+ d\b/.test(tt), (tt.match(/\d+ [hd]\b[^\n]{0,10}/) || [])[0]);
    }
    await p.screenshot({ path: path.join(OUT, `hoje-${largura}-${lg}.png`), fullPage: true });
    await ctx.close();
  }

  // ---------- B10: endereco digitado sem sugestao ----------
  const s3 = await pedido();
  r = await post(`/api/solicitacoes/${s3.id}/endereco`, tCli, { endereco: 'Tatari 25 Tallinn', latitude: 59.4295, longitude: 24.7438 });
  const { data: s3d } = await admin.from('solicitacoes').select('area, endereco').eq('id', s3.id).single();
  if (r.status === 400 && r.d.codigo === 'ENDERECO_INVALIDO') console.log('-    B10 sem internet para a geocodificacao reversa: a rota recusou com ENDERECO_INVALIDO (nao gravou "EE")');
  else ok('B10 area da linha publica nao fica vazia nem "EE"', r.status === 200 && !!s3d.area && s3d.endereco !== 'EE', `${r.status} ${JSON.stringify(r.d)} ${JSON.stringify(s3d)}`);
  ok('B10 nunca grava so o pais como local', s3d.endereco !== 'EE', JSON.stringify(s3d));
} catch (e) { falhas++; console.log('FALHA parou:', String(e.stack).slice(0, 700)); }
finally {
  await browser.close();
  for (const sid of sols) {
    const { data: ags } = await admin.from('agenda').select('id').eq('solicitacao_id', sid);
    for (const a of ags || []) for (const t of ['manutencao_etapas', 'agenda_historico', 'posto_ocupacoes']) await admin.from(t).delete().eq('agenda_id', a.id);
    await admin.from('agenda').delete().eq('solicitacao_id', sid);
    const { data: orcs } = await admin.from('orcamentos').select('id').eq('solicitacao_id', sid);
    for (const x of orcs || []) for (const t of ['orcamento_itens', 'orcamento_disponibilidade', 'comissao_lancamento', 'orcamento_revisoes']) await admin.from(t).delete().eq('orcamento_id', x.id);
    for (const t of ['mensagens', 'avaliacoes', 'pedido_vistos', 'pedido_convites', 'solicitacoes_privado']) await admin.from(t).delete().eq('solicitacao_id', sid);
    await admin.from('orcamentos').delete().eq('solicitacao_id', sid);
    await admin.from('solicitacoes').delete().eq('id', sid);
  }
  for (const oid of oficinas) { for (const t of ['agenda', 'comissao_config']) await admin.from(t).delete().eq('oficina_id', oid); await admin.from('oficinas').delete().eq('id', oid); }
  for (const id of contas) { await admin.from('veiculos').delete().eq('profile_id', id); await admin.from('notificacoes').delete().eq('profile_id', id); await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id); }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
  process.exit(falhas ? 1 : 0);
}
