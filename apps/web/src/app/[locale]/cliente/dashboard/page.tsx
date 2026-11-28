'use client';

import { useState, useEffect } from 'react';
import { linkDaNotificacao } from '@/lib/link-notificacao';
import { Link, rota } from '@/i18n/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { useSolicitacoes } from '@/hooks/use-solicitacoes';
import { useNotificacoes } from '@/hooks/use-notificacoes';
import { useVeiculos } from '@/hooks/use-veiculos';
import StatusBadge from '@/components/ui/StatusBadge';
import { formatCurrency, timeAgo, cleanDescricao, INTL_LOCALE } from '@/lib/utils';
import { fusoDoPais } from '@/lib/fuso';
import { textoDaAgenda, formatarJanela, janelaDoSlot } from '@/lib/turnos';
import SemQuebra from '@/components/ui/SemQuebra';
import { currencyForCountry } from '@/lib/currency';
import GarantiasAtivas from '@/components/cliente/GarantiasAtivas';
import AvaliacaoPendente from '@/components/cliente/AvaliacaoPendente';

function formatDateShort(dateStr: string, locale: string): string {
  // coluna DATE ("2026-10-15"): meio-dia local, senao no Brasil (UTC-3) saia o dia anterior (auditoria M1)
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? `${dateStr}T12:00:00` : dateStr);
  return d.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' });
}

export default function ClienteDashboard() {
  const t = useTranslations('clienteDashboard');
  const locale = useLocale();
  const { user } = useAuth();
  const { solicitacoes } = useSolicitacoes();
  const { notificacoes: allNotificacoes, markAsRead, markAllRead } = useNotificacoes();
  const { veiculos } = useVeiculos();

  const notificacoes = allNotificacoes.filter((n) => !n.lida);
  const topNotificacoes = notificacoes.slice(0, 3);

  // Separate solicitations by state
  // no_show: a oficina registrou a falta e reabriu o orcamento - o cliente escolhe outro horario (M5)
  const abertas = solicitacoes.filter((s) => ['aberta', 'em_orcamento', 'no_show'].includes(s.status as string));
  // expirado (30 dias, migracao 072) aparece junto para o cliente ver e reabrir, mas nao conta como ativo
  const listaAbertas = solicitacoes.filter((s) => ['aberta', 'em_orcamento', 'no_show', 'expirada'].includes(s.status as string));
  const agendadas = solicitacoes.filter((s) => ['aceita', 'em_andamento'].includes(s.status));
  const concluidas = solicitacoes.filter((s) => s.status === 'concluida');
  // data ATUAL do carro na oficina, da agenda (pode ter mudado depois do aceite - dono 08/11)
  // check-in v2: janela de chegada da agenda (data_inicio..checkin_ate) - a fonte unica depois do aceite
  const [agendasCli, setAgendasCli] = useState<Record<string, { inicio: string; ate: string | null; prev: string | null }>>({});
  const idsAgendadas = agendadas.map((s) => s.id).join(',');
  useEffect(() => {
    if (!idsAgendadas) return;
    supabase.from('agenda').select('solicitacao_id, data_inicio, checkin_ate, data_fim, data_fim_prevista').in('solicitacao_id', idsAgendadas.split(',')).in('status', ['agendado', 'em_andamento'])
      .then(({ data }) => setAgendasCli(Object.fromEntries((data || []).map((a: any) => [a.solicitacao_id, { inicio: a.data_inicio, ate: a.checkin_ate ?? null, prev: a.data_fim_prevista || a.data_fim }]))));
  }, [idsAgendadas]);

  const stats = {
    ativas: abertas.length,
    agendadas: agendadas.length,
    orcamentosPendentes: solicitacoes.reduce((acc, s) => acc + (s.orcamentos?.filter((o) => o.status === 'enviado').length || 0), 0),
    concluidas: concluidas.length,
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('greeting', { name: user?.nome?.split(' ')[0] || '' })}</h1>
          <p className="text-gray-600 mt-1">{t('subtitle')}</p>
        </div>
        <Link href="/cliente/nova-solicitacao" className="btn-primary mt-4 sm:mt-0 text-center">
          {t('newRequest')}
        </Link>
      </div>

      {/* Acidente sempre a 1 toque (dono 09/11): igual ao app; logado, usa os dados da conta */}
      <Link href="/emergencia" className="mb-6 flex items-center gap-4 rounded-2xl bg-red-600 p-4 text-white shadow-md hover:bg-red-700" data-testid="botao-acidente">
        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-white/20" aria-hidden="true">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold">{t('botaoAcidente')}</span>
          <span className="block text-sm text-red-50">{t('botaoAcidenteDica')}</span>
        </span>
        <span aria-hidden="true" className="text-2xl">›</span>
      </Link>

      {/* Notification banner - above main content when there are unread notifications */}
      {topNotificacoes.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-yellow-500" />
              </span>
              {t('unreadNotifications', { count: notificacoes.length })}
            </h2>
            <div className="flex items-center gap-3">
              {notificacoes.length > 3 && (
                <Link href="/cliente/notificacoes" className="text-xs text-primary-600 hover:text-primary-700 font-medium">
                  {t('viewAll', { count: notificacoes.length })}
                </Link>
              )}
              {/* X em cada aviso + "Limpar todos": so marca como lido, sem abrir (teste do dono 28/11, ponto 8) */}
              <button type="button" onClick={() => markAllRead()} className="min-h-[32px] text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline" data-testid="avisos-limpar-todos">
                {t('limparAvisos')}
              </button>
            </div>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
            {topNotificacoes.map((n) => {
              const href = linkDaNotificacao(n, 'cliente') || '/cliente/mensagens';
              const isServicoConcluido = n.tipo === 'servico_concluido';

              return (
                <div key={n.id} className="relative flex-shrink-0" data-testid="aviso-inicio">
                <button type="button" onClick={() => markAsRead(n.id)} aria-label={t('dispensarAviso')} title={t('dispensarAviso')} data-testid="aviso-dispensar"
                  className="absolute right-1 top-1 z-10 flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
                <Link
                  href={href}
                  onClick={() => markAsRead(n.id)}
                  className={`w-72 sm:w-80 rounded-xl p-4 pr-10 border-2 block hover:shadow-md transition-all ${
                    isServicoConcluido
                      ? 'bg-gradient-to-r from-yellow-50 to-green-50 border-yellow-300'
                      : 'bg-white border-primary-200 hover:border-primary-300'
                  }`}
                >
                  <p className="text-sm font-medium text-gray-900 line-clamp-1">{n.titulo}</p>
                  {/* 4 linhas: a data + janela de uma proposta 077 ("... pakub N, 19. nov, 13:00–15:00") cabe inteira; so o
                      motivo longo e cortado (QA D10; antes 2 linhas cortavam a data) */}
                  <p className="text-xs text-gray-500 mt-1 line-clamp-4"><SemQuebra>{n.mensagem}</SemQuebra></p>
                  {isServicoConcluido ? (
                    <span className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-yellow-700 bg-yellow-100 rounded-full px-2.5 py-1">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                      </svg>
                      {t('rate')}
                    </span>
                  ) : (
                    <p className="text-xs text-primary-600 mt-2 font-medium">{t('viewDetails')}</p>
                  )}
                </Link>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        {/* "N pedidos abertos" leva aos pedidos (antes a pagina de orcamentos, vazia sem orcamento - dono 09/11) */}
        <Link href={abertas.length === 1 ? `/cliente/orcamentos/${abertas[0].id}` : abertas.length > 1 ? '/cliente/dashboard#pedidos-abertos' : '/cliente/orcamentos'} data-testid="card-pedidos-abertos" className="card flex flex-col items-start gap-2 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-4 hover:shadow-md transition-shadow">
          <div className="w-12 h-12 bg-blue-100 rounded-xl flex flex-shrink-0 items-center justify-center">
            <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-gray-900">{stats.ativas}</p>
            <p className="text-sm text-gray-500 break-words">{t('statActive')}</p>
          </div>
        </Link>
        <div className="card flex flex-col items-start gap-2 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-4">
          <div className="w-12 h-12 bg-green-100 rounded-xl flex flex-shrink-0 items-center justify-center">
            <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-gray-900">{stats.agendadas}</p>
            <p className="text-sm text-gray-500 break-words">{t('statScheduled')}</p>
          </div>
        </div>
        <Link href="/cliente/orcamentos" className="card flex flex-col items-start gap-2 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-4 hover:shadow-md transition-shadow">
          <div className="w-12 h-12 bg-yellow-100 rounded-xl flex flex-shrink-0 items-center justify-center">
            <svg className="w-6 h-6 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-gray-900">{stats.orcamentosPendentes}</p>
            <p className="text-sm text-gray-500 break-words">{t('statBudgets')}</p>
          </div>
        </Link>
        <Link href="/cliente/historico" className="card flex flex-col items-start gap-2 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-4 hover:shadow-md transition-shadow">
          <div className="w-12 h-12 bg-gray-100 rounded-xl flex flex-shrink-0 items-center justify-center">
            <svg className="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-gray-900">{stats.concluidas}</p>
            <p className="text-sm text-gray-500 break-words">{t('statCompleted')}</p>
          </div>
        </Link>
      </div>

      {/* Accidents where user is the other involved */}
      <AvaliacaoPendente />
      <GarantiasAtivas />
      <AccidenteEnvolvido />

      {/* Scheduled / Accepted - show appointment details */}
      {agendadas.length > 0 && (
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('scheduledTitle')}</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {agendadas.map((sol) => {
              const orcAceito = sol.orcamentos?.find((o) => o.status === 'aceito');
              const slotEscolhido = orcAceito?.disponibilidade?.find(
                (d: any) => d.id === orcAceito?.disponibilidade_escolhida_id
              ) || orcAceito?.disponibilidade?.[0];
              const oficina = orcAceito?.oficina;

              return (
                <div key={sol.id} className="card border-l-4 border-l-green-500">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="font-semibold text-gray-900">
                        {sol.veiculo?.fipe_marca} {sol.veiculo?.fipe_modelo}
                      </h3>
                      <StatusBadge status={sol.status} />
                    </div>
                    {orcAceito && (
                      <p className="text-lg font-bold text-gray-900">{formatCurrency(orcAceito.valor_total, currencyForCountry(oficina?.pais), locale)}</p>
                    )}
                  </div>

                  {/* Workshop info */}
                  {oficina && (
                    <div className="bg-primary-50 rounded-lg p-3 mb-3">
                      <p className="font-medium text-primary-900 text-sm">{oficina.nome_fantasia}</p>
                      <p className="text-xs text-primary-700 mt-1">{oficina.endereco}</p>
                      <p className="text-xs text-primary-700">{oficina.cidade} - {oficina.estado}</p>
                      {oficina.profile?.telefone && (
                        <p className="text-xs text-primary-700 mt-1">{t('phone', { phone: oficina.profile.telefone })}</p>
                      )}
                    </div>
                  )}

                  {/* Appointment details */}
                  {slotEscolhido && (
                    <div className="bg-gray-50 rounded-lg p-3 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-500">{t('checkin')}</span>
                        <span className="font-medium text-gray-900">
                          {agendasCli[sol.id]
                            ? <SemQuebra>{textoDaAgenda(agendasCli[sol.id].inicio, agendasCli[sol.id].ate, oficina?.pais ?? null, INTL_LOCALE[locale] || 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }, ', ')}</SemQuebra>
                            : <>{formatDateShort(slotEscolhido.data_checkin, locale)}{' · '}<span className="whitespace-nowrap">{formatarJanela(janelaDoSlot(slotEscolhido))}</span></>}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-500">{t('deliveryForecast')}</span>
                        <span className="font-medium text-gray-900">
                          {agendasCli[sol.id]?.prev
                            ? new Date(agendasCli[sol.id].prev!).toLocaleDateString(INTL_LOCALE[locale] || 'en-GB', { timeZone: fusoDoPais(oficina?.pais), weekday: 'short', day: 'numeric', month: 'short' })
                            : formatDateShort(slotEscolhido.data_previsao_entrega, locale)}
                        </span>
                      </div>
                      {orcAceito?.prazo_dias && (
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-500">{t('deadline')}</span>
                          <span className="text-gray-900">{t('daysCount', { days: orcAceito.prazo_dias })}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex gap-3 mt-3">
                    <Link
                      href={`/cliente/acompanhamento/${sol.id}`}
                      className="flex-1 text-center text-sm text-white bg-primary-600 hover:bg-primary-700 font-medium py-2 rounded-lg transition-colors"
                    >
                      {t('track')}
                    </Link>
                    <Link
                      href={`/cliente/orcamentos/${sol.id}`}
                      className="flex-1 text-center text-sm text-primary-600 hover:text-primary-700 font-medium py-2 border border-primary-200 rounded-lg transition-colors"
                    >
                      {t('viewDetails')}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* grid-cols-1 + min-w-0: no Safari a coluna automatica crescia ate a largura do conteudo e a pagina rolava
          para o lado (teste WebKit 28/11, B1) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Open requests - only abertas/em_orcamento */}
        <div className="lg:col-span-2 min-w-0 space-y-4 scroll-mt-20" id="pedidos-abertos">
          <h2 className="text-lg font-semibold text-gray-900">{t('openRequestsTitle')}{listaAbertas.length > 1 ? ` (${listaAbertas.length})` : ''}</h2>
          {listaAbertas.length === 0 ? (
            <div className="card text-center py-12">
              <p className="text-gray-500 mb-4">
                {agendadas.length > 0
                  ? t('noOpenRequests')
                  : t('noRequestsYet')}
              </p>
              <Link href="/cliente/nova-solicitacao" className="btn-primary">
                {agendadas.length > 0 ? t('createNewRequest') : t('createFirstRequest')}
              </Link>
            </div>
          ) : (
            listaAbertas.map((sol) => {
              // pedido de acidente com borda e selo vermelhos: distingue do pedido normal (dono 09/11)
              const acidente = !!(sol as { emergencia_id?: string | null }).emergencia_id || sol.tipo === 'colisao';
              const nOrc = sol.orcamentos?.length || 0;
              return (
              <Link key={sol.id} href={`/cliente/orcamentos/${sol.id}`} data-testid={acidente ? 'pedido-acidente' : 'pedido-aberto'}
                className={`card block hover:shadow-md transition-shadow ${acidente ? 'border-2 border-red-400' : ''}`}>
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      {acidente && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{t('badgeAcidente')}</span>}
                      <h3 className="font-semibold text-gray-900">
                        {sol.veiculo?.fipe_marca ? `${sol.veiculo.fipe_marca} ${sol.veiculo.fipe_modelo || ''}` : t(acidente ? 'acidenteSemCarro' : 'pedidoSemCarro')}
                      </h3>
                      <StatusBadge status={sol.status} />
                    </div>
                    {nOrc === 0 && sol.status !== 'expirada' && <p className="text-sm font-medium text-amber-700 mb-1">{t('aguardandoOrcamentos')}</p>}
                    <p className="text-sm text-gray-600 line-clamp-2">{cleanDescricao(sol.descricao)}</p>
                    <div className="flex items-center gap-4 mt-3 text-xs text-gray-500">
                      <span>{sol.endereco}</span>
                      <span>{timeAgo(sol.created_at, locale)}</span>
                      {sol.orcamentos && sol.orcamentos.length > 0 && (
                        <span className="font-medium text-primary-600">
                          {t('quotesCount', { count: sol.orcamentos.length })}
                        </span>
                      )}
                    </div>
                  </div>
                  {sol.orcamentos && sol.orcamentos.length > 0 && (
                    <div className="text-right ml-4">
                      <p className="text-sm text-gray-500">{t('startingFrom')}</p>
                      <p className="text-lg font-bold text-gray-900">
                        {formatCurrency(Math.min(...sol.orcamentos.map((o) => o.valor_total)), currencyForCountry(sol.orcamentos[0]?.oficina?.pais), locale)}
                      </p>
                    </div>
                  )}
                </div>
              </Link>
              );
            })
          )}
        </div>

        {/* Sidebar - vehicles only */}
        <div className="min-w-0 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-900">{t('myVehiclesTitle')}</h2>
              <Link href="/cliente/veiculos" className="text-sm text-primary-600 hover:text-primary-700">
                {t('viewAllVehicles')}
              </Link>
            </div>
            <div className="space-y-3">
              {veiculos.map((v) => (
                <div key={v.id} className="card !p-4">
                  <p className="font-medium text-gray-900 text-sm">
                    {v.apelido || `${v.fipe_marca} ${v.fipe_modelo}`}
                  </p>
                  <p className="text-xs text-gray-500">
                    {/* marca/modelo ja estao no titulo (salvo com apelido): aqui so ano e placa */}
                    {[v.apelido ? `${v.fipe_marca} ${v.fipe_modelo}` : null, v.fipe_ano && v.fipe_ano !== '-' ? v.fipe_ano : null, v.placa].filter(Boolean).join(' · ')}
                  </p>
                </div>
              ))}
              <Link
                href="/cliente/veiculos?add=true"
                className="block p-4 border-2 border-dashed border-gray-300 rounded-xl text-center hover:border-primary-400 hover:bg-primary-50 transition-colors"
              >
                <span className="text-sm text-gray-500 hover:text-primary-600">{t('addVehicle')}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AccidenteEnvolvido() {
  const t = useTranslations('clienteDashboard');
  const { user } = useAuth();
  const [acidentes, setAcidentes] = useState<any[]>([]);

  useEffect(() => {
    if (!user?.email) return;
    supabase.from('emergencia_outro_veiculo')
      .select('emergencia_id, nome, placa, emergencia:emergencias!inner(id, nome, solicitacao_id)')
      .eq('email', user.email)
      .then(({ data }) => { if (data) setAcidentes(data); });
  }, [user]);

  if (acidentes.length === 0) return null;

  return (
    <div className="mb-8">
      <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('accidentsInvolvedTitle')}</h2>
      <div className="grid sm:grid-cols-2 gap-4">
        {acidentes.map((a: any) => (
          <div key={a.emergencia_id} className="card border-l-4 border-l-red-400">
            <p className="font-semibold text-gray-900 text-sm">{t('accidentRegisteredBy', { name: (a.emergencia as any)?.nome })}</p>
            {a.placa && <p className="text-xs text-gray-500 mt-1">{t('yourVehiclePlate', { plate: a.placa })}</p>}
            <div className="flex gap-2 mt-3">
              <Link href={rota('/emergencia/acidente/[id]', { id: a.emergencia_id })}
                className="text-xs bg-primary-600 text-white px-3 py-1.5 rounded-lg hover:bg-primary-700 font-medium">
                {t('viewDetails')}
              </Link>
              <Link href="/cliente/mensagens"
                className="text-xs bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg hover:bg-gray-200 font-medium">
                {t('messages')}
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
