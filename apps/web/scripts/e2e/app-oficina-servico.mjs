// E2E LOCAL do P1 do app da oficina (28/11): Hoje + servico do carro (Chegou -> etapas -> pronto -> Entregar, Nao veio,
// notas internas, trocar mecanico). Documentos/Analises/app_oficina_2026-11-27/PLANO_CICLO_COMPLETO.md
//  A) API com o token Bearer e as MESMAS leituras/escritas que o app faz (apps/mobile/lib/servico-api.ts,
//     components/oficina/{FolhaChegou,FolhaEtapa,FolhaEntregar,FolhaNaoVeio,NotasInternas,TrocarMecanico}.tsx):
//     leitura da agenda (dona e mecanico, RLS), check-in futuro -> CHECKIN_FUTURO -> antecipar, mecanico + posto,
//     CONFLITO_POSTO, admin escolhendo mecanico (ignorado), etapas pelo MECANICO (dono 28/11) com observacao visivel
//     ao motorista, etapa repetida, nota interna do mecanico + aviso a dona, atribuir (so a dona), pronto com
//     endereco no aviso, Entregar (admin), entrega repetida = 409, Nao veio (so a dona; janela aberta = 409).
//  B) Tela do app web (APP, padrao http://localhost:8090, export com o P1): aba Hoje e /servico/<id> em 6 idiomas a
//     360 e 412, sem chave crua; Voltar x N depois da entrega nao mostra acao. Sem o app web no ar, B e PULADA.
// So banco LOCAL (para se nao for). E-mails do teste local vao para a pasta do site de teste (sem Resend).
//   SITE=http://localhost:3100 APP=http://localhost:8090 node app-oficina-servico.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
const APP = process.env.APP || 'http://localhost:8090';
if (!/localhost|127.0.0.1/.test(SITE) || !/localhost|127.0.0.1/.test(APP)) throw new Error('TESTE LOCAL: SITE/APP precisam ser locais');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MOB = path.resolve(AQUI, '../../../mobile/i18n/locales');
const OUT = path.resolve(AQUI, '../../../../resultados/app-oficina-servico');
fs.mkdirSync(OUT, { recursive: true });
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const tx = (l) => {
  const j = JSON.parse(fs.readFileSync(`${MOB}/${l}.json`, 'utf8'));
  for (const ns of fs.readdirSync(MOB, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
    const f = `${MOB}/${ns}/${l}.json`; if (fs.existsSync(f)) j[ns] = { ...(j[ns] || {}), ...JSON.parse(fs.readFileSync(f, 'utf8')) };
  }
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], j) ?? `??${k}`).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
};
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const tag = crypto.randomBytes(3).toString('hex');
let falhas = 0, pulados = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${!c && x ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 260) : ''}`); };
const pular = (n, porque) => { pulados++; console.log(`PULADO ${n} - ${porque}`); };
const contas = [], sols = [], ofs = [];
const ip = () => `10.58.${crypto.randomInt(0, 250)}.${crypto.randomInt(1, 250)}`;
const dia = (n) => new Date(Date.now() + n * 86400e3).toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' });
const diaUtil = (desde) => { let n = desde; while ([0, 6].includes(new Date(`${dia(n)}T12:00:00Z`).getUTCDay())) n++; return n; };
const post = async (rota, token, corpo) => {
  const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'x-real-ip': ip() }, body: JSON.stringify(corpo) });
  return { status: r.status, d: await r.json().catch(() => ({})) };
};
const conta = async (tipo, idioma = 'et') => {
  const email = `p1-${tipo}${contas.length}-${tag}@example.test`; const senha = `P1${tag}Senha9`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.push(data.user.id);
  await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `TESTE P1 ${tipo}${contas.length}`, email, idioma, telefone: '+372 5999 7102' });
  const a = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await a.auth.signInWithPassword({ email, password: senha });
  if (e2) throw new Error(e2.message);
  return { id: data.user.id, a, token: s.session.access_token, email, senha };
};
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]).concat([['sab', { aberto: false }], ['dom', { aberto: false }]]));
// o mesmo select do app (lib/servico-api.ts SELECT_AGENDA)
const SELECT_AGENDA = '*, solicitacao:solicitacoes(*, veiculo:veiculos(*)), funcionario:funcionarios(*, profile:profiles(nome, email)), etapas:manutencao_etapas(*, funcionario:funcionarios(*, profile:profiles(nome))), ocupacoes:posto_ocupacoes(*)';

try {
  const dono = await conta('oficina'); const cli = await conta('cliente');
  const { data: of, error: eOf } = await sb.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `P1 Töökoda ${tag}`, endereco: 'Pärnu mnt 10', cidade: 'Tallinn', estado: 'Harju', cep: '10148', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 50, horario_funcionamento: HORARIO }).select('id').single();
  if (eOf) throw new Error(eOf.message);
  ofs.push(of.id);
  const mec = await conta('oficina'); const adm = await conta('oficina');
  const { data: fMec } = await sb.from('funcionarios').insert({ oficina_id: of.id, profile_id: mec.id, nome: 'Mehaanik P1', cargo: 'mecanico', ativo: true }).select('id').single();
  await sb.from('funcionarios').insert({ oficina_id: of.id, profile_id: adm.id, nome: 'Admin P1', cargo: 'admin', ativo: true });
  const boxes = [];
  for (const [nome, ordem] of [['Tõstuk 1', 1], ['Tõstuk 2', 2]]) {
    const { data: bx, error: eB } = await sb.from('oficina_boxes').insert({ oficina_id: of.id, nome, tipo: 'elevador', ativo: true, ordem }).select('id, nome').single();
    if (eB) throw new Error('oficina_boxes: ' + eB.message);
    boxes.push(bx);
  }
  const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018', placa: `P1${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const aceito = async () => {
    const { data: s } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: v.id, tipo: 'mecanica', descricao: `P1 test ${tag}`, urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', status: 'em_orcamento' }).select('id, numero').single();
    sols.push(s.id);
    const { data: o } = await sb.from('orcamentos').insert({ solicitacao_id: s.id, oficina_id: of.id, valor_total: 200, prazo_dias: 2, validade: dia(20), status: 'enviado' }).select('id').single();
    const n = diaUtil(3);
    const { data: slot } = await sb.from('orcamento_disponibilidade').insert({ orcamento_id: o.id, data_checkin: dia(n), turno: 'manha', hora_inicio: '09:00', hora_fim: '11:00', data_previsao_entrega: dia(n + 2) }).select('id').single();
    const r = await post('/api/aceitar-orcamento', cli.token, { orcamentoId: o.id, slotId: slot.id });
    if (r.status !== 200) throw new Error(`aceitar ${r.status} ${JSON.stringify(r.d)}`);
    const { data: ag } = await sb.from('agenda').select('id').eq('solicitacao_id', s.id).eq('oficina_id', of.id).eq('status', 'agendado').single();
    return { sol: s, ag: ag.id };
  };

  // ================= A) API =================
  const c1 = await aceito();
  // leitura do Hoje: dona e mecanico (RLS 010) com o mesmo select do app; nome do cliente liberado pelo aceite
  const { data: lDona, error: eL } = await dono.a.from('agenda').select(SELECT_AGENDA).eq('oficina_id', of.id);
  ok('A0 dona le a agenda com o select do app', !eL && (lDona || []).some((e) => e.id === c1.ag), eL?.message);
  const { data: lMec, error: eLm } = await mec.a.from('agenda').select(SELECT_AGENDA).eq('oficina_id', of.id);
  // 123 (Fable M-1, 29/11): o mecanico so le a agenda dos carros DELE - antes da atribuicao nao ve o c1
  ok('A0 mecanico NAO le a agenda de carro que nao e dele (123)', !eLm && !(lMec || []).some((e) => e.id === c1.ag), eLm?.message);
  const { data: res } = await dono.a.rpc('resumo_clientes_pedidos', { p_sols: [c1.sol.id] });
  ok('A0 nome do cliente pelo resumo (pedido aceito)', (res || [])[0]?.nome === `TESTE P1 cliente2`, JSON.stringify(res));

  // check-in de carro marcado para outro dia: pergunta, depois antecipa com mecanico + posto
  let r = await post('/api/servico', dono.token, { acao: 'checkin', eventoId: c1.ag, antecipar: false, funcionarioId: fMec.id, boxId: boxes[0].id });
  ok('A1 Chegou antes do dia -> 409 CHECKIN_FUTURO', r.status === 409 && r.d.codigo === 'CHECKIN_FUTURO', JSON.stringify(r.d));
  r = await post('/api/servico', dono.token, { acao: 'checkin', eventoId: c1.ag, antecipar: true, funcionarioId: fMec.id, boxId: boxes[0].id, observacao: 'Kriimustus uksel' });
  const { data: ag1 } = await sb.from('agenda').select('status, funcionario_id, box_id').eq('id', c1.ag).single();
  ok('A1 antecipar -> em_andamento com mecanico e posto', r.status === 200 && ag1.status === 'em_andamento' && ag1.funcionario_id === fMec.id && ag1.box_id === boxes[0].id, `${r.status} ${JSON.stringify(ag1)}`);
  { const { data: lMec2, error: eLm2 } = await mec.a.from('agenda').select(SELECT_AGENDA).eq('oficina_id', of.id);
    ok('A1 mecanico le a agenda do carro dele com o select do app (123)', !eLm2 && (lMec2 || []).some((e) => e.id === c1.ag), eLm2?.message); }
  const { data: s1 } = await sb.from('solicitacoes').select('status').eq('id', c1.sol.id).single();
  ok('A1 o pedido do motorista passa a em_andamento', s1.status === 'em_andamento', s1.status);
  const { data: n1 } = await sb.from('notificacoes').select('tipo').eq('profile_id', cli.id).eq('tipo', 'servico_atualizado');
  ok('A1 motorista recebe o aviso "carro chegou"', (n1 || []).length >= 1);
  r = await post('/api/servico', dono.token, { acao: 'checkin', eventoId: c1.ag, antecipar: true });
  ok('A1 Chegou de novo -> 409 CHECKIN_JA_FEITO', r.status === 409 && r.d.codigo === 'CHECKIN_JA_FEITO', JSON.stringify(r.d));

  // segundo carro hoje: posto ocupado; o admin escolhendo mecanico e ignorado (so a dona atribui - P0)
  const c2 = await aceito();
  await sb.from('agenda').update({ data_inicio: new Date(Date.now() - 3600e3).toISOString(), checkin_ate: new Date(Date.now() + 3600e3).toISOString() }).eq('id', c2.ag);
  r = await post('/api/servico', adm.token, { acao: 'checkin', eventoId: c2.ag, antecipar: false, funcionarioId: fMec.id, boxId: boxes[0].id });
  ok('A2 posto ocupado -> 409 CONFLITO_POSTO', r.status === 409 && r.d.codigo === 'CONFLITO_POSTO', JSON.stringify(r.d));
  r = await post('/api/servico', adm.token, { acao: 'checkin', eventoId: c2.ag, antecipar: false, funcionarioId: fMec.id, boxId: boxes[1].id });
  const { data: ag2 } = await sb.from('agenda').select('status, funcionario_id, box_id').eq('id', c2.ag).single();
  ok('A2 admin faz o check-in no outro posto; mecanico escolhido por ele e ignorado', r.status === 200 && ag2.status === 'em_andamento' && ag2.box_id === boxes[1].id && ag2.funcionario_id !== fMec.id, `${r.status} ${JSON.stringify(ag2)}`);

  // etapas pelo MECANICO (dono 28/11), observacao visivel ao motorista, repetida ignorada
  r = await post('/api/servico', mec.token, { acao: 'etapa', eventoId: c1.ag, status: 'diagnostico', observacao: 'Pidurid kontrollitud' });
  ok('A3 mecanico grava etapa (200)', r.status === 200 && !r.d.repetida, JSON.stringify(r.d));
  r = await post('/api/servico', mec.token, { acao: 'etapa', eventoId: c1.ag, status: 'diagnostico', observacao: 'Pidurid kontrollitud' });
  ok('A3 mesma etapa em seguida -> repetida (nao grava de novo)', r.status === 200 && r.d.repetida === true, JSON.stringify(r.d));
  const { data: etCli } = await cli.a.from('manutencao_etapas').select('status, observacao').eq('agenda_id', c1.ag);
  ok('A3 motorista ve a etapa com a observacao', (etCli || []).some((e) => e.status === 'diagnostico' && e.observacao === 'Pidurid kontrollitud') && (etCli || []).filter((e) => e.status === 'diagnostico').length === 1, JSON.stringify(etCli));
  r = await post('/api/servico', mec.token, { acao: 'etapa', eventoId: c1.ag, status: 'xyz' });
  ok('A3 etapa invalida -> 400', r.status === 400, `${r.status}`);

  // notas internas pelo MECANICO + aviso a dona (como components/oficina/NotasInternas.tsx)
  const { data: nota, error: eN } = await mec.a.from('veiculo_notas_internas').insert({ agenda_id: c1.ag, oficina_id: of.id, remetente_id: mec.id, texto: 'Vaja uusi klotse' }).select('*, remetente:profiles!veiculo_notas_internas_remetente_id_fkey(nome)').maybeSingle();
  ok('A4 mecanico escreve nota interna (RLS 020)', !eN && !!nota?.id && !!nota.remetente?.nome, eN?.message);
  const { error: eAv } = await mec.a.from('notificacoes').insert({ profile_id: dono.id, tipo: 'nota_interna_veiculo', titulo: 'Uus sisemärkus', mensagem: 'x', dados: { agenda_id: c1.ag } });
  ok('A4 aviso nota_interna_veiculo para a dona (RLS 074)', !eAv, eAv?.message);
  const { data: notasDona } = await dono.a.from('veiculo_notas_internas').select('id').eq('agenda_id', c1.ag);
  ok('A4 dona le a nota', (notasDona || []).some((x) => x.id === nota?.id));
  const { data: notasCli } = await cli.a.from('veiculo_notas_internas').select('id').eq('agenda_id', c1.ag);
  ok('A4 motorista NAO le a nota interna', (notasCli || []).length === 0, JSON.stringify(notasCli));

  // trocar mecanico: so a dona
  r = await post('/api/servico', adm.token, { acao: 'atribuir', eventoId: c2.ag, funcionarioId: fMec.id });
  ok('A5 admin nao troca o mecanico (403)', r.status === 403, `${r.status}`);
  r = await post('/api/servico', mec.token, { acao: 'atribuir', eventoId: c2.ag, funcionarioId: fMec.id });
  ok('A5 mecanico nao troca o mecanico (403)', r.status === 403, `${r.status}`);
  r = await post('/api/servico', dono.token, { acao: 'atribuir', eventoId: c2.ag, funcionarioId: fMec.id });
  const { data: ag2b } = await sb.from('agenda').select('funcionario_id').eq('id', c2.ag).single();
  ok('A5 dona troca o mecanico', r.status === 200 && ag2b.funcionario_id === fMec.id, `${r.status} ${JSON.stringify(ag2b)}`);

  // pronto -> aviso com endereco; entregar (admin); repetir = 409
  r = await post('/api/servico', mec.token, { acao: 'etapa', eventoId: c1.ag, status: 'concluido', observacao: '' });
  const { data: nPr } = await sb.from('notificacoes').select('mensagem').eq('profile_id', cli.id).eq('tipo', 'servico_atualizado').order('created_at', { ascending: false }).limit(1);
  ok('A6 pronto -> aviso com o endereco da oficina', r.status === 200 && /Pärnu mnt 10/.test(nPr?.[0]?.mensagem || ''), nPr?.[0]?.mensagem);
  r = await post('/api/confirmar-entrega', adm.token, { eventoId: c1.ag });
  const { data: ag1e } = await sb.from('agenda').select('status').eq('id', c1.ag).single();
  const { data: s1e } = await sb.from('solicitacoes').select('status').eq('id', c1.sol.id).single();
  ok('A6 admin entrega -> agenda concluido, pedido concluida', r.status === 200 && ag1e.status === 'concluido' && s1e.status === 'concluida', `${r.status} ${ag1e.status} ${s1e.status}`);
  const { data: nC } = await sb.from('notificacoes').select('tipo').eq('profile_id', cli.id).eq('tipo', 'servico_concluido');
  ok('A6 motorista recebe servico_concluido', (nC || []).length >= 1);
  r = await post('/api/confirmar-entrega', dono.token, { eventoId: c1.ag });
  ok('A6 entregar de novo (Voltar x N) -> 409 NAO_EM_SERVICO', r.status === 409 && r.d.codigo === 'NAO_EM_SERVICO', JSON.stringify(r.d));
  r = await post('/api/servico', mec.token, { acao: 'etapa', eventoId: c1.ag, status: 'em_execucao' });
  ok('A6 etapa depois da entrega -> 409 SEM_CHECKIN', r.status === 409 && r.d.codigo === 'SEM_CHECKIN', JSON.stringify(r.d));

  // Nao veio: janela aberta = 409; admin = 403; dona = ok
  const c3 = await aceito();
  await sb.from('agenda').update({ data_inicio: new Date(Date.now() - 26 * 3600e3).toISOString(), checkin_ate: new Date(Date.now() + 3600e3).toISOString() }).eq('id', c3.ag);
  r = await post('/api/registrar-no-show', dono.token, { agendaId: c3.ag });
  ok('A7 janela de chegada ainda aberta -> 409 JANELA_NAO_ACABOU', r.status === 409 && r.d.codigo === 'JANELA_NAO_ACABOU', JSON.stringify(r.d));
  await sb.from('agenda').update({ checkin_ate: new Date(Date.now() - 24 * 3600e3).toISOString() }).eq('id', c3.ag);
  r = await post('/api/registrar-no-show', adm.token, { agendaId: c3.ag });
  ok('A7 admin nao registra Nao veio (403 - so a dona)', r.status === 403, `${r.status}`);
  r = await post('/api/registrar-no-show', dono.token, { agendaId: c3.ag });
  const { data: s3 } = await sb.from('solicitacoes').select('status').eq('id', c3.sol.id).single();
  const { data: o3 } = await sb.from('orcamentos').select('status').eq('solicitacao_id', c3.sol.id).single();
  ok('A7 dona registra Nao veio -> pedido no_show, orcamento volta a enviado (Mandar novas datas)', r.status === 200 && s3.status === 'no_show' && o3.status === 'enviado', `${r.status} ${s3.status} ${o3.status}`);

  // ================= B) Tela do app web =================
  const appNoAr = await fetch(APP, { signal: AbortSignal.timeout(4000) }).then((x) => x.ok).catch(() => false);
  if (!appNoAr) pular('B tela do app web', `${APP} fora do ar (servir o export do app com o P1 e rodar de novo)`);
  else {
    const { chromium } = req('playwright-core');
    const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
    try {
      for (const largura of [360, 412]) for (const l of IDIOMAS) {
        const T = tx(l);
        await sb.from('profiles').update({ idioma: l }).eq('id', dono.id);
        // o app usa a lingua do APARELHO (expo-localization), nao profiles.idioma: o contexto do navegador leva a lingua
        // (28/11, S-08: antes so "it" passava, a lingua do Chromium daqui)
        const INTL = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };
        const c = await browser.newContext({ viewport: { width: largura, height: 800 }, isMobile: true, hasTouch: true, locale: INTL[l] });
        const p = await c.newPage();
        await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
        await p.locator('input[type="email"], input[autocomplete="email"]').locator('visible=true').first().fill(dono.email);
        await p.locator('input[type="password"]').locator('visible=true').first().fill(dono.senha);
        await p.keyboard.press('Enter'); await p.waitForTimeout(5000);
        await p.goto(`${APP}/hoje`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
        const corpo = await p.innerText('body');
        ok(`B ${l} ${largura}: Hoje sem chave crua`, !/servico\.\w+|\?\?/.test(corpo), corpo.match(/servico\.\w+|\?\?\S+/)?.[0]);
        ok(`B ${l} ${largura}: titulo do Hoje`, corpo.includes(T('servico.titulo')));
        const sobra = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        ok(`B ${l} ${largura}: sem rolagem lateral`, sobra <= 1, `${sobra}px`);
        await p.goto(`${APP}/servico/${c1.ag}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
        const srv = await p.innerText('body');
        ok(`B ${l} ${largura}: servico entregue mostra "${T('servico.estado_entregue')}" e nenhuma acao`, srv.includes(T('servico.estado_entregue')) && (await p.locator('[data-testid="servico-chegou"],[role="button"][data-testid="servico-etapa"],[data-testid="servico-entregar"]').count()) === 0);
        // ("servico-etapa" tambem e o testID das linhas do historico: so o BOTAO conta como acao - 28/11, S-08)
        ok(`B ${l} ${largura}: etapa com a observacao e nota interna`, srv.includes('Pidurid kontrollitud') && srv.includes('Vaja uusi klotse'));
        if (l === 'et') await p.screenshot({ path: path.join(OUT, `servico-${largura}.png`), fullPage: true });
        for (let i = 0; i < 3; i++) { await p.goBack().catch(() => {}); await p.waitForTimeout(500); }
        ok(`B ${l} ${largura}: Voltar x3 sem folha de entrega aberta`, (await p.locator('[data-testid="folha-entregar"]').count()) === 0);
        await c.close();
      }
    } finally { await browser.close(); }
  }
} catch (e) { falhas++; console.log('FALHA parou:', String(e.stack).slice(0, 700)); }
finally {
  for (const sid of sols) {
    const { data: ags } = await sb.from('agenda').select('id').eq('solicitacao_id', sid);
    for (const a of ags || []) for (const t of ['manutencao_etapas', 'agenda_historico', 'posto_ocupacoes', 'veiculo_notas_internas']) await sb.from(t).delete().eq('agenda_id', a.id);
    await sb.from('agenda').delete().eq('solicitacao_id', sid);
    const { data: orcs } = await sb.from('orcamentos').select('id').eq('solicitacao_id', sid);
    for (const x of orcs || []) for (const t of ['orcamento_itens', 'orcamento_disponibilidade', 'comissao_lancamento', 'orcamento_revisoes', 'orcamento_pedido_datas']) await sb.from(t).delete().eq('orcamento_id', x.id);
    for (const t of ['mensagens', 'avaliacoes']) await sb.from(t).delete().eq('solicitacao_id', sid);
    await sb.from('orcamentos').delete().eq('solicitacao_id', sid);
    await sb.from('solicitacoes').delete().eq('id', sid);
  }
  for (const oid of ofs) { for (const t of ['funcionarios', 'agenda', 'oficina_boxes', 'comissao_config']) await sb.from(t).delete().eq('oficina_id', oid); await sb.from('oficinas').delete().eq('id', oid); }
  for (const id of contas) { await sb.from('veiculos').delete().eq('profile_id', id); await sb.from('notificacoes').delete().eq('profile_id', id); await sb.from('profiles').delete().eq('id', id); await sb.auth.admin.deleteUser(id); }
  console.log(falhas ? `\n${falhas} FALHA(S)${pulados ? `, ${pulados} parte(s) pulada(s)` : ''}` : `\nTUDO OK${pulados ? ` (${pulados} parte(s) pulada(s))` : ''}`);
  process.exit(falhas ? 1 : 0);
}
