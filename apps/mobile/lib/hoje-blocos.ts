// Tela "Hoje" e servico do carro no app da oficina (P1 do ciclo completo, 28/11). Arquivo PURO (sem React
// Native): testado em scripts/teste-hoje.ts. ESPELHO do site - mudar la, mudar aqui:
// - montagem dos blocos, filtros e "um botao por cartao": apps/web/src/app/[locale]/oficina/hoje/page.tsx
//   (useMemo `carros`, `blocos`, `quadros`, `visivel`, `tituloBloco`, `botaoPrincipal`);
// - etapasOrdenadas, somaDias, duracao, temposDoCarro: apps/web/src/components/oficina/quadro-util.ts.
// Unica diferenca consciente: o bloco "Nao vieram" o site monta de useSolicitacoes (pedido no_show com orcamento
// meu nao recusado, 30 dias); o app monta dos agendamentos da propria oficina com no_show (o no-show so existe
// com agendamento, entao o conjunto e o mesmo) - evita uma leitura a mais e embed de orcamentos.
import { diaNaOficina } from './fuso';

export type Bloco = 'atrasados' | 'prontos' | 'chegam' | 'chegaram' | 'naOficina' | 'saem' | 'proximos' | 'entregues' | 'naoVieram';
export type Filtro = 'tudo' | 'agora' | Bloco;
export const AGORA: Bloco[] = ['atrasados', 'prontos', 'chegam'];
export const ORDEM_BLOCOS: Bloco[] = ['atrasados', 'prontos', 'chegam', 'chegaram', 'naOficina', 'saem', 'proximos', 'entregues', 'naoVieram'];

// 6 botoes grandes da folha "Etapa" + as 3 de "Mais opcoes" (gravam direto)
export const ETAPAS_RAPIDAS = [
  { status: 'diagnostico', icone: '🔍' },
  { status: 'em_execucao', icone: '🔧' },
  { status: 'aguardando_pecas', icone: '📦' },
  { status: 'pausa_cliente', icone: '📞' },
  { status: 'pausa_geral', icone: '⏸' },
  { status: 'concluido', icone: '✅' },
] as const;
export const ETAPAS_MAIS = ['recebido', 'teste_final', 'pausa_pecas'] as const;

export type Etapa = { status: string; created_at: string; observacao?: string | null; funcionario?: any };
export type EventoHoje = {
  id: string;
  tipo?: string | null; // 'plataforma' | 'externo'
  status: string; // agendado | em_andamento | concluido | cancelado
  no_show?: boolean | null;
  no_show_registrado_em?: string | null;
  solicitacao_id?: string | null;
  funcionario_id?: string | null;
  box_id?: string | null;
  titulo?: string | null;
  data_inicio: string;
  data_inicio_prevista?: string | null;
  checkin_ate?: string | null;
  data_fim?: string | null;
  data_fim_prevista?: string | null;
  checkin_em?: string | null;
  entregue_em?: string | null;
  created_at?: string | null;
  etapas?: Etapa[] | null;
  ocupacoes?: { box_id: string; inicio: string; fim: string | null; real: boolean }[] | null;
  solicitacao?: { id?: string; status?: string | null; created_at?: string | null; tipo?: string | null; descricao?: string | null; numero?: number | null; veiculo?: any; cliente?: any } | null;
  funcionario?: any;
};
export type Item = { ev: EventoHoje; motivo?: 'naoChegou' | 'passouPrazo' };
export type Blocos = Record<Bloco, Item[]>;

// ---------- quadro-util.ts ----------
export const somaDias = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function etapasOrdenadas(ev: { etapas?: Etapa[] | null }): Etapa[] {
  return [...(ev.etapas || [])].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
}
export const ultimaEtapa = (ev: { etapas?: Etapa[] | null }) => etapasOrdenadas(ev).slice(-1)[0]?.status as string | undefined;

/** 95 min -> "1 h 35"; 3 dias -> "3 d 4 h" (relogio um pouco atras do servidor nunca da negativo) */
export function duracao(min: number | null | undefined, t?: (k: string, v?: Record<string, unknown>) => string): string {
  if (min == null || !Number.isFinite(min)) return '—';
  const m = Math.max(0, Math.round(min));
  // H3 (reteste 28/11): com t, as unidades no idioma (ru "5 ч 03 мин", "2 дн."; et "4 t 29 min", "2 p") - sem t, como o site
  if (m < 60) return t ? t('fixApp.dur_min', { m }) : `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r ? (t ? t('fixApp.dur_hm', { h, m: String(r).padStart(2, '0') }) : `${h} h ${String(r).padStart(2, '0')}`) : t ? t('fixApp.dur_h', { h }) : `${h} h`;
  const d = Math.floor(h / 24), hh = h % 24;
  return hh ? (t ? t('fixApp.dur_dh', { d, h: hh }) : `${d} d ${hh} h`) : t ? t('fixApp.dur_d', { d }) : `${d} d`;
}

/** minutos na oficina (check-in -> entrega ou agora); so o que o app mostra de temposDoCarro */
export function minutosNaOficina(ev: EventoHoje, agora = Date.now()): number | null {
  if (!ev.checkin_em) return null;
  const fim = ev.entregue_em ? Date.parse(ev.entregue_em) : agora;
  return Math.max(0, (fim - Date.parse(ev.checkin_em)) / 60e3);
}

// ---------- hoje/page.tsx ----------
const dDe = (iso: string | null | undefined, pais?: string | null) => (iso ? diaNaOficina(new Date(iso), pais) : '');
export const hojeNaOficina = (agora: number, pais?: string | null) => diaNaOficina(new Date(agora), pais);

/** sem cancelados (nem aceito cujo pedido ja fechou), UM evento por pedido (o mais adiantado), mecanico so os dele */
export function carrosDoHoje(eventos: EventoHoje[], soDoFuncionarioId?: string | null): EventoHoje[] {
  // F1/H23 (reteste 28/11): agendamento da plataforma cujo pedido foi apagado (solicitacao_id nulo) aparecia como
  // "Remont broneeritud / Ilma päringuta auto" (titulo gravado em estoniano), sem carro nem placa - fica fora
  const relevantes = eventos.filter((ev) => ev.status !== 'cancelado' && !(ev.tipo === 'plataforma' && !ev.solicitacao_id)
    && !(ev.status === 'agendado' && ev.tipo === 'plataforma' && ['concluida', 'cancelada'].includes(ev.solicitacao?.status || '')));
  const porPedido = new Map<string, EventoHoje>();
  const outros: EventoHoje[] = [];
  const prio: Record<string, number> = { concluido: 3, em_andamento: 2, agendado: 1 };
  for (const ev of relevantes) {
    if (ev.tipo === 'plataforma' && ev.solicitacao_id) {
      const x = porPedido.get(ev.solicitacao_id);
      if (!x || (prio[ev.status] || 0) > (prio[x.status] || 0)) porPedido.set(ev.solicitacao_id, ev);
    } else outros.push(ev);
  }
  const todos = [...outros, ...Array.from(porPedido.values())];
  return soDoFuncionarioId ? todos.filter((e) => e.funcionario_id === soDoFuncionarioId) : todos;
}

export type OpcoesBlocos = { hoje: string; diaVisto: string; agora: number; pais?: string | null; ehDono: boolean };

/** os 9 blocos do site. `eventos` = todos os agendamentos (inclusive cancelados: "Nao vieram" sai deles) */
export function montarBlocos(carros: EventoHoje[], eventos: EventoHoje[], o: OpcoesBlocos): Blocos {
  const { hoje, diaVisto, agora, pais, ehDono } = o;
  const ehHoje = diaVisto === hoje;
  const d = (iso?: string | null) => dDe(iso, pais);
  const b: Blocos = { atrasados: [], prontos: [], chegam: [], chegaram: [], naOficina: [], saem: [], proximos: [], entregues: [], naoVieram: [] };
  for (const ev of carros) {
    const prevFim = ev.data_fim_prevista || ev.data_fim;
    const pronto = ev.status === 'em_andamento' && ultimaEtapa(ev) === 'concluido';
    if (ehHoje) {
      if (ev.status === 'agendado' && !ev.no_show && d(ev.data_inicio) < hoje) { b.atrasados.push({ ev, motivo: 'naoChegou' }); continue; }
      if (ev.status === 'em_andamento' && !pronto && prevFim && Date.parse(prevFim) < agora) { b.atrasados.push({ ev, motivo: 'passouPrazo' }); continue; }
      if (pronto) { b.prontos.push({ ev }); continue; }
      if (ev.status === 'em_andamento') { (d(prevFim) === hoje ? b.saem : b.naOficina).push({ ev }); continue; }
    } else if (ev.status === 'em_andamento' && d(prevFim) === diaVisto) { b.saem.push({ ev }); continue; }
    if (ev.status === 'agendado' && !ev.no_show && d(ev.data_inicio) === diaVisto) { b.chegam.push({ ev }); continue; }
    if (ev.status === 'agendado' && !ev.no_show && d(ev.data_inicio) > diaVisto && d(ev.data_inicio) <= somaDias(diaVisto, 7)) { b.proximos.push({ ev }); continue; }
    if (ev.status === 'concluido' && d(ev.entregue_em || ev.data_fim) === diaVisto) b.entregues.push({ ev });
  }
  // chegaram neste dia (check-in de verdade): repete carros de outros blocos, so aparece filtrado
  for (const ev of carros) if ((ev.status === 'em_andamento' || ev.status === 'concluido') && d(ev.checkin_em || ev.data_inicio) === diaVisto) b.chegaram.push({ ev });
  b.proximos.sort((x, y) => Date.parse(x.ev.data_inicio) - Date.parse(y.ev.data_inicio));
  b.chegam.sort((x, y) => Date.parse(x.ev.data_inicio) - Date.parse(y.ev.data_inicio));
  if (ehDono && ehHoje) {
    const limite = agora - 30 * 86400e3;
    const vistos = new Set<string>();
    for (const ev of eventos) {
      const s = ev.solicitacao;
      if (!ev.no_show || !ev.solicitacao_id || s?.status !== 'no_show' || vistos.has(ev.solicitacao_id)) continue;
      if (Date.parse(s.created_at || ev.created_at || ev.data_inicio) < limite) continue;
      vistos.add(ev.solicitacao_id);
      b.naoVieram.push({ ev });
    }
  }
  return b;
}

/** "Chegaram" repete carros: so quando filtrado; "Na oficina" mostra tambem "Saem" */
export const blocoVisivel = (filtro: Filtro, id: Bloco) =>
  (filtro === 'tudo' && id !== 'chegaram') || filtro === id || (filtro === 'agora' && AGORA.includes(id)) || (filtro === 'naOficina' && id === 'saem');

/** chave do titulo do bloco (em outro dia, "neste dia") */
export const chaveTituloBloco = (id: Bloco, ehHoje: boolean) => (!ehHoje && ['chegam', 'saem', 'entregues'].includes(id) ? `bloco_${id}Dia` : `bloco_${id}`);

/** pilulas do resumo do dia: em hoje "Para fazer agora" + cada bloco com carro (sem Saem/Chegaram); Na oficina conta os que saem */
export function quadrosDoDia(b: Blocos, ehHoje: boolean): { id: Filtro; n: number }[] {
  const paraAgora = b.atrasados.length + b.prontos.length + b.chegam.length;
  return [
    ...(ehHoje && paraAgora > 0 ? [{ id: 'agora' as Filtro, n: paraAgora }] : []),
    ...ORDEM_BLOCOS.filter((id) => b[id].length > 0 && !(ehHoje && (id === 'saem' || id === 'chegaram')))
      .map((id) => ({ id: id as Filtro, n: b[id].length + (id === 'naOficina' && ehHoje ? b.saem.length : 0) })),
  ];
}

export const blocosVazios = (b: Blocos) => ORDEM_BLOCOS.every((id) => b[id].length === 0);

export type Acao = 'chegou' | 'verPedido' | 'entregar' | 'ligar' | 'etapa' | null;

/** UM botao por cartao (botaoPrincipal do site). podeEntregar = dona/admin; telefone = liberado ao aceite */
export function acaoPrincipal(bloco: Bloco, item: Item, podeEntregar: boolean, temTelefone: boolean): Acao {
  const { ev } = item;
  if (bloco === 'naoVieram') return null;
  if (bloco === 'proximos') return 'verPedido';
  if (bloco === 'chegam' || (bloco === 'atrasados' && item.motivo === 'naoChegou')) return 'chegou';
  const prontoAgora = ev.status === 'em_andamento' && ultimaEtapa(ev) === 'concluido';
  if (bloco === 'prontos' || (prontoAgora && bloco !== 'atrasados')) return podeEntregar ? 'entregar' : null;
  if (bloco === 'atrasados' && item.motivo === 'passouPrazo' && temTelefone) return 'ligar';
  if (bloco === 'entregues' || ev.status === 'concluido') return null;
  return 'etapa';
}

/** proximo passo na tela do servico (sem bloco): agendado = Chegou; na oficina = Etapa; pronto = Entregar */
export function proximaAcao(ev: EventoHoje, podeEntregar: boolean): Acao {
  if (ev.status === 'agendado' && !ev.no_show) return 'chegou';
  if (ev.status !== 'em_andamento') return null;
  if (ultimaEtapa(ev) === 'concluido') return podeEntregar ? 'entregar' : null;
  return 'etapa';
}

/** "Nao veio": so atrasado que nao chegou, vindo da plataforma; quem pode e decidido fora (so a dona) */
export const cabeNaoVeio = (ev: EventoHoje, hoje: string, pais?: string | null) =>
  ev.status === 'agendado' && !ev.no_show && ev.tipo === 'plataforma' && dDe(ev.data_inicio, pais) < hoje;

export type EstadoServico = 'agendado' | 'atrasado' | 'naOficina' | 'pronto' | 'entregue' | 'naoVeio' | 'cancelado';
/** estado do carro no cartao do pedido e no cabecalho do servico */
export function estadoDoServico(ev: EventoHoje, hoje: string, pais?: string | null): EstadoServico {
  if (ev.no_show) return 'naoVeio';
  if (ev.status === 'cancelado') return 'cancelado';
  if (ev.status === 'concluido') return 'entregue';
  if (ev.status === 'em_andamento') return ultimaEtapa(ev) === 'concluido' ? 'pronto' : 'naOficina';
  return dDe(ev.data_inicio, pais) < hoje ? 'atrasado' : 'agendado';
}

/** agendamento do pedido que vale (mesma prioridade da dedupe): concluido > em_andamento > agendado > cancelado */
export function eventoDoPedido(eventos: EventoHoje[]): EventoHoje | null {
  const prio: Record<string, number> = { concluido: 3, em_andamento: 2, agendado: 1 };
  let melhor: EventoHoje | null = null;
  for (const ev of eventos) if (!melhor || (prio[ev.status] || 0) > (prio[melhor.status] || 0) || ((prio[ev.status] || 0) === (prio[melhor.status] || 0) && (ev.created_at || '') > (melhor.created_at || ''))) melhor = ev;
  return melhor;
}

/** dia em que o carro aparece no Hoje (para abrir no dia certo) */
export function diaDoCarro(ev: EventoHoje, hoje: string, pais?: string | null): string {
  if (ev.status === 'em_andamento') return hoje;
  if (ev.status === 'concluido') return dDe(ev.entregue_em || ev.data_fim, pais);
  return dDe(ev.data_inicio, pais);
}

/** "Marca Modelo" do carro (carro de balcao: o titulo do agendamento) e a placa */
export const carroDe = (ev: EventoHoje) => { const v = ev.solicitacao?.veiculo; return v ? `${v.fipe_marca || ''} ${v.fipe_modelo || ''}`.trim() || (ev.titulo || '') : (ev.titulo || ''); };
export const placaDe = (ev: EventoHoje) => (ev.solicitacao?.veiculo?.placa as string | undefined) || '';
/** nome liberado do cliente ou "codigo" (antes do aceite so o codigo - 102) */
export const clienteDe = (ev: EventoHoje): { nome?: string; codigo?: string } => ({ nome: ev.solicitacao?.cliente?.nome || undefined, codigo: ev.solicitacao?.cliente?.codigo || undefined });

// ---------- respostas das rotas (lib/servico-api.ts) ----------
export type Resultado = 'ok' | 'repetida' | 'futuro' | 'conflitoPosto' | 'janela' | 'jaFeito' | 'semCheckin' | 'naoEmServico' | 'naoAgendado' | 'semAcesso' | 'sessao' | 'semRede' | 'erro';
/** codigo/HTTP da rota -> resultado que a folha trata (CHECKIN_FUTURO pergunta "chegou hoje?"; o resto e mensagem) */
export function resultadoDoErro(status: number, codigo?: string | null): Resultado {
  if (codigo === 'CHECKIN_FUTURO') return 'futuro';
  if (codigo === 'CONFLITO_POSTO') return 'conflitoPosto';
  if (codigo === 'JANELA_NAO_ACABOU') return 'janela';
  if (codigo === 'CHECKIN_JA_FEITO') return 'jaFeito';
  if (codigo === 'SEM_CHECKIN') return 'semCheckin';
  if (codigo === 'NAO_EM_SERVICO') return 'naoEmServico';
  if (codigo === 'NAO_AGENDADO') return 'naoAgendado';
  if (status === 403) return 'semAcesso';
  // I-191 (reteste 28/11): login vencido/encerrado mostrava "erro ao salvar"; agora diz para entrar de novo
  if (status === 401) return 'sessao';
  return 'erro';
}
