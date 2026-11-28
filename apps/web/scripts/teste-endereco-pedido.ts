// B1 (dono 28/11): regra pura "pode mudar o endereco do pedido?" + coordenadas, e o espelho do app igual.
//   cd apps/web && npx tsx scripts/teste-endereco-pedido.ts
// O fluxo inteiro (rota, banco, avisos, acesso mantido, guarda do banco) esta no e2e scripts/e2e/endereco-pedido.mjs.
import { podeMudarEndereco, coordenadasValidas } from '../src/lib/endereco-pedido-regra';
import { podeMudarEndereco as doApp } from '../../mobile/lib/endereco-pedido';

let falhas = 0;
const ok = (nome: string, cond: boolean) => { if (!cond) { falhas++; console.log('FALHA', nome); } else console.log('ok   ', nome); };

const casos: [string, Parameters<typeof podeMudarEndereco>[0], ReturnType<typeof podeMudarEndereco>][] = [
  ['aberta sem orcamento', { status: 'aberta', orcamentos: [] }, null],
  ['aberta sem lista de orcamentos', { status: 'aberta' }, null],
  ['em_orcamento sem orcamento', { status: 'em_orcamento', orcamentos: [] }, null],
  ['1 orcamento enviado', { status: 'em_orcamento', orcamentos: [{ status: 'enviado' }] }, 'ENDERECO_COM_ORCAMENTO'],
  ['so orcamento recusado', { status: 'aberta', orcamentos: [{ status: 'recusado' }] }, 'ENDERECO_COM_ORCAMENTO'],
  ['aceita', { status: 'aceita', orcamentos: [] }, 'ENDERECO_NAO_PERMITIDO'],
  ['em_andamento', { status: 'em_andamento', orcamentos: [] }, 'ENDERECO_NAO_PERMITIDO'],
  ['expirada', { status: 'expirada', orcamentos: [] }, 'ENDERECO_NAO_PERMITIDO'],
  ['cancelada', { status: 'cancelada', orcamentos: [] }, 'ENDERECO_NAO_PERMITIDO'],
  ['acidente aberto', { status: 'aberta', emergencia_id: 'e1', orcamentos: [] }, 'ENDERECO_NAO_PERMITIDO'],
  ['acidente com orcamento', { status: 'aberta', emergencia_id: 'e1', orcamentos: [{}] }, 'ENDERECO_NAO_PERMITIDO'],
];
for (const [nome, sol, esperado] of casos) {
  ok(`site: ${nome} -> ${esperado}`, podeMudarEndereco(sol) === esperado);
  ok(`app igual ao site: ${nome}`, doApp(sol) === esperado);
}

ok('coords Tallinn validas', coordenadasValidas(59.437, 24.745));
ok('coords 0,0 invalidas', !coordenadasValidas(0, 0));
ok('coords NaN invalidas', !coordenadasValidas(NaN, 24));
ok('coords texto invalidas', !coordenadasValidas('59', '24'));
ok('lat > 90 invalida', !coordenadasValidas(91, 24));
ok('lon > 180 invalida', !coordenadasValidas(59, 181));

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
