// Telefone do motorista so para a dona/admin da oficina (migracao 124, pendencia 29/11). Teste no BANCO (chave anon +
// login de cada papel), sem site: o MECANICO nao le o telefone por nenhum caminho (contato_clientes - que procurar_na_oficina usa -,
// telefone_compartilhado, telefone_acidente, emergencias, emergencia_outro_veiculo, profiles); a dona, o admin da equipe,
// o proprio motorista e o admin da plataforma continuam lendo. So no ambiente LOCAL. Cria um motorista e um pedido
// proprios ([TEL124 ...]) na oficina Kesklinna e apaga tudo no fim.
//   node telefone-mecanico-124.mjs <apps/web/.env.local>
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local');
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

let ok = 0, falhas = 0;
const confere = (nome, cond, extra = '') => { if (cond) ok++; else falhas++; console.log(`${cond ? 'ok   ' : 'FALHA'} ${nome}${extra ? ' - ' + String(extra).slice(0, 200) : ''}`); };
const tag = crypto.randomBytes(3).toString('hex');
const login = async (email, senha) => {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return { c, id: data.user.id };
};

const OFICINA = '30b657d1-dece-4f0b-b4c4-2df34d1de177'; // Kesklinna (TEST)
const TEL = `+372 5${String(Date.now()).slice(-7)}`;
const TEL_COMP = `+372 6${String(Date.now()).slice(-7)}`;
const TEL_OUTRO = `+372 7${String(Date.now()).slice(-7)}`;
const criados = { contas: [], sols: [], emerg: [] };

try {
  const dona = await login('meister.teste@bipfix.test', 'MeisterTeste2026');
  const adm = await login('equipe-admin.teste@bipfix.test', 'EquipeAdmin2026');
  const mec = await login('mecanico.teste@bipfix.test', 'MecanicoTeste2026');
  const plat = await login('admin.teste@bipfix.test', 'AdminTeste2026');
  const { data: fMec } = await sb.from('funcionarios').select('id').eq('profile_id', mec.id).eq('oficina_id', OFICINA).single();

  // motorista proprio com telefone no perfil
  const email = `tel124-${tag}@example.test`; const senha = `Tel124${tag}Senha`;
  const { data: u } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  criados.contas.push(u.user.id);
  await sb.from('profiles').upsert({ id: u.user.id, tipo: 'cliente', nome: 'TEL124 Motorista', email, telefone: TEL, idioma: 'et', senha_definida: true });
  const mot = await login(email, senha);
  const { data: carro } = await sb.from('veiculos').insert({ profile_id: mot.id, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Fabia', fipe_ano: '2018', placa: `T${tag}`.toUpperCase().slice(0, 7) }).select('id, placa').single();

  // acidente ligado ao pedido, "podem me ligar", oficina avisada; outro motorista com telefone
  const { data: em, error: eEm } = await sb.from('emergencias').insert({ profile_id: mot.id, nome: 'TEL124 Motorista', email, telefone: TEL, endereco: 'Tartu mnt 52, Tallinn', oficinas_podem_ligar: true }).select('id').single();
  if (eEm) throw new Error(`emergencia: ${eEm.message}`);
  criados.emerg.push(em.id);
  await sb.from('emergencia_outro_veiculo').insert({ emergencia_id: em.id, nome: 'TEL124 Outro', placa: 'OUT124', telefone: TEL_OUTRO });
  await sb.from('emergencia_oficinas_notificadas').insert({ emergencia_id: em.id, oficina_id: OFICINA });

  // pedido aceito pela Kesklinna, carro atribuido ao mecanico (ele ve o pedido/conversa do carro dele)
  const agora = new Date(); const fim = new Date(Date.now() + 8 * 3600e3);
  const { data: s, error: eS } = await sb.from('solicitacoes').insert({ cliente_id: mot.id, veiculo_id: carro.id, tipo: 'colisao', descricao: `[TEL124] ${tag}`, urgencia: 'media', status: 'aceita', latitude: 59.4316, longitude: 24.7701, endereco: 'Tartu mnt 52, Tallinn', emergencia_id: em.id }).select('id, numero').single();
  if (eS) throw new Error(`pedido: ${eS.message}`);
  criados.sols.push(s.id);
  await sb.from('emergencias').update({ solicitacao_id: s.id }).eq('id', em.id);
  const validade = new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10);
  await sb.from('orcamentos').insert({ solicitacao_id: s.id, oficina_id: OFICINA, valor_total: 200, prazo_dias: 2, tempo_execucao_horas: 4, validade, garantia_dias: 30, status: 'aceito' });
  const { error: eA } = await sb.from('agenda').insert({ oficina_id: OFICINA, solicitacao_id: s.id, titulo: 'TEL124', data_inicio: agora.toISOString(), data_fim: fim.toISOString(), tipo: 'plataforma', status: 'agendado', funcionario_id: fMec.id });
  if (eA) throw new Error(`agenda: ${eA.message}`);
  await sb.from('telefone_compartilhado').insert({ solicitacao_id: s.id, oficina_id: OFICINA, cliente_id: mot.id, telefone: TEL_COMP });

  const caminhos = async (q) => {
    const r = {};
    const { data: c } = await q.c.rpc('contato_clientes', { p_sols: [s.id] });
    r.contato = ((c || [])[0] || {}).telefone || null;
    r.email = ((c || [])[0] || {}).email || null;
    const { data: tc } = await q.c.from('telefone_compartilhado').select('telefone').eq('solicitacao_id', s.id);
    r.compartilhado = ((tc || [])[0] || {}).telefone || null;
    const { data: ta } = await q.c.rpc('telefone_acidente', { p_sol: s.id });
    r.acidente = ta || null;
    const { data: e } = await q.c.from('emergencias').select('telefone').eq('id', em.id);
    r.emergencia = ((e || [])[0] || {}).telefone || null;
    const { data: o } = await q.c.from('emergencia_outro_veiculo').select('telefone').eq('emergencia_id', em.id);
    r.outro = ((o || [])[0] || {}).telefone || null;
    const { data: pf } = await q.c.from('profiles').select('telefone').eq('id', mot.id);
    r.perfil = ((pf || [])[0] || {}).telefone || null;
    // embed do perfil do cliente no pedido (site usa cliente:profiles!solicitacoes_cliente_id_fkey)
    const { data: sv } = await q.c.from('solicitacoes').select('id, cliente:profiles!solicitacoes_cliente_id_fkey(telefone)').eq('id', s.id);
    r.pedidoVisivel = (sv || []).length === 1;
    r.embed = (((sv || [])[0] || {}).cliente || {}).telefone || null;
    return r;
  };

  // ---------- mecanico: nenhum caminho
  const m = await caminhos(mec);
  confere('mecanico continua vendo o pedido do carro dele', m.pedidoVisivel);
  confere('mecanico: contato_clientes sem telefone', m.contato === null, m.contato);
  confere('mecanico: contato_clientes sem e-mail', m.email === null, m.email);
  confere('mecanico: telefone_compartilhado vazio', m.compartilhado === null, m.compartilhado);
  confere('mecanico: telefone_acidente null', m.acidente === null, m.acidente);
  confere('mecanico: emergencias sem linha', m.emergencia === null, m.emergencia);
  confere('mecanico: emergencia_outro_veiculo sem linha', m.outro === null, m.outro);
  confere('mecanico: profiles do motorista sem linha', m.perfil === null, m.perfil);
  confere('mecanico: embed do cliente no pedido sem telefone', m.embed === null, m.embed);

  // ---------- dona e admin da equipe: continuam
  for (const [nome, q] of [['dona', dona], ['admin da equipe', adm]]) {
    const r = await caminhos(q);
    confere(`${nome}: contato_clientes com telefone`, r.contato === TEL, r.contato);
    confere(`${nome}: telefone_compartilhado`, r.compartilhado === TEL_COMP, r.compartilhado);
    confere(`${nome}: telefone_acidente`, r.acidente === TEL, r.acidente);
    confere(`${nome}: emergencias (pedido aceito)`, r.emergencia === TEL, r.emergencia);
    confere(`${nome}: emergencia_outro_veiculo (pedido aceito)`, r.outro === TEL_OUTRO, r.outro);
  }

  // ---------- o proprio motorista e o admin da plataforma
  const eu = await caminhos(mot);
  confere('motorista: o proprio perfil', eu.perfil === TEL, eu.perfil);
  confere('motorista: o numero que ele enviou', eu.compartilhado === TEL_COMP, eu.compartilhado);
  confere('motorista: o proprio acidente', eu.emergencia === TEL && eu.outro === TEL_OUTRO, `${eu.emergencia} ${eu.outro}`);
  const pa = await caminhos(plat);
  confere('admin da plataforma: contato_clientes', pa.contato === TEL, pa.contato);
  confere('admin da plataforma: perfil, compartilhado e acidente', pa.perfil === TEL && pa.compartilhado === TEL_COMP && pa.emergencia === TEL, JSON.stringify(pa));
} catch (e) {
  falhas++; console.log('FALHA execucao -', e.message);
} finally {
  for (const id of criados.sols) {
    await sb.from('telefone_compartilhado').delete().eq('solicitacao_id', id);
    await sb.from('agenda').delete().eq('solicitacao_id', id);
    await sb.from('orcamentos').delete().eq('solicitacao_id', id);
  }
  for (const id of criados.emerg) {
    await sb.from('emergencias').update({ solicitacao_id: null }).eq('id', id);
  }
  for (const id of criados.sols) await sb.from('solicitacoes').delete().eq('id', id);
  for (const id of criados.emerg) {
    await sb.from('emergencia_outro_veiculo').delete().eq('emergencia_id', id);
    await sb.from('emergencia_oficinas_notificadas').delete().eq('emergencia_id', id);
    await sb.from('emergencias').delete().eq('id', id);
  }
  for (const id of criados.contas) {
    await sb.from('veiculos').delete().eq('profile_id', id);
    await sb.from('profiles').delete().eq('id', id);
    await sb.auth.admin.deleteUser(id);
  }
  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
