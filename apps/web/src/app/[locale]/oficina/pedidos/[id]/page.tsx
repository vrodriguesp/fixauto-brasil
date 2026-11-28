'use client';

import TextoTraduzido from '@/components/ui/TextoTraduzido';
import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import { completarClientesEContato, comEnderecoPrivado } from '@/lib/resumo-clientes';
import StatusBadge from '@/components/ui/StatusBadge';
import NoShowWarning from '@/components/ui/NoShowWarning';
import DamageAnalysis from '@/components/ui/DamageAnalysis';
import { formatDate, formatCurrency, getUrgenciaColor, cleanDescricao, INTL_LOCALE } from '@/lib/utils';
import { diaDoCalendario } from '@/lib/turnos';
import { currencyForCountry } from '@/lib/currency';
import { Link } from '@/i18n/navigation';
import MidiaPrivada from '@/components/midia/MidiaPrivada';
import { fotosDepoisDoOrcamento } from '@/lib/fotos-depois';
import DispensarPedido, { type Dispensa } from '@/components/oficina/DispensarPedido';
import ResumoAgendamento from '@/components/oficina/ResumoAgendamento';
import NovasDatasPedidas from '@/components/oficina/NovasDatasPedidas';
import PreferenciaMotorista from '@/components/oficina/PreferenciaMotorista';
import { orcamentoVencido } from '@/lib/orcamento-validade';
import { usePecasBotaoPedido } from '@/hooks/use-pecas-v3';

export default function SolicitacaoDetalhePage() {
  const t = useTranslations('oficinaSolicitacaoDetalhe');
  const tc = useTranslations('constants');
  const tp = useTranslations('pecas');
  const locale = useLocale();
  const params = useParams();
  const { oficina, funcionario, user, loading: carregandoLogin } = useAuth();
  // lote 2 de pecas: botao "pedir peca" so com o interruptor (o resto da pagina nao espera por ele)
  // 21/11 (113): o botao "Pedir peca" tem interruptor proprio e minimo de lojas (nao basta o v3)
  const botaoPeca = usePecasBotaoPedido();
  // 28/11 (422/B03): so este pedido, depois do login carregar. Antes lia a lista inteira e, em paralelo, buscava o
  // pedido direto ANTES da sessao (voltava vazio) e marcava "busca feita" antes de completar o cliente: a tela dizia
  // "Paringut ei leitud" por 0,5-15 s (o mesmo erro do ponto 7a, ja corrigido em /oficina/orcamento/<id>).
  const [directSol, setDirectSol] = useState<any>(null);
  const [buscaFeita, setBuscaFeita] = useState(false);
  const refresh = useCallback(async () => {
    if (!user || !params.id) return;
    const { data } = await supabase
      .from('solicitacoes')
      .select(
        '*, veiculo:veiculos(*), fotos:solicitacao_fotos(*), cliente:profiles!solicitacoes_cliente_id_fkey(id, nome, avatar_url, tipo, codigo), convites:pedido_convites(oficina_id, origem), privado:solicitacoes_privado(endereco, latitude, longitude), orcamentos(*, itens:orcamento_itens(*), oficina:oficinas(*, profile:profiles(*)), disponibilidade:orcamento_disponibilidade!orcamento_disponibilidade_orcamento_id_fkey(*))'
      )
      .eq('id', params.id as string)
      .maybeSingle();
    // nome do cliente (074) e o contato so se o orcamento desta oficina foi aceito NESTE pedido (086)
    const completo = data ? (await completarClientesEContato(supabase, comEnderecoPrivado([data as any])))[0] : null;
    setDirectSol(completo);
    setBuscaFeita(true);
  }, [user, params.id]);
  useEffect(() => {
    if (carregandoLogin) return;
    // sem login a pagina nao tem o que buscar: mostra a mensagem (o menu leva ao login)
    if (!user) { setBuscaFeita(true); return; }
    refresh();
  }, [carregandoLogin, user, refresh]);

  const sol = directSol;

  // acidente com "podem me ligar": a oficina avisada recebe SO o telefone (074, telefone_acidente)
  const [telAcidente, setTelAcidente] = useState<string | null>(null);
  useEffect(() => {
    if (!sol?.id || !sol.emergencia_id || sol.cliente?.telefone) return;
    supabase.rpc('telefone_acidente', { p_sol: sol.id }).then(({ data }) => setTelAcidente((data as string) || null));
  }, [sol?.id, sol?.emergencia_id, sol?.cliente?.telefone]);
  // numero que o motorista enviou a ESTA oficina pelo orcamento (dono 13/11; migracao 081)
  const [telEnviado, setTelEnviado] = useState<string | null>(null);
  useEffect(() => {
    if (!sol?.id || !oficina?.id || sol.cliente?.telefone) return;
    supabase.from('telefone_compartilhado').select('telefone').eq('solicitacao_id', sol.id).eq('oficina_id', oficina.id).maybeSingle()
      .then(({ data }) => setTelEnviado((data as { telefone: string } | null)?.telefone || null));
  }, [sol?.id, oficina?.id, sol?.cliente?.telefone]);
  const telCliente: string | null = sol?.cliente?.telefone || telAcidente || telEnviado;

  // a oficina abriu o pedido (caixa Pedidos: o cartao deixa de aparecer como novo)
  useEffect(() => {
    if (!oficina?.id || !params.id) return;
    // gravado: a bolinha dos pedidos novos do menu conta de novo (Navbar, dono 17/11)
    supabase.from('pedido_vistos').upsert({ solicitacao_id: params.id as string, oficina_id: oficina.id }, { onConflict: 'solicitacao_id,oficina_id', ignoreDuplicates: true })
      .then(() => { window.dispatchEvent(new Event('bipfix:pedido-visto')); });
  }, [oficina?.id, params.id]);

  // "nao tenho interesse" (migracao 070)
  const [dispensa, setDispensa] = useState<Dispensa | null>(null);
  const carregarDispensa = () => {
    if (!oficina?.id || !params.id) return;
    supabase.from('pedido_dispensas').select('solicitacao_id, motivo, comentario, created_at').eq('solicitacao_id', params.id as string).eq('oficina_id', oficina.id).maybeSingle()
      .then(({ data }) => setDispensa((data as Dispensa) || null));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(carregarDispensa, [oficina?.id, params.id]);

  if (!sol && !buscaFeita) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 flex justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
      </div>
    );
  }

  if (!sol) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <p className="text-gray-500">{t('solicitacaoNaoEncontrada')}</p>
      </div>
    );
  }

  const v = sol.veiculo;
  // enviado pela BipFix a esta oficina (migracao 085); o acesso mantido ao mudar o tipo nao ganha selo
  const convidada = !!oficina && !!sol.convites?.some((c: any) => c.oficina_id === oficina.id && (c.origem ?? 'admin') === 'admin');
  const myQuote = sol.orcamentos?.find((o: any) => o.oficina_id === oficina?.id);
  const isAccepted = myQuote?.status === 'aceito';
  const isEmAndamento = sol.status === 'em_andamento';
  // orcamento enviado cuja validade ja passou (fuso da oficina): "Aegunud" (QA D5)
  const quoteVencido = !!myQuote && ['enviado', 'visualizado'].includes(myQuote.status) && orcamentoVencido(myQuote.validade, oficina?.pais);
  // fotos que o cliente adicionou DEPOIS do meu orcamento (lote A, 18/11): faixa para rever o valor; some ao revisar
  const fotosDepois = myQuote && ['enviado', 'visualizado'].includes(myQuote.status) ? fotosDepoisDoOrcamento(sol.fotos, myQuote) : [];

  // Determine button label and availability
  const getActionButton = () => {
    // aceito: proposta de revisao que o cliente aprova ou nao (migracao 049)
    if (isAccepted || isEmAndamento) {
      return { label: t('proporRevisao'), href: `/oficina/orcamento/${sol.id}` };
    }
    if (myQuote) {
      return { label: t('modificarOrcamento'), href: `/oficina/orcamento/${sol.id}` };
    }
    return { label: t('enviarOrcamento'), href: `/oficina/orcamento/${sol.id}` };
  };

  const action = getActionButton();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Link href="/oficina/pedidos" className="flex items-center gap-1 text-gray-500 hover:text-gray-700 mb-4">
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        {t('voltar')}
      </Link>

      {/* celular: titulo, selos e botoes empilhados (antes ficavam lado a lado e desalinhados) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 break-words">
            {v?.fipe_marca ? `${v.fipe_marca} ${v.fipe_modelo}` : t('veiculoFallback')}
          </h1>
          {sol.numero && <p className="mt-1 text-sm text-gray-500" data-testid="numero-pedido">{tc('numeroPedido', { n: sol.numero })}{sol.cliente?.codigo ? ` · ${tc('codigoCliente', { n: sol.cliente.codigo })}` : ''}</p>}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <StatusBadge status={sol.status} />
            <span className={`badge ${getUrgenciaColor(sol.urgencia)}`}>
              {t('urgencia')}: {tc.has(`urgencias.${sol.urgencia}`) ? tc(`urgencias.${sol.urgencia}`) : sol.urgencia}
            </span>
          </div>
          {convidada && (
            <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3" data-testid="convidada-detalhe">
              <p className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-900" data-testid="selo-convidada"><span aria-hidden="true">📨</span> {t('convidada')}</p>
              <p className="mt-1.5 text-sm text-indigo-950">{t('convidadaTexto')}</p>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:flex-shrink-0">
          <Link
            href={`/oficina/mensagens/${sol.id}`}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] text-sm font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            {t('mensagem')}
          </Link>
          {/* com orcamento ja enviado, mudar/revisar fica no proprio cartao do orcamento logo abaixo -
              antes havia 3 botoes para a mesma coisa (Muuda pakkumist 2x + Vaata pakkumist) - teste 09/11 */}
          {!myQuote && sol.status !== 'concluida' && sol.status !== 'cancelada' && (sol.status as string) !== 'expirada' && (
            <Link href={action.href} className={`${isAccepted || dispensa ? 'btn-secondary' : 'btn-primary'} text-center min-h-[44px] inline-flex items-center justify-center`}>
              {action.label}
            </Link>
          )}
        </div>
      </div>

      {/* "quando o motorista pode levar o carro" (114): preferencia opcional gravada depois do pedido */}
      {['aberta', 'em_orcamento', 'no_show'].includes(sol.status) && (sol as any).preferencia_horario && (
        <div className="mb-6 -mt-2"><PreferenciaMotorista preferencia={(sol as any).preferencia_horario} /></div>
      )}

      {!myQuote && oficina && ['aberta', 'em_orcamento'].includes(sol.status) && (
        <div className="mb-6 -mt-2">
          <DispensarPedido destaque solicitacaoId={sol.id} oficinaId={oficina.id} dispensa={dispensa} aoMudar={carregarDispensa} />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {isAccepted && oficina && <ResumoAgendamento solicitacaoId={sol.id} oficinaId={oficina.id} pais={oficina.pais} />}
          {/* o cliente pediu novas datas (079): confirmar a sugestao dele ou mandar outras */}
          {/* mecanico nao responde (a API recusa): sem o cartao para ele */}
          {/* orcamento vencido: o cartao continua (o pedido do motorista nao some), so com o que a oficina pode
              fazer - revisar o orcamento com datas e validade novas (QA D5) */}
          {myQuote && funcionario?.cargo !== 'mecanico' && ['enviado', 'visualizado'].includes(myQuote.status) && ['aberta', 'em_orcamento', 'no_show'].includes(sol.status) && (
            <NovasDatasPedidas key={myQuote.id} orcamentoId={myQuote.id} vencido={quoteVencido} solicitacaoId={sol.id} prazoDias={myQuote.prazo_dias} pais={oficina?.pais ?? null} horario={(oficina as any)?.horario_funcionamento} ctx={{ horario: (oficina as any)?.horario_funcionamento, recepcao_inicio: (oficina as any)?.recepcao_inicio, recepcao_fim: (oficina as any)?.recepcao_fim, almoco_inicio: (oficina as any)?.almoco_inicio, almoco_fim: (oficina as any)?.almoco_fim }} oficinaId={oficina?.id} aoMudar={refresh} />
          )}
          {myQuote && (
            <div id="meu-orcamento" className="card border-2 border-primary-100 scroll-mt-24">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-semibold text-gray-900">{t('seuOrcamento')}</h2>
                {quoteVencido
                  ? <span className="badge bg-red-100 text-red-800" data-testid="orcamento-aegunud">{t('statusOrcamento.expirado')}</span>
                  : <span className="badge bg-gray-100 text-gray-700">{t(`statusOrcamento.${myQuote.status}`)}</span>}
              </div>
              {/* motivo da recusa em palavras simples (114): so quando o motorista escolheu um */}
              {myQuote.status === 'recusado' && (myQuote as any).recusado_motivo && (
                <p role="status" className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-2 text-sm text-gray-800" data-testid="recusa-motivo">
                  {t('recusaMotivo', { motivo: t(`recusaMotivos.${(myQuote as any).recusado_motivo}`) })}
                </p>
              )}
              {fotosDepois.length > 0 && (
                <div role="status" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="fotos-depois-orcamento">
                  <p>{t('fotosDepoisOrcamento', { count: fotosDepois.length })}</p>
                  {sol.status !== 'concluida' && sol.status !== 'cancelada' && (sol.status as string) !== 'expirada' && (
                    <Link href={`/oficina/orcamento/${sol.id}`} className="inline-block mt-1 font-medium underline">{t('fotosDepoisRever')}</Link>
                  )}
                </div>
              )}
              {/* validade passou (no fuso da oficina): o motorista nao aceita nem pede datas; a oficina revisa (QA D5) */}
              {quoteVencido && (
                <p role="status" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-800" data-testid="orcamento-vencido-oficina">
                  {t('orcamentoVencidoTexto', { data: diaDoCalendario(String(myQuote.validade).slice(0, 10), INTL_LOCALE[locale] || 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) })}
                </p>
              )}
              <p className="text-2xl font-bold text-gray-900">{formatCurrency(Number(myQuote.valor_total), currencyForCountry(oficina?.pais), locale)}</p>
              <p className="text-sm text-gray-600 mt-1">{t('prazoDias', { dias: myQuote.prazo_dias })}</p>
              {(myQuote.itens || []).length > 0 && (
                <ul className="mt-3 divide-y divide-gray-100 text-sm">
                  {myQuote.itens.map((it: any) => (
                    <li key={it.id} className="flex justify-between gap-3 py-2">
                      <span className="text-gray-700 break-words min-w-0">{it.quantidade > 1 ? `${it.quantidade}× ` : ''}{it.descricao}</span>
                      <span className="text-gray-900 whitespace-nowrap">{formatCurrency(Number(it.valor_total), currencyForCountry(oficina?.pais), locale)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {myQuote.observacoes && <p className="text-sm text-gray-600 mt-3 whitespace-pre-line">{cleanDescricao(myQuote.observacoes)}</p>}
              {sol.status !== 'concluida' && sol.status !== 'cancelada' && (sol.status as string) !== 'expirada' && (
                <Link href={`/oficina/orcamento/${sol.id}`} className="btn-secondary mt-4 w-full sm:w-auto inline-flex justify-center">
                  {isAccepted || isEmAndamento ? t('proporRevisao') : t('modificarOrcamento')}
                </Link>
              )}
              {sol.status === 'concluida' && isAccepted && (
                <p className="text-sm text-gray-600 mt-4" role="status" data-testid="orcamento-fechado">{t('orcamentoFechadoEntregue')}</p>
              )}
            </div>
          )}

          <div className="card">
            <h2 className="font-semibold text-gray-900 mb-2">{t('descricaoDoProblema')}</h2>
            <TextoTraduzido texto={cleanDescricao(sol.descricao)} className="text-gray-600" />
          </div>

          {sol.fotos && sol.fotos.length > 0 && (
            <div className="card">
              <h2 className="font-semibold text-gray-900 mb-3">{t('fotosCount', { count: sol.fotos.length })}</h2>
              <div className="grid grid-cols-3 gap-3">
                {sol.fotos.map((foto: any) => (
                  <MidiaPrivada key={foto.id} url={foto.foto_url}>{(u) => (
<a href={u} target="_blank" rel="noopener noreferrer" className="relative aspect-square bg-gray-200 rounded-lg overflow-hidden block" data-testid={foto.origem === 'adicionada' ? 'foto-adicionada' : 'foto-criacao'}>
                    {foto.origem === 'adicionada' && <span className="absolute bottom-1 left-1 z-10 px-1.5 py-0.5 rounded bg-primary-600 text-white text-[10px] font-semibold">{t('fotoNova')}</span>}
                    {foto.foto_url ? (
                      <img src={u} alt={foto.descricao || t('fotoDoDanoAlt')} className="w-full h-full object-cover hover:opacity-90 transition-opacity" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </div>
                    )}
                  </a>
)}</MidiaPrivada>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <div className="card">
            <h2 className="font-semibold text-gray-900 mb-3">{t('informacoesDoVeiculo')}</h2>
            {v?.fipe_marca ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-gray-500">{t('marca')}</dt>
                  <dd className="text-gray-900">{v.fipe_marca || '-'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">{t('modelo')}</dt>
                  <dd className="text-gray-900">{v.fipe_modelo || '-'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">{t('ano')}</dt>
                  <dd className="text-gray-900">{v.fipe_ano || '-'}</dd>
                </div>
                {v.placa && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{t('placa')}</dt>
                    <dd className="text-gray-900 font-mono">{v.placa}</dd>
                  </div>
                )}
                {v.cor && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{t('cor')}</dt>
                    <dd className="text-gray-900">{v.cor}</dd>
                  </div>
                )}
                {v.fipe_valor && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{t('valorFipe')}</dt>
                    <dd className="text-green-600 font-medium">{v.fipe_valor}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-sm text-gray-400">{t('dadosVeiculoIndisponiveis')}</p>
            )}
            {/* lote 2 de pecas (21/11: interruptor proprio + minimo de lojas ao alcance, migracao 113): pedir a peca deste carro - a tela de pecas abre
                com marca/modelo/ano/placa lidos daqui (?solicitacao=); nada do motorista vai a cotacao */}
            {botaoPeca === true && v?.fipe_marca && (
              <Link href={`/oficina/pecas?solicitacao=${sol.id}`} data-testid="pedir-peca"
                className="btn-secondary mt-4 w-full inline-flex items-center justify-center min-h-[44px] text-sm">
                🔧 {tp('pedirPeca')}
              </Link>
            )}
          </div>

          <div className="card">
            <h2 className="font-semibold text-gray-900 mb-3">{t('cliente')}</h2>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center">
                <span className="text-gray-600 font-semibold">
                  {sol.cliente?.nome?.charAt(0) || '?'}
                </span>
              </div>
              <div>
                {/* nome e rua so depois do aceite (102, dono 19/11): antes, "Cliente · codigo" e a area */}
                <p className="font-medium text-gray-900 text-sm" data-testid="cliente-nome">{sol.cliente?.nome || (sol.cliente?.codigo ? `${t('clienteFallback')} · ${sol.cliente.codigo}` : t('clienteFallback'))}</p>
                <p className="text-xs text-gray-500" data-testid="cliente-local">{isAccepted || isEmAndamento || sol.status === 'concluida' ? sol.endereco : (sol as any).area || ''}</p>
                {!(isAccepted || isEmAndamento || sol.status === 'concluida') && <p className="mt-1 text-xs text-gray-400" data-testid="nome-apos-aceite">{t('nomeAposAceite')}</p>}
              </div>
            </div>
            <p className="text-xs text-gray-500">
              {t('solicitadoEm', { data: formatDate(sol.created_at, locale) })}
            </p>
            {/* telefone so para a oficina escolhida NESTE pedido (contato_clientes, 086) ou, no acidente, se o
                cliente pediu ligacao (074), ou o numero que ele enviou a esta oficina (081) */}
            {telCliente && (
              <div className="mt-3 border-t border-gray-100 pt-3" data-testid="ligar-cliente">
                {sol.emergencia_id && !(sol.orcamentos || []).some((o: any) => o.oficina_id === oficina?.id && o.status === 'aceito') && (
                  <p className="mb-2 text-xs text-gray-600">{t('clientePediuLigar')}</p>
                )}
                {!sol.cliente?.telefone && !telAcidente && telEnviado && <p className="mb-2 text-xs text-gray-600" data-testid="cliente-enviou-numero">{t('clienteEnviouNumero')}</p>}
                <a href={`tel:${telCliente.replace(/\s/g, '')}`} className="btn-primary flex min-h-[48px] w-full flex-col items-center justify-center text-center sm:w-auto sm:px-6">
                  <span><span aria-hidden="true">📞 </span>{t('ligarCliente')}</span>
                  <span className="whitespace-nowrap text-sm font-normal">{telCliente}</span>
                </a>
              </div>
            )}
          </div>

          {(sol.cliente?.id || sol.cliente_id) && (
            <NoShowWarning clienteId={sol.cliente?.id || sol.cliente_id} />
          )}

          <DamageAnalysis solicitacaoId={sol.id} pais={sol.pais} />
        </div>
      </div>
    </div>
  );
}
