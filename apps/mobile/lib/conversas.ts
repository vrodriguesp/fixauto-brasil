import { supabase } from './supabase';
import { veSoOsProprios, type CargoOficina } from './permissoes-oficina';

// Listas de conversas do app (motorista e oficina) num lugar so: a tela de Mensagens e o NUMERO da aba usam a mesma
// conta (Mensagens B1, reteste 28/11: a aba dizia 19 e a lista/site 16 - contava conversas que a lista esconde:
// canceladas, no_show, encerradas, oficina recusada). Regras do site (oficina/mensagens e cliente/mensagens).

export type ConversaMotorista = {
  solicitacaoId: string; oficinaId: string; pagador?: boolean; oficinaNome: string; veiculoDesc: string;
  ultimaMensagem: string; ultimaMensagemAt: string; naoLidas: number;
  /** referencia do trabalho na lista (ponto 8 do dono): numero, tipo e descricao do pedido */
  numero?: number | null; tipo?: string | null; descricao?: string | null;
};

export async function listarConversasMotorista(userId: string, rotuloPagamento: string): Promise<ConversaMotorista[]> {
  const { data: solicitacoes } = await supabase
    .from('solicitacoes')
    .select('id, status, numero, tipo, descricao, veiculo:veiculos(fipe_marca, fipe_modelo)')
    .eq('cliente_id', userId)
    .order('created_at', { ascending: false });

  // so os pedidos que tem conversa: o select de mensagens com in() de todos os pedidos
  const minhas = (solicitacoes || []) as any[];
  const solIds = minhas.length ? minhas.map((s: any) => s.id) : ['00000000-0000-0000-0000-000000000000'];
  const { data: mensagens } = await supabase
    .from('mensagens')
    .select('solicitacao_id, oficina_id, remetente_id, texto, tipo, lida, created_at')
    .in('solicitacao_id', solIds)
    .is('pagador_id', null)
    .order('created_at', { ascending: false });

  const { data: orcamentos } = await supabase
    .from('orcamentos')
    .select('solicitacao_id, oficina_id, status, oficina:oficinas(nome_fantasia)')
    .in('solicitacao_id', solIds);

  const nomes = new Map<string, string>();
  (orcamentos || []).forEach((o: any) => nomes.set(o.oficina_id, o.oficina?.nome_fantasia || ''));
  const faltam = Array.from(new Set((mensagens || []).map((m: any) => m.oficina_id).filter((o: string) => !nomes.has(o))));
  if (faltam.length) {
    const { data: ofs } = await supabase.from('oficinas').select('id, nome_fantasia').in('id', faltam);
    (ofs || []).forEach((o: any) => nomes.set(o.id, o.nome_fantasia || ''));
  }

  const items: ConversaMotorista[] = [];
  for (const sol of minhas) {
    const solMsgs = (mensagens || []).filter((m: any) => m.solicitacao_id === sol.id);
    let oficinas = Array.from(new Set(solMsgs.map((m: any) => m.oficina_id as string)));
    // mesmas regras do site: com orcamento aceito so a escolhida; antes, todas menos as recusadas
    const orcsSol = (orcamentos || []).filter((o: any) => o.solicitacao_id === sol.id);
    const escolhida = orcsSol.find((o: any) => o.status === 'aceito')?.oficina_id;
    oficinas = oficinas.filter((o) => (escolhida ? o === escolhida : !orcsSol.some((x: any) => x.oficina_id === o && x.status === 'recusado')));
    // servico concluido ou pedido cancelado: so com a conversa ainda aberta (regra do dono 27/10 + conversa_aberta)
    if (['concluida', 'cancelada'].includes(sol.status)) {
      const respostas = await Promise.all(oficinas.map((o) => supabase.rpc('conversa_aberta', { p_sol: sol.id, p_of: o })));
      oficinas = oficinas.filter((_, i) => !!respostas[i].data);
    }
    for (const oficinaId of oficinas) {
      const daOficina = solMsgs.filter((m: any) => m.oficina_id === oficinaId);
      const last = daOficina[0];
      items.push({
        solicitacaoId: sol.id, oficinaId, oficinaNome: nomes.get(oficinaId) || '-',
        veiculoDesc: sol.veiculo ? `${sol.veiculo.fipe_marca} ${sol.veiculo.fipe_modelo}` : '',
        ultimaMensagem: last.tipo === 'audio' ? '🎤' : last.texto, ultimaMensagemAt: last.created_at,
        naoLidas: daOficina.filter((m: any) => !m.lida && m.remetente_id !== userId).length,
        numero: sol.numero ?? null, tipo: sol.tipo ?? null, descricao: sol.descricao ?? null,
      });
    }
  }
  // conversas de pagamento de acidente: particular com a oficina
  const { data: pagas } = await supabase
    .from('mensagens')
    .select('solicitacao_id, oficina_id, remetente_id, texto, tipo, lida, created_at')
    .eq('pagador_id', userId)
    .order('created_at', { ascending: false });
  const chaves = Array.from(new Set((pagas || []).map((m: any) => `${m.solicitacao_id}|${m.oficina_id}`)));
  const faltamPag = Array.from(new Set((pagas || []).map((m: any) => m.oficina_id as string).filter((o) => !nomes.has(o))));
  if (faltamPag.length) {
    const { data: ofs } = await supabase.from('oficinas').select('id, nome_fantasia').in('id', faltamPag);
    (ofs || []).forEach((o: any) => nomes.set(o.id, o.nome_fantasia || ''));
  }
  for (const chave of chaves) {
    const [solicitacaoId, oficinaId] = chave.split('|');
    const daConversa = (pagas || []).filter((m: any) => m.solicitacao_id === solicitacaoId && m.oficina_id === oficinaId);
    const last = daConversa[0] as any;
    items.push({
      solicitacaoId, oficinaId, pagador: true, oficinaNome: nomes.get(oficinaId) || '-', veiculoDesc: rotuloPagamento,
      ultimaMensagem: last.tipo === 'audio' ? '🎤' : last.texto, ultimaMensagemAt: last.created_at,
      naoLidas: daConversa.filter((m: any) => !m.lida && m.remetente_id !== userId).length,
    });
  }
  items.sort((a, b) => b.ultimaMensagemAt.localeCompare(a.ultimaMensagemAt));
  return items;
}

export type ConversaOficina = {
  solicitacaoId: string; pagadorId: string | null; tipo?: string | null; descricao?: string | null;
  ultima: { texto: string | null; tipo: string | null; created_at: string; minha: boolean };
  novas: number; carro: string; placa: string; cliente: string; numero: number | null;
};

/** I-13/B4 (reteste 28/11): o mecanico ve so as conversas dos carros dele (como o Hoje); dona e admin veem todas */
export async function pedidosDoMecanico(oficinaId: string, funcionarioId: string): Promise<Set<string>> {
  const { data } = await supabase.from('agenda').select('solicitacao_id').eq('oficina_id', oficinaId).eq('funcionario_id', funcionarioId);
  return new Set(((data as any[]) || []).map((a) => a.solicitacao_id).filter(Boolean));
}

export async function listarConversasOficina(p: {
  oficina: { id: string; profile_id?: string | null }; userId: string; funcionarioId?: string | null; cargo: CargoOficina; rotuloCodigo: (codigo: string) => string;
}): Promise<ConversaOficina[]> {
  const { oficina, userId } = p;
  // da_oficina (migracao 121): quem escreveu e a dona ou alguem da equipe - so mensagem do lado do motorista e "nova"
  const [{ data: msgs }, doMecanico] = await Promise.all([
    supabase.from('mensagens').select('solicitacao_id, pagador_id, remetente_id, texto, tipo, lida, da_oficina, created_at')
      .eq('oficina_id', oficina.id).order('created_at', { ascending: false }).limit(1000),
    veSoOsProprios(p.cargo) && p.funcionarioId ? pedidosDoMecanico(oficina.id, p.funcionarioId) : Promise.resolve(null),
  ]);
  const daOficina = (m: any) => !!m.da_oficina || m.remetente_id === userId;
  const porConversa = new Map<string, ConversaOficina>();
  for (const m of (msgs || []) as any[]) {
    if (doMecanico && !doMecanico.has(m.solicitacao_id)) continue;
    const chave = `${m.solicitacao_id}|${m.pagador_id || ''}`;
    let c = porConversa.get(chave);
    if (!c) {
      c = { solicitacaoId: m.solicitacao_id, pagadorId: m.pagador_id, ultima: { texto: m.texto, tipo: m.tipo, created_at: m.created_at, minha: daOficina(m) }, novas: 0, carro: '', placa: '', cliente: '', numero: null };
      porConversa.set(chave, c);
    }
    // so mensagem do lado do cliente conta como nova (a de um colega nao - B4)
    if (!m.lida && !daOficina(m)) c.novas++;
  }
  const ids = Array.from(new Set(Array.from(porConversa.values()).map((c) => c.solicitacaoId)));
  const fora = new Set<string>();
  if (ids.length) {
    const { data: sols } = await supabase.from('solicitacoes')
      .select('id, numero, status, cliente_id, tipo, descricao, veiculo:veiculos!solicitacoes_veiculo_id_fkey(fipe_marca, fipe_modelo, placa)').in('id', ids);
    // nome do cliente so depois do aceite (102): resumo por pedido, como no site (completarClientes)
    const { data: resumo } = await supabase.rpc('resumo_clientes_pedidos', { p_sols: ids });
    const nomes = new Map(((resumo as any[]) || []).map((c) => [c.solicitacao_id, c.nome ? c.nome : (c.codigo ? p.rotuloCodigo(String(c.codigo)) : '')]));
    const vistos = new Set(((sols as any[]) || []).map((s) => s.id));
    for (const c of Array.from(porConversa.values())) {
      // B3 (mensagens): pedido que a oficina nao le mais (cancelado, escondido pela RLS) aparecia como "Pedido sem carro"
      if (!vistos.has(c.solicitacaoId)) { fora.add(c.solicitacaoId); continue; }
      const s: any = (sols || []).find((x: any) => x.id === c.solicitacaoId);
      c.carro = s?.veiculo?.fipe_marca ? `${s.veiculo.fipe_marca} ${s.veiculo.fipe_modelo || ''}`.trim() : '';
      c.placa = s?.veiculo?.placa || '';
      c.cliente = nomes.get(c.solicitacaoId) || '';
      c.numero = s?.numero ?? null;
      c.tipo = s?.tipo ?? null; c.descricao = s?.descricao ?? null;
    }
    (sols || []).filter((s: any) => ['cancelada', 'no_show'].includes(s.status)).forEach((s: any) => fora.add(s.id));
    const entregues = (sols || []).filter((s: any) => s.status === 'concluida').map((s: any) => s.id);
    if (entregues.length) {
      // mesma regra do banco (conversa_aberta): entregue so na garantia e se o cliente reabriu
      const respostas = await Promise.all(entregues.map((sid: string) => supabase.rpc('conversa_aberta', { p_sol: sid, p_of: oficina.id })));
      entregues.forEach((sid: string, i: number) => { if (!respostas[i].data) fora.add(sid); });
    }
  }
  return Array.from(porConversa.values()).filter((c) => !fora.has(c.solicitacaoId));
}
