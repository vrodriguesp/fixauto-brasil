// P3 (28/11) - andamento do servico para o MOTORISTA: regras puras do componente AndamentoServico.
// ESPELHO de apps/web/src/app/[locale]/cliente/acompanhamento/[id]/page.tsx (barra de 6 passos, statusMap das
// pausas, check-in / previsao / entrega). Mudar la, mudar aqui (e o teste scripts/teste-andamento.ts).
// Sem React Native: roda no node.

export const PASSOS = ['recebido', 'diagnostico', 'em_execucao', 'teste_final', 'concluido', 'entregue'] as const;
export type Passo = (typeof PASSOS)[number];

// mesmo statusMap do site: pausas e "aguardando pecas" ficam no passo "em execucao"
const INDICE: Record<string, number> = {
  recebido: 0,
  diagnostico: 1,
  aguardando_pecas: 2,
  em_execucao: 2,
  pausa_cliente: 2,
  pausa_pecas: 2,
  pausa_geral: 2,
  teste_final: 3,
  concluido: 4,
  entregue: 5,
};

export type EtapaAndamento = { id: string; status: string; observacao?: string | null; created_at: string; funcionario?: { profile?: { nome?: string | null } | null } | null };
export type AgendaAndamento = {
  id: string;
  oficina_id: string;
  status: string; // agendado | em_andamento | concluido | cancelado
  data_inicio: string | null;
  checkin_ate?: string | null;
  data_fim: string | null;
  data_fim_prevista?: string | null;
  checkin_em?: string | null;
  entregue_em?: string | null;
  created_at?: string | null;
};

export type Fase = 'agendado' | 'na_oficina' | 'pronto' | 'entregue' | 'cancelado';

/** etapas em ordem de criacao, sem repetir id (a carga e o tempo real podem trazer a mesma linha) */
export function mesclarEtapas<E extends EtapaAndamento>(atual: E[], novas: E[]): E[] {
  const porId = new Map<string, E>();
  for (const e of [...atual, ...novas]) porId.set(e.id, { ...(porId.get(e.id) || {}), ...e });
  return [...porId.values()].sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
}

/** agenda que o andamento mostra: a mais recente que nao foi cancelada (ou a mais recente, se todas foram) */
export function escolherAgenda<A extends AgendaAndamento>(linhas: A[]): A | null {
  if (!linhas.length) return null;
  const ordem = [...linhas].sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));
  return ordem.find((a) => a.status !== 'cancelado') || ordem[0];
}

/** indice do passo atual (0..5) ou -1 (carro ainda nao chegou / cancelado) */
export function passoAtual(agenda: Pick<AgendaAndamento, 'status'> | null, etapas: Pick<EtapaAndamento, 'status'>[]): number {
  if (!agenda || agenda.status === 'cancelado') return -1;
  // entregue sem etapa "entregue" (dados antigos) ou sem "pronto" (entrega automatica do cron): conta como entregue
  if (agenda.status === 'concluido') return PASSOS.length - 1;
  const ultima = etapas.length ? etapas[etapas.length - 1].status : null;
  const i = ultima ? INDICE[ultima] ?? -1 : -1;
  if (i >= 0) return i;
  // check-in feito e nenhuma etapa ainda (ou etapa desconhecida): "Recebido"
  return agenda.status === 'em_andamento' ? 0 : -1;
}

export function faseDoAndamento(agenda: Pick<AgendaAndamento, 'status'> | null, etapas: Pick<EtapaAndamento, 'status'>[]): Fase | null {
  if (!agenda) return null;
  if (agenda.status === 'cancelado') return 'cancelado';
  const p = passoAtual(agenda, etapas);
  if (p === 5) return 'entregue';
  if (p === 4) return 'pronto';
  if (p >= 0) return 'na_oficina';
  return 'agendado';
}

/** estado do passo atual quando nao e o nome do passo (pausa, aguardando pecas); null = o proprio passo */
export function estadoDoPasso(etapas: Pick<EtapaAndamento, 'status'>[], agendaStatus?: string): string | null {
  if (agendaStatus === 'concluido') return null;
  const ultima = etapas.length ? etapas[etapas.length - 1].status : null;
  if (!ultima) return null;
  return (PASSOS as readonly string[]).includes(ultima) ? null : ultima;
}

/** hora REAL do check-in: o carimbo da agenda (057); sem ele, a 1a etapa "recebido" (ou a 1a etapa) */
export function horaCheckin(agenda: AgendaAndamento | null, etapas: EtapaAndamento[]): string | null {
  if (!agenda || !['em_andamento', 'concluido'].includes(agenda.status)) return null;
  if (agenda.checkin_em) return agenda.checkin_em;
  return (etapas.find((e) => e.status === 'recebido') || etapas[0])?.created_at || null;
}

/** hora da entrega (check-out): so com a agenda concluida */
export function horaEntrega(agenda: AgendaAndamento | null, etapas: EtapaAndamento[]): string | null {
  if (!agenda || agenda.status !== 'concluido') return null;
  if (agenda.entregue_em) return agenda.entregue_em;
  const e = [...etapas].reverse().find((x) => x.status === 'entregue');
  return e?.created_at || agenda.data_fim || null;
}

/**
 * Previsao de entrega DA OFICINA (dado dela, nao promessa nossa): data_fim_prevista (ou data_fim, como o site).
 * So enquanto o carro ainda nao esta pronto: depois de "pronto" ou entregue a previsao nao serve mais.
 */
export function previsaoDaOficina(agenda: AgendaAndamento | null, etapas: Pick<EtapaAndamento, 'status'>[]): string | null {
  if (!agenda || ['cancelado', 'concluido'].includes(agenda.status)) return null;
  if (passoAtual(agenda, etapas) >= 4) return null;
  return agenda.data_fim_prevista || agenda.data_fim || null;
}

/** fim da garantia: dias do orcamento aceito contados da entrega (mesma conta do pedido e do GarantiasAtivas) */
export function fimDaGarantia(entregaIso: string | null, garantiaDias: number | null | undefined): Date | null {
  if (!entregaIso || !garantiaDias || garantiaDias <= 0) return null;
  const t = Date.parse(entregaIso);
  if (!Number.isFinite(t)) return null;
  return new Date(t + garantiaDias * 86400000);
}

export function diasRestantes(fim: Date | null, agora: number = Date.now()): number {
  if (!fim) return 0;
  return Math.max(0, Math.ceil((fim.getTime() - agora) / 86400000));
}

export type OficinaEndereco = { endereco?: string | null; complemento?: string | null; cep?: string | null; cidade?: string | null; latitude?: number | null; longitude?: number | null };

export function enderecoDaOficina(o: OficinaEndereco | null | undefined): string {
  if (!o) return '';
  return [o.endereco, o.complemento, o.cep, o.cidade].map((x) => (x || '').trim()).filter(Boolean).join(', ');
}

/** link do mapa (igual a tela da oficina, app/oficina/[id].tsx): coordenadas se houver, senao o endereco */
export function urlDoMapa(o: OficinaEndereco | null | undefined, plataforma: string): string | null {
  if (!o) return null;
  const temCoord = o.latitude != null && o.longitude != null && Number.isFinite(Number(o.latitude)) && Number.isFinite(Number(o.longitude));
  const alvo = temCoord ? `${o.latitude},${o.longitude}` : enderecoDaOficina(o);
  if (!alvo) return null;
  return plataforma === 'ios' ? `http://maps.apple.com/?q=${encodeURIComponent(alvo)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(alvo)}`;
}

export function telDe(telefone: string | null | undefined): string | null {
  const t = (telefone || '').replace(/[^\d+]/g, '');
  return t.replace(/\D/g, '').length >= 6 ? `tel:${t}` : null;
}

/** nome do canal do tempo real: unico por instancia (licao de 27/11 - dois componentes com o mesmo nome se derrubam) */
export function nomeDoCanal(agendaId: string, agora: number = Date.now(), sorte: number = Math.random()): string {
  return `andamento-mobile-${agendaId}-${agora}-${Math.floor(sorte * 1e6)}`;
}
