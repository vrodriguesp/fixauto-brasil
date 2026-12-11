import { supabaseAdmin } from './supabase-admin';
import { hashTokenLembrete } from './lembrar-clientes';
import { GuardaAutomatica, RESPOSTAS_RESOLVEU, ehResposta, type DepsResolveu, type OrigemResolveu, type RespostaResolveu } from './resolveu-regras';

// "Ja resolveu o carro?" (migracao 128; regras em lib/resolveu-regras.ts). So o servidor grava (service role).
// Uma linha por pedido em pedido_resolveu: a ultima resposta vale. Sem a tabela (128 ainda nao aplicada)
// nada quebra: gravar devolve false e o cancelamento segue.

/** upsert da resposta do pedido (a ultima vale) */
export async function gravarResolveu(solicitacaoId: string, resposta: RespostaResolveu, origem: OrigemResolveu, automatica = false): Promise<boolean> {
  const { error } = await supabaseAdmin.from('pedido_resolveu')
    .upsert({ solicitacao_id: solicitacaoId, resposta, origem, automatica, respondido_em: new Date().toISOString() }, { onConflict: 'solicitacao_id' });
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
  async apagarEmail(solicitacaoId) {
    await supabaseAdmin.from('pedido_resolveu').delete().eq('solicitacao_id', solicitacaoId).eq('origem', 'email').then(() => {}, () => {});
  },
  // um so processo (PM2): a memoria vale para todas as chamadas
  guarda: new GuardaAutomatica(),
};

/** reabrir o pedido: a resposta dada no cancelamento deixa de valer (revisao Fable N3) */
export async function apagarResolveuDoCancelamento(solicitacaoId: string): Promise<void> {
  await supabaseAdmin.from('pedido_resolveu').delete().eq('solicitacao_id', solicitacaoId).eq('origem', 'cancelamento').then(() => {}, () => {});
}

/** porTipo (so origem email): automatica = gravada ao abrir pelo link do e-mail; tocada = toque num botao da pagina */
export type ContagemResolveu = { total: number; porResposta: Record<RespostaResolveu, number>; porOrigem: Record<OrigemResolveu, number>; porTipo: { automatica: number; tocada: number } };

/** contagem do admin (dashboard): quantas respostas de cada (desde sempre; a tabela e pequena - 1 linha por pedido) */
export async function contarResolveu(): Promise<ContagemResolveu | null> {
  const { data, error } = await supabaseAdmin.from('pedido_resolveu').select('resposta, origem, automatica').limit(10000);
  if (error) return null;
  const porResposta = Object.fromEntries(RESPOSTAS_RESOLVEU.map((r) => [r, 0])) as Record<RespostaResolveu, number>;
  const porOrigem: Record<OrigemResolveu, number> = { email: 0, cancelamento: 0 };
  const porTipo = { automatica: 0, tocada: 0 };
  for (const l of (data || []) as { resposta: string; origem: string; automatica: boolean | null }[]) {
    if (ehResposta(l.resposta)) porResposta[l.resposta]++;
    if (l.origem === 'email' || l.origem === 'cancelamento') porOrigem[l.origem]++;
    if (l.origem === 'email') porTipo[l.automatica ? 'automatica' : 'tocada']++;
  }
  return { total: (data || []).length, porResposta, porOrigem, porTipo };
}
