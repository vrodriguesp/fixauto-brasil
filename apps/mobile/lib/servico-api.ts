import { apiFetch } from './api';
import { supabase } from './supabase';
import { ErroApi } from './erro';
import { resultadoDoErro, type EventoHoje, type Resultado } from './hoje-blocos';

// Servico do carro no app da oficina (P1, 28/11): as MESMAS rotas e leituras do site, nada novo no servidor.
// - acoes: /api/servico (checkin, etapa, atribuir), /api/confirmar-entrega, /api/registrar-no-show - todas aceitam
//   o Bearer do app (getSessionUserId). Quem pode o que e conferido la (atribuir/mecanico no check-in e "Nao veio":
//   so a dona; entregar: dona e funcionario; o app so esconde o botao - lib/permissoes-oficina.ts);
// - leitura: o mesmo select do useAgenda do site (apps/web/src/hooks/use-agenda.ts), SEM o embed do perfil do
//   cliente (a 086 devolve vazio para a oficina): nome por resumo_clientes_pedidos/resumo_clientes e telefone por
//   contato_clientes (so pedido com orcamento aceito), como completarClientesEContato.

export const SELECT_AGENDA = `
  *,
  solicitacao:solicitacoes(*, veiculo:veiculos(*)),
  funcionario:funcionarios(*, profile:profiles(nome, email)),
  etapas:manutencao_etapas(*, funcionario:funcionarios(*, profile:profiles(nome))),
  ocupacoes:posto_ocupacoes(*)
`;

/** nome/codigo (resumo) e telefone (contato liberado) do cliente em cada pedido */
export async function completarClientes(eventos: any[]): Promise<EventoHoje[]> {
  const sols = eventos.map((e) => e.solicitacao).filter(Boolean);
  const ids = Array.from(new Set(sols.map((s: any) => s.id).filter(Boolean))) as string[];
  if (!ids.length) return eventos as EventoHoje[];
  const [{ data: resumo }, { data: contato }] = await Promise.all([
    supabase.rpc('resumo_clientes_pedidos', { p_sols: ids }),
    supabase.rpc('contato_clientes', { p_sols: ids }),
  ]);
  const porSol = new Map<string, any>(((resumo as any[]) || []).map((c) => [c.solicitacao_id, c]));
  // sem resumo por pedido (antes do aceite): codigo/idioma por cliente
  const faltam = Array.from(new Set(sols.filter((s: any) => !porSol.has(s.id) && s.cliente_id).map((s: any) => s.cliente_id))) as string[];
  const porCliente = new Map<string, any>();
  if (faltam.length) {
    const { data } = await supabase.rpc('resumo_clientes', { p_ids: faltam });
    for (const c of (data as any[]) || []) porCliente.set(c.id, c);
  }
  const tel = new Map<string, any>(((contato as any[]) || []).map((c) => [c.solicitacao_id, c]));
  return eventos.map((e) => {
    const s = e.solicitacao;
    if (!s) return e;
    const r = porSol.get(s.id) || porCliente.get(s.cliente_id) || null;
    const c = tel.get(s.id);
    return { ...e, solicitacao: { ...s, cliente: r || c ? { ...(r || {}), telefone: c?.telefone ?? null } : null } };
  }) as EventoHoje[];
}

/** todos os agendamentos da oficina (como useAgenda), com o cliente completado; erro = null (sem rede/servidor) */
export async function carregarAgenda(oficinaId: string): Promise<EventoHoje[] | null> {
  const { data, error } = await supabase.from('agenda').select(SELECT_AGENDA).eq('oficina_id', oficinaId).order('data_inicio', { ascending: true });
  if (error) { console.warn('[hoje] agenda', error.code, error.message); return null; }
  return completarClientes((data as any[]) || []);
}

/** um agendamento; undefined = erro de leitura, null = nao existe / sem acesso */
export async function carregarEvento(agendaId: string): Promise<EventoHoje | null | undefined> {
  const { data, error } = await supabase.from('agenda').select(SELECT_AGENDA).eq('id', agendaId).maybeSingle();
  if (error) { console.warn('[servico] agenda', error.code, error.message); return undefined; }
  if (!data) return null;
  return (await completarClientes([data]))[0];
}

/** agendamentos de um pedido desta oficina (cartao do servico no pedido) */
export async function carregarEventosDoPedido(oficinaId: string, solicitacaoId: string): Promise<EventoHoje[] | null> {
  const { data, error } = await supabase.from('agenda').select('id, tipo, status, no_show, solicitacao_id, funcionario_id, data_inicio, checkin_ate, data_fim, data_fim_prevista, checkin_em, entregue_em, created_at, etapas:manutencao_etapas(status, created_at)')
    .eq('oficina_id', oficinaId).eq('solicitacao_id', solicitacaoId);
  if (error) return null;
  return (data as any[]) as EventoHoje[];
}

export type Equipe = { funcionarios: any[]; boxes: { id: string; nome: string; tipo?: string; ordem?: number }[] };
/** mecanicos ativos e postos ativos (mesmos selects do Hoje do site) */
export async function carregarEquipe(oficinaId: string): Promise<Equipe> {
  const [{ data: f }, { data: b }] = await Promise.all([
    supabase.from('funcionarios').select('*, profile:profiles(nome)').eq('oficina_id', oficinaId).eq('ativo', true),
    supabase.from('oficina_boxes').select('id, nome, tipo, ativo, ordem, capacidade').eq('oficina_id', oficinaId).eq('ativo', true).order('ordem', { ascending: true }),
  ]);
  return { funcionarios: (f as any[]) || [], boxes: (b as any[]) || [] };
}

/** nome do mecanico: com acesso ao portal vem da conta; sem acesso, do cadastro (apps/web/src/lib/funcionario.ts) */
export function nomeFuncionario(f?: { nome?: string | null; profile?: { nome?: string | null; email?: string | null } | null } | null): string {
  if (!f) return '';
  return f.profile?.nome || f.nome || f.profile?.email || '';
}

async function chamar(caminho: string, corpo: Record<string, unknown>): Promise<Resultado> {
  try {
    const r = await apiFetch(caminho, { method: 'POST', body: JSON.stringify(corpo) });
    return r?.repetida ? 'repetida' : 'ok';
  } catch (e) {
    if (e instanceof ErroApi) return resultadoDoErro(e.status, e.codigo);
    // sem resposta do servidor (sem rede): "sem conexao", nao "erro ao salvar"
    return 'semRede';
  }
}

/** check-in ("Chegou"). funcionarioId so vale da dona; 409 CHECKIN_FUTURO -> 'futuro' (perguntar e repetir com antecipar) */
export const fazerCheckin = (p: { eventoId: string; funcionarioId?: string; boxId?: string; antecipar?: boolean; observacao?: string }) =>
  chamar('/api/servico', { acao: 'checkin', eventoId: p.eventoId, antecipar: !!p.antecipar, ...(p.funcionarioId ? { funcionarioId: p.funcionarioId } : {}), ...(p.boxId ? { boxId: p.boxId } : {}), ...(p.observacao ? { observacao: p.observacao } : {}) });

/** etapa (mesma etapa em < 10 min = 'repetida', o servidor nao grava nem avisa de novo) */
export const gravarEtapa = (eventoId: string, status: string, observacao = '') => chamar('/api/servico', { acao: 'etapa', eventoId, status, observacao });

/** trocar (ou tirar, null) o mecanico do carro - so a dona */
export const atribuirMecanico = (eventoId: string, funcionarioId: string | null) => chamar('/api/servico', { acao: 'atribuir', eventoId, ...(funcionarioId ? { funcionarioId } : {}) });

/** entrega (check-out): fecha o servico, garantia, avaliacao */
export const entregarCarro = (eventoId: string) => chamar('/api/confirmar-entrega', { eventoId });

/** "Nao veio" (so a dona; 409 JANELA_NAO_ACABOU antes do fim da janela) */
export const registrarNaoVeio = (agendaId: string) => chamar('/api/registrar-no-show', { agendaId });
