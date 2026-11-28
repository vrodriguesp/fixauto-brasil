// Canal do Android (e prioridade do push) por tipo de aviso - ESPELHO de apps/web/src/lib/push-canal.ts
// (mudar la, mudar aqui; teste: scripts/teste-oficina.ts). Boas praticas das lojas: o que pede acao
// imediata (pedido novo para a oficina, orcamento novo para o motorista, mensagem) chega como aviso
// "heads-up" com som; lembretes, datas, etapas do conserto e pecas ficam no canal normal, sem interromper.
// A pessoa pode baixar/silenciar cada canal nas configuracoes do Android sem perder os outros.
export type Canal = 'pedidos' | 'mensagens' | 'avisos';
export const CANAIS: Canal[] = ['pedidos', 'mensagens', 'avisos'];

const PEDIDOS = new Set([
  // oficina
  'nova_solicitacao', 'pedido_convite', 'cobranca_admin_solicitacao', 'emergencia', 'orcamento_aceito',
  // motorista
  'novo_orcamento', 'revisao_orcamento', 'solicitacao_aceita',
]);

// carro pronto para retirar (servico_atualizado com dados.etapa = 'concluido') tambem vai no canal alto, com som
// (P-5 do dono 28/11); as outras etapas do conserto continuam no canal normal
export const ehCarroPronto = (tipo: string, dados?: Record<string, unknown> | null): boolean =>
  tipo === 'servico_atualizado' && dados?.etapa === 'concluido';

export function canalDoAviso(tipo: string, dados?: Record<string, unknown> | null): Canal {
  if (tipo === 'nova_mensagem') return 'mensagens';
  if (ehCarroPronto(tipo, dados)) return 'pedidos';
  if (PEDIDOS.has(tipo)) return 'pedidos';
  return 'avisos';
}

/** prioridade do push da Expo (FCM: high = acorda o aparelho; default = pode esperar o proximo ciclo) */
export const prioridadeDoCanal = (c: Canal): 'high' | 'default' => (c === 'avisos' ? 'default' : 'high');
