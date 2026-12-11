'use client';

import TextoTraduzido from '@/components/ui/TextoTraduzido';
import { useEffect, useRef, useState } from 'react';
import { MIN_HISTORICO_SELOS } from '@/lib/oficina-publica';
import RevisaoPendente from '@/components/cliente/RevisaoPendente';
import CartaoRetirada, { useCarroPronto } from '@/components/cliente/CartaoRetirada';
import AgendamentoCliente from '@/components/cliente/AgendamentoCliente';
import PedidoExpirado from '@/components/cliente/PedidoExpirado';
import { CancelarPedido, ReabrirPedidoCancelado } from '@/components/cliente/CancelarPedido';
import { VALIDADE_PEDIDO_DIAS } from '@/lib/pedido-validade';
import { textoErroApi } from '@/lib/erro-api';
import { useParams } from 'next/navigation';
import { useRouter, Link, rota } from '@/i18n/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { useSolicitacoes } from '@/hooks/use-solicitacoes';
import { useOrcamentos } from '@/hooks/use-orcamentos';
import { useAvaliacoes } from '@/hooks/use-avaliacoes';
import StatusBadge from '@/components/ui/StatusBadge';
import StarRating from '@/components/ui/StarRating';
import { formatCurrency, formatDate, getUrgenciaColor, cleanDescricao } from '@/lib/utils';
import { currencyForCountry } from '@/lib/currency';
import type { DisponibilidadeSlot } from '@fixauto/shared';
import { slotAindaVale, formatarJanela, janelaDoSlot } from '@/lib/turnos';
import EditarPedido from '@/components/cliente/EditarPedido';
import { podeMudarEndereco } from '@/lib/endereco-pedido-regra';
import FotosPedido from '@/components/cliente/FotosPedido';
import { fotosDepoisDoOrcamento } from '@/lib/fotos-depois';
import { ehConvencionada } from '@/lib/seguradoras';
import GarantiasAtivas from '@/components/cliente/GarantiasAtivas';
import PedirNovasDatas from '@/components/cliente/PedirNovasDatas';
import RecusarOrcamento from '@/components/cliente/RecusarOrcamento';
import PreferenciaHorario from '@/components/cliente/PreferenciaHorario';
import { TelefoneDepoisDoAceite, CompartilharTelefone } from '@/components/cliente/TelefoneOficina';
import { orcamentoVencido } from '@/lib/orcamento-validade';
import { contarEventoOficina, type EventoOficina } from '@/lib/oficina-eventos';

function formatExecTime(hours: number | null, t: (key: string, values?: Record<string, string | number | Date>) => string): string {
  if (!hours) return '-';
  if (hours < 8) return t('execHours', { h: hours });
  const days = Math.ceil(hours / 8);
  return t('execDaysApprox', { days });
}

function formatSlotDate(dateStr: string, locale: string): string {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' });
}

// escolhido primeiro, recusados/vencidos por ultimo
const ORDEM_ORC: Record<string, number> = { aceito: 0, expirado: 2, recusado: 3 };
const ordemOrc = (status: string) => ORDEM_ORC[status] ?? 1;

// todos os horarios ja passaram (fuso da oficina): o cliente pode pedir novas datas (079)
// check-in v2: vale ate o FIM da janela gravada (linha antiga: 12:00 / 17:00)
const semDatasFuturas = (orc: any) => !(orc.disponibilidade || []).some((s: any) => slotAindaVale(s, undefined, orc.oficina?.pais ?? null));
// janela do horario oferecido ("09:00–11:00"; 30 min = so a hora; linha antiga = 08:00–12:00 / 13:00–17:00)
// janela num span sem quebra (QA D13)
const janelaTxt = (s: any) => <span className="whitespace-nowrap">{formatarJanela(janelaDoSlot(s))}</span>;

// contador anonimo por oficina (dono 11/12; migracao 127): o que o motorista tocou no cartao do
// orcamento. Um ouvinte so no cartao (fase de captura): o elemento marcado com data-evento, ou os botoes
// que abrem "outra data" / "recusar" (componentes proprios). Nunca impede o clique.
const EVENTO_POR_TESTID: Record<string, EventoOficina> = {
  'abrir-pedir-datas': 'orc_outra_data', 'recusar-pedir-data': 'orc_outra_data', 'abrir-recusar': 'orc_recusar',
};
function contarToqueOrcamento(alvo: EventTarget, oficinaId: string | null | undefined) {
  if (!(alvo instanceof Element)) return;
  const marcado = alvo.closest('[data-evento]')?.getAttribute('data-evento') as EventoOficina | null | undefined;
  const botao = alvo.closest(Object.keys(EVENTO_POR_TESTID).map((k) => `[data-testid="${k}"]`).join(','))?.getAttribute('data-testid');
  const evento = marcado || (botao ? EVENTO_POR_TESTID[botao] : undefined);
  if (evento) contarEventoOficina(oficinaId, evento);
}

// horario que o cliente escolheu no aceite (antes mostrava sempre o primeiro oferecido)
const slotEscolhido = (orc: any) => orc.disponibilidade.find((d: any) => d.id === orc.disponibilidade_escolhida_id) ?? orc.disponibilidade[0];

export default function OrcamentoDetalhePage() {
  const t = useTranslations('clienteOrcamentoDetalhe');
  const tMud = useTranslations('agendaMudanca');
  const tTel = useTranslations('telefoneOficina');
  const te = useTranslations('editarPedido');
  const tg = useTranslations('garantia');
  const tNd = useTranslations('novasDatas');
  const tc = useTranslations('constants');
  const tErr = useTranslations('erros');
  const locale = useLocale();
  const params = useParams();
  const router = useRouter();
  const { solicitacoes, loading: carregandoPedidos, refresh } = useSolicitacoes();
  // aceite: trava de duplo clique e erro visivel (auditoria M14)
  const [confirmando, setConfirmando] = useState(false);
  const [erroAceite, setErroAceite] = useState('');
  const { accept } = useOrcamentos();
  const { avaliacoes, create: createAvaliacao, update: updateAvaliacao } = useAvaliacoes();
  const solicitacao = solicitacoes.find((s) => s.id === params.id);
  const carro = useCarroPronto(solicitacao?.id, solicitacao?.status === 'em_andamento');
  const [schedulingOrcId, setSchedulingOrcId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<DisponibilidadeSlot | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [acceptedSlot, setAcceptedSlot] = useState<DisponibilidadeSlot | null>(null);
  const [acceptedOficinaNome, setAcceptedOficinaNome] = useState('');
  const [reviewNota, setReviewNota] = useState(0);
  const [reviewComentario, setReviewComentario] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [editingReview, setEditingReview] = useState(false);
  // "Preciso de outra data" aberto pela folha da recusa ("a data nao serve" -> pedir outra data) - 114
  const [abrirOutraData, setAbrirOutraData] = useState<Record<string, number>>({});
  // B3 (teste Safari 29/11): "Hinda kohe" -> ...#avaliar abria no alto: o bloco so existe depois de os dados chegarem,
  // e o navegador ja tinha tentado rolar. Rola uma vez quando o bloco aparece.
  const rolouAvaliar = useRef(false);
  useEffect(() => {
    if (rolouAvaliar.current || !solicitacao || typeof window === 'undefined' || window.location.hash !== '#avaliar') return;
    const t = setTimeout(() => {
      const el = document.getElementById('avaliar');
      if (el) { rolouAvaliar.current = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }, 150);
    return () => clearTimeout(t);
  }, [solicitacao, avaliacoes]);

  // recusa com motivo (114): a API grava status + motivo, cancela o pedido de outra data pendente e, com o carro na
  // oficina, avisa a oficina (check-out). Devolve quantos orcamentos ainda podem ser aceitos: zero -> pergunta se cancela o pedido.
  const aposRecusa = async (outrosAtivos: number) => {
    if (solicitacao?.status === 'em_andamento') { window.location.reload(); return; } // o pedido continua em andamento: a oficina faz o check-out
    if (outrosAtivos === 0 && confirm(t('confirmCancelAllRefused'))) {
      await fetch(`/api/solicitacoes/${solicitacao!.id}/cancelar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);
      router.push('/cliente/dashboard');
      return;
    }
    window.location.reload();
  };

  if (!solicitacao) {
    // enquanto carrega, spinner (antes "pedido nao encontrado" piscava - M4)
    if (carregandoPedidos) {
      return <div className="max-w-4xl mx-auto px-4 py-20 flex justify-center"><div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" /></div>;
    }
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <p className="text-gray-500">{t('requestNotFound')}</p>
      </div>
    );
  }

  const handleStartScheduling = (orcamentoId: string) => {
    setSchedulingOrcId(orcamentoId);
    setSelectedSlot(null);
  };

  const handleConfirmAppointment = async () => {
    if (!selectedSlot || !schedulingOrcId || confirmando) return;
    const orc = solicitacao.orcamentos?.find((o) => o.id === schedulingOrcId);
    setConfirmando(true);
    setErroAceite('');
    const { error } = await accept(schedulingOrcId, selectedSlot.id);
    setConfirmando(false);
    if (error) {
      setErroAceite(textoErroApi(tErr, (error as any).status || 500, { codigo: (error as any).codigo }));
      return;
    }
    if (!error) {
      setAcceptedOficinaNome(orc?.oficina?.nome_fantasia || '');
      setAcceptedSlot(selectedSlot);
      setAccepted(true);
    }
  };

  if (accepted && acceptedSlot) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('appointmentConfirmedTitle')}</h1>
        <p className="text-gray-600 mb-6">
          {t('vehicleScheduledAt')} <strong>{acceptedOficinaNome}</strong>.
        </p>

        <div className="card text-left max-w-md mx-auto mb-8">
          <h3 className="font-semibold text-gray-900 mb-3">{t('appointmentDetailsTitle')}</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">{t('checkin')}</span>
              <span className="text-gray-900 font-medium">
                {formatSlotDate(acceptedSlot.data_checkin, locale)} · {janelaTxt(acceptedSlot)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">{t('deliveryForecast')}</span>
              <span className="text-gray-900 font-medium">
                {formatSlotDate(acceptedSlot.data_previsao_entrega, locale)}
              </span>
            </div>
          </div>
          <div className="mt-4 p-3 bg-yellow-50 rounded-lg">
            <p className="text-xs text-yellow-800">
              {t('bringVehicleNote')}
            </p>
            <p className="mt-2 text-xs text-yellow-800" data-testid="vem-na-janela-aceite">{tMud('vemNaJanela')}</p>
            <p className="mt-2 text-xs text-yellow-800">{tMud('notaRemarcar')}</p>
          </div>
          {/* sem telefone no perfil: a oficina escolhida nao teria como ligar (dono 13/11) */}
          <TelefoneDepoisDoAceite oficinaNome={acceptedOficinaNome} />
        </div>

        <button onClick={() => router.push('/cliente/dashboard')} className="btn-primary">
          {t('backToDashboard')}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <button onClick={() => router.back()} className="flex items-center gap-1 text-gray-500 hover:text-gray-700 mb-4">
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        {t('back')}
      </button>

      {/* celular: titulo e botoes empilhados */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 break-words">
            {solicitacao.veiculo?.fipe_marca
              ? `${solicitacao.veiculo.fipe_marca} ${solicitacao.veiculo.fipe_modelo}`
              : /\[TIPO:\w+\]/.test(solicitacao.descricao || '') ? te('acidente') : ''}
          </h1>
          {(solicitacao as any).numero && <p className="text-sm text-gray-500" data-testid="numero-pedido">{tc('numeroPedido', { n: (solicitacao as any).numero })}</p>}
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <StatusBadge status={solicitacao.status} />
            <span className={`badge ${getUrgenciaColor(solicitacao.urgencia)}`}>
              {tc.has(`urgencias.${solicitacao.urgencia}`) ? tc(`urgencias.${solicitacao.urgencia}`) : solicitacao.urgencia}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/cliente/mensagens/${solicitacao.id}`}
            className="inline-flex items-center gap-2 text-sm font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 px-4 py-2 rounded-lg transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            {t('messageToWorkshop')}
          </Link>
        </div>
      </div>

      {(solicitacao.status as string) === 'expirada' && (
        <PedidoExpirado solicitacaoId={solicitacao.id} dias={VALIDADE_PEDIDO_DIAS} aoReabrir={refresh} />
      )}

      {/* "Quando voce pode levar o carro?" (114): opcional, depois de o pedido ja existir; a oficina ve no pedido e no orcamento */}
      {['aberta', 'em_orcamento', 'no_show'].includes(solicitacao.status) && (
        <div className="mb-6">
          <PreferenciaHorario key={solicitacao.id} solicitacaoId={solicitacao.id} inicial={(solicitacao as any).preferencia_horario} urgencia={solicitacao.urgencia} modo="cartao" />
        </div>
      )}

      {/* pedido cancelado: aviso claro no alto (antes parecia ativo, com datas - dono 08/11) */}
      {solicitacao.status === 'cancelada' && (
        <div className="mb-6 rounded-lg border border-gray-300 bg-gray-50 p-4" role="status" data-testid="pedido-cancelado">
          <p className="font-semibold text-gray-900">{t('pedidoCanceladoTitulo')}</p>
          <p className="mt-1 text-sm text-gray-600">{t('pedidoCanceladoTexto')}</p>
          <ReabrirPedidoCancelado solicitacaoId={solicitacao.id} aoReabrir={refresh} />
        </div>
      )}

      {['aberta', 'em_orcamento'].includes(solicitacao.status) && (
        <EditarPedido key={`${solicitacao.id}-${solicitacao.veiculo?.fipe_marca || ''}`} solicitacaoId={solicitacao.id}
          descricao={solicitacao.descricao} veiculo={(solicitacao.veiculo as any) || null} aoSalvar={refresh}
          endereco={solicitacao.endereco} podeMudarEndereco={!podeMudarEndereco(solicitacao as any)} />
      )}

      {/* carro pronto: cartao de retirada (= app e acompanhamento; reteste 28/11 B04 - antes dizia "Töös") */}
      {solicitacao.status === 'em_andamento' && carro.pronto && carro.oficina && <CartaoRetirada solicitacaoId={solicitacao.id} oficina={carro.oficina} />}
      {/* Vehicle at workshop banner */}
      {solicitacao.status === 'em_andamento' && !carro.pronto && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
          </div>
          <div>
            <p className="font-semibold text-blue-800">{t('vehicleAtWorkshop')}</p>
            <p className="text-sm text-blue-600">{t('vehicleBeingServiced')}</p>
          </div>
        </div>
      )}

      {/* Request details */}
      <div className="card mb-6">
        <h2 className="font-semibold text-gray-900 mb-2">{t('descriptionTitle')}</h2>
        <p className="text-gray-600 text-sm">{cleanDescricao(solicitacao.descricao)}</p>
        <div className="flex items-center gap-4 mt-3 text-xs text-gray-500">
          <span>{solicitacao.endereco}</span>
          <span>{formatDate(solicitacao.created_at, locale)}</span>
        </div>

        {/* fotos da criacao + adicionadas depois (lote A, 18/11): camera/galeria e apagar enquanto aberto */}
        <FotosPedido solicitacaoId={solicitacao.id} fotos={(solicitacao.fotos || []) as any} status={solicitacao.status} aoMudar={refresh} />
      </div>

      {/* revisao proposta pela oficina depois do aceite: o cliente decide */}
      <RevisaoPendente solicitacaoId={solicitacao.id} aoDecidir={() => refresh()} />

      {/* Completed service banner + review */}
      {solicitacao.status === 'concluida' && (() => {
        const acceptedOrc = solicitacao.orcamentos?.find((o) => o.status === 'aceito');
        const existingReview = avaliacoes.find((a) => a.solicitacao_id === solicitacao.id);

        const twoMonthsAgo = new Date();
        twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
        const canEdit = existingReview ? new Date(existingReview.created_at) > twoMonthsAgo : false;

        const handleReviewSubmit = async () => {
          if (!acceptedOrc || reviewNota === 0) {
            setReviewError(t('selectRatingError'));
            return;
          }
          setReviewSubmitting(true);
          setReviewError('');

          let result: { data?: unknown; error?: { message: string } | null };

          if (editingReview && existingReview) {
            result = await updateAvaliacao(existingReview.id, {
              nota: reviewNota,
              comentario: reviewComentario.trim() || undefined,
              nota_anterior: existingReview.nota,
            });
          } else {
            result = await createAvaliacao({
              solicitacao_id: solicitacao.id,
              oficina_id: acceptedOrc.oficina_id,
              nota: reviewNota,
              comentario: reviewComentario.trim() || undefined,
            });
          }

          if (result.error) {
            console.error(result.error); setReviewError(tErr((result.error as { code?: string }).code === 'weak_password' ? 'SENHA_CURTA' : 'GENERICO'));
          } else {
            setEditingReview(false);
          }
          setReviewSubmitting(false);
        };

        const startEditing = () => {
          if (existingReview) {
            setReviewNota(existingReview.nota);
            setReviewComentario(existingReview.comentario || '');
            setEditingReview(true);
          }
        };

        return (
          <div className="mb-6 scroll-mt-24" id="avaliar">
            {/* Completed banner */}
            <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4 flex items-center gap-3">
              <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center flex-shrink-0">
                <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <p className="font-semibold text-green-800">{t('serviceCompleted')}</p>
                <p className="text-sm text-green-700">
                  {acceptedOrc?.oficina?.nome_fantasia
                    ? t('performedBy', { name: acceptedOrc.oficina.nome_fantasia })
                    : t('repairFinishedSuccess')}
                </p>
              </div>
            </div>

            {/* garantia deste pedido: ate quando vale e falar com a oficina */}
            <GarantiasAtivas solicitacaoId={solicitacao.id} />

            {/* Review section */}
            {existingReview && !editingReview ? (
              <div className="card bg-gray-50">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <StarRating rating={existingReview.nota} size="md" />
                    {existingReview.nota_anterior !== null && existingReview.nota_anterior !== undefined && existingReview.nota_anterior !== existingReview.nota && (
                      <span className={`text-xs font-medium ${existingReview.nota > existingReview.nota_anterior ? 'text-green-600' : 'text-red-500'}`}>
                        {existingReview.nota > existingReview.nota_anterior ? '\u2191' : '\u2193'}
                      </span>
                    )}
                    <span className="font-semibold text-gray-800">{t('yourReview')}</span>
                  </div>
                  {canEdit && (
                    <button
                      onClick={startEditing}
                      className="text-xs text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      {t('editLink')}
                    </button>
                  )}
                </div>
                {existingReview.comentario && (
                  <p className="text-sm text-gray-600">{existingReview.comentario}</p>
                )}
                <p className="text-xs text-gray-400 mt-2">
                  {formatDate(existingReview.created_at, locale)}
                  {existingReview.updated_at && (
                    <span className="ml-2">{t('editedOn', { date: formatDate(existingReview.updated_at, locale) })}</span>
                  )}
                </p>
              </div>
            ) : (existingReview && editingReview) || (!existingReview && acceptedOrc) ? (
              <div className="card border-2 border-yellow-200 bg-yellow-50">
                <p className="font-semibold text-gray-800 mb-3">
                  {editingReview ? t('editReviewTitle') : t('howWasService')}
                </p>
                {!editingReview && (
                  <p className="text-sm text-gray-600 mb-3">{t('rateWorkPerformedBy', { name: acceptedOrc?.oficina?.nome_fantasia || t('theWorkshop') })}</p>
                )}
                <div className="mb-3">
                  <StarRating rating={reviewNota} size="lg" interactive onChange={setReviewNota} />
                </div>
                <textarea
                  value={reviewComentario}
                  onChange={(e) => setReviewComentario(e.target.value)}
                  placeholder={t('commentPlaceholder')}
                  className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 resize-none bg-white"
                  rows={3}
                />
                {reviewError && <p className="text-sm text-red-600 mt-1">{reviewError}</p>}
                <div className="flex gap-2 mt-3">
                  {editingReview && (
                    <button
                      onClick={() => setEditingReview(false)}
                      className="text-sm text-gray-600 hover:text-gray-800 px-4 py-2 border border-gray-300 rounded-lg"
                    >
                      {t('cancel')}
                    </button>
                  )}
                  <button
                    onClick={handleReviewSubmit}
                    disabled={reviewSubmitting || reviewNota === 0}
                    className="btn-primary !py-2 !px-6 text-sm disabled:opacity-50"
                  >
                    {reviewSubmitting ? t('sending') : editingReview ? t('saveChanges') : t('sendReview')}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })()}

      {/* Quotes */}
      <h2 className="text-lg font-semibold text-gray-900 mb-4">
        {t('quotesReceivedTitle', { count: solicitacao.orcamentos?.length || 0 })}
      </h2>

      {!solicitacao.orcamentos || solicitacao.orcamentos.length === 0 ? (
        ['expirada', 'cancelada'].includes(solicitacao.status as string) && !(solicitacao as { emergencia_id?: string | null }).emergencia_id ? null :
        <div className="card text-center py-8" data-testid="aguardando-orcamentos">
          {/* cancelado/expirado nao espera mais nada (teste em producao 09/11) */}
          {!['expirada', 'cancelada'].includes(solicitacao.status as string) && <p className="text-gray-500">{t('awaitingQuotes')}</p>}
          {/* pedido de acidente: daqui se chega ao acidente (outro motorista, mensagens) - dono 09/11 */}
          {(solicitacao as { emergencia_id?: string | null }).emergencia_id && (
            <Link href={rota('/emergencia/acidente/[id]', { id: (solicitacao as { emergencia_id?: string | null }).emergencia_id as string })} className="btn-secondary mt-4 inline-block" data-testid="ver-acidente">{t('verAcidente')}</Link>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* escolhido primeiro, recusados por ultimo */}
          {[...solicitacao.orcamentos].sort((a, b) => ordemOrc(a.status) - ordemOrc(b.status)).map((orc) => (
            <div
              key={orc.id}
              id={`orc-${orc.id}`}
              onClickCapture={(e) => contarToqueOrcamento(e.target, orc.oficina?.id ?? orc.oficina_id)}
              className={`card border-2 scroll-mt-24 transition-all ${
                orc.status === 'aceito' ? 'border-emerald-500 bg-emerald-50/40' :
                orc.status === 'recusado' || orc.status === 'expirado' ? 'border-transparent opacity-60' :
                schedulingOrcId === orc.id ? 'border-green-500 ring-1 ring-green-200' : 'border-transparent'
              }`}
            >
              {orc.status === 'aceito' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 mb-3 rounded-full text-xs font-semibold bg-emerald-600 text-white">✓ {t('escolhido')}</span>
              )}
              {/* orcamento feito antes das fotos adicionadas: informa sem assustar (lote A, 18/11) */}
              {['enviado', 'visualizado'].includes(orc.status) && fotosDepoisDoOrcamento(solicitacao.fotos as any, orc as any).length > 0 && (
                <p className="mb-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1" data-testid="orcamento-antes-fotos">{t('fotosOrcamentoAntes')}</p>
              )}
              {/* Workshop header (cabe em 390 px com nome longo - auditoria B6); no celular o preco
                  fica embaixo do nome (o nome quebrava no meio da palavra - teste do dono 06/11) */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 shrink-0 bg-primary-100 rounded-full flex items-center justify-center">
                    <span className="text-primary-700 font-bold">
                      {orc.oficina?.nome_fantasia?.charAt(0)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-gray-900 break-words">
                      <Link href={rota('/oficinas/[id]', { id: orc.oficina?.id })} data-evento="orc_ver_oficina" className="hover:text-primary-600 hover:underline">
                        {orc.oficina?.nome_fantasia}
                      </Link>
                    </h3>
                    {ehConvencionada((orc.oficina as any)?.seguradoras_convencionadas, (solicitacao as any).seguradora) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 mt-1">
                        🛡️ {t('convencionadaComSeguradora', { seguradora: (solicitacao as any).seguradora })}
                      </span>
                    )}
                    {(orc as any).garantia_dias != null && (
                      <p className="text-xs text-gray-600 mt-1">🛡️ {(orc as any).garantia_dias > 0 ? tg('noOrcamento', { dias: (orc as any).garantia_dias }) : tg('sem')}</p>
                    )}
                    {orc.oficina?.id && (
                      <Link href={rota('/oficinas/[id]', { id: orc.oficina.id })} data-evento="orc_ver_oficina" className="block text-xs font-medium text-primary-700 hover:underline py-1">
                        {t('verOficina')} ›
                      </Link>
                    )}
                    {/* orcamento escolhido: a conversa ja esta no quadro do agendamento abaixo (nao repetir) */}
                    {orc.oficina?.id && orc.status !== 'aceito' && (
                      <Link href={`/cliente/mensagens/${solicitacao.id}?oficina=${orc.oficina.id}`} data-evento="orc_mensagem"
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline py-1">
                        {t('messageToWorkshop')}
                      </Link>
                    )}
                    {/* sem avaliacoes ainda: "nova no BipFix" (antes 0.0 com estrelas vazias parecia nota ruim). Nota e selo
                        so com historico (>= 3 avaliacoes, dono 18/11; reteste 28/11 B06: a Kesklinna com 2 mostrava o selo);
                        com 1 ou 2, nada (nem nota, nem "nova") - a mesma regra da lista de oficinas */}
                    {(orc.oficina?.total_avaliacoes || 0) >= MIN_HISTORICO_SELOS ? (
                    <div className="flex items-center gap-2">
                      <StarRating rating={orc.oficina?.avaliacao_media || 0} size="sm" />
                      <span className="text-xs text-gray-500">
                        {(orc.oficina?.avaliacao_media || 0).toFixed(1)} ({t('reviewsCount', { count: orc.oficina?.total_avaliacoes || 0 })})
                      </span>
                    </div>
                    ) : !(orc.oficina?.total_avaliacoes || 0) ? (
                      <span className="inline-block rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800" data-testid="oficina-nova">✨ {t('novaNoBipfix')}</span>
                    ) : null}
                    {/* Seals */}
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      {(orc.oficina?.total_avaliacoes || 0) >= MIN_HISTORICO_SELOS && (orc.oficina?.avaliacao_media || 0) >= 4 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-yellow-400 text-yellow-900">
                          🏆 {t('qualitySeal')}
                        </span>
                      )}
                      {!!orc.valor_original && (orc.revisao_numero ?? 0) > 0 && (
                        <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          orc.valor_total < orc.valor_original
                            ? 'bg-green-100 text-green-800'
                            : orc.valor_total > orc.valor_original
                            ? 'bg-orange-100 text-orange-800'
                            : 'bg-gray-100 text-gray-600'
                        }`}>
                          {orc.valor_total < orc.valor_original
                            ? `📉 ${t('percentLower', { percent: Math.round(((orc.valor_original - orc.valor_total) / orc.valor_original) * 100) })}`
                            : orc.valor_total > orc.valor_original
                            ? `📈 ${t('percentHigher', { percent: Math.round(((orc.valor_total - orc.valor_original) / orc.valor_original) * 100) })}`
                            : t('noAdjustment')}
                        </span>
                      )}
                      {(orc.revisao_numero ?? 0) > 0 && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700">
                          {t('revisionNumber', { n: orc.revisao_numero })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="sm:text-right flex-shrink-0 flex items-baseline flex-wrap gap-x-3 sm:block pl-[60px] sm:pl-0">
                  <p className="text-xl sm:text-2xl font-bold text-gray-900 whitespace-nowrap">{formatCurrency(orc.valor_total, currencyForCountry(orc.oficina?.pais), locale)}</p>
                  <p className="text-sm text-gray-500">{t('deadlineDays', { days: orc.prazo_dias })}</p>
                  {orc.valor_original && orc.valor_original !== orc.valor_total && (
                    <p className="text-xs text-gray-400 line-through">{formatCurrency(orc.valor_original, currencyForCountry(orc.oficina?.pais), locale)}</p>
                  )}
                </div>
              </div>

              {/* pedido aberto: o motorista pode passar o celular a ESTA oficina (dono 13/11; 081) - na
                  largura do cartao (na coluna do nome o campo ficava com 51-81 px no celular, Fable 14/11) */}
              {orc.oficina?.id && ['enviado', 'visualizado'].includes(orc.status) && ['aberta', 'em_orcamento'].includes(solicitacao.status) && (
                <div className="-mt-2 mb-3"><CompartilharTelefone solicitacaoId={solicitacao.id} oficinaId={orc.oficina.id} oficinaNome={orc.oficina.nome_fantasia || ''} /></div>
              )}

              {/* tempo de execucao so quando a oficina informou (antes aparecia "-"); as datas
                  oferecidas estao na lista abaixo - sem os quadrinhos repetidos (dono 09/11) */}
              {!!orc.tempo_execucao_horas && (
                <p className="mb-3 text-sm text-gray-700"><span className="text-gray-500">{t('execTimeLabel')}:</span> <span className="font-medium">{formatExecTime(orc.tempo_execucao_horas, t)}</span></p>
              )}

              {/* as datas oferecidas ficam a vista no orcamento, antes de aceitar: o cliente compara
                  tambem pela data (antes so apareciam depois de "aceitar e agendar" - dono 09/11) */}
              {orc.status === 'enviado' && ['aberta', 'em_orcamento'].includes(solicitacao.status) && orc.disponibilidade.length > 0 && (
                <ul className="mb-4 divide-y divide-purple-100 rounded-lg border border-purple-100 bg-purple-50/40 text-sm" data-testid="datas-oferecidas">
                  {orc.disponibilidade.map((d: any) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-2">
                      <span className="font-medium text-purple-900" data-testid="data-oferecida">{formatSlotDate(d.data_checkin, locale)} · {janelaTxt(d)}</span>
                      {d.data_previsao_entrega && <span className="text-xs text-purple-700">{t('deliveryForecast')} {formatSlotDate(d.data_previsao_entrega, locale)}</span>}
                    </li>
                  ))}
                </ul>
              )}

              {/* Revision comparison */}
              {!!orc.valor_original && (orc.revisao_numero ?? 0) > 0 && (
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                  <span className="text-gray-600">{t('originalQuoteLabel')}</span>
                  <span className="line-through text-gray-400">{formatCurrency(orc.valor_original, currencyForCountry(orc.oficina?.pais), locale)}</span>
                  <span className="text-gray-600">{t('revisedToLabel')}</span>
                  <span className={`font-bold ${
                    orc.valor_total < orc.valor_original
                      ? 'text-green-600'
                      : orc.valor_total > orc.valor_original
                      ? 'text-red-600'
                      : 'text-gray-900'
                  }`}>
                    {formatCurrency(orc.valor_total, currencyForCountry(orc.oficina?.pais), locale)}
                  </span>
                  <span className="text-gray-500">{t('revisionNumberParen', { n: orc.revisao_numero })}</span>
                </div>
              )}

              {/* Items breakdown */}
              {orc.itens && orc.itens.length > 0 && (
                <div className="bg-gray-50 rounded-lg p-4 mb-4">
                  <p className="text-sm font-medium text-gray-700 mb-2">{t('breakdownTitle')}</p>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-gray-500 text-xs">
                        <th className="text-left pb-2">{t('itemColumn')}</th>
                        <th className="text-left pb-2">{t('typeColumn')}</th>
                        <th className="text-right pb-2">{t('valueColumn')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {orc.itens.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 text-gray-900"><TextoTraduzido compacto texto={item.descricao} /></td>
                          <td className="py-2 text-gray-500">{tc.has(`tiposItem.${item.tipo}`) ? tc(`tiposItem.${item.tipo}`) : item.tipo}</td>
                          <td className="py-2 text-right text-gray-900">{formatCurrency(item.valor_total, currencyForCountry(orc.oficina?.pais), locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold border-t-2">
                        <td className="pt-2">{t('totalLabel')}</td>
                        <td></td>
                        <td className="pt-2 text-right">{formatCurrency(orc.valor_total, currencyForCountry(orc.oficina?.pais), locale)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {cleanDescricao(orc.observacoes) && (
                <div className="text-sm text-gray-600 mb-4">
                  <strong>{t('observationsLabel')}</strong>
                  <TextoTraduzido texto={cleanDescricao(orc.observacoes)} />
                </div>
              )}

              {/* Scheduling section - shown when user clicks "Agendar" */}
              {/* sem datas futuras o painel de agendamento nao abre: o cartao de novas datas fica no lugar das acoes (079) */}
              {schedulingOrcId === orc.id && !semDatasFuturas(orc) ? (
                <div className="border-t pt-4 mt-4">
                  <h4 className="font-semibold text-gray-900 mb-1">
                    {t('chooseCheckinDate')}
                  </h4>
                  <p className="text-sm text-gray-600 mb-3">{t('escolhaHorarioDica')}</p>
                  <div className="space-y-2">
                    {/* horario que ja passou nao se escolhe (a oficina pode ter oferecido hoje de manha) */}
                    {orc.disponibilidade.filter((slot) => slotAindaVale(slot, undefined, (orc as any).oficina?.pais ?? null)).map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`w-full p-4 rounded-lg border-2 text-left transition-all ${
                          selectedSlot?.id === slot.id
                            ? 'border-green-500 bg-green-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-gray-900">
                              {formatSlotDate(slot.data_checkin, locale)}
                              <span className="ml-2 text-sm font-normal text-gray-500" data-testid="opcao-janela">
                                {janelaTxt(slot)}
                              </span>
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                              {t('deliveryForecastInline', { date: formatSlotDate(slot.data_previsao_entrega, locale) })}
                            </p>
                          </div>
                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                            selectedSlot?.id === slot.id
                              ? 'border-green-500 bg-green-500'
                              : 'border-gray-300'
                          }`}>
                            {selectedSlot?.id === slot.id && (
                              <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>

                  <p className="mt-3 text-xs text-gray-600">{tMud('vemNaJanela')}</p>
                  {/* o que a oficina recebe ao ser escolhida (074/086): dito junto da acao, nao so na politica */}
                  <p className="mt-2 text-xs text-gray-600" data-testid="contato-no-aceite">{tTel('contatoNoAceite')}</p>
                  {erroAceite && <p role="alert" className="mt-4 text-sm text-red-700 bg-red-50 rounded-lg p-3">{erroAceite}</p>}
                  <div className="flex gap-3 mt-4">
                    <button
                      onClick={() => { setSchedulingOrcId(null); setSelectedSlot(null); }}
                      className="btn-secondary flex-1"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      onClick={handleConfirmAppointment}
                      disabled={!selectedSlot || confirmando}
                      aria-busy={confirmando}
                      className="btn-success flex-1 disabled:opacity-60"
                    >
                      {selectedSlot ? t('confirmAppointment') : t('escolhaHorarioAntes')}
                    </button>
                  </div>
                </div>
              ) : solicitacao.status === 'em_andamento' && orc.status === 'aceito' ? (
                <div className="border-t pt-4 mt-4">
                  <div className="bg-blue-50 rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <p className="font-semibold text-blue-800">{t('vehicleAlreadyAtWorkshop')}</p>
                    </div>
                    {!carro.pronto && <p className="text-sm text-blue-700">{t('vehicleBeingServicedChat')}</p>}
                  </div>
                </div>
              ) : orc.status === 'aceito' ? (
                <div className="pt-4 border-t">
                  <div className="bg-green-50 rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <p className="font-semibold text-green-800">{t('quoteAccepted')}</p>
                    </div>
                    {orc.oficina && (
                      <div className="space-y-1 text-sm">
                        <p className="font-medium text-green-900">{orc.oficina.nome_fantasia}</p>
                        <p className="text-green-700">{orc.oficina.endereco}</p>
                        <p className="text-green-700">{orc.oficina.cidade} - {orc.oficina.estado}</p>
                        {orc.oficina.profile?.telefone && (
                          <p className="text-green-700">{t('phone', { phone: orc.oficina.profile.telefone })}</p>
                        )}
                      </div>
                    )}
                    <TelefoneDepoisDoAceite oficinaNome={orc.oficina?.nome_fantasia || ''} />
                    {/* data atual da agenda (pode ter mudado depois do aceite) + como remarcar/cancelar */}
                    <AgendamentoCliente solicitacaoId={solicitacao.id} oficinaId={orc.oficina_id} pais={(orc as any).oficina?.pais} rotuloEntrega={t('checkin')} rotuloPrevisao={t('deliveryForecast')}>
                      {orc.disponibilidade && orc.disponibilidade.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-green-200 space-y-1 text-sm">
                          <div className="flex justify-between">
                            <span className="text-green-700">{t('checkin')}</span>
                            <span className="font-medium text-green-900">
                              {formatSlotDate(slotEscolhido(orc).data_checkin, locale)} · {janelaTxt(slotEscolhido(orc))}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-green-700">{t('deliveryForecast')}</span>
                            <span className="font-medium text-green-900">{formatSlotDate(slotEscolhido(orc).data_previsao_entrega, locale)}</span>
                          </div>
                        </div>
                      )}
                    </AgendamentoCliente>
                  </div>
                </div>
              ) : orc.status === 'recusado' ? (
                <div className="pt-4 border-t">
                  <div className="bg-red-50 rounded-lg p-4 mb-3">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <p className="font-semibold text-red-700">{t('quoteRefused')}</p>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-red-600 line-through opacity-60">
                      <span>{t('valueLabel', { value: formatCurrency(orc.valor_total, currencyForCountry(orc.oficina?.pais), locale) })}</span>
                      <span>{t('deadlineDays', { days: orc.prazo_dias })}</span>
                    </div>
                  </div>

                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t">
                  <p className="text-sm text-gray-700" data-testid="validade-orcamento">
                    {t('validUntil', { date: formatDate(orc.validade, locale) })}
                    {orc.revisao_numero > 0 && (
                      <span className="ml-2 text-amber-600 font-medium">
                        {t('revisionNumberParen', { n: orc.revisao_numero })}
                      </span>
                    )}
                  </p>
                  {/* pedido expirado: aceitar/recusar so depois de reabrir (aviso no topo) */}
                  {!['expirada', 'cancelada'].includes(solicitacao.status as string) && orcamentoVencido(orc.validade, (orc as any).oficina?.pais) ? (
                    // orcamento vencido (validade passou, dono 11/11): nem aceitar nem pedir datas; outro ativo ou pedido novo
                    <div className="w-full rounded-lg border border-gray-300 bg-gray-50 p-3 text-sm" role="status" data-testid="orcamento-vencido">
                      <p className="font-semibold text-gray-900">{tNd('vencidoTitulo', { data: formatDate(orc.validade, locale) })}</p>
                      <p className="mt-1 text-gray-700">{tNd('vencidoTexto')}</p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                        {(() => {
                          const outro = (solicitacao.orcamentos || []).find((o: any) => o.id !== orc.id && ['enviado', 'visualizado'].includes(o.status) && !orcamentoVencido(o.validade, o.oficina?.pais));
                          return outro ? <a href={`#orc-${outro.id}`} className="font-medium text-primary-700 underline min-h-[44px] inline-flex items-center" data-testid="vencido-outro">{tNd('vencidoOutro')} ›</a> : null;
                        })()}
                        <Link href="/cliente/nova-solicitacao" className="font-medium text-primary-700 underline min-h-[44px] inline-flex items-center" data-testid="vencido-novo-pedido">{tNd('vencidoNovoPedido')} ›</Link>
                      </div>
                    </div>
                  ) : !['expirada', 'cancelada'].includes(solicitacao.status as string) && semDatasFuturas(orc) && ['aberta', 'em_orcamento', 'no_show'].includes(solicitacao.status) ? (
                    // datas vencidas: no lugar de "aceitar e agendar", o pedido de novas datas (079)
                    <div className="w-full space-y-2">
                      <PedirNovasDatas orcamentoId={orc.id} pais={(orc as any).oficina?.pais ?? null} horario={(orc as any).oficina?.horario_funcionamento} abrir={abrirOutraData[orc.id]}
                        ctx={{ horario: (orc as any).oficina?.horario_funcionamento, recepcao_inicio: (orc as any).oficina?.recepcao_inicio, recepcao_fim: (orc as any).oficina?.recepcao_fim, almoco_inicio: (orc as any).oficina?.almoco_inicio, almoco_fim: (orc as any).oficina?.almoco_fim }} />
                      <RecusarOrcamento orcamentoId={orc.id} emAndamento={solicitacao.status === 'em_andamento'} aoRecusado={aposRecusa} />
                    </div>
                  ) : !['expirada', 'cancelada'].includes(solicitacao.status as string) && (
                  // 3 saidas sempre visiveis (114, dono 21/11): aceitar e agendar / preciso de outra data / recusar (com motivo)
                  <div className="flex w-full flex-col gap-2 sm:max-w-sm sm:ml-auto" data-testid="acoes-orcamento">
                    <button
                      onClick={() => handleStartScheduling(orc.id)}
                      data-evento="orc_aceitar"
                      className="btn-success min-h-[48px] w-full text-base flex items-center justify-center gap-2"
                      data-testid="aceitar-agendar"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      {t('acceptAndSchedule')}
                    </button>
                    {['aberta', 'em_orcamento', 'no_show'].includes(solicitacao.status) && (
                      <PedirNovasDatas sempre orcamentoId={orc.id} pais={(orc as any).oficina?.pais ?? null} horario={(orc as any).oficina?.horario_funcionamento} abrir={abrirOutraData[orc.id]}
                        ctx={{ horario: (orc as any).oficina?.horario_funcionamento, recepcao_inicio: (orc as any).oficina?.recepcao_inicio, recepcao_fim: (orc as any).oficina?.recepcao_fim, almoco_inicio: (orc as any).oficina?.almoco_inicio, almoco_fim: (orc as any).oficina?.almoco_fim }} />
                    )}
                    <RecusarOrcamento orcamentoId={orc.id} emAndamento={solicitacao.status === 'em_andamento'} aoRecusado={aposRecusa}
                      podePedirData={['aberta', 'em_orcamento', 'no_show'].includes(solicitacao.status)} aoPedirData={() => setAbrirOutraData((m) => ({ ...m, [orc.id]: (m[orc.id] || 0) + 1 }))} />
                  </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* cancelar o pedido (item 52): ate o carro chegar na oficina; confirmacao na tela com motivo
          opcional; as oficinas com orcamento sao avisadas (API). Discreto, no fim da pagina - a
          acao principal sao os orcamentos (boa pratica: acao destrutiva nao compete com a principal) */}
      {['aberta', 'em_orcamento', 'aceita'].includes(solicitacao.status) && (
        <div className="mt-8 border-t border-gray-200 pt-4 flex justify-center">
          <CancelarPedido solicitacaoId={solicitacao.id} aoCancelar={refresh} />
        </div>
      )}
    </div>
  );
}
