// Decisao B1 do dono (28/11): regra pura de "pode mudar o endereco do pedido?" - usada pela rota
// /api/solicitacoes/[id]/endereco (lib/endereco-pedido.ts) e pela tela do motorista (EditarPedido). Espelho no app:
// apps/mobile/lib/endereco-pedido.ts.
export type MotivoSemEndereco = 'ENDERECO_COM_ORCAMENTO' | 'ENDERECO_NAO_PERMITIDO';

/** Pode mudar o endereco? null = pode; senao o codigo do erro (erros.<codigo> nas 6 linguas). */
export function podeMudarEndereco(sol: { status: string; emergencia_id?: string | null; orcamentos?: unknown[] | null }): MotivoSemEndereco | null {
  // acidente: o local vem do fluxo do acidente (emergencia_oficinas_notificadas), nao deste pedido
  if (sol.emergencia_id) return 'ENDERECO_NAO_PERMITIDO';
  if ((sol.orcamentos || []).length > 0) return 'ENDERECO_COM_ORCAMENTO';
  if (!['aberta', 'em_orcamento'].includes(sol.status)) return 'ENDERECO_NAO_PERMITIDO';
  return null;
}

/** Coordenadas validas (nao 0,0; dentro do mundo). */
export function coordenadasValidas(lat: unknown, lon: unknown): boolean {
  return typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)
    && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
}
