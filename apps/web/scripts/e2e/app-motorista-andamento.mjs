// P3 (28/11) - andamento do servico no app do MOTORISTA ("check-in/check-out" que o dono nao viu no app):
//  A (so banco, sem app): as leituras do AndamentoServico com a SESSAO do motorista (RLS) trazem agenda, carimbos,
//    mecanico, endereco/telefone da oficina e etapas com observacao - sem erro de embed (regra de 25/11).
//  B (app web em http://localhost:8090; pula se nao estiver servido): pedido com o carro na oficina mostra a barra
//    (Recebido 1/6), hora do check-in, previsao DA OFICINA, observacao (mecanico so se a RLS deixar); a oficina muda a etapa pelo
//    service role e a tela atualiza SOZINHA (tempo real); "pronto" mostra o cartao de retirada (endereco, mapa,
//    ligar, conversar, passos); entregue mostra a entrega, a garantia e a avaliacao; Voltar x N nao quebra;
//    6 idiomas a 360 px sem chave crua.
// So com o banco LOCAL (Docker) e SEM emulador.  node app-motorista-andamento.mjs <apps/web/.env.local>
// Exige o AndamentoServico encaixado em app/solicitacao/[id].tsx (insercao pendente do P0) e o app web exportado
// do worktree (EXPO_PUBLIC_API_BASE_URL=http://localhost:8090 npx expo export --platform web ...).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js'); const { chromium } = createRequire(import.meta.url)('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const APP = process.env.APP || 'http://localhost:8090';
// textos do app DESTE worktree (antes fixo no worktree site)
const MOB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../mobile/i18n/locales');
const tx = (l) => {
  const j = JSON.parse(fs.readFileSync(`${MOB}/${l}.json`, 'utf8'));
  j.andamento = { ...(j.andamento || {}), ...JSON.parse(fs.readFileSync(`${MOB}/andamento/${l}.json`, 'utf8')) };
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], j)).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
};
const INTL = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const tag = crypto.randomBytes(3).toString('hex');
let falhas = 0; const ok = (n, c, x = '') => { if (!c) falhas++; console.log(c ? 'ok  ' : 'FALHA', n, c ? '' : String(x).replace(/\s+/g, ' ').slice(0, 300)); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const conta = async (tipo, extra = {}) => {
  const email = `app-and-${tipo}-${tag}-${crypto.randomBytes(2).toString('hex')}@example.test`; const senha = `An${tag}Senha9`;
  const { data } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `Teste ${tipo}`, email, idioma: 'et', ...extra });
  return { id: data.user.id, email, senha };
};
const cli = await conta('cliente');
const dono = await conta('oficina', { telefone: '+372 5555 1234' });
const mec = await conta('oficina', { nome: `Mart Mehaanik ${tag}` });
const { data: of } = await sb.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `Töökoda Andamento ${tag}`, endereco: 'Pärnu mnt 10', cidade: 'Tallinn', estado: 'Harju', cep: '10148', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 50 }).select('id').single();
const { data: func } = await sb.from('funcionarios').insert({ profile_id: mec.id, oficina_id: of.id, cargo: 'mecanico', ativo: true }).select('id').single();
const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018' }).select('id').single();
const { data: s } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: v.id, tipo: 'mecanica', descricao: 'Pidurid krigisevad', urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', status: 'em_andamento' }).select('id').single();
await sb.from('orcamentos').insert({ solicitacao_id: s.id, oficina_id: of.id, valor_total: 320, prazo_dias: 2, status: 'aceito', validade: '2030-01-01', garantia_dias: 90 });
const checkinEm = new Date(Date.now() - 3 * 3600000).toISOString();
const previsao = new Date(Date.now() + 2 * 86400000).toISOString();
const { data: ag, error: eAg } = await sb.from('agenda').insert({ oficina_id: of.id, solicitacao_id: s.id, funcionario_id: func.id, titulo: 'Skoda Octavia', data_inicio: checkinEm, data_fim: previsao, data_fim_prevista: previsao, checkin_em: checkinEm, tipo: 'plataforma', status: 'em_andamento' }).select('id').single();
if (eAg) console.log('agenda:', eAg.message);
const etapa = (status, observacao = null) => sb.from('manutencao_etapas').insert({ agenda_id: ag.id, status, observacao, funcionario_id: func.id });
await etapa('recebido', `Auto vastu võetud ${tag}`);

let b = null;
try {
  // ---------- A: leituras do componente com a sessao do motorista (as mesmas de components/AndamentoServico.tsx)
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  await anon.auth.signInWithPassword({ email: cli.email, password: cli.senha });
  const SEL = 'id, oficina_id, status, data_inicio, checkin_ate, data_fim, data_fim_prevista, checkin_em, entregue_em, created_at, funcionario:funcionarios(profile:profiles(nome)), oficina:oficinas(id, nome_fantasia, endereco, complemento, cep, cidade, pais, latitude, longitude, profile:profiles(telefone))';
  const { data: linhas, error: eSel } = await anon.from('agenda').select(SEL).eq('solicitacao_id', s.id);
  ok('A1 agenda com embeds sem erro (RLS do motorista)', !eSel && linhas?.length === 1, eSel?.message || JSON.stringify(linhas));
  const l = linhas?.[0] || {};
  ok('A2 carimbo do check-in e previsao da oficina visiveis', !!l.checkin_em && !!l.data_fim_prevista, JSON.stringify(l));
  // o motorista NAO le funcionarios (RLS 008/028/090: so a dona e os colegas) - o site tem o mesmo limite, entao
  // "Mecanico responsavel" nao aparece para ele em lugar nenhum. Mostrar exigiria politica/RPC nova (decisao do dono).
  console.log('INFO A3 mecanico visivel ao motorista:', l.funcionario?.profile?.nome ? 'sim' : 'nao (RLS de funcionarios, igual ao site)');
  const MEC = !!l.funcionario?.profile?.nome;
  ok('A4 endereco e coordenadas da oficina', l.oficina?.endereco === 'Pärnu mnt 10' && l.oficina?.latitude != null, JSON.stringify(l.oficina));
  ok('A5 telefone da oficina (perfil da dona, como o site mostra)', l.oficina?.profile?.telefone === '+372 5555 1234', JSON.stringify(l.oficina?.profile));
  const { data: ets, error: eEt } = await anon.from('manutencao_etapas').select('*, funcionario:funcionarios(profile:profiles(nome))').eq('agenda_id', ag.id);
  ok('A6 etapas com observacao (embed do mecanico sem erro)', !eEt && ets?.[0]?.observacao?.includes(tag) && (MEC ? ets[0].funcionario?.profile?.nome?.includes('Mart') : true), eEt?.message || JSON.stringify(ets));
  const { data: gar } = await anon.from('orcamentos').select('garantia_dias').eq('solicitacao_id', s.id).eq('oficina_id', of.id).eq('status', 'aceito').maybeSingle();
  ok('A7 garantia do orcamento aceito', gar?.garantia_dias === 90, JSON.stringify(gar));

  // ---------- B: app web
  const servido = await fetch(APP).then((r) => r.ok).catch(() => false);
  if (!servido) { console.log('PULADO B: app web nao servido em', APP); throw new Error('__pula__'); }
  b = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
  const entrar = async (l, largura = 390) => {
    const c = await b.newContext({ viewport: { width: largura, height: 844 }, isMobile: true, hasTouch: true, locale: INTL[l] });
    const p = await c.newPage(); const erros = []; p.on('pageerror', (e) => erros.push(e.message));
    const T = tx(l);
    await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
    await p.getByLabel(T('auth.email'), { exact: true }).locator('visible=true').first().fill(cli.email);
    await p.getByLabel(T('auth.senha'), { exact: true }).locator('visible=true').first().fill(cli.senha);
    await p.getByText(T('auth.entrar'), { exact: true }).locator('visible=true').last().click(); await p.waitForTimeout(4000);
    await p.goto(`${APP}/solicitacao/${s.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
    return { p, c, T, erros };
  };
  const corpo = async (p) => (await p.innerText('body')).replace(/\s+/g, ' ');
  const { p, c, T, erros } = await entrar('et');
  const integrado = (await p.getByTestId('andamento-servico').count()) > 0;
  ok('B0 AndamentoServico encaixado no pedido (insercao do P0)', integrado, 'sem testID andamento-servico - encaixe em app/solicitacao/[id].tsx ainda nao feito');
  if (integrado) {
    let t = await corpo(p);
    ok('B1 barra: Recebido 1/6', t.includes(`${T('andamento.progressRecebido')} · 1/6`), t.slice(0, 400));
    ok('B2 hora do check-in', (await p.getByTestId('andamento-checkin').count()) > 0 && t.includes(T('andamento.checkin')));
    ok('B3 previsao rotulada como DA OFICINA + nota', t.includes(T('andamento.previsaoOficina')) && t.includes(T('andamento.previsaoNota')));
    ok('B4 observacao da etapa (e o mecanico, se a RLS deixar)', (!MEC || t.includes(`Mart Mehaanik ${tag}`)) && t.includes(`Auto vastu võetud ${tag}`));
    // tempo real: a oficina muda a etapa e a tela atualiza SEM recarregar
    await etapa('pausa_cliente', `Ootame vastust ${tag}`); await p.waitForTimeout(4500);
    t = await corpo(p);
    ok('B5 tempo real: pausa aparece como estado do passo "Töös" (3/6)', t.includes(`${T('andamento.progressEmExecucao')} · 3/6`) && t.includes(T('constants.statusManutencao.pausa_cliente')) && t.includes(`Ootame vastust ${tag}`), t.slice(0, 500));
    await etapa('concluido', `Valmis ${tag}`); await p.waitForTimeout(4500);
    t = await corpo(p);
    ok('B6 pronto: cartao de retirada com endereco, mapa, ligar e passos', (await p.getByTestId('cartao-retirada').count()) > 0 && t.includes('Pärnu mnt 10') && (await p.getByTestId('retirada-mapa').count()) > 0 && (await p.getByTestId('retirada-ligar').count()) > 0 && t.includes(T('andamento.naRetirada2')), t.slice(0, 500));
    ok('B7 previsao some quando pronto', !t.includes(T('andamento.previsaoOficina')));
    // entrega (check-out): como lib/entrega.ts
    const agora = new Date().toISOString();
    await sb.from('agenda').update({ status: 'concluido', data_fim: agora, entregue_em: agora }).eq('id', ag.id);
    await etapa('entregue'); await sb.from('solicitacoes').update({ status: 'concluida' }).eq('id', s.id);
    await p.waitForTimeout(4500);
    t = await corpo(p);
    ok('B8 entregue 6/6 com a hora da entrega', t.includes(`${T('andamento.progressEntregue')} · 6/6`) && (await p.getByTestId('andamento-entrega').count()) > 0, t.slice(0, 500));
    // a garantia saiu do AndamentoServico (mostrarGarantia={false}) e fica no cartao de garantia da pagina (28/11, S-08)
    ok('B9 garantia depois da entrega (cartao da pagina, sem repetir no andamento)', t.includes(T('garantia.desteServico')) && (await p.getByTestId('andamento-garantia').count()) === 0, t.slice(0, 500));
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
    t = await corpo(p);
    ok('B10 avaliacao oferecida depois da entrega', t.includes(T('avaliacao.titulo')) || t.includes(T('avaliacao.jaAvaliado')), t.slice(0, 400));
    ok('B11 sem retirada depois de entregue', (await p.getByTestId('cartao-retirada').count()) === 0);
    for (let i = 0; i < 3; i++) { await p.goBack().catch(() => {}); await p.waitForTimeout(800); }
    ok('B12 Voltar x3 nao quebra a tela', !(await corpo(p)).includes('Unexpected'), p.url());
    await p.screenshot({ path: 'app-motorista-andamento.png' });
    ok('B13 sem erros de JavaScript', !erros.length, erros.slice(0, 3).join(' | '));
    await c.close();
    // 6 idiomas a 360 px (estado entregue): rotulos traduzidos, nenhuma chave crua
    for (const l of ['pt', 'pt-PT', 'en', 'et', 'it', 'ru']) {
      const x = await entrar(l, 360);
      const tt = await corpo(x.p);
      // os titulos tem "uppercase" no estilo: o innerText vem em MAIUSCULAS (28/11, S-08)
      const TT = tt.toLocaleUpperCase();
      ok(`B14 ${l}: rotulos do andamento traduzidos e sem chave crua`, TT.includes(x.T('andamento.progressTitle').toLocaleUpperCase()) && TT.includes(x.T('andamento.detailedHistoryTitle').toLocaleUpperCase()) && !/andamento\.\w+/.test(tt), tt.slice(0, 300));
      const larg = await x.p.evaluate(() => document.documentElement.scrollWidth);
      ok(`B15 ${l}: sem rolagem lateral a 360 px`, larg <= 362, String(larg));
      await x.c.close();
    }
  }
} catch (e) {
  if (e.message !== '__pula__') { falhas++; console.log('FALHA erro', e.message); }
} finally {
  if (b) await b.close();
  await sb.from('manutencao_etapas').delete().eq('agenda_id', ag.id);
  for (const t of ['mensagens', 'agenda', 'orcamentos', 'avaliacoes']) await sb.from(t).delete().eq('solicitacao_id', s.id);
  await sb.from('solicitacoes').delete().eq('id', s.id); await sb.from('veiculos').delete().eq('id', v.id);
  await sb.from('funcionarios').delete().eq('id', func.id);
  await sb.from('agenda').delete().eq('oficina_id', of.id); await sb.from('comissao_config').delete().eq('oficina_id', of.id); await sb.from('oficinas').delete().eq('id', of.id);
  for (const u of [cli, dono, mec]) { await sb.from('notificacoes').delete().eq('profile_id', u.id); await sb.from('profiles').delete().eq('id', u.id); await sb.auth.admin.deleteUser(u.id); }
}
console.log(falhas ? `${falhas} FALHA(S)` : 'TUDO OK');
