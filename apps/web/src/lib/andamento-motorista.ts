// Reteste 28/11 (B04, B13 = H8, H7): regras do andamento do servico que o MOTORISTA ve no site, iguais as do app
// (apps/mobile/lib/andamento.ts - espelho; mudar la, mudar aqui; teste scripts/teste-andamento-site.ts).
// Previsao: a data DA OFICINA (data_fim_prevista; sem ela data_fim), a mesma do painel do motorista, do e-mail do
// agendamento e do app - antes o acompanhamento do site lia data_fim (fim da ocupacao no quadro, que a oficina
// estica quando atrasa) e mostrava outra data. So enquanto o carro nao esta pronto.

export type AgendaMotorista = {
  status: string; // agendado | em_andamento | concluido | cancelado
  data_inicio?: string | null;
  data_fim?: string | null;
  data_fim_prevista?: string | null;
  checkin_em?: string | null;
  entregue_em?: string | null;
};
export type EtapaMotorista = { status: string; created_at: string };

// mesmo statusMap do site e do app: pausas e "aguardando pecas" ficam no passo "em execucao"
const INDICE: Record<string, number> = {
  recebido: 0, diagnostico: 1, aguardando_pecas: 2, em_execucao: 2, pausa_cliente: 2, pausa_pecas: 2, pausa_geral: 2,
  teste_final: 3, concluido: 4, entregue: 5,
};

/** passo 0..5 da barra; -1 = o carro ainda nao chegou (ou cancelado) */
export function passoDoAndamento(agenda: Pick<AgendaMotorista, 'status'> | null, etapas: Pick<EtapaMotorista, 'status'>[]): number {
  if (!agenda || agenda.status === 'cancelado') return -1;
  if (agenda.status === 'concluido') return 5;
  const ultima = etapas.length ? etapas[etapas.length - 1].status : null;
  const i = ultima ? INDICE[ultima] ?? -1 : -1;
  if (i >= 0) return i;
  return agenda.status === 'em_andamento' ? 0 : -1;
}

/** carro pronto, ainda nao entregue: o cartao de retirada aparece */
export function carroPronto(agenda: Pick<AgendaMotorista, 'status'> | null, etapas: Pick<EtapaMotorista, 'status'>[]): boolean {
  return !!agenda && agenda.status === 'em_andamento' && passoDoAndamento(agenda, etapas) === 4;
}

/** hora REAL do check-in (carimbo da 057); sem ele, a 1a etapa "recebido" (ou a 1a etapa) */
export function horaCheckin(agenda: AgendaMotorista | null, etapas: EtapaMotorista[]): string | null {
  if (!agenda || !['em_andamento', 'concluido'].includes(agenda.status)) return null;
  if (agenda.checkin_em) return agenda.checkin_em;
  return (etapas.find((e) => e.status === 'recebido') || etapas[0])?.created_at || null;
}

/** hora da entrega: so com a agenda concluida */
export function horaEntrega(agenda: AgendaMotorista | null, etapas: EtapaMotorista[]): string | null {
  if (!agenda || agenda.status !== 'concluido') return null;
  if (agenda.entregue_em) return agenda.entregue_em;
  const e = [...etapas].reverse().find((x) => x.status === 'entregue');
  return e?.created_at || agenda.data_fim || null;
}

/** previsao da oficina; null depois de pronto, entregue ou cancelado */
export function previsaoDaOficina(agenda: AgendaMotorista | null, etapas: Pick<EtapaMotorista, 'status'>[]): string | null {
  if (!agenda || ['cancelado', 'concluido'].includes(agenda.status)) return null;
  if (passoDoAndamento(agenda, etapas) >= 4) return null;
  return agenda.data_fim_prevista || agenda.data_fim || null;
}

export type OficinaRetirada = {
  id?: string | null;
  nome_fantasia?: string | null;
  endereco?: string | null;
  complemento?: string | null;
  cep?: string | null;
  cidade?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  profile?: { telefone?: string | null } | null;
};

export function enderecoDaOficina(o: OficinaRetirada | null | undefined): string {
  if (!o) return '';
  return [o.endereco, o.complemento, o.cep, o.cidade].map((x) => (x || '').trim()).filter(Boolean).join(', ');
}

/** link do mapa: coordenadas se houver, senao o endereco (Google Maps abre em qualquer aparelho) */
export function urlDoMapa(o: OficinaRetirada | null | undefined): string | null {
  if (!o) return null;
  const temCoord = o.latitude != null && o.longitude != null && Number.isFinite(Number(o.latitude)) && Number.isFinite(Number(o.longitude));
  const alvo = temCoord ? `${o.latitude},${o.longitude}` : enderecoDaOficina(o);
  return alvo ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(alvo)}` : null;
}

export function telDe(telefone: string | null | undefined): string | null {
  const t = (telefone || '').replace(/[^\d+]/g, '');
  return t.replace(/\D/g, '').length >= 6 ? `tel:${t}` : null;
}
