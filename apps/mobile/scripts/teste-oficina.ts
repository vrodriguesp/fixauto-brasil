// App da oficina (27/11): regras puras sem aparelho - destino do aviso por papel, canal do push, caixa de
// pedidos (espelho do site), validacao e gravacao do orcamento, helpers de turnos portados do site.
//   cd apps/web && npx tsx ../mobile/scripts/teste-oficina.ts      (tsx resolve o @fixauto/shared em TS)
import { destinoDoAviso } from '../lib/destino-aviso';
import { podeMudarEndereco } from '../lib/endereco-pedido';
import { canalDoAviso, prioridadeDoCanal } from '../lib/canal-aviso';
import { oficinaVePedido, paraResponder, agruparPedidos, corDaEspera, partesDaEspera, type PedidoCaixa, type OficinaCaixa } from '../lib/caixa-pedidos';
import { validarOrcamento, validadeMinima, itensParaGravar, slotsParaGravar, observacoesComComissao, percentualComissao } from '../lib/orcamento-form';
import { conflitoHorario, erroValidade, validadeSugerida, somarDias, maiorData } from '../lib/turnos';
import { destinoDoLinkCurto } from '../lib/link-curto';
import { lerValor } from '../lib/valor';
import { mesmaTela } from '../lib/mesma-tela';
import { cacheOficinaVale } from '../lib/cache-perfil';
import { cargoDaConta, abasDoCargo, abaInicial, podeVerPedidos, podeEntregar, podeAtribuir, podeCriarCotacao, podeRevisar, podeRegistrarNaoVeio, veSoOsProprios } from '../lib/permissoes-oficina';
import { PACOTES, comPacotes, IDIOMAS_APP } from '../i18n/pacotes';
import { propostaDataVencida } from '../lib/turnos';
import { situacaoDoPedido } from '../lib/situacao';
import { folgaComSugestoes, FOLGA_TECLADO } from '../lib/folga-teclado';
import { avisosVisiveis } from '../lib/dispensar-avisos';
import { diaPreferido, partePreferida, textoPreferencia, temPreferencia } from '../lib/preferencia-horario';
import localePt from '../i18n/locales/pt.json';
import localePtPT from '../i18n/locales/pt-PT.json';
import localeEn from '../i18n/locales/en.json';
import localeEt from '../i18n/locales/et.json';
import localeIt from '../i18n/locales/it.json';
import localeRu from '../i18n/locales/ru.json';

let falhas = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { if (!cond) { falhas++; console.log('FALHA', nome, extra ?? ''); } else console.log('ok   ', nome); };

// 1. destino do aviso: motorista x oficina
const sol = '11111111-1111-1111-1111-111111111111', of = '22222222-2222-2222-2222-222222222222', pag = '33333333-3333-3333-3333-333333333333';
ok('cliente: novo_orcamento -> pedido', destinoDoAviso({ tipo: 'novo_orcamento', dados: { solicitacao_id: sol } }) === `/solicitacao/${sol}`);
ok('cliente: nova_mensagem -> conversa com oficina', destinoDoAviso({ tipo: 'nova_mensagem', dados: { solicitacao_id: sol, oficina_id: of } }, 'cliente') === `/conversa/${sol}?oficina=${of}`);
ok('cliente: nova_mensagem pagador -> pagador=1', destinoDoAviso({ tipo: 'nova_mensagem', dados: { solicitacao_id: sol, oficina_id: of, pagador_id: pag } }, 'cliente') === `/conversa/${sol}?oficina=${of}&pagador=1`);
ok('cliente: pedido_novas_datas nao abre', destinoDoAviso({ tipo: 'pedido_novas_datas', dados: { solicitacao_id: sol } }, 'cliente') === null);
ok('cliente: pedido_fotos nao abre', destinoDoAviso({ tipo: 'pedido_fotos', dados: { solicitacao_id: sol } }) === null);
for (const t of ['nova_solicitacao', 'pedido_convite', 'cobranca_admin_solicitacao']) ok(`oficina: ${t} -> formulario do orcamento`, destinoDoAviso({ tipo: t, dados: { solicitacao_id: sol } }, 'oficina') === `/orcamento/${sol}`);
ok('oficina: nova_mensagem -> conversa (oficina + pagador uuid)', destinoDoAviso({ tipo: 'nova_mensagem', dados: { solicitacao_id: sol, oficina_id: of, pagador_id: pag } }, 'oficina') === `/conversa/${sol}?oficina=${of}&pagador=${pag}`);
ok('oficina: nova_mensagem sem pagador', destinoDoAviso({ tipo: 'nova_mensagem', dados: { solicitacao_id: sol, oficina_id: of } }, 'oficina') === `/conversa/${sol}?oficina=${of}`);
for (const t of ['orcamento_aceito', 'orcamento_recusado', 'pedido_novas_datas', 'pedido_fotos', 'revisao_orcamento_decidida', 'pedido_expirado', 'nova_avaliacao', 'emergencia'])
  ok(`oficina: ${t} -> pedido`, destinoDoAviso({ tipo: t, dados: { solicitacao_id: sol } }, 'oficina') === `/pedido-oficina/${sol}`);
ok('oficina: sem solicitacao_id nem peca -> nada (conta)', destinoDoAviso({ tipo: 'conta_excluida', dados: {} }, 'oficina') === null);
ok('oficina: emergencia sem pedido -> nada', destinoDoAviso({ tipo: 'emergencia', dados: { emergencia_id: 'x' } }, 'oficina') === null);
ok('dados nulos nao quebram', destinoDoAviso({ tipo: 'nova_solicitacao', dados: null }, 'oficina') === null);

// 2. canal do push (espelho do servidor)
for (const t of ['nova_solicitacao', 'pedido_convite', 'cobranca_admin_solicitacao', 'novo_orcamento', 'orcamento_aceito', 'emergencia']) ok(`canal ${t} = pedidos/high`, canalDoAviso(t) === 'pedidos' && prioridadeDoCanal('pedidos') === 'high');
ok('canal nova_mensagem = mensagens', canalDoAviso('nova_mensagem') === 'mensagens');
for (const t of ['pedido_novas_datas', 'data', 'servico_concluido', 'pedido_fotos', 'cotacao_peca_respondida', 'xpto']) ok(`canal ${t} = avisos/default`, canalDoAviso(t) === 'avisos' && prioridadeDoCanal('avisos') === 'default');
ok('canal carro pronto (servico_atualizado etapa concluido) = pedidos', canalDoAviso('servico_atualizado', { etapa: 'concluido' }) === 'pedidos');
ok('canal outra etapa = avisos', canalDoAviso('servico_atualizado', { etapa: 'diagnostico' }) === 'avisos' && canalDoAviso('servico_atualizado') === 'avisos');

// 3. caixa de pedidos
const oficina: OficinaCaixa = { id: of, latitude: 59.4325, longitude: 24.7703, raio_atendimento_km: 30, especialidades: ['mecanica', 'funilaria'], pais: 'EE' };
const agora = Date.parse('2026-11-27T12:00:00Z');
const base = (x: Partial<PedidoCaixa>): PedidoCaixa => ({ id: 'p', status: 'aberta', tipo: 'mecanica', latitude: 59.44, longitude: 24.75, created_at: new Date(agora - 30 * 60e3).toISOString(), ...x });
ok('ve pedido no raio e da especialidade', oficinaVePedido(base({}), oficina));
ok('nao ve pedido de outra especialidade', !oficinaVePedido(base({ tipo: 'vidros' }), oficina));
ok('ve se convidada mesmo de outra especialidade', oficinaVePedido(base({ tipo: 'vidros', convites: [{ oficina_id: of }] }), oficina));
ok('nao ve pedido longe (Tartu)', !oficinaVePedido(base({ latitude: 58.38, longitude: 26.72 }), oficina));
ok('ve longe se o orcamento dela foi aceito', oficinaVePedido(base({ latitude: 58.38, longitude: 26.72, orcamentos: [{ oficina_id: of, status: 'aceito' }] }), oficina));
ok('paraResponder: aberto sem orcamento', paraResponder({ status: 'aberta', orcamentos: [] }, of, false));
ok('paraResponder: dispensado nao', !paraResponder({ status: 'aberta', orcamentos: [] }, of, true));
ok('paraResponder: ja orcado nao', !paraResponder({ status: 'em_orcamento', orcamentos: [{ oficina_id: of, status: 'enviado' }] }, of, false));
const hoje = '2026-11-27';
const lista: PedidoCaixa[] = [
  base({ id: 'novo-normal', created_at: new Date(agora - 10 * 60e3).toISOString() }),
  base({ id: 'novo-acidente', emergencia_id: 'e', created_at: new Date(agora - 5 * 60e3).toISOString() }),
  base({ id: 'novo-urgente', urgencia: 'alta', created_at: new Date(agora - 2 * 60e3).toISOString() }),
  base({ id: 'novo-velho', created_at: new Date(agora - 50 * 3600e3).toISOString() }),
  base({ id: 'enviado', status: 'em_orcamento', orcamentos: [{ oficina_id: of, status: 'enviado', created_at: new Date(agora - 3600e3).toISOString(), validade: '2026-12-05' }] }),
  base({ id: 'visto', status: 'em_orcamento', orcamentos: [{ oficina_id: of, status: 'visualizado', created_at: new Date(agora - 7200e3).toISOString(), validade: '2026-12-05' }] }),
  base({ id: 'aceito', status: 'aceita', orcamentos: [{ oficina_id: of, status: 'aceito', created_at: new Date(agora - 9000e3).toISOString(), validade: '2026-12-05' }] }),
  base({ id: 'vencido', status: 'em_orcamento', orcamentos: [{ oficina_id: of, status: 'enviado', created_at: new Date(agora - 9000e3).toISOString(), validade: '2026-11-20' }] }),
  base({ id: 'perdido', status: 'aceita', orcamentos: [{ oficina_id: of, status: 'enviado', created_at: new Date(agora - 9000e3).toISOString(), validade: '2026-12-05' }, { oficina_id: 'outra', status: 'aceito' }] }),
  base({ id: 'entregue', status: 'concluida', orcamentos: [{ oficina_id: of, status: 'aceito', created_at: new Date(agora - 9000e3).toISOString(), validade: '2026-12-05' }] }),
  base({ id: 'recusado', status: 'em_orcamento', orcamentos: [{ oficina_id: of, status: 'recusado', created_at: new Date(agora - 9000e3).toISOString(), validade: '2026-12-05', recusado_motivo: 'preco' }] }),
  base({ id: 'dispensado' }),
  base({ id: 'cancelado', status: 'cancelada' }),
  base({ id: 'fora', tipo: 'vidros' }),
];
const g = agruparPedidos(lista, oficina, new Map([['dispensado', { solicitacao_id: 'dispensado', motivo: 'longe', comentario: null, created_at: new Date(agora).toISOString() }]]), hoje, agora);
ok('responder: acidente > urgente > normal > velho', g.responder.map((x) => x.s.id).join(',') === 'novo-acidente,novo-urgente,novo-normal,novo-velho', g.responder.map((x) => x.s.id));
ok('respondidos: aceito primeiro, depois orcamento mais recente', g.respondidos.map((x) => `${x.s.id}:${x.estado}`).join(',') === 'aceito:aceito,enviado:enviado,visto:visto', g.respondidos.map((x) => x.s.id));
ok('encerrados: estados certos', g.encerrados.map((x) => x.estado).sort().join(',') === 'dispensado,entregue,expirado,perdido,recusado', g.encerrados.map((x) => `${x.s.id}:${x.estado}`));
ok('cancelado e fora do raio nao aparecem', ![...g.responder, ...g.respondidos, ...g.encerrados].some((x) => ['cancelado', 'fora'].includes(x.s.id)));
ok('cor da espera', corDaEspera(new Date(agora - 30 * 60e3).toISOString(), agora) === 'verde' && corDaEspera(new Date(agora - 2 * 3600e3).toISOString(), agora) === 'ambar' && corDaEspera(new Date(agora - 5 * 3600e3).toISOString(), agora) === 'vermelho' && corDaEspera(new Date(agora - 50 * 3600e3).toISOString(), agora) === 'cinza');
ok('partes da espera', JSON.stringify(partesDaEspera(26 * 3600e3 + 5 * 60e3)) === JSON.stringify({ d: 1, h: 2, m: 5 }));

// 4. helpers de turnos portados
const horario = { seg: { aberto: true, inicio: '08:00', fim: '18:00' }, ter: { aberto: true, inicio: '08:00', fim: '18:00' }, qua: { aberto: true, inicio: '08:00', fim: '18:00' }, qui: { aberto: true, inicio: '08:00', fim: '18:00' }, sex: { aberto: true, inicio: '08:00', fim: '18:00' }, sab: { aberto: false }, dom: { aberto: false } };
ok('conflitoHorario: sabado fechado', conflitoHorario('2026-11-28', 'manha', horario) === 'fechado');
ok('conflitoHorario: segunda aberta', conflitoHorario('2026-11-30', 'manha', horario) === null);
ok('conflitoHorario: sem horario = null', conflitoHorario('2026-11-28', 'manha', null) === null);
ok('somarDias', somarDias('2026-11-27', 5) === '2026-12-02' && somarDias('2026-12-30', 2) === '2027-01-01');
ok('maiorData', maiorData(['2026-12-01', null, '2026-12-10', '2026-11-30']) === '2026-12-10');
ok('validadeSugerida pula fim de semana', validadeSugerida('2026-11-28', horario) === '2026-12-07'); // 28/11 + 7 = sab 05/12 -> seg 07/12
ok('erroValidade', erroValidade('', [], hoje) === 'vazia' && erroValidade('2026-11-20', [], hoje) === 'passado' && erroValidade('2026-12-01', ['2026-12-03'], hoje) === 'antes' && erroValidade('2026-12-10', ['2026-12-03'], hoje) === null);

// 5. validacao do orcamento (mesmas regras do site)
const agoraD = new Date('2026-11-27T10:00:00Z'); // 12:00 em Tallinn
const itensOk = [{ descricao: 'Reparo', tipo: 'mao_de_obra' as const, quantidade: 1, valor_unitario: 120 }];
const slotOk = [{ data: '2026-11-30', hora_inicio: '08:00', hora_fim: '10:00' }];
let e = validarOrcamento({ itens: itensOk, slots: slotOk, validade: '2026-12-07', horario, pais: 'EE', datasVisiveis: true, agora: agoraD });
ok('orcamento valido passa', e.faltas.length === 0, e);
e = validarOrcamento({ itens: [{ descricao: '', tipo: 'peca', quantidade: 1, valor_unitario: 0 }], slots: [], validade: '', horario, pais: 'EE', datasVisiveis: true, agora: agoraD });
ok('tudo em falta: valor, datas, validade (nessa ordem)', e.faltas.join(',') === 'valor,datas,validade' && e.semValor && e.semCheckin && e.validade === 'vazia');
e = validarOrcamento({ itens: itensOk, slots: [{ data: '2026-11-27', hora_inicio: '08:00', hora_fim: '10:00' }], validade: '2026-12-07', horario, pais: 'EE', datasVisiveis: true, agora: agoraD });
ok('janela de hoje que ja acabou = horario passado', e.horarioPassado && e.faltas.join(',') === 'datas');
e = validarOrcamento({ itens: itensOk, slots: [{ data: '2026-11-28', hora_inicio: '08:00', hora_fim: '10:00' }], validade: '2026-12-07', horario, pais: 'EE', datasVisiveis: true, agora: agoraD });
ok('dia fechado pelo perfil bloqueia', e.diaFechado && e.faltas.join(',') === 'datas');
e = validarOrcamento({ itens: itensOk, slots: slotOk, validade: '2026-11-27', horario, pais: 'EE', datasVisiveis: true, agora: agoraD });
ok('validade hoje = passado (minimo amanha)', e.validade === 'passado' || e.validade === 'antes');
e = validarOrcamento({ itens: itensOk, slots: slotOk, validade: '2026-11-29', horario, pais: 'EE', datasVisiveis: true, agora: agoraD });
ok('validade antes da ultima data de check-in', e.validade === 'antes');
e = validarOrcamento({ itens: itensOk, slots: [], validade: '2026-12-07', horario, pais: 'EE', datasVisiveis: false, agora: agoraD });
ok('carro ja na oficina: sem datas e passa', e.faltas.length === 0);
e = validarOrcamento({ itens: itensOk, slots: [], validade: '', horario, pais: 'EE', datasVisiveis: false, agora: agoraD });
ok('carro ja na oficina: validade vazia ainda conta', e.faltas.join(',') === 'validade');
ok('validadeMinima = amanha ou ultima data', validadeMinima([], 'EE', agoraD) === '2026-11-28' && validadeMinima([{ data: '2026-12-03', hora_inicio: '08:00', hora_fim: '10:00' }], 'EE', agoraD) === '2026-12-03');

// 6. payloads como o site grava
const itens = itensParaGravar([{ descricao: '', tipo: 'mao_de_obra', quantidade: 2, valor_unitario: 50 }, { descricao: '', tipo: 'peca', quantidade: 1, valor_unitario: 0 }], 'Kere ja värvimine');
ok('item sem nome ganha o rotulo do tipo; item vazio sai', itens.length === 1 && itens[0].descricao === 'Kere ja värvimine' && itens[0].valor_total === 100);
const slots = slotsParaGravar([{ data: '2026-11-30', hora_inicio: '13:00', hora_fim: '15:00' }, { data: '', hora_inicio: '', hora_fim: '' }], 3);
ok('slot: turno derivado, previsao = data + prazo', slots.length === 1 && slots[0].turno === 'tarde' && slots[0].data_previsao_entrega === '2026-12-03' && slots[0].hora_inicio === '13:00');
ok('observacoes com prefixo da comissao', observacoesComComissao('  Garantia 90 dias ', 'absorver', 10) === '[COMISSAO:absorver:10]\nGarantia 90 dias' && observacoesComComissao('', 'absorver', 8.5) === '[COMISSAO:absorver:8.5]');
ok('percentual da comissao: padrao 10%, fixo limitado ao total', percentualComissao(200, null) === 10 && percentualComissao(200, { tipo: 'percentual', taxa: 0.08 }) === 8 && percentualComissao(100, { tipo: 'valor_fixo', valorFixo: 150 }) === 100 && percentualComissao(0, null) === 0);

// 7. link curto /r/<numero>: so o puro e o ?o= ficam no app; as variantes que o site resolve sem login vao ao navegador (S2)
ok('link puro -> app', destinoDoLinkCurto({ numero: '111595' }).tipo === 'app');
ok('link ?o=et (e-mail da oficina) -> app', destinoDoLinkCurto({ numero: '111595', o: 'et' }).tipo === 'app');
const variantes: [string, Record<string, string>][] = [
  ['?s= parar lembretes', { s: 'abc123', l: 'et' }], ['?k= acesso sem senha', { k: 'tok', o: 'et' }], ['?k=&d=1 nao tenho interesse', { k: 'tok', o: 'et', d: '1' }],
  ['?c=1 chat', { c: '1' }], ['?c=1&g=1&of= chat do pagador', { c: '1', g: '1', of: '22222222-2222-2222-2222-222222222222' }],
  ['?l= outro motorista', { l: 'ru' }], ['?k= com c', { k: 'tok', c: '1' }],
];
for (const [nome, p] of variantes) {
  const r = destinoDoLinkCurto({ numero: '111595', ...p });
  const q = r.tipo === 'navegador' ? new URLSearchParams(r.query) : null;
  ok(nome + ' -> navegador com a mesma query', !!q && !q.has('numero') && Object.keys(p).every((k) => q.get(k) === p[k]), r);
}
ok('?o=&p=1 (novas datas / aceite) -> app, pedido da oficina', ((r) => r.tipo === 'app' && r.rota === 'pedido')(destinoDoLinkCurto({ numero: '1', o: 'et', p: '1' })));
ok('?o=&m=1 (mensagem sem ler) -> app, conversa', ((r) => r.tipo === 'app' && r.rota === 'conversa' && !r.pagador)(destinoDoLinkCurto({ numero: '1', o: 'et', m: '1' })));
ok('?o=&m=1&pg=<uuid> -> conversa do pagador', ((r) => r.tipo === 'app' && r.rota === 'conversa' && r.pagador === '22222222-2222-2222-2222-222222222222')(destinoDoLinkCurto({ numero: '1', o: 'et', m: '1', pg: '22222222-2222-2222-2222-222222222222' })));
ok('parametro vazio nao conta', destinoDoLinkCurto({ numero: '1', s: '' }).tipo === 'app');
ok('params nulos -> app', destinoDoLinkCurto(null).tipo === 'app');

// 8. valores digitados (M7): formatos aceitos; letras, negativo e vazio = invalido
const casosValor: [string, number | null][] = [['50', 50], ['50,5', 50.5], ['50.5', 50.5], ['1 234,56', 1234.56], ['1\u202f234,56', 1234.56], ['1.234,56', 1234.56], ['1,234.56', 1234.56], ['1.234', 1234], ['1,234', 1234], ['1 234', 1234], ['0', 0], ['99,90', 99.9], ['abc', null], ['12abc', null], ['-10', null], ['', null], ['  ', null],
  // revisao 28/11: milhar repetido, grupos errados, separador sem digito, mais de 2 decimais
  ['1.000.000', 1000000], ['1,234,567', null] /* acima do teto */, ['1,000,000', 1000000], ['999.999,99', 999999.99], ['12.345,67', 12345.67], ['1.5.0', null], ['1.2.3,4', null], ['1.23.456', null], ['0.500', 0.5], ['0,50', 0.5], [',', null], ['.', null], ['5,', null], [',5', null], ['1,2345', null], ['1.234.5', null], ['10.000', 10000], ['100.000,00', 100000],
  // re-revisao 28/11: 4+ decimais, zero a esquerda, teto
  ['1,0000', null], ['1,2345', null], ['01.000', null], ['007', null], ['0', 0], ['0,5', 0.5], ['1000000', 1000000], ['1.000.000,00', 1000000], ['1000001', null], ['1.000.001', null]];
for (const [txt, esperado] of casosValor) ok('lerValor(' + JSON.stringify(txt) + ') = ' + esperado, lerValor(txt) === esperado, lerValor(txt));

// 9. aviso da tela ja aberta nao empilha (A1)
ok('mesma conversa (oficina igual)', mesmaTela('/conversa/' + sol, { id: sol, oficina: of }, '/conversa/' + sol + '?oficina=' + of));
ok('conversa de outra oficina = outra tela', !mesmaTela('/conversa/' + sol, { id: sol, oficina: of }, '/conversa/' + sol + '?oficina=outra'));
ok('conversa do pagador = outra tela', !mesmaTela('/conversa/' + sol, { id: sol, oficina: of }, '/conversa/' + sol + '?oficina=' + of + '&pagador=' + pag));
ok('pedido aberto = mesma tela', mesmaTela('/pedido-oficina/' + sol, { id: sol }, '/pedido-oficina/' + sol));
ok('outro pedido = outra tela', !mesmaTela('/pedido-oficina/' + sol, { id: sol }, '/pedido-oficina/outro'));
ok('sem pathname = nao', !mesmaTela(null, {}, '/conversa/' + sol));

// 10. perdeu para outra oficina: "outra oficina", nao "cliente recusou" (M11)
const gP = agruparPedidos([
  base({ id: 'perdeu-marcado', status: 'aceita', orcamentos: [{ oficina_id: of, status: 'recusado', recusado_no_aceite: true, created_at: new Date(agora).toISOString(), validade: '2026-12-05' }, { oficina_id: 'outra', status: 'aceito' }] }),
  base({ id: 'perdeu-sem-marca', status: 'aceita', orcamentos: [{ oficina_id: of, status: 'recusado', created_at: new Date(agora).toISOString(), validade: '2026-12-05' }, { oficina_id: 'outra', status: 'aceito' }] }),
  base({ id: 'recusou-mesmo', status: 'em_orcamento', orcamentos: [{ oficina_id: of, status: 'recusado', recusado_motivo: 'preco', created_at: new Date(agora).toISOString(), validade: '2026-12-05' }] }),
], oficina, new Map(), hoje, agora);
ok('recusado no aceite -> perdido', gP.encerrados.find((x) => x.s.id === 'perdeu-marcado')?.estado === 'perdido');
ok('recusado com outra aceita -> perdido', gP.encerrados.find((x) => x.s.id === 'perdeu-sem-marca')?.estado === 'perdido');
ok('recusa do cliente continua recusado', gP.encerrados.find((x) => x.s.id === 'recusou-mesmo')?.estado === 'recusado');

// 11. nenhuma chave de traducao do app com ICU ({x, plural ...}) - o i18next do app nao entende (A2)
// com as pastas dos pacotes juntas, como o app carrega (i18n/index.ts)
const LOCALES: Record<string, any> = Object.fromEntries(Object.entries({ pt: localePt, 'pt-PT': localePtPT, en: localeEn, et: localeEt, it: localeIt, ru: localeRu }).map(([l, j]) => [l, comPacotes(l as any, j as any)]));
for (const l of Object.keys(LOCALES)) {
  const j = LOCALES[l];
  const ruins: string[] = [];
  (function andar(o: any, p: string) { for (const [k, v] of Object.entries(o)) { if (typeof v === 'string') { if (/\{\w+,\s*(plural|select|selectordinal)/.test(v)) ruins.push(p + k); } else andar(v, p + k + '.'); } })(j, '');
  ok('locale ' + l + ' sem ICU', ruins.length === 0, ruins);
  ok('locale ' + l + ' tem statusSolicitacao.expirada e prazoDias_um', !!j.constants.statusSolicitacao.expirada && !!j.oficina.prazoDias_um);
}

// 12. cache da oficina so vale para a conta que o gravou (revisao 28/11)
ok('cache da dona vale', cacheOficinaVale({ oficina: { profile_id: 'u1' }, funcionario: null }, 'u1'));
ok('cache da equipe vale', cacheOficinaVale({ oficina: { profile_id: 'dona' }, funcionario: { profile_id: 'u2' } }, 'u2'));
ok('cache de outra conta nao vale', !cacheOficinaVale({ oficina: { profile_id: 'dona' }, funcionario: null }, 'u3'));
ok('cache vazio nao vale', !cacheOficinaVale(null, 'u1') && !cacheOficinaVale({ oficina: null }, 'u1'));

// 13. ciclo completo (P0, 28/11): destino dos passos do servico e das pecas (espelho de link-notificacao.ts)
const ag = '44444444-4444-4444-4444-444444444444', cot = '55555555-5555-5555-5555-555555555555', resp = '66666666-6666-6666-6666-666666666666', ped = '77777777-7777-7777-7777-777777777777';
ok('nota interna -> servico do carro', destinoDoAviso({ tipo: 'nota_interna_veiculo', dados: { agenda_id: ag } }, 'oficina') === `/servico/${ag}`);
ok('nota interna sem agenda -> Hoje', destinoDoAviso({ tipo: 'nota_interna_veiculo', dados: {} }, 'oficina') === '/hoje');
for (const t of ['revisao_orcamento_decidida', 'data_proposta_aceita', 'data_contestada', 'agendamento_cancelado_cliente', 'novas_datas_respondidas', 'servico_atualizado'])
  ok(`oficina: passo ${t} -> pedido (com o cartao do servico)`, destinoDoAviso({ tipo: t, dados: { solicitacao_id: sol } }, 'oficina') === `/pedido-oficina/${sol}`);
for (const t of ['servico_atualizado', 'servico_concluido', 'revisao_orcamento', 'data_mudada', 'data_combinada', 'agendamento_cancelado_oficina', 'no_show'])
  ok(`motorista: passo ${t} -> pedido (sem mudanca)`, destinoDoAviso({ tipo: t, dados: { solicitacao_id: sol, agenda_id: ag } }, 'cliente') === `/solicitacao/${sol}`);
const pecaO = (tipo: string, dados: Record<string, string>) => destinoDoAviso({ tipo, dados }, 'oficina');
ok('peca respondida -> cotacao', pecaO('cotacao_peca_respondida', { cotacao_id: cot }) === `/pecas/${cot}`);
ok('peca expirada -> cotacao', pecaO('cotacao_peca_expirada', { cotacao_id: cot }) === `/pecas/${cot}`);
ok('cotacao disponivel (aba Vender) -> aba Vender do app', pecaO('cotacao_peca_disponivel', { cotacao_id: cot, link: '/oficina/pecas?aba=vender' }) === '/pecas?aba=vender');
ok('pedido confirmado para a fornecedora -> aba Vender do app', pecaO('pedido_peca_confirmado', { cotacao_id: cot, pedido_id: ped, link: '/oficina/pecas?aba=vender' }) === '/pecas?aba=vender');
ok('fechada com outro (fornecedora) -> aba Vender do app', pecaO('cotacao_peca_fechada_outro', { cotacao_id: cot, link: '/oficina/pecas?aba=vender' }) === '/pecas?aba=vender');
ok('mensagem de peca com conversa -> conversa do app', pecaO('mensagem_peca', { cotacao_id: cot, link: `/oficina/pecas/conversa/${resp}` }) === `/pecas/conversa/${resp}`);
ok('1a mensagem para a compradora -> cotacao', pecaO('mensagem_peca', { cotacao_id: cot, link: `/oficina/pecas/conversa/nova?cotacaoId=${cot}&pecaDescricao=x&fornecedorTipo=loja&fornecedorId=f` }) === `/pecas/${cot}`);
const nova = `/oficina/pecas/conversa/nova?cotacaoId=${cot}&pecaDescricao=x&compradoraNome=Oficina%20A`;
ok('1a mensagem para a fornecedora -> conversa nova do app (mesma query)', pecaO('mensagem_peca', { cotacao_id: cot, link: nova }) === `/pecas/conversa/nova?cotacaoId=${cot}&pecaDescricao=x&compradoraNome=Oficina+A`);
ok('pedido cancelado (compradora) -> aba Pecas com o pedido', pecaO('pedido_peca_cancelado', { cotacao_id: cot, pedido_id: ped, link: `/oficina/pecas?pedido=${ped}` }) === `/pecas?pedido=${ped}`);
ok('pedido entregue sem cotacao -> aba Pecas com o pedido', pecaO('pedido_peca_entregue', { pedido_id: ped }) === `/pecas?pedido=${ped}`);
ok('link estranho nao vale: cotacao', pecaO('cotacao_peca_respondida', { cotacao_id: cot, link: 'https://exemplo.com' }) === `/pecas/${cot}`);
ok('novidades -> site (Melhorias)', pecaO('novidades', {}) === 'site:/oficina/melhorias' && pecaO('novidades', { link: '/oficina/perfil' }) === 'site:/oficina/perfil' && pecaO('novidades', { link: 'https://x' }) === 'site:/oficina/melhorias');
ok('acidente antigo sem pedido continua sem tela', pecaO('emergencia', { emergencia_id: 'x' }) === null);
ok('motorista: aviso de peca nao abre nada', destinoDoAviso({ tipo: 'cotacao_peca_respondida', dados: { cotacao_id: cot } }, 'cliente') === null);

// 14. permissoes por cargo (espelho do Navbar e das rotas do site)
ok('cargo: sem funcionario = dona; admin; mecanico', cargoDaConta(null) === 'dona' && cargoDaConta({ cargo: 'admin' }) === 'admin' && cargoDaConta({ cargo: 'mecanico' }) === 'mecanico');
ok('abas da dona', abasDoCargo('dona').join(',') === 'hoje,pedidos,mensagens,pecas,perfil');
ok('abas do admin: com Pecas (dono 29/11, como o site)', abasDoCargo('admin').join(',') === 'hoje,pedidos,mensagens,pecas,perfil');
ok('abas do mecanico: Hoje, Mensagens, Perfil', abasDoCargo('mecanico').join(',') === 'hoje,mensagens,perfil');
ok('aba inicial: dona e admin Pedidos (P-2), mecanico Hoje', abaInicial('dona') === 'pedidos' && abaInicial('admin') === 'pedidos' && abaInicial('mecanico') === 'hoje');
ok('aba inicial sempre e uma aba do cargo', (['dona', 'admin', 'mecanico'] as const).every((c) => abasDoCargo(c).includes(abaInicial(c))));
ok('entregar e revisar: dona e admin', podeEntregar('dona') && podeEntregar('admin') && !podeEntregar('mecanico') && podeRevisar('dona') && podeRevisar('admin') && !podeRevisar('mecanico'));
ok('atribuir, nao veio e cotacao: so a dona', podeAtribuir('dona') && !podeAtribuir('admin') && !podeAtribuir('mecanico') && podeRegistrarNaoVeio('dona') && !podeRegistrarNaoVeio('admin') && podeCriarCotacao('dona') && !podeCriarCotacao('admin') && !podeCriarCotacao('mecanico'));
ok('pedidos e carros proprios', podeVerPedidos('admin') && !podeVerPedidos('mecanico') && veSoOsProprios('mecanico') && !veSoOsProprios('admin'));

// 15. textos por pacote (i18n/locales/<ns>/): merge raso em translation.<ns>, mesmas chaves nos 6 idiomas
ok('merge raso: pasta por cima do principal, resto mantido', JSON.stringify((comPacotes('pt', { oficinaApp: { velho: 'a', abaHoje: 'x' }, outro: 1 }) as any).oficinaApp) === JSON.stringify({ velho: 'a', ...PACOTES.oficinaApp.pt }) && (comPacotes('pt', { outro: 1 }) as any).outro === 1);
ok('pastas registradas', ['oficinaApp', 'servico', 'posAceite', 'andamento', 'pecasApp', 'oficinaMais', 'balcao'].every((ns) => !!PACOTES[ns]));
for (const ns of Object.keys(PACOTES)) {
  const chaves = (l: (typeof IDIOMAS_APP)[number]) => Object.keys(PACOTES[ns][l]).sort().join(',');
  ok(`pacote ${ns}: mesmas chaves nos 6 idiomas`, IDIOMAS_APP.every((l) => chaves(l) === chaves('pt')));
}
ok('abas e titulos novos existem nos 6 idiomas', IDIOMAS_APP.every((l) => ['abaHoje', 'abaPecas', 'tituloServico', 'tituloRevisao', 'tituloCotacao', 'tituloNovaCotacao', 'tituloConversaPeca', 'tituloGarantias', 'tituloAvaliacoes', 'tituloEquipe', 'emPreparo'].every((k) => typeof (LOCALES[l].oficinaApp || {})[k] === 'string' && LOCALES[l].oficinaApp[k].length > 0)));

// 16. app-ciclo (teste do dono 28/11): proposta de data vencida, teclado no endereco, X nos avisos, preferencia
{
  const rev = { nova_data_checkin: '2026-12-01', nova_hora: '08:00:00', novo_turno: 'manha' };
  // Tallinn no inverno = UTC+2: 08:00 local = 06:00 UTC
  ok('proposta: antes do inicio nao vence', !propostaDataVencida(rev, 'EE', new Date('2026-12-01T05:59:00Z')));
  ok('proposta: depois do inicio vence (mesma regra do servidor ao aprovar)', propostaDataVencida(rev, 'EE', new Date('2026-12-01T06:01:00Z')));
  ok('proposta 100143 (18/11) vencida em 28/11', propostaDataVencida({ nova_data_checkin: '2026-11-18', nova_hora: null, novo_turno: 'manha' }, 'IT', new Date('2026-11-28T07:00:00Z')));
  ok('proposta so com turno: tarde comeca 13:00 local', !propostaDataVencida({ nova_data_checkin: '2026-12-01', novo_turno: 'tarde' }, 'EE', new Date('2026-12-01T10:59:00Z')) && propostaDataVencida({ nova_data_checkin: '2026-12-01', novo_turno: 'tarde' }, 'EE', new Date('2026-12-01T11:01:00Z')));
  ok('proposta sem data nao vence', !propostaDataVencida(null) && !propostaDataVencida({ nova_data_checkin: null }));
  const passou = { status: 'pendente', tipo: 'data', nova_data_checkin: '2026-11-18', nova_hora: '08:00', novo_turno: 'manha' };
  const futura = { ...passou, nova_data_checkin: '2099-01-05' };
  const sAceita = (r: any) => ({ status: 'aceita', orcamentos: [], orcamento_revisoes: [r], agenda: [{ status: 'agendado', data_inicio: '2026-11-19T06:00:00Z', oficina: { pais: 'EE' } }] });
  ok('motorista: proposta vencida nao prende em "aprove a nova data"', situacaoDoPedido(sAceita(passou)).chave === 'agendado');
  ok('motorista: proposta futura continua "aprove a nova data"', situacaoDoPedido(sAceita(futura)).chave === 'aprovarNovaData');
  ok('motorista: revisao de valor pendente nao depende da data', situacaoDoPedido(sAceita({ status: 'pendente', tipo: 'valor' })).chave === 'aprovarRevisao');
  // teclado: sem timer; o bottomOffset abre espaco para as sugestoes abaixo do campo, com teto
  ok('folga sem sugestoes = padrao', folgaComSugestoes(0) === FOLGA_TECLADO && folgaComSugestoes(-1) === FOLGA_TECLADO);
  ok('folga com 2 sugestoes cobre a lista', folgaComSugestoes(2) === FOLGA_TECLADO + 2 * 45 + 8);
  ok('folga com 6 sugestoes tem teto', folgaComSugestoes(6) === 240 && folgaComSugestoes(20) === 240);
  // avisos: o X tira na hora, maximo no inicio
  const av = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  ok('avisos: 3 no inicio', avisosVisiveis(av, new Set()).map((x) => x.id).join() === 'a,b,c');
  ok('avisos: dispensado some e o proximo sobe', avisosVisiveis(av, new Set(['b'])).map((x) => x.id).join() === 'a,c,d');
  ok('avisos: limpar todos esvazia', avisosVisiveis(av, new Set(av.map((x) => x.id))).length === 0);
  ok('avisos: oficina mostra 2', avisosVisiveis(av, new Set(), 2).length === 2);
  // preferencia do motorista (114): ter/qui a tarde; "qualquer" = seg-sex
  const pref = { v: 1 as const, dias: [2, 4], partes: ['tarde' as const], opcao: null };
  ok('preferencia: terca 01/12 serve, quarta nao', diaPreferido('2026-12-01', pref) && !diaPreferido('2026-12-02', pref) && diaPreferido('2026-12-03', pref));
  ok('preferencia: qualquer dia util = seg-sex', diaPreferido('2026-11-30', { v: 1, dias: [], partes: [], opcao: 'qualquer' }) && !diaPreferido('2026-12-05', { v: 1, dias: [], partes: [], opcao: 'qualquer' }));
  ok('preferencia: sem dias nao realca nenhum dia', !diaPreferido('2026-12-01', { v: 1, dias: [], partes: ['manha'], opcao: null }) && !diaPreferido('2026-12-01', null));
  ok('preferencia: parte so com uma marcada', partePreferida(pref) === 'tarde' && partePreferida({ v: 1, dias: [], partes: ['manha', 'tarde'], opcao: null }) === null && partePreferida(null) === null);
  const tFalso = (k: string) => LOCALES.pt.oficina[k.replace('oficina.', '')] ?? k;
  ok('preferencia: texto "ter., qui. · à tarde"', textoPreferencia(pref, tFalso) === `${LOCALES.pt.oficina.diaSemana_2}, ${LOCALES.pt.oficina.diaSemana_4} · ${LOCALES.pt.oficina.tarde}`, textoPreferencia(pref, tFalso));
  ok('preferencia: urgente', textoPreferencia({ v: 1, dias: [], partes: [], opcao: 'urgente' }, tFalso) === LOCALES.pt.oficina.prefUrgente);
  ok('preferencia vazia/estranha nao mostra nada', !temPreferencia({ v: 1, dias: [], partes: [], opcao: null }) && !temPreferencia('x') && !temPreferencia(null) && textoPreferencia(null, tFalso) === '');
  // textos do pacote appCiclo nos 6 idiomas
  const CHAVES_CICLO = ['botaoSempre', 'enviarSempre', 'enquantoResponde', 'originalContinua', 'propostaPassou', 'propostaAguardando', 'chegadaPassou', 'diaPreferido', 'legendaPreferido', 'limparAvisos', 'dispensarAviso'];
  ok('pacote appCiclo registrado', !!PACOTES.appCiclo);
  ok('appCiclo: textos nos 6 idiomas', IDIOMAS_APP.every((l) => CHAVES_CICLO.every((k) => typeof LOCALES[l].appCiclo?.[k] === 'string' && LOCALES[l].appCiclo[k].length > 0)));
  // o app interpola com chave SIMPLES (i18n/index.ts: prefix '{', suffix '}'): {{quando}} saia literal (28/11)
  ok('appCiclo: {quando} na proposta aguardando (6 idiomas)', IDIOMAS_APP.every((l) => LOCALES[l].appCiclo.propostaAguardando.includes('{quando}') && !LOCALES[l].appCiclo.propostaAguardando.includes('{{')));
  ok('appCiclo: nenhum {{x}} (o app interpola {x})', IDIOMAS_APP.every((l) => Object.values(LOCALES[l].appCiclo as Record<string, string>).every((v) => !/\{\{\w+\}\}/.test(v))));
  ok('appCiclo: textos do endereco (B1) nos 6 idiomas', IDIOMAS_APP.every((l) => ['endereco', 'alterarEndereco', 'enderecoDica', 'manterEndereco', 'ENDERECO_COM_ORCAMENTO', 'ENDERECO_NAO_PERMITIDO', 'ENDERECO_INVALIDO'].every((k) => typeof LOCALES[l].appCiclo?.[k] === 'string' && LOCALES[l].appCiclo[k].length > 3)));
}

// B1 (dono 28/11): mudar o endereco so ate o 1o orcamento (espelho de apps/web/src/lib/endereco-pedido-regra.ts)
ok('endereco: pedido aberto sem orcamento pode', podeMudarEndereco({ status: 'aberta', orcamentos: [] }) === null);
ok('endereco: em_orcamento sem orcamento (todos apagados) pode', podeMudarEndereco({ status: 'em_orcamento', orcamentos: null }) === null);
ok('endereco: com 1 orcamento nao pode', podeMudarEndereco({ status: 'em_orcamento', orcamentos: [{ id: 'x' }] }) === 'ENDERECO_COM_ORCAMENTO');
ok('endereco: orcamento recusado tambem conta', podeMudarEndereco({ status: 'aberta', orcamentos: [{ status: 'recusado' }] }) === 'ENDERECO_COM_ORCAMENTO');
for (const st of ['aceita', 'em_andamento', 'concluida', 'cancelada', 'expirada']) ok(`endereco: ${st} nao pode`, podeMudarEndereco({ status: st, orcamentos: [] }) === 'ENDERECO_NAO_PERMITIDO');
ok('endereco: acidente nao pode', podeMudarEndereco({ status: 'aberta', emergencia_id: 'e', orcamentos: [] }) === 'ENDERECO_NAO_PERMITIDO');

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
