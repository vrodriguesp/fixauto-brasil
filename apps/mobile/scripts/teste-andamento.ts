// P3 (28/11): regras puras do andamento do motorista (lib/andamento.ts, espelho de /cliente/acompanhamento/[id]).
// Sem tsx no projeto: compila com o tsc do app para uma pasta temporaria e roda com node, por exemplo
//   npx tsc apps/mobile/scripts/teste-andamento.ts --outDir <tmp> --module commonjs --target es2022 --skipLibCheck
//   node <tmp>/scripts/teste-andamento.js
import {
  PASSOS, passoAtual, faseDoAndamento, estadoDoPasso, horaCheckin, horaEntrega, previsaoDaOficina, mesclarEtapas,
  escolherAgenda, fimDaGarantia, diasRestantes, enderecoDaOficina, urlDoMapa, telDe, nomeDoCanal, type AgendaAndamento,
} from '../lib/andamento';

declare const process: { exit(codigo: number): never };
let falhas = 0;
let total = 0;
function confere(nome: string, obtido: unknown, esperado: unknown) {
  total++;
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}: ${JSON.stringify(obtido)}${ok ? '' : ` (esperado ${JSON.stringify(esperado)})`}`);
}

let n = 0;
const et = (status: string, hora = `2026-11-20T${String(8 + n).padStart(2, '0')}:00:00Z`, obs: string | null = null) => ({ id: `e${++n}`, status, observacao: obs, created_at: hora });
const ag = (status: string, extra: Partial<AgendaAndamento> = {}): AgendaAndamento => ({
  id: 'a1', oficina_id: 'o1', status, data_inicio: '2026-11-20T07:00:00Z', checkin_ate: '2026-11-20T09:00:00Z',
  data_fim: '2026-11-22T15:00:00Z', data_fim_prevista: null, checkin_em: null, entregue_em: null, created_at: '2026-11-18T10:00:00Z', ...extra,
});
const seq = (...st: string[]) => st.map((s) => et(s));

// 1) passo atual pela ultima etapa (mesmo statusMap do site)
confere('6 passos na ordem do site', PASSOS, ['recebido', 'diagnostico', 'em_execucao', 'teste_final', 'concluido', 'entregue']);
confere('agendado sem etapa: -1 (carro nao chegou)', passoAtual(ag('agendado'), []), -1);
confere('check-in sem etapa ainda: Recebido (0)', passoAtual(ag('em_andamento'), []), 0);
confere('recebido', passoAtual(ag('em_andamento'), seq('recebido')), 0);
confere('diagnostico', passoAtual(ag('em_andamento'), seq('recebido', 'diagnostico')), 1);
confere('aguardando pecas = passo em execucao', passoAtual(ag('em_andamento'), seq('recebido', 'diagnostico', 'aguardando_pecas')), 2);
confere('pausa cliente = passo em execucao', passoAtual(ag('em_andamento'), seq('recebido', 'em_execucao', 'pausa_cliente')), 2);
confere('pausa pecas = passo em execucao', passoAtual(ag('em_andamento'), seq('recebido', 'pausa_pecas')), 2);
confere('pausa geral = passo em execucao', passoAtual(ag('em_andamento'), seq('recebido', 'pausa_geral')), 2);
confere('voltou da pausa para teste final', passoAtual(ag('em_andamento'), seq('recebido', 'pausa_geral', 'em_execucao', 'teste_final')), 3);
confere('pronto (concluido)', passoAtual(ag('em_andamento'), seq('recebido', 'em_execucao', 'concluido')), 4);
confere('entregue com etapa', passoAtual(ag('concluido'), seq('recebido', 'concluido', 'entregue')), 5);
confere('entregue SEM "pronto" (entrega automatica)', passoAtual(ag('concluido'), seq('recebido', 'em_execucao', 'entregue')), 5);
confere('agenda concluida sem etapa nenhuma (dado antigo): entregue', passoAtual(ag('concluido'), []), 5);
confere('agenda concluida com ultima etapa "pronto" (sem linha entregue): entregue', passoAtual(ag('concluido'), seq('recebido', 'concluido')), 5);
confere('cancelado: -1', passoAtual(ag('cancelado'), seq('recebido')), -1);
confere('sem agenda: -1', passoAtual(null, []), -1);
confere('etapa desconhecida com check-in: Recebido', passoAtual(ag('em_andamento'), seq('xyz')), 0);

// 2) fase e estado do passo
confere('fase agendado', faseDoAndamento(ag('agendado'), []), 'agendado');
confere('fase na oficina', faseDoAndamento(ag('em_andamento'), seq('recebido', 'diagnostico')), 'na_oficina');
confere('fase pronto', faseDoAndamento(ag('em_andamento'), seq('recebido', 'concluido')), 'pronto');
confere('fase entregue', faseDoAndamento(ag('concluido'), seq('recebido', 'entregue')), 'entregue');
confere('fase cancelado', faseDoAndamento(ag('cancelado'), []), 'cancelado');
confere('fase sem agenda', faseDoAndamento(null, []), null);
confere('estado: pausa aparece como estado do passo', estadoDoPasso(seq('recebido', 'pausa_cliente')), 'pausa_cliente');
confere('estado: aguardando pecas', estadoDoPasso(seq('recebido', 'aguardando_pecas')), 'aguardando_pecas');
confere('estado: passo normal = null', estadoDoPasso(seq('recebido', 'em_execucao')), null);
confere('estado: entregue = null mesmo com pausa no fim', estadoDoPasso(seq('pausa_geral'), 'concluido'), null);

// 3) check-in (hora real), entrega e previsao DA OFICINA
const e1 = seq('recebido', 'diagnostico');
confere('check-in = carimbo checkin_em', horaCheckin(ag('em_andamento', { checkin_em: '2026-11-20T08:12:00Z' }), e1), '2026-11-20T08:12:00Z');
confere('check-in sem carimbo = 1a etapa recebido', horaCheckin(ag('em_andamento'), e1), e1[0].created_at);
const e2 = seq('diagnostico', 'recebido');
confere('check-in sem carimbo: procura "recebido"', horaCheckin(ag('em_andamento'), e2), e2[1].created_at);
const e3 = seq('diagnostico');
confere('check-in sem recebido: 1a etapa', horaCheckin(ag('em_andamento'), e3), e3[0].created_at);
confere('agendado nao tem check-in', horaCheckin(ag('agendado', { checkin_em: '2026-11-20T08:00:00Z' }), []), null);
confere('entrega = entregue_em', horaEntrega(ag('concluido', { entregue_em: '2026-11-22T16:00:00Z' }), []), '2026-11-22T16:00:00Z');
const e4 = seq('recebido', 'entregue');
confere('entrega sem carimbo = etapa entregue', horaEntrega(ag('concluido'), e4), e4[1].created_at);
confere('entrega sem etapa = data_fim', horaEntrega(ag('concluido'), []), '2026-11-22T15:00:00Z');
confere('sem entrega antes de concluir', horaEntrega(ag('em_andamento'), e4), null);
confere('previsao = data_fim_prevista', previsaoDaOficina(ag('em_andamento', { data_fim_prevista: '2026-11-23T15:00:00Z' }), seq('recebido')), '2026-11-23T15:00:00Z');
confere('previsao sem prevista = data_fim (como o site)', previsaoDaOficina(ag('em_andamento'), seq('recebido')), '2026-11-22T15:00:00Z');
confere('previsao some quando pronto', previsaoDaOficina(ag('em_andamento'), seq('recebido', 'concluido')), null);
confere('previsao some quando entregue', previsaoDaOficina(ag('concluido'), []), null);
confere('previsao some quando cancelado', previsaoDaOficina(ag('cancelado'), []), null);

// 4) etapas sem repetir (carga + tempo real) e agenda escolhida
const a = et('recebido', '2026-11-20T08:00:00Z');
const b = et('diagnostico', '2026-11-20T09:00:00Z');
confere('mescla sem duplicar e em ordem', mesclarEtapas([b, a], [b, { ...a, observacao: 'chegou' }]).map((x) => [x.id, x.observacao]), [[a.id, 'chegou'], [b.id, null]]);
confere('agenda: a mais recente nao cancelada', escolherAgenda([ag('cancelado', { id: 'velha', created_at: '2026-11-19T00:00:00Z' }), ag('agendado', { id: 'antiga', created_at: '2026-11-10T00:00:00Z' })])?.id, 'antiga');
confere('agenda: remarcada (nova) vence a antiga', escolherAgenda([ag('em_andamento', { id: 'x', created_at: '2026-11-10T00:00:00Z' }), ag('agendado', { id: 'y', created_at: '2026-11-15T00:00:00Z' })])?.id, 'y');
confere('agenda: todas canceladas = a mais recente', escolherAgenda([ag('cancelado', { id: 'c1', created_at: '2026-11-10T00:00:00Z' }), ag('cancelado', { id: 'c2', created_at: '2026-11-12T00:00:00Z' })])?.id, 'c2');
confere('agenda: nenhuma', escolherAgenda([]), null);

// 5) garantia (dias do orcamento, contados da entrega)
const fim = fimDaGarantia('2026-11-22T15:00:00Z', 30);
confere('fim da garantia = entrega + 30 dias', fim?.toISOString(), '2026-12-22T15:00:00.000Z');
confere('dias restantes', diasRestantes(fim, Date.parse('2026-11-28T15:00:00Z')), 24);
confere('dias restantes depois do fim = 0', diasRestantes(fim, Date.parse('2027-01-01T00:00:00Z')), 0);
confere('sem garantia (0 dias)', fimDaGarantia('2026-11-22T15:00:00Z', 0), null);
confere('sem garantia (null)', fimDaGarantia('2026-11-22T15:00:00Z', null), null);
confere('sem entrega', fimDaGarantia(null, 30), null);

// 6) retirada: endereco, mapa, telefone
const of = { endereco: 'Pärnu mnt 10', complemento: '', cep: '10148', cidade: 'Tallinn', latitude: 59.43, longitude: 24.75 };
confere('endereco junta as partes nao vazias', enderecoDaOficina(of), 'Pärnu mnt 10, 10148, Tallinn');
confere('mapa android com coordenadas', urlDoMapa(of, 'android'), 'https://www.google.com/maps/search/?api=1&query=59.43%2C24.75');
confere('mapa ios com coordenadas', urlDoMapa(of, 'ios'), 'http://maps.apple.com/?q=59.43%2C24.75');
confere('mapa sem coordenadas usa o endereco', urlDoMapa({ ...of, latitude: null, longitude: null }, 'web'), `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Pärnu mnt 10, 10148, Tallinn')}`);
confere('mapa sem nada', urlDoMapa({}, 'android'), null);
confere('telefone com espacos', telDe('+372 5555 1234'), 'tel:+37255551234');
confere('telefone vazio', telDe(''), null);
confere('telefone curto demais', telDe('123'), null);

// 7) canal do tempo real unico por instancia (licao de 27/11)
const c1 = nomeDoCanal('a1', 1000, 0.1), c2 = nomeDoCanal('a1', 1000, 0.2);
confere('dois componentes na mesma agenda = canais diferentes', c1 !== c2 && c1.startsWith('andamento-mobile-a1-'), true);

console.log(falhas ? `\n${falhas} FALHA(S) de ${total}` : `\nTUDO OK (${total})`);
if (falhas) process.exit(1);
