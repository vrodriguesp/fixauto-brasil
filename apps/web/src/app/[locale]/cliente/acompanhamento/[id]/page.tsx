'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { chaveDesc, rotuloTipoMotorista } from '@/lib/utils';
import { formatarJanela, janelaDaAgenda } from '@/lib/turnos';
import { STATUS_MANUTENCAO } from '@fixauto/shared';
import CartaoRetirada from '@/components/cliente/CartaoRetirada';
import { carroPronto, horaCheckin, horaEntrega, previsaoDaOficina, type OficinaRetirada } from '@/lib/andamento-motorista';
import type { StatusManutencao, ManutencaoEtapa } from '@fixauto/shared';

interface AgendaData {
  id: string;
  oficina_id?: string;
  data_inicio: string;
  checkin_ate?: string | null;
  oficina?: ({ pais: string | null; nome_fantasia?: string | null } & OficinaRetirada) | null;
  data_fim: string;
  data_fim_prevista?: string | null;
  checkin_em?: string | null;
  entregue_em?: string | null;
  status: string;
  solicitacao: {
    id: string;
    tipo: string;
    descricao: string;
    veiculo: { fipe_marca: string; fipe_modelo: string; placa: string | null };
  } | null;
}

const STATUS_ORDER: StatusManutencao[] = [
  'recebido',
  'diagnostico',
  'aguardando_pecas',
  'em_execucao',
  'pausa_cliente',
  'pausa_pecas',
  'pausa_geral',
  'teste_final',
  'concluido',
  'entregue',
];

// Progress steps (simplified view for client) — labels are translated at render time via getProgressSteps(t)
const PROGRESS_STEP_STATUSES: StatusManutencao[] = [
  'recebido',
  'diagnostico',
  'em_execucao',
  'teste_final',
  'concluido',
  'entregue',
];

function getProgressSteps(t: (key: string) => string): { status: StatusManutencao; label: string }[] {
  return [
    { status: 'recebido', label: t('progressRecebido') },
    { status: 'diagnostico', label: t('progressDiagnostico') },
    { status: 'em_execucao', label: t('progressEmExecucao') },
    { status: 'teste_final', label: t('progressTesteFinal') },
    { status: 'concluido', label: t('progressConcluido') },
    { status: 'entregue', label: t('progressEntregue') },
  ];
}

function getManutencaoColor(status: StatusManutencao) {
  const colors: Record<string, string> = {
    recebido: 'bg-blue-500',
    diagnostico: 'bg-indigo-500',
    aguardando_pecas: 'bg-yellow-500',
    em_execucao: 'bg-green-500',
    pausa_cliente: 'bg-orange-500',
    pausa_pecas: 'bg-red-500',
    pausa_geral: 'bg-gray-500',
    teste_final: 'bg-teal-500',
    concluido: 'bg-emerald-500',
    entregue: 'bg-slate-500',
  };
  return colors[status] || 'bg-gray-500';
}

function getManutencaoColorLight(status: StatusManutencao) {
  const colors: Record<string, string> = {
    recebido: 'bg-blue-100 text-blue-700 border-blue-300',
    diagnostico: 'bg-indigo-100 text-indigo-700 border-indigo-300',
    aguardando_pecas: 'bg-yellow-100 text-yellow-700 border-yellow-300',
    em_execucao: 'bg-green-100 text-green-700 border-green-300',
    pausa_cliente: 'bg-orange-100 text-orange-700 border-orange-300',
    pausa_pecas: 'bg-red-100 text-red-700 border-red-300',
    pausa_geral: 'bg-gray-100 text-gray-700 border-gray-300',
    teste_final: 'bg-teal-100 text-teal-700 border-teal-300',
    concluido: 'bg-emerald-100 text-emerald-700 border-emerald-300',
    entregue: 'bg-slate-100 text-slate-700 border-slate-300',
  };
  return colors[status] || 'bg-gray-100 text-gray-700 border-gray-300';
}

export default function AcompanhamentoPage() {
  const t = useTranslations('clienteAcompanhamento');
  const tc = useTranslations('constants');
  const th = useTranslations('clienteHistorico');
  const locale = useLocale();
  const progressSteps = getProgressSteps(t);
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [agenda, setAgenda] = useState<AgendaData | null>(null);
  const [etapas, setEtapas] = useState<ManutencaoEtapa[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch agenda + etapas
  useEffect(() => {
    if (!id) return;

    const fetchData = async () => {
      // Find agenda by solicitacao_id
      const { data: agendaData } = await supabase
        .from('agenda')
        .select(`
          id, oficina_id, data_inicio, checkin_ate, data_fim, data_fim_prevista, checkin_em, entregue_em, status,
          oficina:oficinas(id, pais, nome_fantasia, endereco, complemento, cep, cidade, latitude, longitude, profile:profiles!oficinas_profile_id_fkey(telefone)),
          solicitacao:solicitacoes(id, status, tipo, descricao, veiculo:veiculos(fipe_marca, fipe_modelo, placa))
        `)
        .eq('solicitacao_id', id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (agendaData) {
        setAgenda(agendaData as unknown as AgendaData);

        const { data: etapasData } = await supabase
          .from('manutencao_etapas')
          .select('*')
          .eq('agenda_id', agendaData.id)
          .order('created_at', { ascending: true });

        setEtapas((etapasData as ManutencaoEtapa[]) || []);
      }
      setLoading(false);
    };

    fetchData();
  }, [id]);

  // Real-time subscription for new etapas
  useEffect(() => {
    if (!agenda?.id) return;

    const channel = supabase
      .channel(`manutencao-${agenda.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'manutencao_etapas',
          filter: `agenda_id=eq.${agenda.id}`,
        },
        async (payload) => {
          // Fetch the full etapa with joined data
          const { data } = await supabase
            .from('manutencao_etapas')
            .select('*')
            .eq('id', payload.new.id)
            .single();
          if (data) {
            setEtapas((prev) => [...prev, data as ManutencaoEtapa]);
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [agenda?.id]);

  const latestStatus = etapas.length > 0
    ? (etapas[etapas.length - 1].status as StatusManutencao)
    : null;

  // Calculate progress for the bar
  const getProgressIndex = () => {
    if (!latestStatus) return -1;
    // Map pausa states and other states to their nearest progress step
    const statusMap: Record<string, number> = {
      recebido: 0,
      diagnostico: 1,
      aguardando_pecas: 2, // maps between diagnostico and em_execucao
      em_execucao: 2,
      pausa_cliente: 2,
      pausa_pecas: 2,
      pausa_geral: 2,
      teste_final: 3,
      concluido: 4,
      entregue: 5,
    };
    return statusMap[latestStatus] ?? -1;
  };

  const progressIndex = getProgressIndex();

  const formatDateTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-gray-200 rounded w-64" />
          <div className="h-32 bg-gray-200 rounded-xl" />
          <div className="h-64 bg-gray-200 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!agenda) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8 text-center">
        <p className="text-gray-500 mb-4">{t('noAppointmentFound')}</p>
        <Link href="/cliente/dashboard" className="btn-primary">{t('backToDashboard')}</Link>
      </div>
    );
  }

  const veiculo = agenda.solicitacao?.veiculo;
  // reteste 28/11: mesmas regras do app (lib/andamento-motorista.ts) - hora real do check-in, previsao DA OFICINA
  // (data_fim_prevista) so ate ficar pronto, hora da entrega, cartao de retirada com o carro pronto (B04/B13/H7/H8)
  const checkinReal = horaCheckin(agenda, etapas);
  const previsao = previsaoDaOficina(agenda, etapas);
  const entregue = horaEntrega(agenda, etapas);
  const pronto = carroPronto(agenda, etapas);
  const latestInfo = latestStatus ? STATUS_MANUTENCAO[latestStatus] : null;

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
      {/* Header */}
      <div className="mb-6">
        <Link href="/cliente/dashboard" className="text-sm text-primary-600 hover:text-primary-700 font-medium mb-2 inline-block">
          ← {t('backToDashboard')}
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">{t('pageTitle')}</h1>
        {veiculo && (
          <p className="text-gray-600 mt-1">
            {veiculo.fipe_marca} {veiculo.fipe_modelo}
            {veiculo.placa && <span className="ml-2 font-mono bg-gray-100 px-1.5 py-0.5 rounded text-sm">{veiculo.placa}</span>}
          </p>
        )}
      </div>

      {/* Current status card */}
      {latestInfo && (
        <div className={`rounded-xl p-5 mb-6 border-2 ${getManutencaoColorLight(latestStatus!)}`}>
          <div className="flex items-center gap-3">
            <span className="text-3xl">{latestInfo.icon}</span>
            <div>
              <p className="text-lg font-bold">{tc(`statusManutencao.${latestStatus!}`)}</p>
              <p className="text-sm opacity-80">{tc(`statusManutencao.${chaveDesc(latestStatus!)}`)}</p>
            </div>
          </div>
        </div>
      )}

      {/* Progress bar */}
      <div className="card mb-6">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">{t('progressTitle')}</h2>
        {/* bolinhas alinhadas pelo topo (rotulo de 2 linhas nao sobe a bolinha) e a linha
            vai do centro da 1a ao centro da ultima bolinha (antes passava da ultima - dono 08/11) */}
        <div className="flex items-start justify-between relative">
          {/* Background line */}
          <div className="absolute top-[14px] h-1 bg-gray-200 rounded" style={{ left: `${50 / progressSteps.length}%`, right: `${50 / progressSteps.length}%` }} />
          {/* Active line */}
          {progressIndex >= 0 && (
            <div
              className="absolute top-[14px] h-1 bg-primary-500 rounded transition-all duration-500"
              style={{ left: `${50 / progressSteps.length}%`, width: `${(Math.min(progressIndex, progressSteps.length - 1) / progressSteps.length) * 100}%` }}
            />
          )}

          {progressSteps.map((step, i) => {
            const isActive = progressIndex >= i;
            const isCurrent = progressIndex === i;
            return (
              <div key={step.status} className="relative flex flex-col items-center z-10 min-w-0 px-0.5" style={{ flex: 1 }}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all ${
                  isCurrent
                    ? 'bg-primary-500 border-primary-500 text-white scale-110 shadow-lg'
                    : isActive
                    ? 'bg-primary-500 border-primary-500 text-white'
                    : 'bg-white border-gray-300 text-gray-400'
                }`}>
                  {isActive ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <span className="text-xs font-bold">{i + 1}</span>
                  )}
                </div>
                <span className={`hidden sm:block w-full text-xs mt-2 text-center leading-tight ${
                  isCurrent ? 'font-bold text-primary-700' : isActive ? 'font-medium text-gray-700' : 'text-gray-400'
                }`}>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
        {/* celular: nomes das 6 etapas nao cabem lado a lado em todas as linguas (ru, et) - so a etapa atual (dono 08/11) */}
        {progressIndex >= 0 && (
          <p className="sm:hidden mt-3 text-center text-sm font-semibold text-primary-700" data-testid="etapa-atual">
            {progressSteps[Math.min(progressIndex, progressSteps.length - 1)].label} · {Math.min(progressIndex, progressSteps.length - 1) + 1}/{progressSteps.length}
          </p>
        )}
      </div>

      {pronto && agenda.oficina && agenda.solicitacao?.id ? <CartaoRetirada solicitacaoId={agenda.solicitacao.id} oficina={agenda.oficina} /> : null}

      {/* Info card */}
      <div className="card mb-6">
        <div className="grid grid-cols-2 gap-4">
          {/* antes do check-in: o dia + a janela combinados; depois: a hora REAL em que o carro chegou (= app) */}
          <div>
            <p className="text-xs text-gray-500">{checkinReal ? t('chegouEm') : t('chegadaMarcada')}</p>
            <p className="text-sm font-medium text-gray-900" data-testid="acompanhamento-chegada">{checkinReal ? formatDateTime(checkinReal) : <>{formatDate(agenda.data_inicio)}{agenda.status === 'agendado' ? <> · <span className="whitespace-nowrap">{formatarJanela(janelaDaAgenda(agenda.data_inicio, agenda.checkin_ate, agenda.oficina?.pais ?? null))}</span></> : ''}</>}</p>
          </div>
          {previsao ? (
            <div data-testid="acompanhamento-previsao">
              <p className="text-xs text-gray-500">{t('previsaoOficina')}</p>
              <p className="text-sm font-medium text-gray-900">{formatDate(previsao)}</p>
              <p className="text-xs text-gray-500 mt-0.5">{t('previsaoNota')}</p>
            </div>
          ) : entregue ? (
            <div data-testid="acompanhamento-entrega">
              <p className="text-xs text-gray-500">{t('entregueEm')}</p>
              <p className="text-sm font-medium text-gray-900">{formatDateTime(entregue)}</p>
            </div>
          ) : null}
          {/* so a oficina, nunca o nome do mecanico (decisao C do dono 28/11) */}
          {agenda.oficina?.nome_fantasia && (
            <div>
              <p className="text-xs text-gray-500">{th('workshopFallback')}</p>
              <p className="text-sm font-medium text-gray-900" data-testid="acompanhamento-oficina">{agenda.oficina.nome_fantasia}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-gray-500">{t('serviceLabel')}</p>
            <p className="text-sm font-medium text-gray-900">{agenda.solicitacao?.tipo ? rotuloTipoMotorista(tc, agenda.solicitacao.tipo) : '-'}</p>
          </div>
        </div>
      </div>

      {/* Timeline */}
      <div className="card">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          {t('detailedHistoryTitle')}
        </h2>
        {etapas.length === 0 ? (
          <div className="text-center py-8">
            {/* cancelado: diz isso, sem "aguardando" nem "tempo real" (dono 08/11) */}
            {(agenda?.status as string) === 'cancelado' || (agenda as any)?.solicitacao?.status === 'cancelada' ? (
              <p className="text-gray-700 text-sm font-medium" data-testid="servico-cancelado">{t('servicoCancelado')}</p>
            ) : (<>
            <p className="text-gray-400 text-sm">{t('awaitingServiceStart')}</p>
            <div className="mt-2 flex justify-center">
              <div className="flex items-center gap-1.5 text-xs text-gray-400">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary-500" />
                </span>
                {t('realtimeUpdateActive')}
              </div>
            </div>
            </>)}
          </div>
        ) : (
          <div className="relative pl-6 space-y-4">
            <div className="absolute left-[9px] top-2 bottom-2 w-0.5 bg-gray-200" />
            {etapas.map((etapa, i) => {
              const statusInfo = STATUS_MANUTENCAO[etapa.status as StatusManutencao];
              const isLatest = i === etapas.length - 1;
              return (
                <div key={etapa.id} className="relative">
                  <div className={`absolute -left-6 top-1.5 w-[18px] h-[18px] rounded-full border-2 border-white ${getManutencaoColor(etapa.status as StatusManutencao)} ${isLatest ? 'ring-2 ring-offset-1 ring-primary-300' : ''}`} />
                  <div className={`p-3 rounded-lg ${isLatest ? 'bg-primary-50 border border-primary-200' : 'bg-gray-50'}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-sm font-medium ${isLatest ? 'text-primary-900' : 'text-gray-900'}`}>
                        {statusInfo?.icon} {statusInfo ? tc(`statusManutencao.${etapa.status}`) : etapa.status}
                      </span>
                      <span className="text-xs text-gray-400">
                        {formatDateTime(etapa.created_at)}
                      </span>
                    </div>
                    {etapa.observacao && (
                      <p className="text-xs text-gray-600 mt-1">{etapa.observacao}</p>
                    )}
                  </div>
                </div>
              );
            })}
            {/* Real-time indicator: so enquanto o servico nao terminou */}
            {latestStatus !== 'entregue' && (
            <div className="relative">
              <div className="absolute -left-6 top-1.5">
                <span className="relative flex h-[18px] w-[18px]">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-[18px] w-[18px] bg-white border-2 border-dashed border-gray-300" />
                </span>
              </div>
              <p className="text-xs text-gray-400 italic pl-1 pt-1">{t('awaitingNextUpdate')}</p>
            </div>
            )}
          </div>
        )}
      </div>

      {/* Contact / message button */}
      {agenda.solicitacao?.id && (
        <div className="mt-6 flex gap-3">
          <Link
            href={agenda.oficina_id ? `/cliente/mensagens/${agenda.solicitacao.id}?oficina=${agenda.oficina_id}` : `/cliente/mensagens/${agenda.solicitacao.id}`}
            className="btn-primary flex-1 text-center inline-flex items-center justify-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            {t('sendMessage')}
          </Link>
          <Link
            href={`/cliente/orcamentos/${agenda.solicitacao.id}`}
            className="btn-secondary flex-1 text-center"
          >
            {t('viewDetails')}
          </Link>
        </div>
      )}
    </div>
  );
}
