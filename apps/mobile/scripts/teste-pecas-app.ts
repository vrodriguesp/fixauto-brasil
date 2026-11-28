// P4 (28/11): regras puras das pecas no app (lib/pecas.ts, espelho de pecas-formato/pecas-iva/FornecedorV3/ConfiancaV3 e
// da pagina /oficina/pecas do site). Mesmos casos do site onde existem.
//   npx tsc apps/mobile/scripts/teste-pecas-app.ts --outDir <tmp> --module commonjs --target es2022 --skipLibCheck
//   node <tmp>/scripts/teste-pecas-app.js
import {
  lerQuantidade, lerQuantidadeInteira, numeroDaQuantidade, normalizarPlaca, placaValida, diasParaExpirar, categoriaPlural, semIva, totalDaOferta,
  ivaDaOferta, quantidadeOfertadaParaGravar, camposOfertaV3, ivaDaLinha, lerPreco, chaveMotivo, chaveProblema, chaveCondicao, chaveNaoTenho, quemCancelou,
  prazoDoP7, lerLinhaResumo, cicloDaCotacao, cotacaoVencida, chaveStatus, corStatus, ordenarOfertas, resumirConversas, conversasSemOferta, naoLidasDaCotacao,
  contarNaoTem, ladoDaConversa, filtrarVizinhas, formDaCotacao, linhaDaCotacao, FORM_VAZIO, chaveErroConfirmar, chaveErroReabrir, chaveErroFoto, uuidOuNulo,
  cotacaoDoPedido, carroDaCotacao, TETO_REABERTURAS, UNIDADES_PECA, type Cotacao, type PedidoV3, type Resposta, type DadosP7,
} from '../lib/pecas';

declare const process: { exit(codigo: number): never };
let falhas = 0;
let total = 0;
function confere(nome: string, obtido: unknown, esperado: unknown) {
  total++;
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}: ${JSON.stringify(obtido)}${ok ? '' : ` (esperado ${JSON.stringify(esperado)})`}`);
}

// 1) formato (mesmos casos de pecas-formato do site)
confere('unidades na ordem do site', UNIDADES_PECA, ['un', 'jogo', 'par', 'litro', 'kg', 'metro', 'caixa']);
confere('teto de reaberturas', TETO_REABERTURAS, 3);
confere('quantidade 4,5', lerQuantidade('4,5'), 4.5);
confere('quantidade 4.567 -> 2 casas', lerQuantidade('4.567'), 4.57);
confere('quantidade invalida -> 1', lerQuantidade('abc'), 1);
confere('quantidade 0 -> 1', lerQuantidade('0'), 1);
confere('quantidade acima do teto -> 9999', lerQuantidade('123456'), 9999);
confere('quantidade inteira (sem v3)', [lerQuantidadeInteira('3'), lerQuantidadeInteira(''), lerQuantidadeInteira('0')], [3, 1, 1]);
confere('numero et com virgula', numeroDaQuantidade(4.5, 'et'), '4,5');
confere('numero en com ponto', numeroDaQuantidade(4.5, 'en'), '4.5');
confere('placa normalizada', normalizarPlaca(' 123 abc-'), '123ABC');
confere('placa cirilica -> latina', normalizarPlaca('А123ВС'), 'A123BC');
confere('placa valida/invalida', [placaValida('123ABC'), placaValida('A'), placaValida('1234567890123')], [true, false, false]);
const agora = Date.parse('2026-11-28T12:00:00Z');
confere('expira em 2 dias', diasParaExpirar('2026-11-30T11:00:00Z', agora), 2);
confere('vencendo -> minimo 1', diasParaExpirar('2026-11-28T11:00:00Z', agora), 1);
confere('sem data -> 7', diasParaExpirar(null, agora), 7);
confere('plural ru 1/3/5', [categoriaPlural(1, 'ru'), categoriaPlural(3, 'ru'), categoriaPlural(5, 'ru')], ['one', 'few', 'many']);
confere('plural et 1/2', [categoriaPlural(1, 'et'), categoriaPlural(2, 'et')], ['one', 'other']);

// 2) IVA (pecas-iva do site)
confere('sem IVA de 248 a 24%', semIva(248, 24), 200);
confere('sem IVA de 10 a 24%', semIva(10, 24), 8.06);
confere('total 12,5 x 4,5', totalDaOferta(12.5, 4.5), 56.25);
confere('perfil registrado', ivaDaOferta({ iva_registrado: true, iva_pct: 24 }), { iva_modo: 'registrado', iva_pct: 24 });
confere('perfil nao registrado', ivaDaOferta({ iva_registrado: false }), { iva_modo: 'nao_registrado', iva_pct: null });
confere('usada no regime de margem', ivaDaOferta({ iva_registrado: true, iva_pct: 24, regime_margem_usadas: true }, true), { iva_modo: 'margem', iva_pct: null });
confere('usada sem regime = registrado', ivaDaOferta({ iva_registrado: true, iva_pct: 24 }, true), { iva_modo: 'registrado', iva_pct: 24 });
confere('perfil vazio', ivaDaOferta(null), { iva_modo: null, iva_pct: null });
confere('qtd ofertada igual a pedida -> null', quantidadeOfertadaParaGravar('5', 5), null);
confere('qtd ofertada menor', quantidadeOfertadaParaGravar('2,5', 5), 2.5);
confere('qtd ofertada maior -> null (nunca acima)', quantidadeOfertadaParaGravar('9', 5), null);
confere('qtd ofertada vazia -> null', quantidadeOfertadaParaGravar('', 5), null);
confere('campos da oferta v3', camposOfertaV3('2', 5, { iva_registrado: false }, false), { quantidade_ofertada: 2, iva_modo: 'nao_registrado', iva_pct: null });
confere('linha IVA registrado', ivaDaLinha({ iva_modo: 'registrado', iva_pct: 24 }, 248), { chave: 'semIva', valor: 200, pct: 24 });
confere('linha IVA margem / vazia', [ivaDaLinha({ iva_modo: 'margem' }, 10), ivaDaLinha({}, 10)], [{ chave: 'ivaMargem' }, null]);
confere('preco digitado', [lerPreco('12,50'), lerPreco('0'), lerPreco('x'), lerPreco('99.999')], [12.5, null, null, 100]);

// 3) chaves de texto
confere('motivos', [chaveMotivo('comprei_outro'), chaveMotivo(null), chaveMotivo('xyz')], ['compreiOutro', 'outro', 'outro']);
confere('problema / condicao / nao tenho', [chaveProblema('peca_errada'), chaveProblema('?'), chaveCondicao('sobra_nova'), chaveCondicao(null), chaveNaoTenho('nao_trabalho')], ['pecaErrada', 'outro', 'sobraNova', 'nova', 'naoTrabalho']);
confere('quem cancelou', [quemCancelou({ cancelado_por: 'fornecedor' }), quemCancelou({ cancelado_por: 'admin' }), quemCancelou({})], ['fornecedor', 'admin', 'compradora']);
confere('erro confirmar', [chaveErroConfirmar('JA_FECHADA'), chaveErroConfirmar('FEEDBACK_PENDENTE'), chaveErroConfirmar(undefined)], ['pedidoJaFechado', 'p7.confirmarBloqueado', 'erroConfirmarPedido']);
confere('erro reabrir', [chaveErroReabrir('TETO_REABERTURAS'), chaveErroReabrir('X')], ['reabrirTeto', 'erroReabrir']);
confere('erro foto', [chaveErroFoto('FOTO_TIPO'), chaveErroFoto('FOTO_TAMANHO'), chaveErroFoto('FOTOS_MAX'), chaveErroFoto('500')], ['fotoErroTipo', 'fotoErroTamanho', 'fotoErroMax', 'fotoErro']);
confere('uuid', [uuidOuNulo('11111111-1111-4111-8111-111111111111'), uuidOuNulo('../x'), uuidOuNulo(undefined)], ['11111111-1111-4111-8111-111111111111', null, null]);

// 4) P-7 e resumo
const p7: DadosP7 = { bloqueado: false, desde: null, pedidos: [
  { id: 'p1', cotacaoId: 'c1', peca: 'Farol', fornecedorNome: 'Loja', estado: 'entregue', referencia: '2026-11-20T10:00:00Z', falta: 'avaliacao' },
  { id: 'p2', cotacaoId: 'c2', peca: 'Filtro', fornecedorNome: 'Loja', estado: 'entregue', referencia: '2026-11-18T10:00:00Z', falta: 'retorno' },
] };
confere('prazo do P-7 = referencia mais antiga + 3 dias', prazoDoP7(p7), Date.parse('2026-11-21T10:00:00Z'));
confere('prazo do P-7 sem pedidos', prazoDoP7({ bloqueado: false, desde: null, pedidos: [] }), null);
confere('resumo da RPC', lerLinhaResumo([{ media: '4.5', total: '3', pct_peca_certa: null, pct_no_prazo: 90, nao_entregou_n: 0, entregues_n: '5' }]),
  { media: 4.5, total: 3, pct_peca_certa: null, pct_no_prazo: 90, nao_entregou_n: 0, entregues_n: 5 });
confere('resumo vazio', lerLinhaResumo([]), null);

// 5) ciclo do cartao (mesma conta do site)
const ped = (id: string, status: string, criado: string, extra: Partial<PedidoV3> = {}): PedidoV3 => ({ id, cotacao_id: 'c1', resposta_id: `r-${id}`, status, created_at: criado, v3: true, ...extra });
const resp = (id: string, preco: number, prazo: number, extra: Partial<Resposta> = {}): Resposta => ({ id, cotacao_id: 'c1', fornecedor_tipo: 'loja', loja_id: `l-${id}`, oficina_fornecedora_id: null, preco, prazo_dias: prazo, observacao: null, ...extra });
const cot = (extra: Partial<Cotacao> = {}): Cotacao => ({ id: 'c1', oficina_id: 'o1', peca_descricao: 'Farol', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', quantidade: 2, status: 'aberta', created_at: '2026-11-27T10:00:00Z', ...extra });
let ci = cicloDaCotacao(cot({ status: 'fechada', pedidos: [ped('a', 'cancelado', '2026-11-27T11:00:00Z'), ped('b', 'confirmado', '2026-11-27T12:00:00Z')] }), true, null);
confere('v3: pedido vivo = o confirmado mais recente', [ci.cardNovo, ci.pedido?.id, ci.blocos.map((p) => p.id)], [true, 'b', ['b']]);
confere('v3: oferta do cancelado "falhou"', [ci.falhou('r-a'), ci.falhou('r-b')], [true, false]);
ci = cicloDaCotacao(cot({ status: 'fechada', pedidos: [ped('a', 'cancelado', '2026-11-27T11:00:00Z')] }), true, { bloqueado: false, desde: null, pedidos: [] });
confere('v3: so cancelado sem escolha -> bloco do D-5', [ci.pedido, ci.blocos.map((p) => p.id), ci.ultimoCancelado], [null, ['a'], null]);
ci = cicloDaCotacao(cot({ status: 'fechada', pedidos: [ped('a', 'cancelado', '2026-11-27T11:00:00Z', { pos_cancelamento: 'reabrir' })] }), true, { bloqueado: false, desde: null, pedidos: [] });
confere('v3: cancelado ja resolvido -> so a linha de quem cancelou', [ci.blocos.length, ci.ultimoCancelado?.id], [0, 'a']);
ci = cicloDaCotacao(cot({ status: 'fechada', pedidos: [ped('a', 'entregue', '2026-11-27T11:00:00Z', { v3: false })] }), true, null);
confere('pedido antigo (sem v3): tela de hoje', [ci.cardNovo, ci.pedido?.id, ci.blocos.length], [false, 'a', 0]);
ci = cicloDaCotacao(cot({ status: 'fechada', pedidos: [ped('a', 'cancelado', '2026-11-27T11:00:00Z')] }), false, null);
confere('interruptor desligado: pedidos[0]', [ci.cardNovo, ci.pedido?.id], [false, 'a']);
confere('vencida pelo status ou pela data', [cotacaoVencida({ status: 'expirada', expira_em: null }, agora), cotacaoVencida({ status: 'aberta', expira_em: '2026-11-28T11:00:00Z' }, agora), cotacaoVencida({ status: 'aberta', expira_em: '2026-11-29T11:00:00Z' }, agora)], [true, true, false]);
confere('rotulos do estado', [
  chaveStatus({ status: 'aberta' }, false, null), chaveStatus({ status: 'respondida' }, false, null), chaveStatus({ status: 'fechada' }, true, null),
  chaveStatus({ status: 'fechada' }, false, ped('x', 'entregue', '')), chaveStatus({ status: 'fechada' }, false, ped('x', 'confirmado', '')),
  chaveStatus({ status: 'expirada' }, false, null), chaveStatus({ status: 'cancelada' }, false, null),
], ['aguardandoRespostas', 'respondida', 'cancelada', 'entregue', 'pedidoConfirmado', 'expirada', 'cancelada']);
confere('cores do estado', ['fechada', 'respondida', 'expirada', 'aberta'].map(corStatus), ['verde', 'azul', 'cinza', 'amarelo']);

// 6) ordem das ofertas (v3): sem pressa = mais barata pelo total; hoje = mais rapida e, no empate, mais barata
const ofertas = [resp('cara-rapida', 50, 1), resp('barata-lenta', 30, 5), resp('barata-rapida-parcial', 40, 1, { quantidade_ofertada: 1 })];
confere('sem pressa: pelo total (qtd ofertada)', ordenarOfertas({ quantidade: 2, urgencia: 'sem_pressa' }, ofertas, true).map((r) => r.id), ['barata-rapida-parcial', 'barata-lenta', 'cara-rapida']);
confere('hoje: prazo e depois total', ordenarOfertas({ quantidade: 2, urgencia: 'hoje' }, ofertas, true).map((r) => r.id), ['barata-rapida-parcial', 'cara-rapida', 'barata-lenta']);
confere('sem v3: ordem do banco', ordenarOfertas({ quantidade: 2, urgencia: 'hoje' }, ofertas, false).map((r) => r.id), ['cara-rapida', 'barata-lenta', 'barata-rapida-parcial']);

// 7) conversas e "nao tenho"
const msgs = [
  { cotacao_id: 'c1', fornecedor_tipo: 'loja', fornecedor_id: 'l-cara-rapida', remetente_id: 'loja-u', lida: false },
  { cotacao_id: 'c1', fornecedor_tipo: 'loja', fornecedor_id: 'l-cara-rapida', remetente_id: 'eu', lida: false },
  { cotacao_id: 'c1', fornecedor_tipo: 'oficina', fornecedor_id: 'of-x', remetente_id: 'of-u', lida: false },
  { cotacao_id: 'c1', fornecedor_tipo: 'oficina', fornecedor_id: 'of-x', remetente_id: 'of-u', lida: true },
];
const conv = resumirConversas(msgs, 'eu');
confere('nao lidas por conversa (as minhas nao contam)', Object.values(conv).map((c) => [c.fornecedorId, c.naoLidas]), [['l-cara-rapida', 1], ['of-x', 1]]);
confere('conversa sem oferta = pergunta antes de ofertar', conversasSemOferta({ id: 'c1', respostas: ofertas }, conv).map((c) => c.fornecedorId), ['of-x']);
confere('nao lidas da cotacao', naoLidasDaCotacao('c1', conv), 2);
confere('nao tenho por cotacao', contarNaoTem([{ cotacao_id: 'c1', motivo: 'sem_estoque' }, { cotacao_id: 'c1', motivo: null }, { cotacao_id: 'c2', motivo: 'outro' }]),
  { c1: { n: 2, motivos: { sem_estoque: 1 } }, c2: { n: 1, motivos: { outro: 1 } } });
confere('lado da conversa', [ladoDaConversa({ fornecedor_tipo: 'oficina', oficina_fornecedora_id: 'eu-of' }, 'eu-of'), ladoDaConversa({ fornecedor_tipo: 'loja', oficina_fornecedora_id: null }, 'eu-of')], ['fornecedora', 'compradora']);

// 8) vender: cotacoes das vizinhas (raio / pais inteiro / dispensadas)
const viz = [
  { id: 'perto', oficina: { latitude: 59.44, longitude: 24.76, pais: 'EE' } },
  { id: 'longe', oficina: { latitude: 58.38, longitude: 26.72, pais: 'EE' } }, // Tartu ~ 160 km
  { id: 'outro-pais', oficina: { latitude: 60.17, longitude: 24.94, pais: 'FI' } },
  { id: 'dispensada', oficina: { latitude: 59.43, longitude: 24.75, pais: 'EE' } },
];
const eu = { id: 'eu', latitude: 59.43, longitude: 24.75, raio_atendimento_km: 30, pais: 'EE' };
confere('raio de 30 km', filtrarVizinhas(viz, eu, new Set(['dispensada'])).map((c) => c.id), ['perto']);
confere('alcance pais = pais inteiro', filtrarVizinhas(viz, { ...eu, pecas_alcance: 'pais' }, new Set(['dispensada'])).map((c) => c.id), ['perto', 'longe']);
confere('sem coordenadas da vendedora: nada pelo raio', filtrarVizinhas(viz, { ...eu, latitude: null }, new Set()).length, 0);

// 9) nova cotacao: o mesmo INSERT do site; placa nunca na linha
const f = { ...FORM_VAZIO, peca_descricao: 'Farol direito', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', quantidade: '4,5', unidade: 'litro', placa: '123 abc', urgencia: 'hoje' as const };
const l3 = linhaDaCotacao(f, true, 'o1');
confere('v3: linha com tipo/unidade/alvo/urgencia, placa separada', l3, { linha: { oficina_id: 'o1', peca_descricao: 'Farol direito', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', quantidade: 4.5, observacao: null, tipo: 'carro', unidade: 'litro', alvo: 'todos', enviar_placa: true, urgencia: 'hoje' }, placa: '123ABC' });
confere('placa nunca vai em cotacoes_pecas', 'linha' in l3 && !('placa' in l3.linha), true);
const l2 = linhaDaCotacao(f, false, 'o1');
confere('sem v3: so os campos de hoje (quantidade inteira, sem placa)', l2, { linha: { oficina_id: 'o1', peca_descricao: 'Farol direito', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', quantidade: 4, observacao: null }, placa: '' });
const semCarro = linhaDaCotacao({ ...f, tipo: 'sem_carro' }, true, 'o1');
confere('sem carro: sem marca/modelo/ano e sem placa', 'linha' in semCarro ? [semCarro.linha.fipe_marca, semCarro.linha.fipe_ano, semCarro.placa] : null, [null, null, '']);
confere('descricao vazia', linhaDaCotacao({ ...f, peca_descricao: '  ' }, true, 'o1'), { erro: 'descricao' });
confere('placa invalida', linhaDaCotacao({ ...f, placa: 'A' }, true, 'o1'), { erro: 'placa' });
confere('ocultar placa -> enviar_placa false', 'linha' in linhaDaCotacao({ ...f, ocultarPlaca: true }, true, 'o1') ? (linhaDaCotacao({ ...f, ocultarPlaca: true }, true, 'o1') as any).linha.enviar_placa : null, false);
const origem = cot({ tipo: 'sem_carro', unidade: 'litro', alvo: 'so_lojas', enviar_placa: false, urgencia: null, observacao: 'OEM 123', quantidade: 4.5 });
confere('pedir de novo: formulario da cotacao de origem', formDaCotacao(origem, 'ABC123'), { ...FORM_VAZIO, peca_descricao: 'Farol', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', quantidade: '4.5', observacao: 'OEM 123', tipo: 'sem_carro', unidade: 'litro', placa: 'ABC123', ocultarPlaca: true, alvo: 'so_lojas', urgencia: 'sem_pressa' });

// 10) avisos e texto
confere('cotacao do pedido (aviso ?pedido=)', [cotacaoDoPedido([cot({ pedidos: [ped('z', 'entregue', '')] })], 'z'), cotacaoDoPedido([cot()], 'z')], ['c1', null]);
confere('carro numa linha', [carroDaCotacao(cot()), carroDaCotacao({ fipe_marca: null, fipe_modelo: null, fipe_ano: null })], ['Skoda Octavia 2018', '']);

console.log(`\n${total - falhas}/${total} ok`);
if (falhas) process.exit(1);
