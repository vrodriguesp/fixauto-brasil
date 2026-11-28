// Quem faz o que no app da oficina (P0 do ciclo completo, 28/11). Arquivo puro, sem dependencias: e testado
// em scripts/teste-oficina.ts. ESPELHO das regras do site - mudar la, mudar aqui:
// - menu: apps/web/src/components/layout/Navbar.tsx (isMecanico: so Hoje/Agenda/Aprender; dashboard do
//   mecanico = /oficina/hoje, do resto = /oficina/pedidos);
// - tela Hoje: apps/web/src/app/[locale]/oficina/hoje/page.tsx (ehDono = !mecanico; Entregar escondido do mecanico);
// - servidor (vale mais que a tela): /api/servico (atribuir e escolher o mecanico no check-in: SO a dona),
//   /api/registrar-no-show (SO a dona), lib/agenda-oficina.ts e lib/pedido-datas.ts (mudar data, cancelar,
//   novas datas: dona ou funcionario que nao e mecanico), RLS 093 (cotacao de peca: SO a dona).
// Dona = conta dona da oficina (sem linha em funcionarios). Funcionario ativo: cargo 'admin' ou 'mecanico'.

export type CargoOficina = 'dona' | 'admin' | 'mecanico';
export type AbaOficina = 'hoje' | 'pedidos' | 'mensagens' | 'pecas' | 'perfil';

/** cargo de quem esta logado; sem linha de funcionario = dona */
export function cargoDaConta(funcionario: { cargo?: string | null } | null | undefined): CargoOficina {
  if (!funcionario) return 'dona';
  return funcionario.cargo === 'mecanico' ? 'mecanico' : 'admin';
}

/** abas do app, na ordem da barra. Mecanico: Hoje, Mensagens, Perfil. Peças: dona e admin, como no site (decisao do
 *  dono 29/11); criar cotacao continua so a dona (RLS 093 - podeCriarCotacao). */
export function abasDoCargo(cargo: CargoOficina): AbaOficina[] {
  if (cargo === 'mecanico') return ['hoje', 'mensagens', 'perfil'];
  if (cargo === 'admin') return ['hoje', 'pedidos', 'mensagens', 'pecas', 'perfil'];
  return ['hoje', 'pedidos', 'mensagens', 'pecas', 'perfil'];
}

/** aba em que o app abre. Dona e admin: Pedidos, como o site, ate o dono decidir (pergunta P-2); mecanico: Hoje. */
export function abaInicial(cargo: CargoOficina): AbaOficina {
  return cargo === 'mecanico' ? 'hoje' : 'pedidos';
}

/** caixa de pedidos, orcar, ver o pedido: nao e do mecanico (o site nao mostra Pedidos a ele) */
export const podeVerPedidos = (cargo: CargoOficina) => cargo !== 'mecanico';
/** "Entregar" (check-out): dona e admin; o mecanico nao entrega carro */
export const podeEntregar = (cargo: CargoOficina) => cargo !== 'mecanico';
/** trocar o mecanico do carro / escolher mecanico no check-in: o servidor so aceita da dona */
export const podeAtribuir = (cargo: CargoOficina) => cargo === 'dona';
/** criar cotacao de peca: so a dona (RLS 093) */
export const podeCriarCotacao = (cargo: CargoOficina) => cargo === 'dona';
/** revisar orcamento aceito, mudar data, cancelar agendamento, responder novas datas: dona e admin */
export const podeRevisar = (cargo: CargoOficina) => cargo !== 'mecanico';
/** "Nao veio" e o bloco "Nao vieram": o servidor so aceita da dona */
export const podeRegistrarNaoVeio = (cargo: CargoOficina) => cargo === 'dona';
/** mecanico ve so os carros atribuidos a ele (funcionario_id) */
export const veSoOsProprios = (cargo: CargoOficina) => cargo === 'mecanico';
