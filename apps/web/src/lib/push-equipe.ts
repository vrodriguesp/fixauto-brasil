import { supabaseAdmin } from './supabase-admin';

// Push do app da oficina so para a DONA (dono 28/11, ponto 4): a equipe (funcionarios - admin e mecanico do
// "Meeskond") continua vendo os avisos no sino do site/app, mas o celular nao toca. Hoje a equipe recebe:
//  - 'nota_interna_veiculo' (o mecanico responsavel pelo carro, components/veiculo/NotasInternas.tsx e
//    apps/mobile/components/oficina/NotasInternas.tsx);
//  - 'novidades' (funcionario admin, migracao 084 - esse ja nao tinha push pelo gatilho).
// A regra vale para qualquer aviso futuro dirigido a equipe. Excecao: quem e da equipe e TAMBEM motorista recebe o
// push dos avisos do proprio pedido (dono do pedido ou quem paga o reparo), como qualquer motorista.

export type QuemRecebe = {
  /** dona de alguma oficina (oficinas.profile_id) */
  ehDona: boolean;
  /** tem linha em funcionarios (de qualquer oficina) */
  ehEquipe: boolean;
  /** o aviso e de um pedido em que a pessoa e o motorista (solicitacoes.cliente_id) ou quem paga (dados.pagador_id) */
  ehDoProprioPedido: boolean;
};

/** true = nao manda push (so o sino) */
export function pushSoDaDonaBloqueia(q: QuemRecebe): boolean {
  return q.ehEquipe && !q.ehDona && !q.ehDoProprioPedido;
}

/** consulta o banco: so faz a 2.a e a 3.a consulta para quem e da equipe (a maioria dos avisos para na 1.a) */
export async function pushBloqueadoParaEquipe(profileId: string, dados: Record<string, unknown> | null): Promise<boolean> {
  const { data: f, error } = await supabaseAdmin.from('funcionarios').select('id').eq('profile_id', profileId).limit(1);
  // erro na consulta: na duvida manda (como antes desta regra)
  if (error || !f?.length) return false;
  const { data: dona } = await supabaseAdmin.from('oficinas').select('id').eq('profile_id', profileId).limit(1);
  let proprio = dados?.pagador_id === profileId;
  const solId = typeof dados?.solicitacao_id === 'string' ? dados.solicitacao_id : null;
  if (!proprio && solId) {
    const { data: sol } = await supabaseAdmin.from('solicitacoes').select('cliente_id').eq('id', solId).maybeSingle();
    proprio = sol?.cliente_id === profileId;
  }
  return pushSoDaDonaBloqueia({ ehDona: !!dona?.length, ehEquipe: true, ehDoProprioPedido: proprio });
}
