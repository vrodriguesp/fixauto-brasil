// Reteste 28/11 (branch fix-ciclo-site): regras puras das correcoes do site.
//   cd apps/web && npx tsx scripts/teste-fix-ciclo-site.ts [.env.local]
// B10: area do endereco (copia em TS do area_do_endereco do banco - com .env.local confere contra o banco local)
// B04/B13/H8/H7: andamento do motorista igual ao app (lib/andamento-motorista.ts x apps/mobile/lib/andamento.ts)
// H3: duracao() com unidades da lingua. B05/B8 e B9: links curtos neutros dos e-mails.
import { readFileSync } from 'node:fs';
import { areaDoEndereco, enderecoComArea } from '../src/lib/endereco-area';
import * as site from '../src/lib/andamento-motorista';
import { duracao } from '../src/components/oficina/quadro-util';

let falhas = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { if (!cond) { falhas++; console.log('FALHA', nome, extra ?? ''); } else console.log('ok   ', nome); };

async function main() {
  // espelho do app: caminho em variavel para o type-check do site (target es5) nao compilar o arquivo do app
  const caminhoApp = '../../mobile/lib/andamento';
  const app: any = await import(caminhoApp);
  // ---------- B10: area ----------
  const casosArea: [string, string | null][] = [
    ['Tatari 25 Tallinn', null],
    ['Ruutli 25 Parnu', null],
    ['Tatari 25, Tatari, 10116 Tallinn', 'Tatari, Tallinn'],
    ['Tallinna 10, 93819 Kuressaare', 'Kuressaare'],
    ['76505 Saue linn, Estonia', 'Saue linn, Estonia'],
    ['Tartu mnt 50, Tallinn', 'Tallinn'],
    ['Tatari 25 Tallinn, Tallinn', 'Tallinn'],
    ['', null],
  ];
  for (const [e, esperado] of casosArea) ok(`area("${e}") = ${esperado}`, areaDoEndereco(e) === esperado, areaDoEndereco(e));
  const reverso = async () => 'Tallinn';
  ok('texto sem area ganha ", Tallinn"', (await enderecoComArea('Tatari 25 Tallinn', 59.43, 24.75, reverso)) === 'Tatari 25 Tallinn, Tallinn');
  ok('texto com area fica igual (sem geocodificar)', (await enderecoComArea('Tartu mnt 50, Tallinn', 59.43, 24.75, async () => { throw new Error('nao devia chamar'); })) === 'Tartu mnt 50, Tallinn');
  ok('sem cidade nas coordenadas -> null (ENDERECO_INVALIDO)', (await enderecoComArea('Tatari 25 Tallinn', 59.43, 24.75, async () => null)) === null);

  // paridade com o banco local (se o .env.local foi passado)
  const envArq = process.argv[2];
  if (envArq) {
    const env = Object.fromEntries(readFileSync(envArq, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
    const url = env.NEXT_PUBLIC_SUPABASE_URL, chave = env.SUPABASE_SERVICE_ROLE_KEY;
    // "76505 Saue linn, ..." so vale com a 103 (producao); o banco local de teste ainda tem a funcao da 102
    for (const [e] of casosArea.filter(([e]) => !/^\d{4,6} /.test(e))) {
      const r = await fetch(`${url}/rest/v1/rpc/area_do_endereco`, { method: 'POST', headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p: e }) });
      const doBanco = r.ok ? await r.json() : `HTTP ${r.status}`;
      ok(`banco = TS para "${e}"`, doBanco === areaDoEndereco(e), doBanco);
    }
  }

  // ---------- andamento: site = app ----------
  const et = (status: string, min: number) => ({ id: status + min, status, created_at: new Date(Date.UTC(2026, 10, 28, 8, min)).toISOString() });
  const ag = (o: Partial<site.AgendaMotorista>) => ({ id: 'a', oficina_id: 'o', status: 'em_andamento', data_inicio: '2026-11-28T07:00:00Z', data_fim: '2026-12-03T15:00:00Z', data_fim_prevista: '2026-11-30T15:00:00Z', checkin_em: '2026-11-28T07:19:00Z', entregue_em: null, ...o });
  const cenarios: [string, ReturnType<typeof ag>, ReturnType<typeof et>[]][] = [
    ['agendado', ag({ status: 'agendado', checkin_em: null }), []],
    ['chegou sem etapa', ag({}), []],
    ['diagnostico', ag({}), [et('recebido', 1), et('diagnostico', 2)]],
    ['aguardando pecas', ag({}), [et('recebido', 1), et('aguardando_pecas', 2)]],
    ['pronto', ag({}), [et('recebido', 1), et('concluido', 3)]],
    ['entregue', ag({ status: 'concluido', entregue_em: '2026-11-28T15:24:00Z' }), [et('recebido', 1), et('concluido', 3), et('entregue', 4)]],
    ['cancelado', ag({ status: 'cancelado' }), []],
    ['sem previsao da oficina (dado antigo)', ag({ data_fim_prevista: null }), [et('recebido', 1)]],
  ];
  for (const [nome, a, es] of cenarios) {
    ok(`${nome}: passo site = app`, site.passoDoAndamento(a, es) === app.passoAtual(a as any, es as any), [site.passoDoAndamento(a, es), app.passoAtual(a as any, es as any)]);
    ok(`${nome}: previsao site = app`, site.previsaoDaOficina(a, es) === app.previsaoDaOficina(a as any, es as any));
    ok(`${nome}: check-in site = app`, site.horaCheckin(a, es) === app.horaCheckin(a as any, es as any));
    ok(`${nome}: entrega site = app`, site.horaEntrega(a, es) === app.horaEntrega(a as any, es as any));
  }
  ok('previsao = data_fim_prevista (da oficina), nao data_fim (H8)', site.previsaoDaOficina(cenarios[1][1], []) === '2026-11-30T15:00:00Z');
  ok('pronto: cartao de retirada', site.carroPronto(cenarios[4][1], cenarios[4][2]));
  ok('pronto: sem previsao', site.previsaoDaOficina(cenarios[4][1], cenarios[4][2]) === null);
  ok('diagnostico: sem cartao', !site.carroPronto(cenarios[2][1], cenarios[2][2]));
  ok('entregue: sem cartao', !site.carroPronto(cenarios[5][1], cenarios[5][2]));
  const of = { endereco: 'Tartu mnt 50', cep: '10115', cidade: 'Tallinn', latitude: 59.43, longitude: 24.77, profile: { telefone: '+372 5555 1234' } };
  ok('endereco da oficina site = app', site.enderecoDaOficina(of) === app.enderecoDaOficina(of));
  ok('mapa = app (android)', site.urlDoMapa(of) === app.urlDoMapa(of, 'android'));
  ok('tel = app', site.telDe(of.profile.telefone) === app.telDe(of.profile.telefone) && site.telDe('12') === null);

  // ---------- H3: duracao na lingua ----------
  ok('sem lingua: igual a antes ("1 h 35")', duracao(95) === '1 h 35' && duracao(3 * 1440 + 240) === '3 d 4 h');
  ok('et: "4 t 29 min"', duracao(269, 'et') === '4 t 29 min', duracao(269, 'et'));
  ok('ru: "5 ч 03 мин"', duracao(303, 'ru') === '5 ч 03 мин', duracao(303, 'ru'));
  ok('ru: "2 дн."', duracao(2880, 'ru') === '2 дн.', duracao(2880, 'ru'));
  ok('it: "2 g 1 h"', duracao(2940, 'it') === '2 g 1 h', duracao(2940, 'it'));
  ok('pt-PT usa as unidades do pt', duracao(30, 'pt-PT') === '30 min');

  // ---------- links dos e-mails ----------
  process.env.NEXT_PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://bipfix.com';
  const { linkDaEntrega } = await import('../src/lib/notifications');
  const { linkAceiteOficina } = await import('../src/lib/email-aceite-oficina');
  const le = linkDaEntrega({ solicitacaoId: '11111111-1111-1111-1111-111111111111', numero: 111753, locale: 'et' });
  ok('e-mail de entrega: /r/<numero> (B05/B8)', /\/r\/111753$/.test(le), le);
  ok('e-mail de entrega: sem caminho em portugues', !/acompanhamento|cliente/.test(le), le);
  const la = linkAceiteOficina('https://bipfix.com', '111744', 'et', '11111111-1111-1111-1111-111111111111');
  ok('e-mail de aceite: /r/<n>?o=et&p=1 (B9)', la === 'https://bipfix.com/r/111744?o=et&p=1', la);
  const la2 = linkAceiteOficina('https://bipfix.com', '', 'et', '11111111-1111-1111-1111-111111111111');
  ok('e-mail de aceite sem numero: no idioma da oficina (nunca /br/pt)', la2.includes('/ee/et/') && !la2.includes('/br/'), la2);

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
