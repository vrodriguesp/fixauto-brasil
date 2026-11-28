// Hoje + servico do carro no app da oficina (P1, 28/11): regras puras de lib/hoje-blocos.ts, com os mesmos casos
// do Hoje do site (apps/web/src/app/[locale]/oficina/hoje/page.tsx) + textos do pacote "servico" nos 6 idiomas.
//   cd apps/web && npx tsx ../mobile/scripts/teste-hoje.ts
import {
  carrosDoHoje, montarBlocos, quadrosDoDia, blocoVisivel, chaveTituloBloco, acaoPrincipal, proximaAcao, estadoDoServico, cabeNaoVeio,
  eventoDoPedido, diaDoCarro, resultadoDoErro, duracao, somaDias, minutosNaOficina, hojeNaOficina, carroDe, ORDEM_BLOCOS, ETAPAS_RAPIDAS, ETAPAS_MAIS,
  type EventoHoje, type Bloco,
} from '../lib/hoje-blocos';
import { PACOTES, IDIOMAS_APP } from '../i18n/pacotes';
import localePt from '../i18n/locales/pt.json';
import localePtPT from '../i18n/locales/pt-PT.json';
import localeEn from '../i18n/locales/en.json';
import localeEt from '../i18n/locales/et.json';
import localeIt from '../i18n/locales/it.json';
import localeRu from '../i18n/locales/ru.json';

// node puro (o tsconfig do app nao tem @types/node): fs/path pelo require do tsx
declare const require: (m: string) => any;
declare const __dirname: string;
const fs = require('node:fs');
const path = require('node:path');

let falhas = 0, total = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { total++; if (!cond) { falhas++; console.log('FALHA', nome, extra ?? ''); } else console.log('ok   ', nome); };

// relogio fixo: 28/11/2026 10:00 em Tallinn (08:00 UTC)
const AGORA = Date.parse('2026-11-28T08:00:00Z');
const HOJE = '2026-11-28';
const PAIS = 'EE';
let n = 0;
const ev = (p: Partial<EventoHoje>): EventoHoje => ({ id: `ev${++n}`, tipo: 'plataforma', status: 'agendado', data_inicio: '2026-11-28T09:00:00Z', solicitacao_id: `sol${n}`, solicitacao: { status: 'aceita', veiculo: { fipe_marca: 'Audi', fipe_modelo: 'A4', placa: '123ABC' } }, ...p });
const etapa = (status: string, created_at: string) => ({ status, created_at });
const ids = (lista: { ev: EventoHoje }[]) => lista.map((i) => i.ev.id).join(',');
const blocosDe = (carros: EventoHoje[], o: Partial<{ diaVisto: string; ehDono: boolean; pais: string; agora: number; hoje: string }> = {}, todos = carros) =>
  montarBlocos(carrosDoHoje(carros), todos, { hoje: o.hoje || HOJE, diaVisto: o.diaVisto || o.hoje || HOJE, agora: o.agora || AGORA, pais: o.pais || PAIS, ehDono: o.ehDono ?? true });

// ---------- 1. carros: dedupe por pedido, cancelados fora, mecanico so os dele ----------
{
  const a = ev({ id: 'a', solicitacao_id: 'S1', status: 'agendado' });
  const b = ev({ id: 'b', solicitacao_id: 'S1', status: 'em_andamento', checkin_em: '2026-11-28T07:00:00Z' });
  const c = ev({ id: 'c', status: 'cancelado' });
  const d = ev({ id: 'd', status: 'agendado', solicitacao: { status: 'concluida' } });
  const e = ev({ id: 'e', tipo: 'externo', solicitacao_id: null, solicitacao: null, titulo: 'Balcão' });
  const f = ev({ id: 'f', solicitacao_id: 'S1', status: 'concluido' });
  const r = carrosDoHoje([a, b, c, d, e]);
  ok('dedupe: em_andamento ganha do agendado do mesmo pedido', r.some((x) => x.id === 'b') && !r.some((x) => x.id === 'a'));
  ok('cancelado fica fora', !r.some((x) => x.id === 'c'));
  ok('aceito com pedido concluido fica fora', !r.some((x) => x.id === 'd'));
  ok('carro de balcao (externo) entra', r.some((x) => x.id === 'e'));
  ok('dedupe: concluido ganha do em_andamento', carrosDoHoje([b, f]).map((x) => x.id).join() === 'f');
  const m1 = ev({ id: 'm1', funcionario_id: 'F1' }), m2 = ev({ id: 'm2', funcionario_id: 'F2' }), m0 = ev({ id: 'm0' });
  ok('mecanico ve so os carros dele', carrosDoHoje([m1, m2, m0], 'F1').map((x) => x.id).join() === 'm1');
  ok('dona ve todos', carrosDoHoje([m1, m2, m0], null).length === 3);
}

// ---------- 2. blocos de hoje ----------
{
  const atrasadoNaoChegou = ev({ id: 'atr1', data_inicio: '2026-11-27T07:00:00Z' });
  const atrasadoPrazo = ev({ id: 'atr2', status: 'em_andamento', checkin_em: '2026-11-26T07:00:00Z', data_fim_prevista: '2026-11-28T06:00:00Z', etapas: [etapa('recebido', '2026-11-26T07:00:00Z'), etapa('em_execucao', '2026-11-27T07:00:00Z')] });
  const pronto = ev({ id: 'pr', status: 'em_andamento', checkin_em: '2026-11-26T07:00:00Z', data_fim_prevista: '2026-11-27T06:00:00Z', etapas: [etapa('recebido', '2026-11-26T07:00:00Z'), etapa('concluido', '2026-11-28T07:00:00Z')] });
  const saem = ev({ id: 'saem', status: 'em_andamento', checkin_em: '2026-11-27T07:00:00Z', data_fim_prevista: '2026-11-28T14:00:00Z', etapas: [etapa('recebido', '2026-11-27T07:00:00Z')] });
  const naOf = ev({ id: 'naof', status: 'em_andamento', checkin_em: '2026-11-28T06:30:00Z', data_fim_prevista: '2026-11-30T14:00:00Z', etapas: [etapa('recebido', '2026-11-28T06:30:00Z')] });
  const chega2 = ev({ id: 'ch2', data_inicio: '2026-11-28T12:00:00Z' });
  const chega1 = ev({ id: 'ch1', data_inicio: '2026-11-28T07:00:00Z' });
  const prox3 = ev({ id: 'px3', data_inicio: '2026-12-01T07:00:00Z' });
  const prox1 = ev({ id: 'px1', data_inicio: '2026-11-29T07:00:00Z' });
  const prox8 = ev({ id: 'px8', data_inicio: '2026-12-06T07:00:00Z' });
  const entregue = ev({ id: 'ent', status: 'concluido', checkin_em: '2026-11-25T07:00:00Z', entregue_em: '2026-11-28T07:30:00Z' });
  const entregueOntem = ev({ id: 'ent0', status: 'concluido', data_inicio: '2026-11-25T07:00:00Z', entregue_em: '2026-11-27T07:30:00Z' });
  const b = blocosDe([atrasadoNaoChegou, atrasadoPrazo, pronto, saem, naOf, chega2, chega1, prox3, prox1, prox8, entregue, entregueOntem]);
  ok('atrasados: nao chegou (agendado de ontem) e passou do prazo', ids(b.atrasados) === 'atr1,atr2', ids(b.atrasados));
  ok('motivos dos atrasados', b.atrasados[0].motivo === 'naoChegou' && b.atrasados[1].motivo === 'passouPrazo');
  ok('pronto com prazo vencido vai para Prontos (nao Atrasados)', ids(b.prontos) === 'pr');
  ok('saem hoje (previsao hoje, ainda nao passou)', ids(b.saem) === 'saem');
  ok('na oficina (previsao em outro dia)', ids(b.naOficina) === 'naof');
  ok('chegam hoje ordenados pela hora', ids(b.chegam) === 'ch1,ch2', ids(b.chegam));
  ok('proximos 7 dias ordenados (8 dias fica fora)', ids(b.proximos) === 'px1,px3', ids(b.proximos));
  ok('entregues hoje (ontem nao)', ids(b.entregues) === 'ent');
  ok('chegaram hoje = check-in de hoje', ids(b.chegaram) === 'naof', ids(b.chegaram));
  const q = quadrosDoDia(b, true);
  ok('pilula "para fazer agora" = atrasados + prontos + chegam', q[0].id === 'agora' && q[0].n === 5, q[0]);
  ok('pilula Na oficina conta os que saem hoje', q.find((x) => x.id === 'naOficina')?.n === 2);
  ok('em hoje nao ha pilula Saem nem Chegaram', !q.some((x) => x.id === 'saem' || x.id === 'chegaram'));
}

// ---------- 3. outro dia ----------
{
  const saemAmanha = ev({ id: 'sa', status: 'em_andamento', checkin_em: '2026-11-27T07:00:00Z', data_fim_prevista: '2026-11-29T14:00:00Z' });
  const chegaAmanha = ev({ id: 'ca', data_inicio: '2026-11-29T07:00:00Z' });
  const atrasado = ev({ id: 'at', data_inicio: '2026-11-27T07:00:00Z' });
  const b = blocosDe([saemAmanha, chegaAmanha, atrasado], { diaVisto: '2026-11-29' });
  ok('outro dia: saem naquele dia', ids(b.saem) === 'sa');
  ok('outro dia: chegam naquele dia', ids(b.chegam) === 'ca');
  ok('outro dia: sem bloco de atrasados', b.atrasados.length === 0);
  ok('outro dia: titulos "neste dia"', chaveTituloBloco('chegam', false) === 'bloco_chegamDia' && chaveTituloBloco('saem', false) === 'bloco_saemDia' && chaveTituloBloco('entregues', false) === 'bloco_entreguesDia' && chaveTituloBloco('prontos', false) === 'bloco_prontos');
  const q = quadrosDoDia(b, false);
  ok('outro dia: sem "para fazer agora", Saem tem pilula', !q.some((x) => x.id === 'agora') && q.some((x) => x.id === 'saem'));
  const ontem = blocosDe([ev({ id: 'chk', status: 'em_andamento', checkin_em: '2026-11-27T09:00:00Z' })], { diaVisto: '2026-11-27' });
  ok('outro dia: Chegaram (check-in naquele dia) tem pilula', ids(ontem.chegaram) === 'chk' && quadrosDoDia(ontem, false).some((x) => x.id === 'chegaram'));
}

// ---------- 4. fuso da oficina (EE / IT / BR) ----------
{
  // 28/11 22:30 UTC = 29/11 00:30 em Tallinn, 28/11 23:30 em Roma, 28/11 19:30 em Sao Paulo
  const tarde = ev({ id: 'tz', data_inicio: '2026-11-28T22:30:00Z' });
  const agoraTz = Date.parse('2026-11-28T08:00:00Z');
  ok('EE: chega no dia 29 (proximos, nao hoje)', ids(blocosDe([tarde], { pais: 'EE', agora: agoraTz }).proximos) === 'tz' && blocosDe([tarde], { pais: 'EE', agora: agoraTz }).chegam.length === 0);
  ok('IT: chega hoje 28', ids(blocosDe([tarde], { pais: 'IT', agora: agoraTz }).chegam) === 'tz');
  ok('BR: chega hoje 28', ids(blocosDe([tarde], { pais: 'BR', agora: agoraTz }).chegam) === 'tz');
  ok('hoje na oficina: 28/11 23:30 UTC = 29 em Tallinn, 28 em Sao Paulo', hojeNaOficina(Date.parse('2026-11-28T23:30:00Z'), 'EE') === '2026-11-29' && hojeNaOficina(Date.parse('2026-11-28T23:30:00Z'), 'BR') === '2026-11-28');
  const atrasadoBr = ev({ id: 'tzb', data_inicio: '2026-11-28T01:00:00Z' }); // 27/11 22:00 em Sao Paulo
  ok('BR: marcado para 27 (hora local) ja e atrasado em 28', ids(blocosDe([atrasadoBr], { pais: 'BR', agora: agoraTz }).atrasados) === 'tzb');
  ok('EE: o mesmo carro chega hoje (03:00 local)', ids(blocosDe([atrasadoBr], { pais: 'EE', agora: agoraTz }).chegam) === 'tzb');
}

// ---------- 5. Nao vieram: so a dona, so hoje, 30 dias, um por pedido ----------
{
  const nv1 = ev({ id: 'nv1', status: 'cancelado', no_show: true, solicitacao_id: 'NV', solicitacao: { status: 'no_show', created_at: '2026-11-20T08:00:00Z' } });
  const nv1b = ev({ id: 'nv1b', status: 'cancelado', no_show: true, solicitacao_id: 'NV', solicitacao: { status: 'no_show', created_at: '2026-11-20T08:00:00Z' } });
  const velho = ev({ id: 'nvv', status: 'cancelado', no_show: true, solicitacao: { status: 'no_show', created_at: '2026-10-01T08:00:00Z' } });
  const reaberto = ev({ id: 'nvr', status: 'cancelado', no_show: true, solicitacao: { status: 'em_orcamento', created_at: '2026-11-20T08:00:00Z' } });
  const todos = [nv1, nv1b, velho, reaberto];
  ok('dona: nao vieram (30 dias, um por pedido, pedido ainda no_show)', ids(blocosDe([], { ehDono: true }, todos).naoVieram) === 'nv1');
  ok('admin/mecanico: sem bloco Nao vieram', blocosDe([], { ehDono: false }, todos).naoVieram.length === 0);
  ok('outro dia: sem bloco Nao vieram', blocosDe([], { ehDono: true, diaVisto: '2026-11-29' }, todos).naoVieram.length === 0);
  ok('no-show nao vira carro do Hoje (cancelado)', carrosDoHoje(todos).length === 0);
}

// ---------- 6. filtros ----------
ok('tudo mostra Atrasados', blocoVisivel('tudo', 'atrasados'));
ok('tudo esconde Chegaram', !blocoVisivel('tudo', 'chegaram'));
ok('agora = atrasados, prontos, chegam', (['atrasados', 'prontos', 'chegam'] as Bloco[]).every((b) => blocoVisivel('agora', b)) && !blocoVisivel('agora', 'naOficina'));
ok('filtro Na oficina mostra tambem Saem', blocoVisivel('naOficina', 'saem') && blocoVisivel('naOficina', 'naOficina') && !blocoVisivel('naOficina', 'chegam'));
ok('filtro Chegaram mostra so Chegaram', blocoVisivel('chegaram', 'chegaram') && !blocoVisivel('chegaram', 'naOficina'));

// ---------- 7. um botao por cartao ----------
{
  const ag = ev({});
  const emAnd = ev({ status: 'em_andamento', etapas: [etapa('em_execucao', '2026-11-28T07:00:00Z')] });
  const pr = ev({ status: 'em_andamento', etapas: [etapa('concluido', '2026-11-28T07:00:00Z')] });
  const ent = ev({ status: 'concluido' });
  ok('chegam -> Chegou', acaoPrincipal('chegam', { ev: ag }, true, false) === 'chegou');
  ok('atrasado nao chegou -> Chegou', acaoPrincipal('atrasados', { ev: ag, motivo: 'naoChegou' }, true, false) === 'chegou');
  ok('proximos -> Ver pedido', acaoPrincipal('proximos', { ev: ag }, true, false) === 'verPedido');
  ok('prontos -> Entregar (dona/admin)', acaoPrincipal('prontos', { ev: pr }, true, false) === 'entregar');
  ok('prontos -> nada para o mecanico', acaoPrincipal('prontos', { ev: pr }, false, false) === null);
  ok('pronto em Saem -> Entregar', acaoPrincipal('saem', { ev: pr }, true, false) === 'entregar');
  ok('passou do prazo com telefone -> Ligar', acaoPrincipal('atrasados', { ev: emAnd, motivo: 'passouPrazo' }, true, true) === 'ligar');
  ok('passou do prazo sem telefone -> Etapa', acaoPrincipal('atrasados', { ev: emAnd, motivo: 'passouPrazo' }, true, false) === 'etapa');
  ok('na oficina -> Etapa', acaoPrincipal('naOficina', { ev: emAnd }, true, false) === 'etapa');
  ok('entregue -> nada', acaoPrincipal('entregues', { ev: ent }, true, false) === null && acaoPrincipal('chegaram', { ev: ent }, true, false) === null);
  ok('chegaram (ainda na oficina) -> Etapa', acaoPrincipal('chegaram', { ev: emAnd }, true, false) === 'etapa');
  ok('nao vieram -> nada (cartao proprio)', acaoPrincipal('naoVieram', { ev: ag }, true, false) === null);
  ok('servico: agendado -> Chegou; na oficina -> Etapa; pronto -> Entregar; entregue -> nada', proximaAcao(ag, true) === 'chegou' && proximaAcao(emAnd, true) === 'etapa' && proximaAcao(pr, true) === 'entregar' && proximaAcao(ent, true) === null);
  ok('servico: mecanico com carro pronto -> nada', proximaAcao(pr, false) === null);
  // dono 28/11: o mecanico atualiza etapas e faz o check-in pelo app (podeEntregar = false nao tira esses botoes)
  ok('mecanico: Chegou e Etapa continuam', acaoPrincipal('chegam', { ev: ag }, false, false) === 'chegou' && acaoPrincipal('naOficina', { ev: emAnd }, false, false) === 'etapa' && proximaAcao(ag, false) === 'chegou' && proximaAcao(emAnd, false) === 'etapa');
  ok('servico: no-show -> nada', proximaAcao(ev({ no_show: true, status: 'cancelado' }), true) === null);
  ok('Nao veio: atrasado da plataforma sim; balcao nao; de hoje nao', cabeNaoVeio(ev({ data_inicio: '2026-11-27T07:00:00Z' }), HOJE, PAIS) && !cabeNaoVeio(ev({ tipo: 'externo', data_inicio: '2026-11-27T07:00:00Z' }), HOJE, PAIS) && !cabeNaoVeio(ag, HOJE, PAIS));
}

// ---------- 8. estado do carro, evento do pedido, dia do carro ----------
{
  ok('estado: agendado / atrasado', estadoDoServico(ev({}), HOJE, PAIS) === 'agendado' && estadoDoServico(ev({ data_inicio: '2026-11-27T07:00:00Z' }), HOJE, PAIS) === 'atrasado');
  ok('estado: na oficina / pronto / entregue', estadoDoServico(ev({ status: 'em_andamento' }), HOJE, PAIS) === 'naOficina'
    && estadoDoServico(ev({ status: 'em_andamento', etapas: [etapa('recebido', '2026-11-27T07:00:00Z'), etapa('concluido', '2026-11-28T07:00:00Z')] }), HOJE, PAIS) === 'pronto'
    && estadoDoServico(ev({ status: 'concluido' }), HOJE, PAIS) === 'entregue');
  ok('estado: etapas fora de ordem usam a mais recente', estadoDoServico(ev({ status: 'em_andamento', etapas: [etapa('concluido', '2026-11-28T07:00:00Z'), etapa('recebido', '2026-11-27T07:00:00Z')] }), HOJE, PAIS) === 'pronto');
  ok('estado: nao veio / cancelado', estadoDoServico(ev({ status: 'cancelado', no_show: true }), HOJE, PAIS) === 'naoVeio' && estadoDoServico(ev({ status: 'cancelado' }), HOJE, PAIS) === 'cancelado');
  const canc = ev({ id: 'k1', status: 'cancelado', created_at: '2026-11-20T00:00:00Z' }), novo = ev({ id: 'k2', status: 'agendado', created_at: '2026-11-21T00:00:00Z' }), andam = ev({ id: 'k3', status: 'em_andamento' });
  ok('evento do pedido: agendado ganha do cancelado', eventoDoPedido([canc, novo])?.id === 'k2');
  ok('evento do pedido: em andamento ganha', eventoDoPedido([canc, novo, andam])?.id === 'k3');
  ok('evento do pedido: so cancelados -> o mais novo', eventoDoPedido([canc, ev({ id: 'k4', status: 'cancelado', created_at: '2026-11-22T00:00:00Z' })])?.id === 'k4');
  ok('evento do pedido: lista vazia -> null', eventoDoPedido([]) === null);
  ok('dia do carro: na oficina = hoje; agendado = dia marcado; entregue = dia da entrega', diaDoCarro(andam, HOJE, PAIS) === HOJE && diaDoCarro(ev({ data_inicio: '2026-12-01T07:00:00Z' }), HOJE, PAIS) === '2026-12-01' && diaDoCarro(ev({ status: 'concluido', entregue_em: '2026-11-25T10:00:00Z' }), HOJE, PAIS) === '2026-11-25');
  ok('carro de balcao: rotulo = titulo', carroDe(ev({ solicitacao: null, titulo: 'Golf do vizinho' })) === 'Golf do vizinho');
}

// ---------- 9. respostas das rotas, tempos ----------
ok('409 CHECKIN_FUTURO -> pergunta "chegou hoje?"', resultadoDoErro(409, 'CHECKIN_FUTURO') === 'futuro');
ok('409 CONFLITO_POSTO -> lugar ocupado', resultadoDoErro(409, 'CONFLITO_POSTO') === 'conflitoPosto');
ok('409 JANELA_NAO_ACABOU -> janela', resultadoDoErro(409, 'JANELA_NAO_ACABOU') === 'janela');
ok('409 SEM_CHECKIN / NAO_EM_SERVICO / CHECKIN_JA_FEITO / NAO_AGENDADO', resultadoDoErro(409, 'SEM_CHECKIN') === 'semCheckin' && resultadoDoErro(409, 'NAO_EM_SERVICO') === 'naoEmServico' && resultadoDoErro(409, 'CHECKIN_JA_FEITO') === 'jaFeito' && resultadoDoErro(409, 'NAO_AGENDADO') === 'naoAgendado');
ok('403 -> sem acesso; 500 -> erro', resultadoDoErro(403) === 'semAcesso' && resultadoDoErro(500) === 'erro' && resultadoDoErro(0) === 'erro');
ok('duracao (quadro-util)', duracao(5) === '5 min' && duracao(95) === '1 h 35' && duracao(120) === '2 h' && duracao(3 * 1440 + 240) === '3 d 4 h' && duracao(-3) === '0 min' && duracao(null) === '—');
ok('somaDias atravessa o mes', somaDias('2026-11-28', 7) === '2026-12-05' && somaDias('2026-12-01', -1) === '2026-11-30');
ok('minutos na oficina: check-in -> agora / entrega', minutosNaOficina(ev({ checkin_em: '2026-11-28T07:00:00Z' }), AGORA) === 60 && minutosNaOficina(ev({ checkin_em: '2026-11-28T07:00:00Z', entregue_em: '2026-11-28T07:30:00Z' }), AGORA) === 30 && minutosNaOficina(ev({}), AGORA) === null);

// ---------- 10. textos do pacote "servico" (6 idiomas) e chaves usadas nas telas ----------
{
  const raiz = path.resolve(__dirname, '..');
  const arquivos = ['app/(oficina)/hoje.tsx', 'app/servico/[id].tsx', ...fs.readdirSync(path.join(raiz, 'components/oficina')).filter((f: string) => /^(Folha|CartaoCarro|CartaoServico|NotasInternas|TrocarMecanico)/.test(f)).map((f: string) => `components/oficina/${f}`)];
  const usadas = new Set<string>();
  for (const a of arquivos) for (const m of (fs.readFileSync(path.join(raiz, a), 'utf8') as string).matchAll(/t\(['`]servico\.(\w+)['`]/g)) usadas.add(m[1]);
  for (const s of ['recebido', 'diagnostico', 'em_execucao', 'aguardando_pecas', 'pausa_pecas', 'pausa_cliente', 'pausa_geral', 'teste_final', 'concluido', 'entregue', ...ETAPAS_RAPIDAS.map((e) => e.status), ...ETAPAS_MAIS]) usadas.add(`etapa_${s}`);
  for (const e of ['agendado', 'atrasado', 'naOficina', 'pronto', 'entregue', 'naoVeio', 'cancelado']) usadas.add(`estado_${e}`);
  for (const b of ORDEM_BLOCOS) { usadas.add(chaveTituloBloco(b, true)); usadas.add(chaveTituloBloco(b, false)); }
  for (const a of ['chegou', 'etapa', 'entregar']) usadas.add(a);
  ok(`chaves servico.* usadas nas telas: ${usadas.size}`, usadas.size > 60);
  for (const l of IDIOMAS_APP) {
    const pac = PACOTES.servico[l] as Record<string, string>;
    const faltam = [...usadas].filter((k) => typeof pac[k] !== 'string' || !pac[k].trim());
    ok(`servico ${l}: todas as chaves usadas existem`, faltam.length === 0, faltam);
    ok(`servico ${l}: mesmas chaves que pt`, Object.keys(pac).sort().join() === Object.keys(PACOTES.servico.pt).sort().join());
    ok(`servico ${l}: sem ICU`, !Object.values(pac).some((v) => /\{\w+,\s*(plural|select)/.test(String(v))));
  }
  const principais: Record<string, any> = { pt: localePt, 'pt-PT': localePtPT, en: localeEn, et: localeEt, it: localeIt, ru: localeRu };
  for (const l of IDIOMAS_APP) {
    const p = principais[l];
    const fora = ['CHECKIN_JA_FEITO', 'SEM_CHECKIN', 'NAO_EM_SERVICO', 'NAO_AGENDADO', 'SEM_ACESSO'].filter((c) => !p.erros?.[c]);
    ok(`${l}: erros.* das folhas e oficinaApp.tituloServico existem`, fora.length === 0 && !!(PACOTES.oficinaApp[l] as any).tituloServico && !!p.oficina?.cliente && !!p.constants?.numeroPedido, fora);
  }
}

console.log(`\n${total - falhas}/${total} ok${falhas ? ` - ${falhas} FALHA(S)` : ''}`);
process.exit(falhas ? 1 : 0);
