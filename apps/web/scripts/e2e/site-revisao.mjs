// Revisao de orcamento ACEITO (migracao 049) - producao.
//  1 oficina propoe (motivo obrigatorio; nao muda o aceito; 1 pendente por vez)
//  2 cliente aprova -> valor novo, valor_original guardado, revisao_numero +1
//  3 nova proposta -> cliente recusa PELA TELA (confirma) -> servico encerrado COM ESTA OFICINA:
//    agenda cancelada, orcamento dela recusado, pedido ABERTO de novo (457, 28/11 - antes o pedido ficava
//    cancelado), sem comissao (so 2 opcoes: aprovar | recusar)
//  7 (457) "nao veio" com revisao pendente: a revisao fecha; recusar depois = 409 NAO_AGENDADO e o pedido NAO e cancelado
//  4 nome antigo 'retirar' (telas antigas) ainda funciona como recusar
//  5 seguranca: cliente nao propoe; oficina nao decide; outro cliente nao decide; decidir 2x
//  6 tela do cliente (390 px) mostra a proposta com os 2 botoes
//   node site-revisao.mjs <.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium } = createRequire(import.meta.url)('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split(String.fromCharCode(10)).filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100'; // site em outra porta: SITE=http://localhost:3101
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
let falhas = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${x ? ' - ' + String(x).slice(0, 200) : ''}`); };
const tag = crypto.randomBytes(3).toString('hex');
const contas = []; const sols = []; const ofs = [];
const conta = async (tipo) => {
  const email = `rev-${tipo}${contas.length}-${tag}@example.test`; const senha = `Rev${tag}Senha9`;
  const { data } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  contas.push(data.user.id);
  await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `TESTE ${tipo}`, email, idioma: 'it' });
  const a = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s } = await a.auth.signInWithPassword({ email, password: senha });
  return { id: data.user.id, a, token: s.session.access_token, email, senha };
};
const api = (token, rota, corpo) => fetch(`${SITE}${rota}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
const dia = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const itens = (v) => [{ descricao: 'Pastiglie freno', tipo: 'peca', quantidade: 1, valor_unitario: v - 100 }, { descricao: 'Manodopera', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 100 }];

async function cenario(cli, of, idOf) {
  // carro e pedido pela service role (montagem do cenario; o pedido do motorista e pela API desde 19/11)
  const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Fiat', fipe_modelo: 'Panda', fipe_ano: '2020' }).select('id').single();
  const { data: s } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: v.id, tipo: 'mecanica', descricao: 'freni', urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn' }).select('id').single();
  sols.push(s.id);
  const { data: o } = await sb.from('orcamentos').insert({ solicitacao_id: s.id, oficina_id: idOf, valor_total: 300, prazo_dias: 2, tempo_execucao_horas: 4, validade: dia(10), garantia_dias: 30 }).select('id').single();
  await sb.from('orcamento_itens').insert({ orcamento_id: o.id, descricao: 'Pastiglie', tipo: 'peca', quantidade: 1, valor_unitario: 300, valor_total: 300 });
  const { data: sl } = await sb.from('orcamento_disponibilidade').insert({ orcamento_id: o.id, data_checkin: dia(1), turno: 'tarde', data_previsao_entrega: dia(3) }).select('id').single();
  const r = await api(cli.token, '/api/aceitar-orcamento', { orcamentoId: o.id, slotId: sl.id });
  return { solId: s.id, orcId: o.id, aceito: r.ok };
}

const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
try {
  const cli = await conta('cliente'); const outroCli = await conta('cliente'); const of = await conta('oficina');
  const { data: o } = await sb.from('oficinas').insert({ profile_id: of.id, nome_fantasia: `REV ${tag}`, endereco: 'Narva mnt 5', cidade: 'Tallinn', estado: 'Harju', cep: '10117', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 30, especialidades: ['mecanica'] }).select('id').single();
  ofs.push(o.id);

  // 1 + 2
  const c1 = await cenario(cli, of, o.id);
  ok('aceite inicial', c1.aceito);
  let r = await api(of.token, '/api/orcamento-revisao', { orcamentoId: c1.orcId, motivo: 'x', itens: itens(450) });
  ok('1 motivo curto recusado', r.status === 400);
  r = await api(cli.token, '/api/orcamento-revisao', { orcamentoId: c1.orcId, motivo: 'tentativa do cliente', itens: itens(450) });
  ok('5 cliente NAO propoe revisao', r.status === 403, r.status);
  r = await api(of.token, '/api/orcamento-revisao', { orcamentoId: c1.orcId, motivo: 'Dischi consumati oltre il limite', itens: itens(450), prazoDias: 3 });
  const d1 = await r.json();
  ok('1 oficina propoe revisao', r.ok && d1.revisaoId, JSON.stringify(d1));
  let { data: orc } = await sb.from('orcamentos').select('valor_total, status').eq('id', c1.orcId).single();
  ok('1 orcamento aceito NAO muda antes da decisao', Number(orc.valor_total) === 300 && orc.status === 'aceito');
  r = await api(of.token, '/api/orcamento-revisao', { orcamentoId: c1.orcId, motivo: 'Seconda proposta', itens: itens(500) });
  ok('1 so uma proposta pendente por vez', r.status === 409);
  const { data: n1 } = await sb.from('notificacoes').select('titulo').eq('profile_id', cli.id).eq('tipo', 'revisao_orcamento');
  ok('1 cliente avisado (italiano)', (n1 || []).some((n) => /revisione del preventivo/.test(n.titulo)), JSON.stringify(n1));

  // 6 tela do cliente
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, locale: 'it-IT' });
  await ctx.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${SITE}/it/it/login`, { waitUntil: 'networkidle' });
  await p.fill('input[type=email]', cli.email); await p.fill('input[type=password]', cli.senha); await p.click('button[type=submit]'); await p.waitForTimeout(4000);
  await p.goto(`${SITE}/it/it/cliente/orcamentos/${c1.solId}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  const corpo = await p.innerText('body');
  // carro ainda nao chegou (check-in amanha): recusar = so recusar (feedback 27/10)
  ok('6 tela mostra a proposta e so 2 botoes', /ha proposto una revisione/.test(corpo) && /Approva il nuovo importo/.test(corpo) && /Rifiuta il nuovo prezzo/.test(corpo) && !/ritira l'auto/i.test(corpo) && !/mantieni l'originale/i.test(corpo), corpo.replace(/\s+/g, ' ').slice(0, 200));
  ok('6 mostra +50%', /\+50%/.test(corpo));
  ok('6 sem rolagem lateral', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p.screenshot({ path: 'revisao-cliente.png', fullPage: true });

  r = await api(of.token, '/api/orcamento-revisao/decidir', { revisaoId: d1.revisaoId, decisao: 'aprovar' });
  ok('5 oficina NAO decide pelo cliente', r.status === 403);
  r = await api(outroCli.token, '/api/orcamento-revisao/decidir', { revisaoId: d1.revisaoId, decisao: 'aprovar' });
  ok('5 outro cliente NAO decide', r.status === 403);
  await p.getByRole('button', { name: /Approva il nuovo importo/ }).click(); await p.waitForTimeout(3000);
  ok('2 cliente aprova pela tela', /Revisione approvata/.test(await p.innerText('body')));
  ({ data: orc } = await sb.from('orcamentos').select('valor_total, valor_original, revisao_numero, prazo_dias').eq('id', c1.orcId).single());
  ok('2 valor novo, original guardado, revisao +1, prazo novo', Number(orc.valor_total) === 450 && Number(orc.valor_original) === 300 && orc.revisao_numero === 1 && orc.prazo_dias === 3, JSON.stringify(orc));
  const { data: its } = await sb.from('orcamento_itens').select('descricao').eq('orcamento_id', c1.orcId);
  ok('2 itens trocados pelos da proposta', (its || []).length === 2);
  r = await api(cli.token, '/api/orcamento-revisao/decidir', { revisaoId: d1.revisaoId, decisao: 'recusar' });
  ok('5 decidir de novo e recusado', r.status === 409);
  const { data: nOf } = await sb.from('notificacoes').select('titulo').eq('profile_id', of.id).eq('tipo', 'revisao_orcamento_decidida');
  ok('2 oficina avisada da aprovacao', (nOf || []).length >= 1);

  // 3 recusar pela tela: encerra o servico
  r = await api(of.token, '/api/orcamento-revisao', { orcamentoId: c1.orcId, motivo: 'Altro pezzo da sostituire', itens: itens(600) });
  const d2 = await r.json();
  ok('3 segunda proposta depois da aprovacao', r.ok && d2.revisaoId);
  await p.goto(`${SITE}/it/it/cliente/orcamentos/${c1.solId}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  await p.getByRole('button', { name: /Rifiuta il nuovo prezzo/ }).first().click();
  await p.getByRole('alertdialog').getByRole('button').first().click(); await p.waitForTimeout(3000);
  ok('3 tela confirma o encerramento', /annullato/i.test(await p.innerText('body')));
  const { data: ag1 } = await sb.from('agenda').select('status').eq('solicitacao_id', c1.solId);
  const { data: s1 } = await sb.from('solicitacoes').select('status').eq('id', c1.solId).single();
  const { data: rv2 } = await sb.from('orcamento_revisoes').select('status').eq('id', d2.revisaoId).single();
  ok('3 recusar: agenda cancelada, revisao "retirada", pedido ABERTO de novo (457)', (ag1 || []).every((a) => a.status === 'cancelado') && ['aberta', 'em_orcamento'].includes(s1.status) && rv2.status === 'retirada', `${JSON.stringify(ag1)} ${s1.status} ${rv2.status}`);
  ({ data: orc } = await sb.from('orcamentos').select('valor_total, status').eq('id', c1.orcId).single());
  ok('3 valor nao muda com a recusa (450) e o orcamento desta oficina fica recusado', Number(orc.valor_total) === 450 && orc.status === 'recusado', JSON.stringify(orc));

  // 4 nome antigo 'retirar'
  const c2 = await cenario(cli, of, o.id);
  r = await api(of.token, '/api/orcamento-revisao', { orcamentoId: c2.orcId, motivo: 'Danno nascosto alla sospensione', itens: itens(900) });
  const d3 = await r.json();
  r = await api(cli.token, '/api/orcamento-revisao/decidir', { revisaoId: d3.revisaoId, decisao: 'retirar' });
  const { data: ag } = await sb.from('agenda').select('status').eq('solicitacao_id', c2.solId);
  const { data: s2 } = await sb.from('solicitacoes').select('status').eq('id', c2.solId).single();
  const { data: com } = await sb.from('comissao_lancamento').select('id').eq('orcamento_id', c2.orcId);
  ok('4 retirar (nome antigo): agenda cancelada, pedido aberto de novo, sem comissao', r.ok && (ag || []).every((a) => a.status === 'cancelado') && ['aberta', 'em_orcamento'].includes(s2.status) && !(com || []).length, `${JSON.stringify(ag)} ${s2.status}`);

  // 7 (457): revisao pendente + "nao veio"
  const c3 = await cenario(cli, of, o.id);
  r = await api(of.token, '/api/orcamento-revisao', { orcamentoId: c3.orcId, motivo: 'Serve anche la frizione nuova', itens: itens(700) });
  const d4 = await r.json();
  ok('7 revisao pendente antes do nao veio', r.ok && d4.revisaoId, JSON.stringify(d4));
  const { data: ag3 } = await sb.from('agenda').select('id').eq('solicitacao_id', c3.solId).single();
  const ontem = new Date(Date.now() - 86400000);
  await sb.from('agenda').update({ data_inicio: ontem.toISOString(), checkin_ate: new Date(ontem.getTime() + 2 * 3600e3).toISOString() }).eq('id', ag3.id);
  r = await api(of.token, '/api/registrar-no-show', { agendaId: ag3.id });
  ok('7 oficina registra "nao veio"', r.ok, r.status);
  const { data: rv4 } = await sb.from('orcamento_revisoes').select('status').eq('id', d4.revisaoId).single();
  ok('7 a revisao pendente fecha com o "nao veio" (cancelada)', rv4.status === 'cancelada', rv4.status);
  r = await api(cli.token, '/api/orcamento-revisao/decidir', { revisaoId: d4.revisaoId, decisao: 'recusar' });
  ok('7 recusar depois do nao veio: 409 (nada a decidir)', r.status === 409, r.status);
  const { data: s3 } = await sb.from('solicitacoes').select('status').eq('id', c3.solId).single();
  ok('7 o pedido NAO e cancelado (fica no_show, o cliente pode remarcar)', s3.status === 'no_show', s3.status);
  // revisao pendente "presa" de antes desta correcao (gravada direto): o decidir fecha e nao cancela o pedido
  const { data: presa } = await sb.from('orcamento_revisoes').insert({ orcamento_id: c3.orcId, solicitacao_id: c3.solId, oficina_id: o.id, numero: 7, valor_anterior: 300, valor_novo: 999, motivo: 'presa de antes da correcao', itens: itens(999), status: 'pendente' }).select('id').single();
  r = await api(cli.token, '/api/orcamento-revisao/decidir', { revisaoId: presa.id, decisao: 'recusar' });
  const dPresa = await r.json().catch(() => ({}));
  const { data: s3b } = await sb.from('solicitacoes').select('status').eq('id', c3.solId).single();
  const { data: rvPresa } = await sb.from('orcamento_revisoes').select('status').eq('id', presa.id).single();
  ok('7 revisao presa: 409 NAO_AGENDADO, revisao cancelada, pedido continua no_show', r.status === 409 && dPresa.codigo === 'NAO_AGENDADO' && rvPresa.status === 'cancelada' && s3b.status === 'no_show', `${r.status} ${dPresa.codigo} ${rvPresa.status} ${s3b.status}`);
  await p.goto(`${SITE}/it/it/cliente/orcamentos/${c3.solId}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  ok('7 tela do cliente sem "Rifiuta il nuovo prezzo" depois do nao veio', !/Rifiuta il nuovo prezzo|ritira l'auto/i.test(await p.innerText('body')));
  const { data: hist } = await sb.from('orcamento_revisoes').select('status').eq('oficina_id', o.id);
  ok('monitoramento: historico das propostas por oficina', (hist || []).map((h) => h.status).sort().join(',') === 'aprovada,cancelada,cancelada,retirada,retirada', JSON.stringify(hist));
  // RLS: cliente le as proprias revisoes; outro cliente nao
  const { data: ver1 } = await cli.a.from('orcamento_revisoes').select('id').eq('solicitacao_id', c1.solId);
  const { data: ver2 } = await outroCli.a.from('orcamento_revisoes').select('id').eq('solicitacao_id', c1.solId);
  const { error: eIns } = await cli.a.from('orcamento_revisoes').insert({ orcamento_id: c1.orcId, solicitacao_id: c1.solId, oficina_id: o.id, numero: 9, valor_anterior: 1, valor_novo: 2, motivo: 'forjado' });
  ok('5 RLS: dono le, outro nao, ninguem grava direto', (ver1 || []).length === 2 && !(ver2 || []).length && !!eIns);
} catch (e) { falhas++; console.log('FALHA parou:', String(e.stack).slice(0, 600)); }
finally {
  await browser.close();
  for (const sid of sols) {
    const { data: ags } = await sb.from('agenda').select('id').eq('solicitacao_id', sid);
    for (const a of ags || []) { await sb.from('manutencao_etapas').delete().eq('agenda_id', a.id); await sb.from('agenda_historico').delete().eq('agenda_id', a.id); }
    await sb.from('agenda').delete().eq('solicitacao_id', sid);
    const { data: orcs } = await sb.from('orcamentos').select('id').eq('solicitacao_id', sid);
    for (const x of orcs || []) { for (const t of ['orcamento_itens', 'orcamento_disponibilidade', 'comissao_lancamento', 'orcamento_revisoes']) await sb.from(t).delete().eq('orcamento_id', x.id); }
    await sb.from('mensagens').delete().eq('solicitacao_id', sid);
    await sb.from('orcamentos').delete().eq('solicitacao_id', sid);
    await sb.from('solicitacoes').delete().eq('id', sid);
  }
  for (const oid of ofs) { await sb.from('agenda').delete().eq('oficina_id', oid); await sb.from('comissao_config').delete().eq('oficina_id', oid); await sb.from('oficinas').delete().eq('id', oid); }
  for (const id of contas) { await sb.from('veiculos').delete().eq('profile_id', id); await sb.from('notificacoes').delete().eq('profile_id', id); await sb.from('profiles').delete().eq('id', id); await sb.auth.admin.deleteUser(id); }
  console.log(falhas ? `${falhas} FALHA(S)` : 'TUDO OK');
}
