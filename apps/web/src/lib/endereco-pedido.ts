import { supabaseAdmin } from './supabase-admin';
import { carregarPedido, destinatariosDoPedido, enviarAvisoNovoPedido, oficinaBate, oficinasComDistancia, quemJaRecebeu, type JaRecebeuConjunto } from './avisar-oficinas-pedido';

// Decisao B1 do dono (28/11): o motorista muda o endereco do pedido SO ate chegar o primeiro orcamento.
// Depois da mudanca, as oficinas perto do endereco novo (pelo raio delas) recebem o pedido do mesmo jeito que na
// criacao (destinatariosDoPedido + enviarAvisoNovoPedido: sino nas 6 linguas + e-mail + push pelo gatilho 066;
// SMS para oficina nao sai na criacao - e manual no admin - entao tambem nao sai aqui).
// Quem ja tinha recebido (aviso no sino ou "sem interesse") e ficou fora do raio novo CONTINUA vendo o pedido,
// sem aviso novo: linha em pedido_convites com origem 'endereco_alterado' (migracao 119, como o 'tipo_alterado'
// da 085). E o menos surpreendente: ninguem orcou ainda (senao a mudanca nem e aceita), entao nenhuma oficina
// perde um trabalho em andamento, e o pedido nao some da lista de quem talvez ja estivesse olhando. Tambem nao
// avisamos "o endereco mudou": a oficina ve o endereco novo (area) no proprio pedido.
// Espelho no app: apps/mobile/lib/endereco-pedido.ts (podeMudarEndereco).

// regra pura (tambem usada na tela do motorista, sem o supabaseAdmin): endereco-pedido-regra.ts
export { podeMudarEndereco, coordenadasValidas, type MotivoSemEndereco } from './endereco-pedido-regra';

/** Oficinas que ja receberam o pedido (sino ou "sem interesse") e ainda nao tem linha em pedido_convites. */
export async function oficinasParaManterAcesso(j: JaRecebeuConjunto): Promise<string[]> {
  const ids = new Set<string>(Array.from(j.dispensaram));
  if (j.perfisAvisados.size) {
    const { data } = await supabaseAdmin.from('oficinas').select('id').in('profile_id', Array.from(j.perfisAvisados));
    for (const o of data || []) ids.add((o as { id: string }).id);
  }
  return Array.from(ids).filter((id) => !j.convidadas.has(id) && !j.orcaram.has(id));
}

/**
 * Depois de gravar o endereco novo: mantem o acesso de quem ja recebeu e avisa as oficinas novas do raio.
 * Devolve quantas oficinas novas foram avisadas, quantas mantiveram o acesso e quantas atendem o endereco novo
 * (noRaio = 0: o admin recebe o mesmo e-mail "pedido sem oficina" da criacao).
 */
export async function redistribuirPedido(solicitacaoId: string, clienteId: string): Promise<{ avisadas: number; acessoMantido: number; noRaio: number; erro: string | null }> {
  // 1) acesso mantido ANTES de avisar as novas (senao as novas entram em "ja recebeu" e ganham convite a toa)
  const j = await quemJaRecebeu(solicitacaoId);
  const manter = await oficinasParaManterAcesso(j);
  let erro: string | null = null;
  if (manter.length) {
    const { error } = await supabaseAdmin.from('pedido_convites')
      .upsert(manter.map((oficina_id) => ({ solicitacao_id: solicitacaoId, oficina_id, convidado_por: clienteId, origem: 'endereco_alterado' })), { onConflict: 'solicitacao_id,oficina_id', ignoreDuplicates: true });
    if (error) { erro = error.message; console.error('[endereco-pedido] acesso mantido', error.message); }
  }
  // 2) oficinas novas do raio: a mesma conta da criacao, sem repetir quem ja recebeu
  const sol = await carregarPedido(solicitacaoId);
  if (!sol || sol.latitude == null || sol.longitude == null) return { avisadas: 0, acessoMantido: erro ? 0 : manter.length, noRaio: 0, erro };
  const [{ alvo }, oficinas] = await Promise.all([destinatariosDoPedido(sol), oficinasComDistancia(sol)]);
  const r = await enviarAvisoNovoPedido(sol, alvo);
  return { avisadas: r.inseridas, acessoMantido: erro ? 0 : manter.length, noRaio: oficinas.filter((o) => oficinaBate(o, sol)).length, erro: erro || r.erro };
}
