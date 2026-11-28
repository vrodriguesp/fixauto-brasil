// Pontos 4 e 5 do dono (28/11) de ponta a ponta no banco LOCAL (Docker), nada sai de verdade:
//  (5) e-mail a dona da oficina quando a mensagem do motorista fica 15 min sem ler (migracao 120): 10 min -> nada;
//      16 min -> 1 e-mail (rajada de 2 mensagens = 1); sem ler e o motorista escreve de novo -> nada; leu + nova
//      mensagem -> 1 e-mail; mensagem da equipe/dona nao conta; quem paga (acidente) -> link &pg=; mensagem de 30 h
//      -> nada; mensagem automatica (gravada pelo servidor) do motorista -> nada, so a DIGITADA conta (gatilho da 120:
//      papel authenticated = digitada); pedido cancelado -> nada; conta de teste -> nada; envio falhou -> trava volta e a proxima manda;
//      link /r/<n>?o=&m=1 abre o chat da oficina. E-mails gravados numa pasta temporaria (EMAIL_PASTA_TESTE).
//  (4) push so para a dona: nota interna ao mecanico -> 0 push; a dona -> push; mecanico que e motorista, aviso do
//      proprio pedido -> push. Servidor FALSO da Expo.
//   cd apps/web && npx tsx scripts/teste-nao-lida-oficina-banco.ts      (le .env.local; recusa banco que nao seja local)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

for (const linha of fs.readFileSync(path.resolve(__dirname, '../.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(linha); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL || '')) { console.error('banco nao e local - abortado'); process.exit(2); }
if (process.env.RESEND_API_KEY) { console.error('RESEND_API_KEY no ambiente - abortado (nada pode sair de verdade)'); process.exit(2); }
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'nao-lida-'));
process.env.EMAIL_PASTA_TESTE = PASTA;

const recebidos: any[] = [];
let falhas = 0, oks = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { if (cond) { oks++; console.log('ok   ', nome); } else { falhas++; console.log('FALHA', nome, extra === undefined ? '' : JSON.stringify(extra)); } };

async function main() {
  const servidor = http.createServer((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => { const lote = JSON.parse(corpo); recebidos.push(...lote); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ data: lote.map(() => ({ status: 'ok' })) })); });
  });
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', () => r()));
  process.env.EXPO_PUSH_URL = `http://127.0.0.1:${(servidor.address() as any).port}/push`;

  const { supabaseAdmin: admin } = await import('../src/lib/supabase-admin');
  const { emailsMensagensNaoLidas } = await import('../src/lib/email-mensagem-nao-lida-oficina');
  const { enviarPushDoAviso } = await import('../src/lib/push');
  const { MINUTOS_SEM_LER, JANELA_HORAS_NAO_LIDA, LIMITE_POR_EXECUCAO } = await import('../src/lib/email-mensagem-nao-lida-oficina-regras');

  const tag = crypto.randomBytes(3).toString('hex');
  const T = Date.now();
  const em = (min: number) => new Date(T + min * 60e3).toISOString();
  const criado = { contas: [] as string[], ofs: [] as string[], sols: [] as string[], veics: [] as string[], avisos: [] as string[], tokens: [] as string[] };
  const absorvidas: { solicitacao_id: string; oficina_id: string; pagador_id: string | null }[] = [];

  try {
    // conversas que ja existem no banco local (outros testes) ficam reservadas antes, para nao mandar e-mail a elas
    const { data: antes, error: eAntes } = await admin.rpc('reservar_emails_mensagem_oficina', { p_agora: em(600), p_espera_min: MINUTOS_SEM_LER, p_janela_horas: 24 * 365, p_limite: 100000 });
    if (eAntes) throw new Error(`migracao 120 aplicada no banco local? ${eAntes.message}`);
    absorvidas.push(...((antes || []) as any[]));

    const conta = async (apelido: string, { tipo = 'cliente', idioma = 'et', contaTeste = false } = {}) => {
      const email = `teste-naolida-${apelido}-${tag}@example.test`;
      const senha = `NL-${crypto.randomBytes(6).toString('hex')}A1`;
      const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
      if (error) throw new Error(`createUser ${apelido}: ${error.message}`);
      criado.contas.push(data.user.id);
      const { error: e2 } = await admin.from('profiles').insert({ id: data.user.id, tipo, nome: `TESTE-NL ${apelido}`, email, idioma, telefone: '+372 5000 0002', conta_teste: contaTeste, senha_definida: true, ativo: true, termos_aceitos_em: new Date().toISOString() });
      if (e2) throw new Error(`profile ${apelido}: ${e2.message}`);
      // cliente com o login da propria pessoa (papel 'authenticated', como o chat do site/app)
      const cli = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
      const { error: e3 } = await cli.auth.signInWithPassword({ email, password: senha });
      if (e3) throw new Error(`login ${apelido}: ${e3.message}`);
      return { id: data.user.id, email, cli };
    };
    const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((d) => [d, { aberto: true, inicio: '08:00', fim: '18:00' }]));
    const oficina = async (dono: { id: string }, apelido: string) => {
      const { data, error } = await admin.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `TESTE-NL ${apelido} ${tag}`, endereco: 'Test tee', numero: '1', cidade: 'Narva', estado: 'Ida-Virumaa', cep: '20308', pais: 'EE', latitude: 59.377, longitude: 28.19, raio_atendimento_km: 30, especialidades: ['mecanica'], ativa: true, seguradoras_convencionadas: [], horario_funcionamento: HORARIO }).select('id').single();
      if (error) throw new Error(`oficina ${apelido}: ${error.message}`);
      criado.ofs.push(data.id); return data.id as string;
    };
    const pedido = async (cliente: { id: string }, status = 'em_orcamento') => {
      const { data: v, error: ev } = await admin.from('veiculos').insert({ profile_id: cliente.id, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018', placa: `NL${crypto.randomBytes(2).toString('hex').toUpperCase()}` }).select('id').single();
      if (ev) throw new Error(`veiculo: ${ev.message}`);
      criado.veics.push(v.id);
      const { data, error } = await admin.from('solicitacoes').insert({ cliente_id: cliente.id, veiculo_id: v.id, tipo: 'mecanica', descricao: `TESTE-NL ${tag}`, urgencia: 'media', endereco: 'Tallinna mnt 1, Narva', latitude: 59.377, longitude: 28.19, pais: 'EE', status }).select('id, numero').single();
      if (error) throw new Error(`solicitacao: ${error.message}`);
      criado.sols.push(data.id); return data as { id: string; numero: number };
    };
    const SEGREDO = `SEGREDO-${tag}`;
    // mensagem gravada pelo SERVIDOR (service_role): o gatilho da 120 marca automatica = true
    const gravarPeloSistema = async (sol: { id: string }, of: string, remetente: { id: string }, min: number, pagador: string | null = null) => {
      const { data, error } = await admin.from('mensagens').insert({ solicitacao_id: sol.id, oficina_id: of, remetente_id: remetente.id, pagador_id: pagador, texto: `${SEGREDO} ${min}`, created_at: em(min) }).select('id, automatica').single();
      if (error) throw new Error(`mensagem: ${error.message}`);
      return data as { id: string; automatica: boolean };
    };
    // mensagem DIGITADA pela propria pessoa, pelo chat (papel authenticated + RLS de verdade)
    const digitar = async (sol: { id: string }, of: string, quem: { id: string; cli: any }, min: number, extra: Record<string, unknown> = {}) => {
      const { data, error } = await quem.cli.from('mensagens').insert({ solicitacao_id: sol.id, oficina_id: of, remetente_id: quem.id, texto: `${SEGREDO} ${min}`, created_at: em(min), ...extra }).select('id, automatica').single();
      if (error) throw new Error(`digitar: ${error.message}`);
      return data as { id: string; automatica: boolean };
    };
    // conversas onde a RLS nao deixa o teste escrever pelo chat (quem paga sem orcamento aceito, pedido cancelado):
    // grava pelo servidor e marca como digitada - o gatilho so roda no INSERT
    const escrever = async (sol: { id: string }, of: string, remetente: { id: string }, min: number, pagador: string | null = null) => {
      const m = await gravarPeloSistema(sol, of, remetente, min, pagador);
      await admin.from('mensagens').update({ automatica: false }).eq('id', m.id);
    };
    const ler = (sol: { id: string }, of: string) => admin.from('mensagens').update({ lida: true }).eq('solicitacao_id', sol.id).eq('oficina_id', of);
    const emailsPara = (email: string) => fs.readdirSync(PASTA).filter((f) => f.endsWith('.html') && f.includes(email.replace(/[^a-z0-9@._-]/gi, '_'))).map((f) => fs.readFileSync(path.join(PASTA, f), 'utf8'));
    const rodar = (min: number) => emailsMensagensNaoLidas(T + min * 60e3);

    const dona = await conta('dona', { tipo: 'oficina', idioma: 'ru' });
    const motorista = await conta('motorista');
    const mecanico = await conta('mecanico');
    const pagador = await conta('pagador');
    const of = await oficina(dona, 'A');
    const { error: eF } = await admin.from('funcionarios').insert({ profile_id: mecanico.id, oficina_id: of, cargo: 'mecanico', ativo: true, nome: 'TESTE-NL mecanico' });
    if (eF) throw new Error(`funcionario: ${eF.message}`);
    const sol = await pedido(motorista);

    // ---------- (5) e-mail da mensagem nao lida ----------
    ok('constantes: 15 min, janela 24 h, teto 200', MINUTOS_SEM_LER === 15 && JANELA_HORAS_NAO_LIDA === 24 && LIMITE_POR_EXECUCAO === 200);
    // a oficina abre a conversa (ja lida); o motorista responde pelo chat de verdade
    await gravarPeloSistema(sol, of, dona, -60);
    await ler(sol, of);
    const d1 = await digitar(sol, of, motorista, -10);
    ok('mensagem digitada pelo chat (authenticated): automatica = false', d1.automatica === false, d1);
    let r = await rodar(0);
    ok('10 min sem ler: nenhum e-mail', emailsPara(dona.email).length === 0, r);
    const d2 = await digitar(sol, of, motorista, -5, { automatica: true });
    ok('cliente mandando automatica=true: o gatilho grava false (decide pelo papel, nao pelo corpo)', d2.automatica === false, d2);
    r = await rodar(6);
    let mails = emailsPara(dona.email);
    ok('16 min sem ler (2 mensagens): 1 e-mail so', mails.length === 1 && r.enviados >= 1, { r, n: mails.length });
    const m1 = mails[0] || '';
    ok('e-mail no idioma da dona (ru) com o numero do pedido', m1.includes(`assunto: Заявка ${sol.numero}: непрочитанное сообщение от клиента`), m1.slice(0, 200));
    ok('link curto neutro /r/<n>?o=ru&m=1', m1.includes(`/r/${sol.numero}?o=ru&amp;m=1"`), m1.match(/href="[^"]+"/g));
    ok('sem o texto da mensagem e sem dados do motorista', !m1.includes(SEGREDO) && !m1.includes(motorista.email) && !m1.includes('+372 5000 0002') && !m1.includes('TESTE-NL motorista'));
    ok('com marca e modelo (a oficina ja ve no pedido)', m1.includes('Toyota Corolla'));
    r = await rodar(20);
    ok('ainda sem ler, 20 min: nao repete', emailsPara(dona.email).length === 1, r);
    await escrever(sol, of, motorista, 21);
    r = await rodar(40);
    ok('motorista escreveu de novo sem a oficina ler: nao repete', emailsPara(dona.email).length === 1, r);
    await ler(sol, of);
    await escrever(sol, of, motorista, 45);
    r = await rodar(55);
    ok('leu + nova mensagem, 10 min: ainda nada', emailsPara(dona.email).length === 1, r);
    r = await rodar(61);
    ok('leu + nova mensagem, 16 min: 2.o e-mail', emailsPara(dona.email).length === 2, r);
    await ler(sol, of);

    // mensagens da propria oficina (dona e equipe) nao contam
    await escrever(sol, of, dona, 70);
    await escrever(sol, of, mecanico, 71);
    r = await rodar(100);
    ok('mensagem da dona e do mecanico (nao lidas): nenhum e-mail', emailsPara(dona.email).length === 2, r);
    await ler(sol, of);

    // quem paga o reparo (acidente): conversa propria, link com &pg=
    await escrever(sol, of, pagador, 110, pagador.id);
    r = await rodar(130);
    mails = emailsPara(dona.email);
    ok('quem paga escreveu: 1 e-mail com &pg=<pagador>', mails.length === 3 && mails.some((x) => x.includes(`m=1&amp;pg=${pagador.id}"`)), { r, n: mails.length });
    await ler(sol, of);

    // envio que falhou: trava volta e a proxima execucao manda
    await escrever(sol, of, motorista, 140);
    const arquivo = path.join(PASTA, 'nao-e-pasta.txt'); fs.writeFileSync(arquivo, 'x');
    process.env.EMAIL_PASTA_TESTE = path.join(arquivo, 'sub');
    r = await rodar(160);
    process.env.EMAIL_PASTA_TESTE = PASTA;
    const { data: trava } = await admin.from('emails_mensagem_oficina').select('avisado_ate').eq('solicitacao_id', sol.id).eq('oficina_id', of).eq('pagador_chave', '00000000-0000-0000-0000-000000000000').single();
    ok('envio falhou: falhas=1 e a trava volta para o e-mail anterior', r.falhas === 1 && Date.parse(trava!.avisado_ate) === Date.parse(em(45)), { r, trava });
    r = await rodar(165);
    ok('proxima execucao: manda', emailsPara(dona.email).length === 4 && r.enviados === 1, r);
    await ler(sol, of);

    // mensagens automaticas do lado do motorista ("confirmei a nova data", telefone compartilhado...): nunca disparam
    const solAuto = await pedido(motorista);
    const a0 = await gravarPeloSistema(solAuto, of, motorista, 100);
    ok('mensagem gravada pelo servidor: automatica = true', a0.automatica === true, a0);
    await gravarPeloSistema(solAuto, of, pagador, 101, pagador.id);
    r = await rodar(168);
    ok('so mensagens automaticas do motorista/quem paga, 1 h sem ler: nenhum e-mail', emailsPara(dona.email).length === 4 && r.conversas === 0, r);
    // automatica + digitada na mesma conversa: so a digitada conta (e o e-mail sai pelos 15 min dela)
    await digitar(solAuto, of, motorista, 160);
    r = await rodar(170);
    ok('automatica antiga + digitada de 10 min: ainda nada', emailsPara(dona.email).length === 4 && r.conversas === 0, r);
    r = await rodar(176);
    ok('digitada com 16 min: 1 e-mail', emailsPara(dona.email).length === 5 && r.enviados === 1, r);
    await ler(solAuto, of);

    // mensagem velha (mais de 24 h, de antes do deploy) nunca dispara
    const solVelho = await pedido(motorista);
    await escrever(solVelho, of, motorista, -30 * 60);
    r = await rodar(177);
    ok('mensagem nao lida de 30 h: nenhum e-mail', emailsPara(dona.email).length === 5 && r.conversas === 0, r);

    // pedido cancelado: nada (e nao tenta de novo a cada 5 min)
    const solCancelado = await pedido(motorista, 'cancelada');
    await escrever(solCancelado, of, motorista, 150);
    r = await rodar(178);
    ok('pedido cancelado: pulado (pedido_fechado), sem e-mail', emailsPara(dona.email).length === 5 && r.pulados.pedido_fechado === 1, r);
    r = await rodar(180);
    ok('pedido cancelado: nao volta na execucao seguinte', r.conversas === 0, r);

    // conta de teste (dona da oficina) e motorista de teste com oficina real: nada
    const donaTeste = await conta('donateste', { tipo: 'oficina', contaTeste: true });
    const ofTeste = await oficina(donaTeste, 'T');
    const solT = await pedido(motorista);
    await escrever(solT, ofTeste, motorista, 150);
    const motoristaTeste = await conta('motoristateste', { contaTeste: true });
    const solMT = await pedido(motoristaTeste);
    await escrever(solMT, of, motoristaTeste, 150);
    r = await rodar(185);
    ok('conta de teste (dona ou motorista): pulado, nenhum e-mail', r.pulados.conta_teste === 2 && emailsPara(donaTeste.email).length === 0 && emailsPara(dona.email).length === 5, r);

    // link curto -> chat da oficina
    const { GET } = await import('../src/app/r/[numero]/route');
    const { NextRequest } = await import('next/server');
    const ir = async (q: string) => (await GET(new NextRequest(`http://localhost/r/${sol.numero}${q}`), { params: { numero: String(sol.numero) } })).headers.get('location') || '';
    const l1 = await ir('?o=ru&m=1');
    ok('/r/<n>?o=ru&m=1 -> /ee/ru/oficina/mensagens/<id>', l1.endsWith(`/ee/ru/oficina/mensagens/${sol.id}`), l1);
    const l2 = await ir(`?o=et&m=1&pg=${pagador.id}`);
    ok('&pg=<uuid> -> ?pagador=<uuid>', l2.endsWith(`/oficina/mensagens/${sol.id}?pagador=${pagador.id}`), l2);
    const l3 = await ir('?o=et&m=1&pg=lixo');
    ok('&pg invalido e ignorado', l3.endsWith(`/oficina/mensagens/${sol.id}`), l3);
    const l4 = await ir('?o=et');
    ok('link antigo ?o= sem m continua no "enviar orcamento"', l4.includes(`/oficina/enviar-orcamento/${sol.id}?n=${sol.numero}`), l4);

    // ---------- (4) push so para a dona ----------
    const tk = (p: string) => `ExponentPushToken[nl-${p}-${tag}]`;
    for (const [p, quem] of [['dona', dona], ['mec', mecanico]] as const) {
      criado.tokens.push(tk(p));
      await admin.from('push_tokens').insert({ profile_id: quem.id, token: tk(p), plataforma: 'android', versao_app: '1.1.0' });
    }
    const aviso = async (profileId: string, tipo: string, dados: Record<string, unknown>) => {
      const { data } = await admin.from('notificacoes').insert({ profile_id: profileId, tipo, titulo: `t ${tipo}`, mensagem: 'm', dados }).select('id').single();
      criado.avisos.push(data!.id);
      const antes = recebidos.length;
      const res = await enviarPushDoAviso(data!.id);
      return { res, novos: recebidos.slice(antes) };
    };
    const a1 = await aviso(mecanico.id, 'nota_interna_veiculo', { agenda_id: crypto.randomUUID() });
    ok('nota interna ao mecanico: 0 push (fica so no sino)', a1.res.enviados === 0 && a1.novos.length === 0, a1);
    const { count: noSino } = await admin.from('notificacoes').select('id', { count: 'exact', head: true }).eq('profile_id', mecanico.id).eq('tipo', 'nota_interna_veiculo');
    ok('o aviso continua no sino do mecanico', (noSino || 0) >= 1, noSino);
    const a2 = await aviso(dona.id, 'nota_interna_veiculo', { agenda_id: crypto.randomUUID() });
    ok('nota interna a dona: push', a2.res.enviados === 1 && a2.novos[0]?.to === tk('dona'), a2.res);
    const a3 = await aviso(dona.id, 'nova_mensagem', { solicitacao_id: sol.id, oficina_id: of });
    ok('nova mensagem a dona: push', a3.res.enviados === 1, a3.res);
    const solDoMecanico = await pedido(mecanico);
    const a4 = await aviso(mecanico.id, 'novo_orcamento', { solicitacao_id: solDoMecanico.id });
    ok('mecanico que e motorista, aviso do proprio pedido: push', a4.res.enviados === 1 && a4.novos[0]?.to === tk('mec'), a4.res);
    const a5 = await aviso(mecanico.id, 'nova_mensagem', { solicitacao_id: sol.id, oficina_id: of });
    ok('mecanico, aviso de pedido de outro motorista: 0 push', a5.res.enviados === 0, a5.res);
    const a6 = await aviso(mecanico.id, 'nova_mensagem', { solicitacao_id: sol.id, oficina_id: of, pagador_id: mecanico.id });
    ok('mecanico que paga o reparo (pagador_id = ele): push', a6.res.enviados === 1, a6.res);
    const a7 = await aviso(motorista.id, 'novo_orcamento', { solicitacao_id: sol.id });
    ok('motorista comum sem aparelho: 0 (como antes)', a7.res.enviados === 0);
  } finally {
    // limpeza (mensagens, travas e pedidos saem em cascata)
    for (const a of absorvidas) {
      await admin.from('emails_mensagem_oficina').delete().eq('solicitacao_id', a.solicitacao_id).eq('oficina_id', a.oficina_id).eq('pagador_chave', a.pagador_id || '00000000-0000-0000-0000-000000000000');
    }
    if (criado.tokens.length) await admin.from('push_tokens').delete().in('token', criado.tokens);
    if (criado.avisos.length) await admin.from('notificacoes').delete().in('id', criado.avisos);
    if (criado.contas.length) await admin.from('notificacoes').delete().in('profile_id', criado.contas);
    if (criado.sols.length) await admin.from('solicitacoes').delete().in('id', criado.sols);
    if (criado.veics.length) await admin.from('veiculos').delete().in('id', criado.veics);
    if (criado.ofs.length) {
      await admin.from('emails_mensagem_oficina').delete().in('oficina_id', criado.ofs);
      await admin.from('funcionarios').delete().in('oficina_id', criado.ofs);
      await admin.from('oficinas').delete().in('id', criado.ofs);
    }
    for (const id of criado.contas) { await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id); }
    servidor.close();
    fs.rmSync(PASTA, { recursive: true, force: true });
  }
  console.log(`\n${oks} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
