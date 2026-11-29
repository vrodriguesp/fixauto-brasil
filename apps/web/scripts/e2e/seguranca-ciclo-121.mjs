// Seguranca do ciclo da oficina - reteste 28/11 (AUDITORIA.md) + migracao 121. Cada caso: NEGA o que nao pode
// e DEIXA o que pode. So no ambiente LOCAL (Docker + site desta branch). Cria um motorista e pedidos proprios
// ([SEG121 ...]) na oficina Kesklinna (contas do AMBIENTE.md) e apaga tudo no fim.
//   SITE=http://localhost:3102 node seguranca-ciclo-121.mjs <apps/web/.env.local>
// O site deve rodar com EXPO_PUSH_URL / WEB_PUSH_URL_TESTE falsos (nenhum push de verdade).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const sharp = req('sharp');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local');
const SITE = process.env.SITE || 'http://localhost:3102';
if (!/localhost|127.0.0.1/.test(SITE)) throw new Error('TESTE LOCAL: SITE nao e local');
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const psql = (sql) => execFileSync('docker', ['exec', '-i', 'supabase_db_bipfix-teste', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'], { input: sql }).toString();

let ok = 0, falhas = 0;
const confere = (nome, cond, extra = '') => { if (cond) ok++; else falhas++; console.log(`${cond ? 'ok   ' : 'FALHA'} ${nome}${extra ? ' - ' + String(extra).slice(0, 200) : ''}`); };
const tag = crypto.randomBytes(3).toString('hex');
const login = async (email, senha) => {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return { c, id: data.user.id, token: data.session.access_token };
};
const api = async (quem, caminho, corpo) => {
  const r = await fetch(`${SITE}${caminho}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(quem ? { Authorization: `Bearer ${quem.token}` } : {}) }, body: JSON.stringify(corpo) });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
};

const OFICINA = '30b657d1-dece-4f0b-b4c4-2df34d1de177'; // Kesklinna (TEST)
const VIZINHA = 'f181b651-67bd-4cf2-a4eb-54a25d0c2cdf';
const LOJA = '6aad8512-5abe-4d6a-b226-2be048e87ff1';
const OUTRO_MEC = 'ea9c3ed8-3976-42b4-aedc-b159f53dd030'; // equipe.mecanico.teste (ativo)
const criados = { contas: [], sols: [], cots: [], arquivos: [], func: [], boxes: [] };

try {
  const dona = await login('meister.teste@bipfix.test', 'MeisterTeste2026');
  const adm = await login('equipe-admin.teste@bipfix.test', 'EquipeAdmin2026');
  const mec = await login('mecanico.teste@bipfix.test', 'MecanicoTeste2026');
  const viz = await login('vizinha.teste@bipfix.test', 'VizinhaTeste2026');
  const loja = await login('loja.teste@bipfix.test', 'LojaTeste2026');
  const kadri = await login('kadri.teste@bipfix.test', 'KadriTeste2026');
  const { data: fMec } = await sb.from('funcionarios').select('id').eq('profile_id', mec.id).eq('oficina_id', OFICINA).single();
  const { data: fAdm } = await sb.from('funcionarios').select('id, profile_id').eq('profile_id', adm.id).eq('oficina_id', OFICINA).single();
  const { data: fOutro } = await sb.from('funcionarios').select('profile_id').eq('id', OUTRO_MEC).single();

  // ---------- contas proprias: motorista novo (sem push) e mecanico DESATIVADO
  const novaConta = async (tipo, nome) => {
    const email = `seg121-${tipo}-${tag}@example.test`; const senha = `Seg121${tag}Senha`;
    const { data } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
    criados.contas.push(data.user.id);
    await sb.from('profiles').upsert({ id: data.user.id, tipo, nome, email, idioma: 'et', senha_definida: true });
    return login(email, senha);
  };
  const mot = await novaConta('cliente', 'SEG121 Motorista');
  const inativo = await novaConta('oficina', 'SEG121 Mecanico inativo');
  const { data: fIn } = await sb.from('funcionarios').insert({ profile_id: inativo.id, oficina_id: OFICINA, cargo: 'mecanico', ativo: false, acesso_portal: true, primeiro_login: false }).select('id').single();
  criados.func.push(fIn.id);
  const { data: carro } = await sb.from('veiculos').insert({ profile_id: mot.id, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Fabia', fipe_ano: '2018' }).select('id').single();

  // ---------- pedidos: A (Mart, agendado), B (outro mecanico, na oficina), C (sem mecanico, agendado),
  //            D (Mart, na oficina), E (inativo, na oficina), F (aberto, sem orcamento), G (aberto, so a area)
  const agora = new Date(); const fim = new Date(Date.now() + 8 * 3600e3);
  const dia = (d) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);
  const pedido = async (letra, { status = 'aceita', agenda, endereco = 'Tartu mnt 52, Tallinn', lat = 59.4316512, lng = 24.7701234 } = {}) => {
    const { data: s, error } = await sb.from('solicitacoes').insert({ cliente_id: mot.id, veiculo_id: carro.id, tipo: 'mecanica', descricao: `[SEG121 ${letra}] ${tag}`, urgencia: 'media', status, latitude: lat, longitude: lng, endereco }).select('id, numero').single();
    if (error) throw new Error(`pedido ${letra}: ${error.message}`);
    criados.sols.push(s.id);
    if (!agenda) return { sol: s };
    const { data: o } = await sb.from('orcamentos').insert({ solicitacao_id: s.id, oficina_id: OFICINA, valor_total: 200, prazo_dias: 2, tempo_execucao_horas: 4, validade: dia(10), garantia_dias: 30, status: 'aceito' }).select('id').single();
    const { data: a, error: eA } = await sb.from('agenda').insert({ oficina_id: OFICINA, solicitacao_id: s.id, titulo: `SEG121 ${letra}`, data_inicio: agora.toISOString(), data_fim: fim.toISOString(), tipo: 'plataforma', status: agenda.status, funcionario_id: agenda.func ?? null }).select('id').single();
    if (eA) throw new Error(`agenda ${letra}: ${eA.message}`);
    if (agenda.status === 'em_andamento') await sb.from('manutencao_etapas').insert({ agenda_id: a.id, status: 'recebido', funcionario_id: agenda.func ?? null });
    return { sol: s, orc: o, ag: a };
  };
  const A = await pedido('A', { agenda: { status: 'agendado', func: fMec.id } });
  const B = await pedido('B', { status: 'em_andamento', agenda: { status: 'em_andamento', func: OUTRO_MEC } });
  const C = await pedido('C', { agenda: { status: 'agendado', func: null } });
  const D = await pedido('D', { status: 'em_andamento', agenda: { status: 'em_andamento', func: fMec.id } });
  const E = await pedido('E', { status: 'em_andamento', agenda: { status: 'em_andamento', func: fIn.id } });
  const F = await pedido('F', { status: 'aberta' });
  const G = await pedido('G', { status: 'aberta', endereco: 'Tallinn', lat: 59.43, lng: 24.77 });

  // ======================= S-02 / S-03 / S-04: rotas por cargo =======================
  let r = await api(mec, '/api/servico', { acao: 'etapa', eventoId: B.ag.id, status: 'diagnostico' });
  confere('S-02 mecanico NAO muda etapa do carro de outro mecanico', r.status === 403, r.status);
  r = await api(mec, '/api/servico', { acao: 'checkin', eventoId: C.ag.id });
  confere('S-02 mecanico NAO faz check-in em carro sem mecanico', r.status === 403, r.status);
  let { data: agC } = await sb.from('agenda').select('status, funcionario_id').eq('id', C.ag.id).single();
  confere('S-02 ... e o carro continua agendado e sem mecanico', agC.status === 'agendado' && agC.funcionario_id === null, JSON.stringify(agC));
  r = await api(mec, '/api/servico', { acao: 'etapa', eventoId: B.ag.id, status: 'entregue' });
  confere('S-02 mecanico NAO entrega carro de outro (etapa entregue)', r.status === 403, r.status);
  r = await api(mec, '/api/servico', { acao: 'etapa', eventoId: D.ag.id, status: 'entregue' });
  confere('S-02 mecanico NAO entrega nem o carro dele (etapa entregue)', r.status === 403, r.status);
  r = await api(mec, '/api/servico', { acao: 'checkin', eventoId: A.ag.id });
  confere('S-02 PODE: mecanico faz check-in do carro dele', r.status === 200, `${r.status} ${JSON.stringify(r.corpo)}`);
  const { data: agA } = await sb.from('agenda').select('status, funcionario_id').eq('id', A.ag.id).single();
  confere('S-02 PODE: ... carro em andamento, continua dele', agA.status === 'em_andamento' && agA.funcionario_id === fMec.id, JSON.stringify(agA));
  r = await api(mec, '/api/servico', { acao: 'etapa', eventoId: D.ag.id, status: 'diagnostico' });
  confere('S-02 PODE: mecanico atualiza etapa do carro dele', r.status === 200, r.status);
  r = await api(inativo, '/api/servico', { acao: 'etapa', eventoId: E.ag.id, status: 'diagnostico' });
  confere('inativo: mecanico desativado NAO muda etapa (nem do carro dele)', r.status === 403, r.status);
  r = await api(adm, '/api/servico', { acao: 'checkin', eventoId: C.ag.id });
  ({ data: agC } = await sb.from('agenda').select('status, funcionario_id').eq('id', C.ag.id).single());
  confere('S-02 PODE: admin faz check-in de qualquer carro, sem virar o mecanico dele', r.status === 200 && agC.status === 'em_andamento' && agC.funcionario_id === null, `${r.status} ${JSON.stringify(agC)}`);
  r = await api(adm, '/api/servico', { acao: 'etapa', eventoId: B.ag.id, status: 'diagnostico' });
  confere('S-02 PODE: admin muda etapa do carro de outro mecanico', r.status === 200, r.status);
  r = await api(adm, '/api/servico', { acao: 'atribuir', eventoId: B.ag.id, funcionarioId: fMec.id });
  confere('atribuir continua so da dona (admin 403)', r.status === 403, r.status);
  r = await api(dona, '/api/servico', { acao: 'etapa', eventoId: B.ag.id, status: 'em_execucao' });
  confere('S-02 PODE: dona muda etapa de qualquer carro', r.status === 200, r.status);

  const itens = [{ descricao: 'Pidurikettad SEG121', tipo: 'peca', quantidade: 1, valor_unitario: 999 }];
  r = await api(mec, '/api/orcamento-revisao', { orcamentoId: D.orc.id, motivo: 'teste SEG121 mecanico', itens });
  confere('S-04 mecanico NAO manda revisao de preco (nem no carro dele)', r.status === 403, r.status);
  r = await api(inativo, '/api/orcamento-revisao', { orcamentoId: E.orc.id, motivo: 'teste SEG121 inativo', itens });
  confere('S-04 mecanico desativado NAO manda revisao', r.status === 403, r.status);
  let { count: nRev } = await sb.from('orcamento_revisoes').select('id', { count: 'exact', head: true }).in('solicitacao_id', [D.sol.id, E.sol.id]);
  confere('S-04 ... nenhuma revisao gravada', nRev === 0, nRev);
  r = await api(adm, '/api/orcamento-revisao', { orcamentoId: D.orc.id, motivo: 'teste SEG121 admin', itens });
  confere('S-04 PODE: admin manda revisao de preco', r.status === 200, `${r.status} ${JSON.stringify(r.corpo)}`);
  const revAdmD = r.corpo.revisaoId;

  r = await api(mec, '/api/confirmar-entrega', { eventoId: D.ag.id });
  confere('S-03 mecanico NAO confirma entrega (carro dele)', r.status === 403, r.status);
  r = await api(inativo, '/api/confirmar-entrega', { eventoId: E.ag.id });
  confere('S-03 mecanico desativado NAO confirma entrega', r.status === 403, r.status);
  let { data: agD } = await sb.from('agenda').select('status').eq('id', D.ag.id).single();
  confere('S-03 ... carro continua em andamento', agD.status === 'em_andamento', agD.status);
  r = await api(adm, '/api/confirmar-entrega', { eventoId: B.ag.id });
  const { data: agB } = await sb.from('agenda').select('status').eq('id', B.ag.id).single();
  confere('S-03 PODE: admin entrega o carro', r.status === 200 && agB.status === 'concluido', `${r.status} ${agB.status}`);

  // ======================= S-02: agenda direto no banco (RLS) =======================
  await mec.c.from('agenda').update({ funcionario_id: fMec.id, status: 'concluido' }).eq('id', E.ag.id);
  await mec.c.from('agenda').update({ data_inicio: new Date(Date.now() + 5 * 86400e3).toISOString() }).eq('id', D.ag.id);
  const { data: agE } = await sb.from('agenda').select('status, funcionario_id').eq('id', E.ag.id).single();
  ({ data: agD } = await sb.from('agenda').select('data_inicio').eq('id', D.ag.id).single());
  confere('S-02 RLS: mecanico NAO muda agenda direto (status/mecanico de outro carro)', agE.status === 'em_andamento' && agE.funcionario_id === fIn.id, JSON.stringify(agE));
  confere('S-02 RLS: mecanico NAO muda a data nem do carro dele direto', Math.abs(Date.parse(agD.data_inicio) - agora.getTime()) < 60e3, agD.data_inicio);
  await adm.c.from('agenda').update({ cor: '#123456' }).eq('id', E.ag.id);
  const { data: agE2 } = await sb.from('agenda').select('cor').eq('id', E.ag.id).single();
  confere('S-02 RLS PODE: admin edita a agenda direto (site, use-agenda)', agE2.cor === '#123456', agE2.cor);

  // ======================= M-1 (Fable 29/11, migracao 123): mecanico sem orcamentos e so com a agenda dele =======================
  const todos = [A, B, C, D, E].map((x) => x.sol.id);
  const revDataA = await sb.from('orcamento_revisoes').insert({ orcamento_id: A.orc.id, solicitacao_id: A.sol.id, oficina_id: OFICINA, numero: 1, valor_anterior: 200, valor_novo: 200, itens: [], motivo: 'SEG121 data A', tipo: 'data', nova_data_checkin: dia(3), novo_turno: 'manha' }).select('id').single();
  let { data: lo } = await mec.c.from('orcamentos').select('id, valor_total').in('solicitacao_id', todos);
  confere('M-1 mecanico NAO le orcamentos (nem do carro dele)', (lo || []).length === 0, JSON.stringify(lo));
  ({ data: lo } = await mec.c.from('orcamento_itens').select('id').in('orcamento_id', [A.orc.id, D.orc.id]));
  const { data: ld } = await mec.c.from('orcamento_disponibilidade').select('id').in('orcamento_id', [A.orc.id, D.orc.id]);
  confere('M-1 mecanico NAO le itens nem datas oferecidas', (lo || []).length === 0 && (ld || []).length === 0);
  const { data: emb1 } = await mec.c.from('solicitacoes').select('id, orcamentos(valor_total)').eq('id', D.sol.id);
  confere('M-1 embed solicitacoes -> orcamentos vem vazio ao mecanico (sem erro)', (emb1 || []).every((s) => !(s.orcamentos || []).length));
  let { data: rvM } = await mec.c.from('orcamento_revisoes').select('id, tipo').in('solicitacao_id', todos);
  confere('M-1 mecanico ve so a proposta de DATA (Hoje), nao a revisao de preco', (rvM || []).length === 1 && rvM[0].tipo === 'data', JSON.stringify(rvM));
  let { data: la } = await mec.c.from('agenda').select('id').in('solicitacao_id', todos);
  confere('M-1 mecanico le so a agenda dos carros dele (A e D)', (la || []).length === 2 && la.every((x) => [A.ag.id, D.ag.id].includes(x.id)), JSON.stringify(la));
  const { data: lpo } = await mec.c.from('posto_ocupacoes').select('id').eq('oficina_id', OFICINA).limit(1);
  confere('M-1 mecanico continua lendo os postos ocupados (FolhaChegou)', Array.isArray(lpo));
  ({ data: lo } = await adm.c.from('orcamentos').select('id').in('solicitacao_id', todos));
  confere('M-1 PODE: admin le os orcamentos da oficina', (lo || []).length === 5, (lo || []).length);
  ({ data: lo } = await dona.c.from('orcamento_itens').select('id').in('orcamento_id', [D.orc.id]));
  const { data: lo2 } = await dona.c.from('orcamentos').select('id').in('solicitacao_id', todos);
  confere('M-1 PODE: dona le orcamentos', (lo2 || []).length === 5, (lo2 || []).length);
  ({ data: rvM } = await adm.c.from('orcamento_revisoes').select('id').in('solicitacao_id', todos));
  confere('M-1 PODE: admin ve revisao de preco e de data', (rvM || []).length >= 2, (rvM || []).length);
  ({ data: la } = await adm.c.from('agenda').select('id').in('solicitacao_id', todos));
  confere('M-1 PODE: admin le a agenda de todos os carros', (la || []).length === 5, (la || []).length);
  ({ data: lo } = await mot.c.from('orcamentos').select('id').in('solicitacao_id', todos));
  confere('M-1 PODE: motorista le os orcamentos dele', (lo || []).length === 5, (lo || []).length);
  const { data: rs } = await mec.c.rpc('conversa_aberta', { p_sol: D.sol.id, p_of: OFICINA });
  confere('M-1 conversa do mecanico continua aberta no carro dele (funcao do banco)', rs === true, rs);

  // ======================= L-4: admin usa posto em carro de outro =======================
  // posto temporario so deste teste (os 2 da Kesklinna podem estar com carros semeados)
  const { data: postoT } = await sb.from('oficina_boxes').insert({ oficina_id: OFICINA, nome: `SEG121 ${tag}`, tipo: 'elevador', ordem: 99 }).select('id').single();
  criados.boxes.push(postoT.id);
  const { data: postoT2 } = await sb.from('oficina_boxes').insert({ oficina_id: OFICINA, nome: `SEG121 ${tag} b`, tipo: 'elevador', ordem: 99 }).select('id').single();
  criados.boxes.push(postoT2.id);
  r = await api(mec, '/api/servico', { acao: 'posto_entrar', eventoId: E.ag.id, boxId: postoT.id });
  confere('L-4 mecanico NAO poe no posto o carro de outro', r.status === 403, r.status);
  r = await api(adm, '/api/servico', { acao: 'posto_entrar', eventoId: E.ag.id, boxId: postoT.id });
  confere('L-4 PODE: admin poe no posto o carro de outro mecanico (antes 403)', r.status === 200, `${r.status} ${JSON.stringify(r.corpo)}`);
  r = await api(adm, '/api/servico', { acao: 'posto_sair', eventoId: E.ag.id });
  confere('L-4 PODE: admin tira do posto', r.status === 200, r.status);
  r = await api(mec, '/api/servico', { acao: 'posto_entrar', eventoId: D.ag.id, boxId: postoT2.id });
  confere('L-4 PODE: mecanico poe no posto o carro DELE', r.status === 200, `${r.status} ${JSON.stringify(r.corpo)}`);
  await api(mec, '/api/servico', { acao: 'posto_sair', eventoId: D.ag.id });


  // ======================= S-01: perfis da equipe =======================
  const equipeIds = [mec.id, adm.id, fOutro.profile_id, inativo.id];
  let { data: perf } = await mot.c.from('profiles').select('id, nome, email, telefone').in('id', equipeIds);
  confere('S-01 motorista NAO le nome/e-mail/telefone da equipe da oficina do pedido', (perf || []).length === 0, JSON.stringify(perf));
  ({ data: perf } = await kadri.c.from('profiles').select('id, email').in('id', equipeIds));
  confere('S-01 kadri (pedidos semeados) NAO le a equipe', (perf || []).length === 0, JSON.stringify(perf));
  const { data: emb } = await mot.c.from('mensagens').select('id, remetente:profiles!mensagens_remetente_id_fkey(nome)').limit(5);
  confere('S-01 embed remetente nao abre perfil da equipe ao motorista', (emb || []).every((m) => !m.remetente || m.remetente.nome !== 'Mart Mehaanik'));
  ({ data: perf } = await mot.c.from('profiles').select('id').eq('id', dona.id));
  confere('S-01 (como antes) motorista ve o perfil da DONA da oficina do pedido', (perf || []).length === 1);
  ({ data: perf } = await dona.c.from('profiles').select('id').in('id', [mec.id, adm.id]));
  confere('S-01 PODE: dona le o perfil da propria equipe', (perf || []).length === 2, (perf || []).length);
  ({ data: perf } = await mec.c.from('profiles').select('id').in('id', [adm.id, dona.id]));
  confere('S-01 PODE: mecanico le colegas e a dona', (perf || []).length === 2, (perf || []).length);
  ({ data: perf } = await viz.c.from('profiles').select('id').in('id', [mec.id, adm.id]));
  confere('S-01 outra oficina NAO le a equipe', (perf || []).length === 0);

  // ======================= I-13 / B4: conversas =======================
  const msg = async (sol, remetente, texto) => {
    const { data, error } = await sb.from('mensagens').insert({ solicitacao_id: sol.id, oficina_id: OFICINA, remetente_id: remetente, texto: `[SEG121] ${texto}` }).select('id, da_oficina, lida').single();
    if (error) throw new Error(error.message); return data;
  };
  const dMot = await msg(D.sol, mot.id, 'motorista no D');
  const dDona = await msg(D.sol, dona.id, 'dona no D');
  const bMot = await msg(A.sol, mot.id, 'motorista no A'); // A = carro do Mart tambem
  const cMot = await msg(C.sol, mot.id, 'motorista no C (sem mecanico)');
  const cAdm = await msg(C.sol, adm.id, 'admin no C');
  confere('B4 da_oficina: mensagem da dona = true, do motorista = false, do admin = true', dDona.da_oficina === true && dMot.da_oficina === false && cAdm.da_oficina === true, JSON.stringify([dDona.da_oficina, dMot.da_oficina, cAdm.da_oficina]));
  let { data: lidas } = await mec.c.from('mensagens').select('id').in('solicitacao_id', [D.sol.id, C.sol.id]);
  confere('I-13 mecanico le a conversa do carro dele e NAO a de carro que nao e dele', (lidas || []).length === 2, (lidas || []).map((m) => m.id).length);
  ({ data: lidas } = await adm.c.from('mensagens').select('id').in('solicitacao_id', [D.sol.id, C.sol.id]));
  confere('I-13 PODE: admin le todas as conversas da oficina', (lidas || []).length === 4, (lidas || []).length);
  ({ data: lidas } = await dona.c.from('mensagens').select('id').in('solicitacao_id', [D.sol.id, C.sol.id]));
  confere('I-13 PODE: dona le todas', (lidas || []).length === 4, (lidas || []).length);
  let { error: eIns } = await mec.c.from('mensagens').insert({ solicitacao_id: C.sol.id, oficina_id: OFICINA, remetente_id: mec.id, texto: '[SEG121] mecanico no C' });
  confere('I-13 mecanico NAO escreve na conversa de carro que nao e dele', !!eIns, eIns?.message);
  ({ error: eIns } = await mec.c.from('mensagens').insert({ solicitacao_id: D.sol.id, oficina_id: OFICINA, remetente_id: mec.id, texto: '[SEG121] mecanico no D' }));
  confere('I-13 PODE: mecanico escreve na conversa do carro dele', !eIns, eIns?.message);
  const { data: dMec } = await sb.from('mensagens').select('da_oficina').eq('solicitacao_id', D.sol.id).eq('remetente_id', mec.id).single();
  confere('B4 da_oficina: mensagem do mecanico = true', dMec?.da_oficina === true);
  await mec.c.from('mensagens').update({ lida: true }).eq('id', dDona.id);
  let { data: m1 } = await sb.from('mensagens').select('lida').eq('id', dDona.id).single();
  confere('B4 mecanico NAO marca como lida a mensagem da DONA (e do motorista ler)', m1.lida === false);
  await adm.c.from('mensagens').update({ lida: true }).eq('solicitacao_id', D.sol.id);
  ({ data: m1 } = await sb.from('mensagens').select('lida').eq('id', dDona.id).single());
  const { data: m2 } = await sb.from('mensagens').select('lida').eq('id', dMot.id).single();
  confere('B4 admin marca "todas" -> so a do motorista fica lida', m1.lida === false && m2.lida === true, JSON.stringify([m1.lida, m2.lida]));
  await mot.c.from('mensagens').update({ lida: true }).eq('id', bMot.id);
  const { data: m3 } = await sb.from('mensagens').select('lida').eq('id', bMot.id).single();
  confere('B4 motorista NAO marca a propria mensagem como lida', m3.lida === false);
  await mot.c.from('mensagens').update({ lida: true }).eq('id', dDona.id);
  ({ data: m1 } = await sb.from('mensagens').select('lida').eq('id', dDona.id).single());
  confere('B4 PODE: motorista marca a mensagem da oficina como lida', m1.lida === true);
  await mot.c.from('mensagens').update({ texto: 'TEXTO TROCADO', lida: false }).eq('id', dDona.id);
  ({ data: m1 } = await sb.from('mensagens').select('texto, lida').eq('id', dDona.id).single());
  confere('B4 ninguem reescreve o texto da mensagem do outro nem desmarca', m1.texto === '[SEG121] dona no D' && m1.lida === true, JSON.stringify(m1));
  await mec.c.from('mensagens').update({ lida: true }).eq('id', cMot.id);
  const { data: m4 } = await sb.from('mensagens').select('lida').eq('id', cMot.id).single();
  confere('I-13 mecanico NAO marca nada em conversa de carro que nao e dele', m4.lida === false);
  const { count: nNaoLidas } = await dona.c.from('mensagens').select('id', { count: 'exact', head: true }).in('solicitacao_id', [D.sol.id, C.sol.id]).eq('lida', false).eq('da_oficina', false);
  confere('contagem da oficina (da_oficina=false): so a do motorista no C', nNaoLidas === 1, nNaoLidas);

  // ======================= S-06 / S-05 / S-10: endereco do pedido =======================
  const { error: eEnd } = await mot.c.from('solicitacoes').update({ endereco: 'Kuressaare', latitude: 58.25, longitude: 22.48 }).eq('id', F.sol.id);
  confere('S-06 motorista NAO muda o endereco direto no banco (so pela rota)', !!eEnd && /ENDERECO_SO_PELA_ROTA/.test(eEnd.message), eEnd?.message);
  const { error: eDesc } = await mot.c.from('solicitacoes').update({ descricao: `[SEG121 F] ${tag} editado` }).eq('id', F.sol.id);
  confere('S-06 PODE: motorista muda a descricao direto', !eDesc, eDesc?.message);
  const longo = { endereco: 'Tartu mnt 52, Tallinn', latitude: 59.431651200000005, longitude: 24.770123400000003 };
  r = await api(mot, `/api/solicitacoes/${F.sol.id}/endereco`, longo);
  confere('S-10 mesmo endereco com coordenada longa = "igual" (nao gasta o limite)', r.status === 200 && r.corpo.igual === true, `${r.status} ${JSON.stringify(r.corpo)}`);
  // S-05: corrida com o 1o orcamento num pedido sem linha em solicitacoes_privado (gatilho temporario)
  psql(`CREATE OR REPLACE FUNCTION seg121_corrida() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
    IF NEW.descricao LIKE '[SEG121 G]%' AND NEW.endereco IS DISTINCT FROM OLD.endereco AND NOT EXISTS (SELECT 1 FROM orcamentos WHERE solicitacao_id = NEW.id) THEN
      INSERT INTO orcamentos (solicitacao_id, oficina_id, valor_total, prazo_dias, validade, status) VALUES (NEW.id, '${OFICINA}', 50, 1, current_date + 5, 'enviado');
    END IF; RETURN NEW; END $$;
    DROP TRIGGER IF EXISTS seg121_corrida ON solicitacoes;
    CREATE TRIGGER seg121_corrida AFTER UPDATE ON solicitacoes FOR EACH ROW EXECUTE FUNCTION seg121_corrida();`);
  try {
    const { count: privG } = await sb.from('solicitacoes_privado').select('solicitacao_id', { count: 'exact', head: true }).eq('solicitacao_id', G.sol.id);
    r = await api(mot, `/api/solicitacoes/${G.sol.id}/endereco`, { endereco: 'Tallinna 15, Kuressaare', latitude: 58.2528, longitude: 22.4869 });
    const { data: g } = await sb.from('solicitacoes').select('endereco, latitude').eq('id', G.sol.id).single();
    confere('S-05 corrida sem endereco privado: 409 e o endereco volta (antes 200 e oficinas novas avisadas)', privG === 0 && r.status === 409 && r.corpo.codigo === 'ENDERECO_COM_ORCAMENTO' && g.endereco === 'Tallinn' && g.latitude === 59.43, `${privG} ${r.status} ${JSON.stringify(r.corpo)} ${JSON.stringify(g)}`);
  } finally {
    psql('DROP TRIGGER IF EXISTS seg121_corrida ON solicitacoes; DROP FUNCTION IF EXISTS seg121_corrida();');
  }

  // ======================= S-07: storage pecas-mensagens =======================
  const { data: cot } = await sb.from('cotacoes_pecas').insert({ oficina_id: OFICINA, peca_descricao: `[SEG121] ${tag}`, alvo: 'fornecedor_unico', fornecedor_alvo_tipo: 'loja', fornecedor_alvo_id: LOJA }).select('id').single();
  criados.cots.push(cot.id);
  const jpg = await sharp({ create: { width: 32, height: 24, channels: 3, background: { r: 10, g: 120, b: 40 } } }).jpeg().toBuffer();
  const sobe = async (quem, forn, nome) => {
    const caminho = `pecas-mensagens/${cot.id}/${forn}/${nome}-${tag}.jpg`;
    const { error } = await quem.c.storage.from('damage-photos').upload(caminho, jpg, { contentType: 'image/jpeg' });
    if (!error) criados.arquivos.push(caminho);
    return error;
  };
  let eUp = await sobe(viz, VIZINHA, 'viz');
  confere('S-07 oficina NAO grava foto na conversa de cotacao que e so para uma loja', !!eUp, eUp?.message);
  eUp = await sobe(mec, LOJA, 'mec');
  confere('S-07 mecanico da compradora NAO grava foto na conversa de pecas', !!eUp, eUp?.message);
  eUp = await sobe(loja, LOJA, 'loja');
  confere('S-07 PODE: a loja escolhida grava', !eUp, eUp?.message);
  eUp = await sobe(dona, LOJA, 'dona');
  confere('S-07 PODE: a dona da cotacao grava', !eUp, eUp?.message);

  // ======================= OS2: foto de peca pelo site sai SEM EXIF/GPS =======================
  const { data: cot2 } = await sb.from('cotacoes_pecas').insert({ oficina_id: OFICINA, peca_descricao: `[SEG121 foto] ${tag}`, alvo: 'todos' }).select('id').single();
  criados.cots.push(cot2.id);
  const comGps = await sharp({ create: { width: 80, height: 60, channels: 3, background: { r: 200, g: 30, b: 30 } } }).jpeg()
    .withExif({ IFD0: { Make: 'Telefone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '59/1 26/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '24/1 45/1 0/1' } }).toBuffer();
  confere('OS2 a foto de teste tem EXIF com GPS (pequena: < 300 KB, o site antes subia o original)', !!(await sharp(comGps).metadata()).exif && comGps.length < 300 * 1024);
  // exatamente o que lib/foto-peca-envio.ts faz no navegador: FormData + Bearer da sessao
  const fd = new FormData(); fd.append('foto', new Blob([comGps], { type: 'image/jpeg' }), 'peca.jpg'); fd.append('destino', 'cotacao'); fd.append('cotacaoId', cot2.id);
  const rf = await fetch(`${SITE}/api/pecas/foto`, { method: 'POST', headers: { Authorization: `Bearer ${dona.token}` }, body: fd });
  const jf = await rf.json().catch(() => ({}));
  confere('OS2 dona envia a foto pela rota (como o site agora)', rf.status === 200 && typeof jf.url === 'string', `${rf.status} ${JSON.stringify(jf)}`);
  if (jf.url) {
    const caminho = jf.url.split('/publico/')[1];
    criados.arquivos.push(`publico:${caminho}`);
    const baixado = Buffer.from(await (await fetch(jf.url)).arrayBuffer());
    const meta = await sharp(baixado).metadata();
    confere('OS2 arquivo gravado no bucket publico SEM EXIF/GPS', !meta.exif, JSON.stringify({ exif: !!meta.exif, bytes: baixado.length }));
  }
  const fd2 = new FormData(); fd2.append('foto', new Blob([comGps], { type: 'image/jpeg' }), 'peca.jpg'); fd2.append('destino', 'mensagem'); fd2.append('cotacaoId', cot.id); fd2.append('fornecedorId', LOJA);
  const rl = await fetch(`${SITE}/api/pecas/foto`, { method: 'POST', headers: { Authorization: `Bearer ${loja.token}` }, body: fd2 });
  const jl = await rl.json().catch(() => ({}));
  confere('OS2 PODE: loja manda foto na conversa pela rota (ChatCotacaoPeca do site)', rl.status === 200 && !!jl.url, `${rl.status} ${JSON.stringify(jl)}`);
  if (jl.url) criados.arquivos.push(jl.url.split('/damage-photos/')[1]);
  const fd3 = new FormData(); fd3.append('foto', new Blob([comGps], { type: 'image/jpeg' }), 'peca.jpg'); fd3.append('destino', 'mensagem'); fd3.append('cotacaoId', cot.id); fd3.append('fornecedorId', VIZINHA);
  const rv = await fetch(`${SITE}/api/pecas/foto`, { method: 'POST', headers: { Authorization: `Bearer ${viz.token}` }, body: fd3 });
  confere('S-07 pela rota: oficina fora do alvo da cotacao recebe 403', rv.status === 403, rv.status);
  // (no fim: recusar fecha o servico do D)
  // ======================= L-3: recusar a revisao de preco fecha a proposta de DATA pendente da mesma oficina =======================
  // (1 orcamento por oficina e pedido + 1 revisao pendente por orcamento: a proposta de data pendente junto com a de
  //  preco nao se cria hoje - a correcao e defensiva; aqui: a recusa fecha tudo o que estava pendente da oficina no D)
  r = await api(mot, '/api/orcamento-revisao/decidir', { revisaoId: revAdmD, decisao: 'recusar' });
  const { count: pendD } = await sb.from('orcamento_revisoes').select('id', { count: 'exact', head: true }).eq('solicitacao_id', D.sol.id).eq('oficina_id', OFICINA).eq('status', 'pendente');
  const { data: agDr } = await sb.from('agenda').select('status').eq('id', D.ag.id).single();
  confere('L-3 motorista recusa a revisao de preco: 200, agenda cancelada, nada pendente da oficina no pedido', r.status === 200 && agDr.status === 'cancelado' && pendD === 0, `${r.status} ${JSON.stringify(r.corpo)} ${agDr.status} ${pendD}`);
  const { data: dA } = await sb.from('orcamento_revisoes').select('status').eq('id', revDataA.data.id).single();
  confere('L-3 a proposta de data de OUTRO pedido continua pendente', dA.status === 'pendente', dA.status);
} catch (e) {
  falhas++; console.log('FALHA (erro no teste)', e.stack || e.message);
} finally {
  // limpeza: arquivos, cotacoes, pedidos (cascata: orcamentos, agenda, mensagens...), funcionario e contas
  const priv = criados.arquivos.filter((a) => !a.startsWith('publico:'));
  const pub = criados.arquivos.filter((a) => a.startsWith('publico:')).map((a) => a.slice(8));
  if (priv.length) await sb.storage.from('damage-photos').remove(priv);
  if (pub.length) await sb.storage.from('publico').remove(pub);
  for (const id of criados.cots) await sb.from('cotacoes_pecas').delete().eq('id', id);
  if (criados.sols.length) {
    // sem session_replication_role = replica: ele desliga tambem o ON DELETE CASCADE (deixava orfaos)
    // agenda.solicitacao_id e ON DELETE SET NULL: a agenda sai antes (etapas, historico e postos vao em cascata)
    psql(`BEGIN;
      DELETE FROM agenda WHERE solicitacao_id IN (${criados.sols.map((s) => `'${s}'`).join(',')});
      DELETE FROM notificacoes WHERE dados->>'solicitacao_id' IN (${criados.sols.map((s) => `'${s}'`).join(',')});
      DELETE FROM solicitacoes WHERE id IN (${criados.sols.map((s) => `'${s}'`).join(',')});
      COMMIT;`);
  }
  for (const id of criados.func) await sb.from('funcionarios').delete().eq('id', id);
  for (const id of criados.boxes) await sb.from('oficina_boxes').delete().eq('id', id);
  for (const id of criados.contas) { await sb.from('veiculos').delete().eq('profile_id', id); await sb.from('notificacoes').delete().eq('profile_id', id); await sb.from('profiles').delete().eq('id', id); await sb.auth.admin.deleteUser(id); }
  const { count: sobra } = await sb.from('solicitacoes').select('id', { count: 'exact', head: true }).like('descricao', '[SEG121%');
  const { count: sobraAg } = await sb.from('agenda').select('id', { count: 'exact', head: true }).like('titulo', 'SEG121%');
  const { count: sobraContas } = await sb.from('profiles').select('id', { count: 'exact', head: true }).like('email', `seg121-%-${tag}@example.test`);
  const limpo = sobra === 0 && sobraAg === 0 && sobraContas === 0;
  if (!limpo) falhas++;
  console.log(`limpeza: ${limpo ? 'ok' : `SOBROU pedidos ${sobra}, agendas ${sobraAg}, contas ${sobraContas}`}`);
  console.log(`\n${ok} ok, ${falhas} falhas`);
  process.exit(falhas ? 1 : 0);
}
