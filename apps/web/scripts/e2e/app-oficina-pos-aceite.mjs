// E2E LOCAL do P2 do app da oficina (28/11): depois do aceite - revisao de itens/valor, mudar data (pedir / ja
// combinei), cancelar agendamento, responder novas datas (079). Documentos/Analises/app_oficina_2026-11-27/PLANO_CICLO_COMPLETO.md
//  A) API com o token Bearer, exatamente as chamadas que o app faz (apps/mobile/components/oficina/*, app/revisao/[id].tsx):
//     revisao -> o motorista aprova -> valor muda; 2a revisao pendente = 409; depois da entrega = 409;
//     mudar data pedindo -> o motorista aceita; ja combinei -> vale na hora -> o motorista contesta; mesmo dia so combinado;
//     cancelar -> pedido reaberto e o orcamento da outra oficina volta; novas datas: confirmar a sugestao e mandar outras;
//     mecanico recusado.
//  B) Tela do app web (APP, padrao http://localhost:8090, export do app com o P2): /revisao/<id> (escolha, itens,
//     enviar, Voltar x N nao reabre o formulario), mudar data pela tela, botoes no pedido (encaixe do P0), 6 idiomas
//     a 360 e 412 sem chave crua. Sem o app web no ar (ou export antigo sem o P2) a parte B e PULADA e dito porque.
// So banco LOCAL (para se nao for). E-mails do teste local vao para a pasta do site de teste (sem Resend).
//   SITE=http://localhost:3100 APP=http://localhost:8090 node app-oficina-pos-aceite.mjs <apps/web/.env.local>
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
const OUT = path.resolve(AQUI, '../../../../resultados/app-oficina-pos-aceite');
fs.mkdirSync(OUT, { recursive: true });
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
// textos do app: locale principal + pasta do pacote posAceite (merge raso, como i18n/pacotes.ts)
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
const ip = () => `10.57.${crypto.randomInt(0, 250)}.${crypto.randomInt(1, 250)}`;
const dia = (n) => new Date(Date.now() + n * 86400e3).toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' });
const diaUtil = (desde) => { let n = desde; while ([0, 6].includes(new Date(`${dia(n)}T12:00:00Z`).getUTCDay())) n++; return n; };
const post = async (rota, token, corpo) => {
  const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'x-real-ip': ip() }, body: JSON.stringify(corpo) });
  return { status: r.status, d: await r.json().catch(() => ({})) };
};
const conta = async (tipo, idioma = 'et') => {
  const email = `p2-${tipo}${contas.length}-${tag}@example.test`; const senha = `P2${tag}Senha9`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.push(data.user.id);
  await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `TESTE P2 ${tipo}`, email, idioma, telefone: '+372 5999 7101' });
  const a = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await a.auth.signInWithPassword({ email, password: senha });
  if (e2) throw new Error(e2.message);
  return { id: data.user.id, a, token: s.session.access_token, email, senha };
};
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]).concat([['sab', { aberto: false }], ['dom', { aberto: false }]]));
const oficinaDe = async (dono, nome) => {
  const { data, error } = await sb.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `${nome} ${tag}`, endereco: 'Pärnu mnt 10', cidade: 'Tallinn', estado: 'Harju', cep: '10148', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 50, horario_funcionamento: HORARIO, almoco_inicio: '12:00', almoco_fim: '13:00' }).select('id').single();
  if (error) throw new Error(error.message);
  ofs.push(data.id); return data.id;
};
const novaSol = async (cli, vId, extra = {}) => {
  const { data, error } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: vId, tipo: 'mecanica', descricao: `P2 test ${tag}`, urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', status: 'em_orcamento', preferencia_horario: { v: 1, dias: [2, 4], partes: ['tarde'], opcao: null }, ...extra }).select('id, numero').single();
  if (error) throw new Error(error.message);
  sols.push(data.id); return data;
};
const orcamento = async (solId, ofId, { valor = 300, slots = [[diaUtil(3), '09:00', '11:00']], status = 'enviado', validade = dia(20) } = {}) => {
  const { data: o, error } = await sb.from('orcamentos').insert({ solicitacao_id: solId, oficina_id: ofId, valor_total: valor, prazo_dias: 2, validade, status }).select('id').single();
  if (error) throw new Error(error.message);
  await sb.from('orcamento_itens').insert({ orcamento_id: o.id, descricao: 'Piduriklotsid', tipo: 'peca', quantidade: 1, valor_unitario: valor, valor_total: valor });
  const ids = [];
  for (const [n, ini, fim] of slots) {
    const { data: s } = await sb.from('orcamento_disponibilidade').insert({ orcamento_id: o.id, data_checkin: dia(n), turno: ini < '12:00' ? 'manha' : 'tarde', hora_inicio: ini, hora_fim: fim, data_previsao_entrega: dia(n + 2) }).select('id').single();
    ids.push(s?.id);
  }
  return { id: o.id, slotIds: ids };
};
const agendaDe = async (solId, ofId) => (await sb.from('agenda').select('id, status, data_inicio, checkin_ate').eq('solicitacao_id', solId).eq('oficina_id', ofId).in('status', ['agendado', 'em_andamento']).maybeSingle()).data;

try {
  const dono = await conta('oficina'); const dono2 = await conta('oficina'); const cli = await conta('cliente');
  const of1 = await oficinaDe(dono, 'P2 Töökoda'); const of2 = await oficinaDe(dono2, 'P2 Teine');
  const mec = await conta('oficina');
  await sb.from('funcionarios').insert({ oficina_id: of1, profile_id: mec.id, nome: 'Mehaanik P2', cargo: 'mecanico', ativo: true });
  const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018', placa: `P2${tag.slice(0, 4).toUpperCase()}` }).select('id').single();

  // ================= A) API =================
  // A1 revisao de itens/valor
  const s1 = await novaSol(cli, v.id);
  const o1 = await orcamento(s1.id, of1);
  let r = await post('/api/aceitar-orcamento', cli.token, { orcamentoId: o1.id, slotId: o1.slotIds[0] });
  ok('preparo: o motorista aceita o orcamento', r.status === 200, JSON.stringify(r.d));
  const itensRev = [{ descricao: 'Piduriklotsid', tipo: 'peca', quantidade: 1, valor_unitario: 300 }, { descricao: 'Piduriketas', tipo: 'peca', quantidade: 1, valor_unitario: 120 }];
  // (a rota /api/orcamento-revisao aceita QUALQUER funcionario ativo, inclusive mecanico - o site e o app escondem a tela
  //  do mecanico; nao testado aqui para nao criar uma revisao pendente que trava o resto. Anotado no PROGRESSO 28/11.)
  r = await post('/api/orcamento-revisao', dono.token, { orcamentoId: o1.id, motivo: 'Ketas kulunud', prazoDias: 3, itens: [itensRev[0]] });
  ok('A1 mesmo valor -> 400 REVISAO_SEM_MUDANCA', r.status === 400 && r.d.codigo === 'REVISAO_SEM_MUDANCA', JSON.stringify(r.d));
  r = await post('/api/orcamento-revisao', dono.token, { orcamentoId: o1.id, motivo: 'Ketas kulunud', prazoDias: 3, itens: itensRev });
  const rev1 = r.d.revisaoId;
  ok('A1 revisao enviada (200)', r.status === 200 && !!rev1, JSON.stringify(r.d));
  r = await post('/api/orcamento-revisao', dono.token, { orcamentoId: o1.id, motivo: 'Veel midagi', itens: [...itensRev, { descricao: 'Vedelik', tipo: 'material', quantidade: 1, valor_unitario: 15 }] });
  ok('A1 2a revisao com uma pendente -> 409 REVISAO_PENDENTE', r.status === 409 && r.d.codigo === 'REVISAO_PENDENTE', JSON.stringify(r.d));
  const { data: nRev } = await sb.from('notificacoes').select('tipo').eq('profile_id', cli.id).eq('tipo', 'revisao_orcamento');
  ok('A1 motorista recebe o aviso revisao_orcamento', (nRev || []).length >= 1);
  r = await post('/api/orcamento-revisao/decidir', cli.token, { revisaoId: rev1, decisao: 'aprovar' });
  const { data: o1d } = await sb.from('orcamentos').select('valor_total, prazo_dias').eq('id', o1.id).single();
  ok('A1 motorista aprova -> valor 420 e prazo 3', r.status === 200 && Number(o1d.valor_total) === 420 && Number(o1d.prazo_dias) === 3, `${r.status} ${JSON.stringify(o1d)}`);

  // A2 mudar data: pedir -> o motorista aceita
  const ag1 = await agendaDe(s1.id, of1);
  const nd1 = diaUtil(5);
  r = await post('/api/orcamento-revisao/data', mec.token, { orcamentoId: o1.id, data: dia(nd1), hora_inicio: '13:00', hora_fim: '15:00', previsao: null, motivo: 'Osa hilineb', dataAtualServe: true, combinado: false });
  ok('A2 mecanico nao muda a data', r.status === 403 || r.status === 404, `${r.status}`);
  r = await post('/api/orcamento-revisao/data', dono.token, { orcamentoId: o1.id, data: dia(nd1), hora_inicio: '13:00', hora_fim: '15:00', previsao: dia(nd1 + 2), motivo: 'abc', dataAtualServe: true, combinado: false });
  ok('A2 motivo curto -> 400', r.status === 400, `${r.status}`);
  r = await post('/api/orcamento-revisao/data', dono.token, { orcamentoId: o1.id, data: dia(nd1), hora_inicio: '13:00', hora_fim: '15:00', previsao: dia(nd1 - 1), motivo: 'Osa hilineb', dataAtualServe: true, combinado: false });
  ok('A2 previsao antes da chegada -> 400 PREVISAO_ANTES_DA_DATA', r.status === 400 && r.d.codigo === 'PREVISAO_ANTES_DA_DATA', JSON.stringify(r.d));
  const diaAg = new Date(ag1.data_inicio).toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' });
  r = await post('/api/orcamento-revisao/data', dono.token, { orcamentoId: o1.id, data: diaAg, hora_inicio: '15:00', hora_fim: '17:00', motivo: 'Samal paeval', dataAtualServe: true, combinado: false });
  ok('A2 mesmo dia sem "ja combinei" -> 409 MESMO_DIA_SO_COMBINADO', r.status === 409 && r.d.codigo === 'MESMO_DIA_SO_COMBINADO', JSON.stringify(r.d));
  r = await post('/api/orcamento-revisao/data', dono.token, { orcamentoId: o1.id, data: dia(nd1), hora_inicio: '13:00', hora_fim: '15:00', previsao: dia(nd1 + 2), motivo: 'Osa hilineb', dataAtualServe: true, combinado: false });
  ok('A2 pedir ao cliente -> pendente (aplicada=false)', r.status === 200 && r.d.aplicada === false, JSON.stringify(r.d));
  r = await post('/api/orcamento-revisao/decidir', cli.token, { revisaoId: r.d.revisaoId, decisao: 'aprovar' });
  const ag1b = await agendaDe(s1.id, of1);
  ok('A2 motorista aceita -> agenda na nova data 13:00', r.status === 200 && new Date(ag1b.data_inicio).toLocaleString('sv-SE', { timeZone: 'Europe/Tallinn' }).startsWith(`${dia(nd1)} 13:00`), `${r.status} ${ag1b?.data_inicio}`);

  // A3 ja combinei -> vale na hora -> o motorista contesta (volta a anterior)
  const nd2 = diaUtil(nd1 + 1);
  r = await post('/api/orcamento-revisao/data', dono.token, { orcamentoId: o1.id, data: dia(nd2), hora_inicio: '09:00', hora_fim: '11:00', previsao: null, motivo: 'Helistasime', dataAtualServe: false, combinado: true });
  const revComb = r.d.revisaoId;
  const ag1c = await agendaDe(s1.id, of1);
  ok('A3 ja combinei -> aplicada e a agenda mudou', r.status === 200 && r.d.aplicada === true && new Date(ag1c.data_inicio).toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' }) === dia(nd2), JSON.stringify(r.d));
  r = await post('/api/orcamento-revisao/decidir', cli.token, { revisaoId: revComb, decisao: 'contestar' });
  const ag1d = await agendaDe(s1.id, of1);
  ok('A3 motorista "nao combinei" -> volta a data anterior', r.status === 200 && ag1d.data_inicio === ag1b.data_inicio, `${r.status} ${ag1d?.data_inicio} vs ${ag1b.data_inicio}`);
  // a contestada fica pendente para o cliente decidir; a oficina pode mandar outra (a nova substitui a pendente)

  // A4 cancelar: pedido reaberto, o orcamento da outra oficina volta
  const s2 = await novaSol(cli, v.id);
  const o2 = await orcamento(s2.id, of1);
  const o2b = await orcamento(s2.id, of2, { valor: 280 });
  r = await post('/api/aceitar-orcamento', cli.token, { orcamentoId: o2.id, slotId: o2.slotIds[0] });
  const { data: o2bAntes } = await sb.from('orcamentos').select('status, recusado_no_aceite').eq('id', o2b.id).single();
  ok('preparo A4: aceite recusa o da outra oficina', r.status === 200 && o2bAntes.status === 'recusado', `${r.status} ${JSON.stringify(o2bAntes)}`);
  const ag2 = await agendaDe(s2.id, of1);
  r = await post(`/api/agenda/${ag2.id}/cancelar`, dono.token, { motivo: 'abc' });
  ok('A4 motivo curto -> 400', r.status === 400, `${r.status}`);
  r = await post(`/api/agenda/${ag2.id}/cancelar`, mec.token, { motivo: 'Ei jõua teha' });
  ok('A4 mecanico nao cancela', r.status === 403 || r.status === 404, `${r.status}`);
  r = await post(`/api/agenda/${ag2.id}/cancelar`, dono.token, { motivo: 'Ei jõua teha' });
  const { data: s2d } = await sb.from('solicitacoes').select('status').eq('id', s2.id).single();
  const { data: o2bDepois } = await sb.from('orcamentos').select('status').eq('id', o2b.id).single();
  ok('A4 cancelado -> orcamentosDeVolta=1, pedido em_orcamento, outra oficina "enviado"', r.status === 200 && r.d.orcamentosDeVolta === 1 && s2d.status === 'em_orcamento' && o2bDepois.status === 'enviado', `${JSON.stringify(r.d)} ${s2d.status} ${o2bDepois.status}`);
  const { data: nCanc } = await sb.from('notificacoes').select('tipo').eq('profile_id', cli.id).eq('tipo', 'agendamento_cancelado_oficina');
  ok('A4 motorista recebe agendamento_cancelado_oficina', (nCanc || []).length === 1);
  r = await post(`/api/agenda/${ag2.id}/cancelar`, dono.token, { motivo: 'Ei jõua teha' });
  ok('A4 repetir o cancelamento -> 409 (Voltar x N nao repete)', r.status === 409, `${r.status}`);

  // A5 novas datas (079): o orcamento com as datas passadas; o motorista pede; a oficina confirma a sugestao
  const s3 = await novaSol(cli, v.id);
  const o3 = await orcamento(s3.id, of1, { slots: [[-2, '09:00', '11:00']] });
  const sug = diaUtil(4);
  r = await post(`/api/orcamento/${o3.id}/pedir-datas`, cli.token, { sugestoes: [{ data: dia(sug), turno: 'tarde' }], mensagem: 'Sobib pärastlõunal' });
  ok('preparo A5: motorista pede novas datas', r.status === 200, JSON.stringify(r.d));
  r = await post(`/api/orcamento/${o3.id}/novas-datas`, mec.token, { confirmar: 0 });
  ok('A5 mecanico nao responde', r.status === 403 || r.status === 404, `${r.status}`);
  r = await post(`/api/orcamento/${o3.id}/novas-datas`, dono.token, { confirmar: 0 });
  const { data: o3d } = await sb.from('orcamentos').select('status').eq('id', o3.id).single();
  const ag3 = await agendaDe(s3.id, of1);
  ok('A5 confirmar a sugestao -> orcamento aceito e agendado na tarde do dia', r.status === 200 && o3d.status === 'aceito' && !!ag3 && new Date(ag3.data_inicio).toLocaleString('sv-SE', { timeZone: 'Europe/Tallinn' }).startsWith(`${dia(sug)} 13:00`), `${r.status} ${o3d.status} ${ag3?.data_inicio}`);
  r = await post(`/api/orcamento/${o3.id}/novas-datas`, dono.token, { confirmar: 0 });
  ok('A5 responder de novo -> 409 (ja respondido)', r.status === 409, `${r.status} ${JSON.stringify(r.d)}`);
  // A6 mandar outras datas
  const s4 = await novaSol(cli, v.id);
  const o4 = await orcamento(s4.id, of1, { slots: [[-2, '09:00', '11:00']] });
  r = await post(`/api/orcamento/${o4.id}/pedir-datas`, cli.token, { sugestoes: [{ data: dia(diaUtil(4)), turno: 'manha' }] });
  const outra = diaUtil(6);
  r = await post(`/api/orcamento/${o4.id}/novas-datas`, dono.token, { horarios: [{ data: dia(outra), turno: 'manha', hora_inicio: '10:00', hora_fim: '12:00', previsao: dia(outra + 2) }] });
  const { data: disp4 } = await sb.from('orcamento_disponibilidade').select('data_checkin, hora_inicio').eq('orcamento_id', o4.id).eq('data_checkin', dia(outra));
  const { data: ped4 } = await sb.from('orcamento_pedido_datas').select('status').eq('orcamento_id', o4.id);
  ok('A6 mandar outras datas -> horario novo e pedido respondido', r.status === 200 && (disp4 || []).length === 1 && (ped4 || []).every((p) => p.status !== 'pendente'), `${r.status} ${JSON.stringify(r.d)} ${JSON.stringify(ped4)}`);

  // A7 depois da entrega a revisao e recusada
  await post('/api/servico', dono.token, { acao: 'checkin', eventoId: ag1d.id, antecipar: true });
  r = await post('/api/confirmar-entrega', dono.token, { eventoId: ag1d.id });
  ok('preparo A7: check-in + entrega', r.status === 200, `${r.status} ${JSON.stringify(r.d)}`);
  r = await post('/api/orcamento-revisao', dono.token, { orcamentoId: o1.id, motivo: 'Peale üleandmist', itens: [{ descricao: 'X', tipo: 'outro', quantidade: 1, valor_unitario: 999 }] });
  ok('A7 revisao depois da entrega -> 409 SERVICO_ENCERRADO', r.status === 409 && r.d.codigo === 'SERVICO_ENCERRADO', JSON.stringify(r.d));

  // ================= B) tela do app web =================
  const appNoAr = await fetch(APP).then((x) => x.ok).catch(() => false);
  if (!appNoAr) {
    pular('B (telas do app)', `app web fora do ar em ${APP}: rode o export do app (servir-app-web.mjs) e repita`);
  } else {
    const { chromium } = req('playwright-core');
    const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
    try {
      const s5 = await novaSol(cli, v.id);
      const o5 = await orcamento(s5.id, of1);
      await post('/api/aceitar-orcamento', cli.token, { orcamentoId: o5.id, slotId: o5.slotIds[0] });
      const entrar = async (largura, idioma) => {
        await sb.from('profiles').update({ idioma }).eq('id', dono.id);
        const c = await browser.newContext({ viewport: { width: largura, height: 800 }, isMobile: true, hasTouch: true, locale: idioma });
        const p = await c.newPage(); const erros = [];
        p.on('pageerror', (e) => erros.push(e.message));
        p.on('dialog', (d) => d.accept().catch(() => {}));
        await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
        for (const T of [tx(idioma), tx('pt'), tx('et'), tx('en')]) {
          const campo = p.getByLabel(T('auth.email'), { exact: true }).locator('visible=true');
          if (await campo.count()) {
            await campo.first().fill(dono.email);
            await p.getByLabel(T('auth.senha'), { exact: true }).locator('visible=true').first().fill(dono.senha);
            await p.getByText(T('auth.entrar'), { exact: true }).locator('visible=true').last().click();
            break;
          }
        }
        await p.waitForTimeout(4500);
        return { c, p, erros };
      };
      const cru = (texto) => texto.match(/\b(posAceite|oficina|oficinaApp)\.[a-zA-Z_]+/);
      // B1 revisao pela tela (et, 390)
      {
        const { c, p, erros } = await entrar(390, 'et');
        const T = tx('et');
        await p.goto(`${APP}/revisao/${o5.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
        if (await p.getByTestId('tela-em-preparo').count()) {
          pular('B (telas do app)', 'o export do app web e anterior ao P2 (tela-em-preparo em /revisao): gere o export de novo e repita');
          await c.close();
        } else {
          ok('B1 /revisao: escolha "data ou itens" antes do check-in', (await p.getByTestId('escolha-mudanca').count()) === 1, (await p.innerText('body')).slice(0, 300));
          await p.getByTestId('opcao-mudar-valor').click(); await p.waitForTimeout(500);
          ok('B1 formulario com o item do orcamento aceito', (await p.getByTestId('rv-item-desc-0').inputValue()) === 'Piduriklotsid');
          await p.getByTestId('rv-adicionar-item').click();
          await p.getByTestId('rv-item-desc-1').fill('Piduriketas');
          await p.getByTestId('rv-item-valor-1').fill('120');
          ok('B1 selo "Uus" no item novo e total de -> para', (await p.getByTestId('rv-item-1-novo').count()) === 1 && (await p.getByTestId('rv-total').innerText()).includes('420'), await p.getByTestId('rv-total').innerText());
          await p.getByTestId('rv-enviar').click(); await p.waitForTimeout(800);
          ok('B1 sem motivo -> erro na tela, nada gravado', (await p.getByTestId('rv-erro').innerText()).includes(T('posAceite.rv_motivoRevisaoObrigatorio')));
          await p.getByTestId('rv-motivo').fill('Ketas kulunud, vaja vahetada');
          await p.getByTestId('rv-enviar').click(); await p.waitForTimeout(3500);
          const { data: revs5 } = await sb.from('orcamento_revisoes').select('id, valor_novo, status').eq('orcamento_id', o5.id);
          ok('B1 enviada: tela "saadetud" e 1 revisao pendente de 420', (await p.getByTestId('revisao-enviada').count()) === 1 && (revs5 || []).length === 1 && Number(revs5[0].valor_novo) === 420, JSON.stringify(revs5));
          await p.screenshot({ path: path.join(OUT, 'revisao_enviada_et_390.png') });
          // Voltar x N: nunca reabre o formulario nem repete o envio
          for (let i = 0; i < 3; i++) { await p.goBack().catch(() => {}); await p.waitForTimeout(700); }
          await p.goto(`${APP}/revisao/${o5.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
          const { data: revs5b } = await sb.from('orcamento_revisoes').select('id').eq('orcamento_id', o5.id);
          ok('B1 reabrir: "aguardando o cliente", sem formulario, sem 2a revisao', (await p.getByTestId('revisao-aguardando').count()) === 1 && (await p.getByTestId('form-revisao').count()) === 0 && (revs5b || []).length === 1);
          // o motorista aprova; a tela volta a oferecer a escolha e mostra a ultima aprovada
          await post('/api/orcamento-revisao/decidir', cli.token, { revisaoId: revs5[0].id, decisao: 'aprovar' });
          await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
          ok('B1 depois de aprovada: "viimane muudatus ... kinnitas" + escolha', (await p.getByTestId('revisao-decidida-aprovada').count()) === 1 && (await p.getByTestId('escolha-mudanca').count()) === 1);
          // B2 mudar data pela tela (pedir ao cliente)
          await p.getByTestId('opcao-mudar-data').click(); await p.waitForTimeout(500);
          await p.getByTestId('md-enviar').click(); await p.waitForTimeout(400);
          ok('B2 sem dia -> "vali uus paev"', (await p.getByTestId('md-erro-sem-data').count()) === 1);
          // sem os pontos "md-dia-preferido-" e sem o dia ja agendado (mesmo dia + "serve-sim" e recusado de proposito: MESMO_DIA_SO_COMBINADO)
          const diaBtn = p.locator(`[data-testid^="md-dia-"]:not([data-testid*="preferido"]):not([data-testid="md-dia-${dia(diaUtil(3))}"])`).locator("visible=true");
          // calendario do mes (dono 29/11, ponto 3): no fim do mes os dias livres estao no mes seguinte (‹ ›)
          if ((await diaBtn.count()) <= 3 && (await p.getByTestId('md-mes-seguinte').count())) { await p.getByTestId('md-mes-seguinte').click(); await p.waitForTimeout(300); }
          const nDias = await diaBtn.count();
          ok('B2 dias oferecidos (sem sabado/domingo) e ponto azul nos dias do motorista (ter/qui)', nDias > 3 && (await p.locator('[data-testid^="md-dia-preferido-"]').count()) > 0);
          await diaBtn.nth(Math.min(3, nDias - 1)).click(); await p.waitForTimeout(300);
          await p.locator('[data-testid^="md-faixa-"]').locator('visible=true').first().click(); await p.waitForTimeout(300);
          await p.getByTestId('md-motivo').fill('Osa saabub hiljem');
          await p.getByTestId('serve-sim').click();
          await p.getByTestId('md-enviar').click(); await p.waitForTimeout(3500);
          const { data: revData } = await sb.from('orcamento_revisoes').select('status, tipo').eq('orcamento_id', o5.id).eq('tipo', 'data');
          ok('B2 proposta de data enviada pela tela (pendente)', (await p.getByTestId('nova-data-enviada').count()) === 1 && (revData || []).some((x) => x.status === 'pendente'), JSON.stringify(revData));
          ok('B1/B2 sem chave crua e sem erro JS', !cru(await p.innerText('body')) && !erros.length, erros.slice(0, 2).join(' | '));
          await c.close();

          // B3 botoes no pedido (encaixe do P0 em app/pedido-oficina/[id].tsx)
          const { c: c3, p: p3 } = await entrar(390, 'et');
          await p3.goto(`${APP}/pedido-oficina/${s5.id}`, { waitUntil: 'networkidle' }); await p3.waitForTimeout(3500);
          if (!(await p3.getByTestId('acoes-pos-aceite').count())) {
            pular('B3 (botoes no pedido)', 'app/pedido-oficina/[id].tsx ainda sem o <AcoesPosAceite> (encaixe do P0 pendente)');
          } else {
            ok('B3 pedido: "propor revisao", "mudar data" e "cancelar" (antes do check-in)', (await p3.getByTestId('abrir-no-site-revisao').count()) === 1 && (await p3.getByTestId('mudar-data').count()) === 1 && (await p3.getByTestId('cancelar-agendamento').count()) === 1);
            await p3.getByTestId('cancelar-agendamento').click(); await p3.waitForTimeout(300);
            await p3.getByTestId('cancelar-motivo').fill('Meil ei ole sel nädalal aega');
            await p3.getByTestId('cancelar-enviar').click(); await p3.waitForTimeout(4000);
            const ag5 = await agendaDe(s5.id, of1);
            const { data: s5d } = await sb.from('solicitacoes').select('status').eq('id', s5.id).single();
            ok('B3 cancelar pela tela: agenda cancelada e pedido reaberto', !ag5 && ['aberta', 'em_orcamento'].includes(s5d.status), s5d.status);
          }
          await c3.close();

          // B4 6 idiomas a 360 e 412: /revisao sem chave crua
          for (const l of IDIOMAS) for (const w of [360, 412]) {
            const s6 = await novaSol(cli, v.id); const o6 = await orcamento(s6.id, of1);
            await post('/api/aceitar-orcamento', cli.token, { orcamentoId: o6.id, slotId: o6.slotIds[0] });
            const { c: c6, p: p6, erros: e6 } = await entrar(w, l);
            await p6.goto(`${APP}/revisao/${o6.id}`, { waitUntil: 'networkidle' }); await p6.waitForTimeout(3000);
            await p6.getByTestId('opcao-mudar-data').click().catch(() => {}); await p6.waitForTimeout(500);
            const corpo = await p6.innerText('body');
            const largura = await p6.evaluate(() => document.documentElement.scrollWidth);
            ok(`B4 ${l} ${w}: mudar data sem chave crua, sem rolagem lateral, sem erro JS`, !cru(corpo) && largura <= w + 1 && !e6.length && corpo.includes(tx(l)('posAceite.md_propostaTitulo')), `${cru(corpo)?.[0] || ''} ${largura} ${e6[0] || ''}`);
            if (w === 360) await p6.screenshot({ path: path.join(OUT, `mudar_data_${l}_360.png`), fullPage: true });
            await c6.close();
          }
        }
      }
    } finally { await browser.close(); }
  }
} catch (e) { falhas++; console.log('FALHA parou:', String(e.stack).slice(0, 700)); }
finally {
  for (const sid of sols) {
    const { data: ags } = await sb.from('agenda').select('id').eq('solicitacao_id', sid);
    for (const a of ags || []) for (const t of ['manutencao_etapas', 'agenda_historico', 'posto_ocupacoes']) await sb.from(t).delete().eq('agenda_id', a.id);
    await sb.from('agenda').delete().eq('solicitacao_id', sid);
    const { data: orcs } = await sb.from('orcamentos').select('id').eq('solicitacao_id', sid);
    for (const x of orcs || []) for (const t of ['orcamento_itens', 'orcamento_disponibilidade', 'comissao_lancamento', 'orcamento_revisoes', 'orcamento_pedido_datas']) await sb.from(t).delete().eq('orcamento_id', x.id);
    await sb.from('mensagens').delete().eq('solicitacao_id', sid);
    await sb.from('orcamentos').delete().eq('solicitacao_id', sid);
    await sb.from('solicitacoes').delete().eq('id', sid);
  }
  for (const oid of ofs) { await sb.from('funcionarios').delete().eq('oficina_id', oid); await sb.from('agenda').delete().eq('oficina_id', oid); await sb.from('comissao_config').delete().eq('oficina_id', oid); await sb.from('oficinas').delete().eq('id', oid); }
  for (const id of contas) { await sb.from('veiculos').delete().eq('profile_id', id); await sb.from('notificacoes').delete().eq('profile_id', id); await sb.from('profiles').delete().eq('id', id); await sb.auth.admin.deleteUser(id); }
  console.log(falhas ? `\n${falhas} FALHA(S)${pulados ? `, ${pulados} parte(s) pulada(s)` : ''}` : `\nTUDO OK${pulados ? ` (${pulados} parte(s) pulada(s))` : ''}`);
  process.exit(falhas ? 1 : 0);
}
