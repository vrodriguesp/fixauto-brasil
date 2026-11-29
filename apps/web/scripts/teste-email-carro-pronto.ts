// Dono 29/11: e-mail ao MOTORISTA quando a oficina marca o carro PRONTO (lib/email-carro-pronto.ts), no banco LOCAL
// (Docker); e-mails numa pasta temporaria (EMAIL_PASTA_TESTE), nada sai de verdade.
//  1a etapa "concluido" -> 1 e-mail no idioma do motorista (et e ru), com o endereco da oficina e o link /r/<numero>;
//  "concluido" de novo -> nada (1 por agendamento); duas etapas "concluido" juntas -> 1 so; conta de teste -> nada;
//  textos nos 6 idiomas sem chave vazia; o e-mail da ENTREGA continua saindo (texto de entregue + /r/<numero>).
//   cd apps/web && npx tsx scripts/teste-email-carro-pronto.ts      (le .env.local; recusa banco que nao seja local)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

for (const linha of fs.readFileSync(path.resolve(__dirname, '../.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(linha); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL || '')) { console.error('banco nao e local - abortado'); process.exit(2); }
if (process.env.RESEND_API_KEY) { console.error('RESEND_API_KEY no ambiente - abortado (nada pode sair de verdade)'); process.exit(2); }
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'carro-pronto-'));
process.env.EMAIL_PASTA_TESTE = PASTA;

let falhas = 0, oks = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { if (cond) { oks++; console.log('ok   ', nome); } else { falhas++; console.log('FALHA', nome, extra === undefined ? '' : JSON.stringify(extra)); } };
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const emailsDe = (email: string) => fs.readdirSync(PASTA).filter((f) => f.endsWith(`_${email.replace(/[^a-z0-9@._-]/gi, '_')}.html`)).map((f) => fs.readFileSync(path.join(PASTA, f), 'utf8'));

async function main() {
  const { supabaseAdmin: admin } = await import('../src/lib/supabase-admin');
  const { avisarCarroProntoPorEmail } = await import('../src/lib/email-carro-pronto');
  const { entregarServico } = await import('../src/lib/entrega');
  const { EMAIL_I18N } = await import('../src/lib/email-i18n');
  // link do e-mail (Fable L-5): com numero /r/<n>; sem numero /v/<codificado>?o=<idioma>, nunca /cliente/orcamentos no e-mail
  {
    const { linkDaEntrega } = await import('../src/lib/notifications');
    const { GET: rotaV } = await import('../src/app/v/[c]/route');
    const id = '11111111-2222-3333-4444-555555555555';
    ok('link: com numero = /r/<n>', /\/r\/123456$/.test(linkDaEntrega({ solicitacaoId: id, numero: 123456, locale: 'et' })));
    const semNum = linkDaEntrega({ solicitacaoId: id, numero: null, locale: 'ru' });
    ok('link: sem numero = /v/... sem nome de pagina em portugues', /\/v\/[\w-]+\?o=ru$/.test(semNum) && !semNum.includes('cliente') && !semNum.includes('orcamentos'), semNum);
    const u = new URL(semNum);
    const res = rotaV({ nextUrl: u } as any, { params: { c: u.pathname.split('/v/')[1] } });
    const destino = res.headers.get('location') || '';
    ok('link: /v/ leva ao pedido do motorista no idioma', destino.includes(`/cliente/orcamentos/${id}`) && /\/ru(\/|$)/.test(new URL(destino).pathname), destino);
    const ruim = rotaV({ nextUrl: new URL('http://x/v/a?o=et') } as any, { params: { c: Buffer.from('/cliente/orcamentos/../../admin').toString('base64url') } });
    ok('link: /v/ recusa caminho fora da lista', !(ruim.headers.get('location') || '').includes('admin'));
  }
  const tag = crypto.randomBytes(3).toString('hex');
  const contas: string[] = []; const sols: string[] = []; let ofId = '';

  // textos: 6 idiomas, mesmas chaves, sem vazio
  const L = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'] as const;
  const chaves = Object.keys(EMAIL_I18N.servicoPronto.pt).sort().join(',');
  ok('textos do carro pronto nos 6 idiomas, mesmas chaves, sem vazio', L.every((l) => Object.keys((EMAIL_I18N.servicoPronto as any)[l]).sort().join(',') === chaves && Object.values((EMAIL_I18N.servicoPronto as any)[l]).every((v) => String(v).trim().length > 3)));

  const conta = async (tipo: string, idioma: string, extra: Record<string, unknown> = {}) => {
    const email = `pronto-${tipo}${contas.length}-${tag}@example.test`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: `Pr${tag}Senha9x`, email_confirm: true });
    if (error) throw new Error(error.message);
    contas.push(data.user.id);
    await admin.from('profiles').upsert({ id: data.user.id, tipo, nome: `Pronto ${tipo}`, email, idioma, ...extra });
    return { id: data.user.id, email };
  };
  try {
    const dono = await conta('oficina', 'et');
    const { data: of } = await admin.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `Pronto Töökoda ${tag}`, endereco: 'Tartu mnt 50', cidade: 'Tallinn', estado: 'Harju', cep: '10115', pais: 'EE', latitude: 59.43, longitude: 24.77, ativa: true, raio_atendimento_km: 30 }).select('id').single();
    ofId = of!.id;
    const cenario = async (cli: { id: string }) => {
      const { data: v } = await admin.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Škoda', fipe_modelo: 'Octavia', fipe_ano: '2018' }).select('id').single();
      const { data: s } = await admin.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: v!.id, tipo: 'mecanica', descricao: `pronto ${tag}`, urgencia: 'media', latitude: 59.43, longitude: 24.76, endereco: 'Tallinn', pais: 'EE', status: 'em_andamento' }).select('id, numero').single();
      sols.push(s!.id);
      await admin.from('orcamentos').insert({ solicitacao_id: s!.id, oficina_id: ofId, valor_total: 200, prazo_dias: 1, status: 'aceito', validade: '2030-01-01' });
      const agora = new Date().toISOString();
      const { data: ag } = await admin.from('agenda').insert({ oficina_id: ofId, solicitacao_id: s!.id, titulo: 'Škoda Octavia', data_inicio: agora, data_fim: new Date(Date.now() + 86400e3).toISOString(), checkin_em: agora, tipo: 'plataforma', status: 'em_andamento' }).select('id').single();
      return { sol: s!, ag: ag!.id };
    };
    const etapa = async (agId: string, status: string) => (await admin.from('manutencao_etapas').insert({ agenda_id: agId, status }).select('id').single()).data!.id as string;

    // 1) motorista et: 1o pronto -> 1 e-mail
    const cli = await conta('cliente', 'et');
    const c1 = await cenario(cli);
    await etapa(c1.ag, 'recebido');
    let r = await avisarCarroProntoPorEmail(c1.ag, await etapa(c1.ag, 'concluido'));
    let m = emailsDe(cli.email);
    ok('1o "pronto" -> enviado', r === 'enviado', r);
    ok('1 e-mail na pasta', m.length === 1, m.length);
    ok('assunto/texto em estoniano ("Sinu sõiduk on valmis", "äraviimiseks valmis")', /Sinu sõiduk on valmis/.test(m[0] || '') && /äraviimiseks valmis/.test(m[0] || ''), (m[0] || '').slice(0, 200));
    ok('endereco da oficina no e-mail', /Tartu mnt 50, Tallinn/.test(m[0] || ''));
    ok('link neutro /r/<numero> (sem /cliente/)', new RegExp(`href="[^"]*/r/${c1.sol.numero}"`).test(m[0] || '') && !/\/cliente\//.test(m[0] || ''));
    ok('sem promessa de horario ("kokku" = combinar a retirada)', /kokku/.test(m[0] || ''));

    // 2) pronto de novo (voltou ao trabalho e ficou pronto outra vez) -> nada
    await etapa(c1.ag, 'em_execucao');
    r = await avisarCarroProntoPorEmail(c1.ag, await etapa(c1.ag, 'concluido'));
    ok('"pronto" de novo no mesmo agendamento -> repetido, sem e-mail', r === 'repetido' && emailsDe(cli.email).length === 1, { r, n: emailsDe(cli.email).length });

    // 3) dois "pronto" juntos (duplo clique / dois aparelhos) -> 1 so
    const cliRu = await conta('cliente', 'ru');
    const c2 = await cenario(cliRu);
    const [e1, e2] = await Promise.all([etapa(c2.ag, 'concluido'), etapa(c2.ag, 'concluido')]);
    const rs = await Promise.all([avisarCarroProntoPorEmail(c2.ag, e1), avisarCarroProntoPorEmail(c2.ag, e2)]);
    m = emailsDe(cliRu.email);
    ok('dois "pronto" ao mesmo tempo -> 1 enviado + 1 repetido', rs.filter((x) => x === 'enviado').length === 1 && rs.filter((x) => x === 'repetido').length === 1, rs);
    ok('1 e-mail so, em russo ("Ваш автомобиль готов")', m.length === 1 && /Ваш автомобиль готов/.test(m[0]), m.length);

    // 4) conta de teste -> nada (nem na pasta local)
    const cliTeste = await conta('cliente', 'et', { conta_teste: true });
    const c3 = await cenario(cliTeste);
    r = await avisarCarroProntoPorEmail(c3.ag, await etapa(c3.ag, 'concluido'));
    ok('conta de teste -> nao recebe', r === 'conta_teste' && emailsDe(cliTeste.email).length === 0, { r, n: emailsDe(cliTeste.email).length });

    // 5) a ENTREGA continua mandando o e-mail dela (texto de entregue)
    const entregou = await entregarServico({ eventoId: c1.ag, solicitacaoId: c1.sol.id, oficinaDoEvento: ofId, oficinaNome: `Pronto Töökoda ${tag}`, callerId: dono.id });
    await espera(1500);
    m = emailsDe(cli.email);
    ok('entrega: 2o e-mail (o de "üle antud")', entregou === true && m.length === 2 && m.some((h) => /üle antud/.test(h) && new RegExp(`/r/${c1.sol.numero}"`).test(h)), m.length);
    ok('entrega nao repete o e-mail de pronto', m.filter((h) => /äraviimiseks valmis/.test(h)).length === 1);
  } finally {
    for (const sid of sols) {
      const { data: ags } = await admin.from('agenda').select('id').eq('solicitacao_id', sid);
      for (const a of ags || []) for (const t of ['manutencao_etapas', 'agenda_historico']) await admin.from(t).delete().eq('agenda_id', a.id);
      await admin.from('agenda').delete().eq('solicitacao_id', sid);
      const { data: orcs } = await admin.from('orcamentos').select('id').eq('solicitacao_id', sid);
      for (const x of orcs || []) for (const t of ['comissao_lancamento', 'orcamento_revisoes', 'orcamento_itens']) await admin.from(t).delete().eq('orcamento_id', x.id);
      await admin.from('orcamentos').delete().eq('solicitacao_id', sid);
      await admin.from('solicitacoes').delete().eq('id', sid);
    }
    if (ofId) { await admin.from('comissao_config').delete().eq('oficina_id', ofId); await admin.from('oficinas').delete().eq('id', ofId); }
    for (const id of contas) { await admin.from('veiculos').delete().eq('profile_id', id); await admin.from('notificacoes').delete().eq('profile_id', id); await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id); }
    fs.rmSync(PASTA, { recursive: true, force: true });
  }
  console.log(`\n${oks} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
