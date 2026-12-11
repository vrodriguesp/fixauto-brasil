import { supabaseAdmin } from './supabase-admin';
import { hashTokenLembrete } from './lembrar-clientes';
import { RESPOSTAS_RESOLVEU, ehResposta, type DepsResolveu, type OrigemResolveu, type RespostaResolveu } from './resolveu-regras';

// "Ja resolveu o carro?" (migracao 128; regras em lib/resolveu-regras.ts). So o servidor grava (service role).
// Uma linha por pedido em pedido_resolveu: a ultima resposta vale. Sem a tabela (128 ainda nao aplicada)
// nada quebra: gravar devolve false e o cancelamento segue.

/** upsert da resposta do pedido (a ultima vale) */
export async function gravarResolveu(solicitacaoId: string, resposta: RespostaResolveu, origem: OrigemResolveu): Promise<boolean> {
  const { error } = await supabaseAdmin.from('pedido_resolveu')
    .upsert({ solicitacao_id: solicitacaoId, resposta, origem, respondido_em: new Date().toISOString() }, { onConflict: 'solicitacao_id' });
  if (error) console.error('[resolveu] gravar', error.message);
  return !error;
}

/** acesso ao banco da rota /api/resolveu: o token e o do e-mail "venceram" (lembretes_cliente, 115) */
export const depsResolveu: DepsResolveu = {
  async pedidoDoToken(k) {
    const { data: l } = await supabaseAdmin.from('lembretes_cliente').select('solicitacao_id, tipo')
      .eq('token_hash', hashTokenLembrete(k)).maybeSingle();
    // so o e-mail "venceram" leva a pergunta: token de outro lembrete nao responde
    if (!l || l.tipo !== 'venceram') return null;
    const { data: sol } = await supabaseAdmin.from('solicitacoes').select('id, numero').eq('id', l.solicitacao_id).maybeSingle();
    return sol ? { solicitacaoId: sol.id, numero: sol.numero } : null;
  },
  async respostaAtual(solicitacaoId) {
    const { data } = await supabaseAdmin.from('pedido_resolveu').select('resposta').eq('solicitacao_id', solicitacaoId).maybeSingle();
    return ehResposta(data?.resposta) ? data!.resposta : null;
  },
  gravar: gravarResolveu,
};

export type ContagemResolveu = { total: number; porResposta: Record<RespostaResolveu, number>; porOrigem: Record<OrigemResolveu, number> };

/** contagem do admin (dashboard): quantas respostas de cada (desde sempre; a tabela e pequena - 1 linha por pedido) */
export async function contarResolveu(): Promise<ContagemResolveu | null> {
  const { data, error } = await supabaseAdmin.from('pedido_resolveu').select('resposta, origem').limit(10000);
  if (error) return null;
  const porResposta = Object.fromEntries(RESPOSTAS_RESOLVEU.map((r) => [r, 0])) as Record<RespostaResolveu, number>;
  const porOrigem: Record<OrigemResolveu, number> = { email: 0, cancelamento: 0 };
  for (const l of (data || []) as { resposta: string; origem: string }[]) {
    if (ehResposta(l.resposta)) porResposta[l.resposta]++;
    if (l.origem === 'email' || l.origem === 'cancelamento') porOrigem[l.origem]++;
  }
  return { total: (data || []).length, porResposta, porOrigem };
}
