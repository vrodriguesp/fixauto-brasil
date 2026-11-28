// Para onde vai cada aviso ao ser tocado: dentro do app (lib/avisos.tsx) e no
// push com o app fechado (lib/push.ts). Arquivo sem dependencias de proposito.
// Desde 27/11 o app tambem e da OFICINA: o mesmo aviso abre telas diferentes
// conforme quem esta logado (papel). Espelho de apps/web/src/lib/link-notificacao.ts
// (mudar la, mudar aqui). Ciclo completo (P0, 28/11): nota interna -> servico do carro;
// pecas -> aba Pecas do app (comprar e, desde o P4 de 28/11, vender tambem).
export type Papel = 'cliente' | 'oficina';

// avisos que pedem um orcamento da oficina: o toque abre direto o formulario (pedido do dono 27/11:
// "abre o app -> ja logada -> ve o pedido e orca em poucos toques")
export const AVISOS_PEDIDO_NOVO = ['nova_solicitacao', 'pedido_convite', 'cobranca_admin_solicitacao'];

/** destino que abre no SITE (navegador do sistema), nao no app: "site:/oficina/..." (lib/abrir-aviso.ts abre) */
export const PREFIXO_SITE = 'site:';
const noSite = (caminho: string) => `${PREFIXO_SITE}${caminho}`;

export function destinoDoAviso(a: { tipo: string; dados: Record<string, string> | null }, papel: Papel = 'cliente'): string | null {
  const d = a.dados || {};
  // nota interna da equipe sobre um carro (so vai a dona/funcionarios): o servico do carro
  if (a.tipo === 'nota_interna_veiculo') return d.agenda_id ? `/servico/${d.agenda_id}` : '/hoje';
  if (papel === 'oficina') return destinoOficina(a.tipo, d);
  // pedido de novas datas (079) e aviso para a OFICINA: nao abre a tela do motorista (auditoria Fable 079, S1)
  if (a.tipo.startsWith('pedido_novas_datas')) return null;
  // fotos novas num pedido (lote A, 18/11) tambem sao aviso para a OFICINA (veredito Fable N1)
  if (a.tipo === 'pedido_fotos') return null;
  if (a.tipo === 'nova_mensagem' && d.solicitacao_id) {
    const p = new URLSearchParams();
    if (d.oficina_id) p.set('oficina', d.oficina_id);
    if (d.pagador_id) p.set('pagador', '1');
    return `/conversa/${d.solicitacao_id}${p.toString() ? `?${p}` : ''}`;
  }
  // passos do servico (servico_atualizado/_concluido, revisao, data_*, cancelado, no_show...): o pedido
  if (d.solicitacao_id) return `/solicitacao/${d.solicitacao_id}`;
  return null;
}

function destinoOficina(tipo: string, d: Record<string, string>): string | null {
  if (!d.solicitacao_id) return destinoOficinaSemPedido(tipo, d);
  // pedido novo / convite da BipFix / lembrete do admin -> formulario do orcamento
  if (AVISOS_PEDIDO_NOVO.includes(tipo)) return `/orcamento/${d.solicitacao_id}`;
  if (tipo === 'nova_mensagem') {
    const p = new URLSearchParams();
    if (d.oficina_id) p.set('oficina', d.oficina_id);
    // na conversa da oficina o pagador e o OUTRO motorista (uuid), nao "eu"
    if (d.pagador_id) p.set('pagador', d.pagador_id);
    return `/conversa/${d.solicitacao_id}${p.toString() ? `?${p}` : ''}`;
  }
  // orcamento aceito/recusado, novas datas, fotos novas, revisao decidida, data aceita/contestada,
  // cancelado pelo cliente, expirado, avaliacao, acidente...: o pedido (que mostra o cartao do servico)
  return `/pedido-oficina/${d.solicitacao_id}`;
}

// avisos da oficina sem pedido: pecas (16/11), novidades (084). O resto (conta, acidente antigo) fica sem tela.
function destinoOficinaSemPedido(tipo: string, d: Record<string, string>): string | null {
  const link = typeof d.link === 'string' ? d.link : '';
  if (tipo === 'novidades') return noSite(link.startsWith('/oficina/') ? link : '/oficina/melhorias');
  const ehPeca = !!d.cotacao_id || tipo.startsWith('pedido_peca_') || tipo.startsWith('cotacao_peca_') || tipo === 'mensagem_peca' || tipo === 'feedback_peca_lembrete';
  if (!ehPeca) return null;
  const [caminho, query = ''] = link.split('?');
  const q = new URLSearchParams(query);
  // oficina como FORNECEDORA (aba Vender): no app desde o P4 (28/11)
  if (caminho === '/oficina/pecas' && q.get('aba') === 'vender') return '/pecas?aba=vender';
  // conversa de peca ja aberta: a tela do app decide se e a compradora (no app) ou a fornecedora (site)
  const conversa = /^\/oficina\/pecas\/conversa\/([0-9a-zA-Z-]+)$/.exec(caminho);
  if (conversa && conversa[1] !== 'nova') return `/pecas/conversa/${conversa[1]}`;
  if (caminho === '/oficina/pecas/conversa/nova') {
    // 1a mensagem: com "compradoraNome" o aviso e para a FORNECEDORA (conversa nova do app, mesma query);
    // com "fornecedorTipo", para a compradora
    if (q.has('compradoraNome')) return `/pecas/conversa/nova?${q.toString()}`;
    return d.cotacao_id ? `/pecas/${d.cotacao_id}` : '/pecas';
  }
  // pedido de peca da compradora (recebido, cancelado, entregue, lembrete do feedback)
  const pedido = caminho === '/oficina/pecas' ? q.get('pedido') : null;
  if (pedido) return `/pecas?pedido=${encodeURIComponent(pedido)}`;
  if (d.cotacao_id) return `/pecas/${d.cotacao_id}`;
  if (d.pedido_id) return `/pecas?pedido=${encodeURIComponent(d.pedido_id)}`;
  return '/pecas';
}
