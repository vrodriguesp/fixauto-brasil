// Decisao B1 do dono (28/11): o motorista muda o endereco do pedido SO ate chegar o primeiro orcamento.
// ESPELHO de apps/web/src/lib/endereco-pedido-regra.ts (mudar la, mudar aqui; teste: scripts/teste-oficina.ts).
// A rota do site (/api/solicitacoes/[id]/endereco) confere de novo e manda o pedido as oficinas do raio novo.
export type MotivoSemEndereco = 'ENDERECO_COM_ORCAMENTO' | 'ENDERECO_NAO_PERMITIDO';

/** Pode mudar o endereco? null = pode; senao o codigo do erro (appCiclo.<codigo> nas 6 linguas). */
export function podeMudarEndereco(sol: { status: string; emergencia_id?: string | null; orcamentos?: unknown[] | null }): MotivoSemEndereco | null {
  // acidente: o local vem do fluxo do acidente, nao deste pedido
  if (sol.emergencia_id) return 'ENDERECO_NAO_PERMITIDO';
  if ((sol.orcamentos || []).length > 0) return 'ENDERECO_COM_ORCAMENTO';
  if (!['aberta', 'em_orcamento'].includes(sol.status)) return 'ENDERECO_NAO_PERMITIDO';
  return null;
}
