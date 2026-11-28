// P4 (28/11) - uma cotacao de peca da compradora (id = cotacoes_pecas.id): o cartao inteiro de /oficina/pecas do site.
// Dados, ofertas na ordem da v3 (com nota do fornecedor, condicao, total, IVA, oferta parcial), conversar (nao lidas),
// Confirmar (/api/confirmar-pedido-peca; JA_FECHADA/FEEDBACK_PENDENTE), contato do fornecedor depois da confirmacao,
// editar/cancelar enquanto aberta, reabrir a vencida (TETO_REABERTURAS), ciclo v3 (recebi/problema, cancelar, avaliar,
// depois do cancelamento) e perguntas de fornecedores sem oferta. So a dona age no ciclo v3 (as rotas recusam a equipe).
// ?pedido=<id>: aviso de pedido de peca (a aba Pecas resolve a cotacao do pedido e abre esta tela).
import { useMemo, useState } from 'react';
import { Linking, Pressable, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { currencyForCountry, formatCurrency, formatDate, timeAgo } from '@fixauto/shared';
import { useAuth } from '../../lib/auth-context';
import SemPermissaoEquipe from '../../components/oficina/SemPermissaoEquipe';
import { cargoDaConta } from '../../lib/permissoes-oficina';
import { supabase } from '../../lib/supabase';
import { confirmar, avisar } from '../../lib/confirmar';
import RolagemTeclado from '../../components/RolagemTeclado';
import {
  TETO_REABERTURAS, carroDaCotacao, chaveCondicao, chaveErroConfirmar, chaveErroReabrir, chaveNaoTenho, chaveProblema, chaveStatus, chaveUrgencia, cicloDaCotacao,
  conversasSemOferta, chaveConversa, corStatus, cotacaoVencida, diasParaExpirar, fornecedorIdDe, ivaDaLinha, lerQuantidade, lerQuantidadeInteira, nomeFornecedor,
  numeroDaQuantidade, ordenarOfertas, paisFornecedor, soDecimal, soInteiro, uuidOuNulo, type PedidoV3, type Resposta,
} from '../../lib/pecas';
import { chamar, usePecasV3, usePlural } from '../../components/pecas/api';
import { useCompras } from '../../components/pecas/useCompras';
import { AvaliarForm, BannerP7, CancelarPedidoV3, CanceladoInfo, ModalAvaliacoes, NotaOferta, PosCancelamento, RecebiProblema } from '../../components/pecas/Confianca';
import { DetalhesPeca } from '../../components/pecas/FotosPeca';
import { Botao, Campo, Cartao, Erro, Selo, Titulo } from '../../components/pecas/ui';
import SoOficina from '../../components/oficina/SoOficina';

function CotacaoScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const plural = usePlural();
  const { id, avisar: avisarParam } = useLocalSearchParams<{ id: string; pedido?: string; avisar?: string }>();
  // PB04: a cotacao foi criada mas o aviso as lojas falhou (sem rede) - botao para avisar agora
  const [faltaAvisar, setFaltaAvisar] = useState(avisarParam === '1');
  const [avisando, setAvisando] = useState(false);
  const cotId = uuidOuNulo(id);
  const { user, oficina, funcionario } = useAuth();
  const v3 = usePecasV3(user?.id);
  const dados = useCompras(oficina?.id, user?.id, v3, cotId);
  const { cotacoes, conversas, contatos, placas, naoTem, p7, avaliados, setAvaliados, resumos, recarregar, carregarP7 } = dados;
  const c = cotacoes?.[0] || null;
  const dona = !!oficina && oficina.profile_id === user?.id;
  const [puxando, setPuxando] = useState(false);
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [erroConfirmar, setErroConfirmar] = useState<string | null>(null);
  const [reabrindo, setReabrindo] = useState(false);
  const [erroReabrir, setErroReabrir] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [editForm, setEditForm] = useState({ peca_descricao: '', quantidade: '1', observacao: '' });
  const [cancelando, setCancelando] = useState(false);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  // formularios de avaliacao fechados com "Depois" e avaliacoes enviadas nesta tela
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [enviadas, setEnviadas] = useState<Set<string>>(new Set());
  const [modalForn, setModalForn] = useState<{ tipo: 'loja' | 'oficina'; id: string; nome: string } | null>(null);
  const qtdTexto = (q: number | string, unidade?: string | null) => `${numeroDaQuantidade(q, locale)} ${t(`pecasApp.unidades.${unidade || 'un'}`)}`;

  const ciclo = useMemo(() => (c ? cicloDaCotacao(c, v3, p7) : null), [c, v3, p7]);
  if (!oficina || !user) return null;
  // pecas nao sao do mecanico (PB13 28/11: chegava pela lista/link direto e via precos e fornecedores)
  if (cargoDaConta(funcionario) === 'mecanico') return <SemPermissaoEquipe testID="cotacao-sem-permissao" />;
  if (!cotId || (cotacoes && !c)) return <View className="flex-1 bg-gray-50 p-4"><Text className="text-gray-500 text-center mt-8" testID="cotacao-nao-encontrada">{t('pecasApp.cotacaoNaoEncontrada')}</Text></View>;
  if (!c || !ciclo || v3 === null) return <View className="flex-1 bg-gray-50 p-4"><View className="h-40 bg-gray-200 rounded-2xl" /></View>;

  const { cardNovo, pedido, blocos, ultimoCancelado, falhou, pendenteDe } = ciclo;
  const vencida = cotacaoVencida(c);
  const contato = pedido ? contatos[pedido.id] : undefined;
  const semOferta = conversasSemOferta(c, conversas);
  const ofertas = ordenarOfertas(c, c.respostas || [], v3);
  const aberta = ['aberta', 'respondida'].includes(c.status);

  const confirmarOferta = (r: Resposta) => {
    const moedaR = currencyForCountry(paisFornecedor(r));
    confirmar(t('pecasApp.confirmarPedidoBtn'), t('pecasApp.confirmarPedido', { peca: c.peca_descricao, preco: formatCurrency(Number(r.preco), moedaR, locale), fornecedor: nomeFornecedor(r) || t('pecasApp.fornecedorFallback') }), [
      { text: t('pecasApp.naoManter'), style: 'cancel' },
      { text: t('pecasApp.confirmarPedidoBtn'), onPress: async () => {
        setConfirmandoId(r.id); setErroConfirmar(null);
        const res = await chamar('/api/confirmar-pedido-peca', { respostaId: r.id });
        if (!res.ok) {
          setErroConfirmar(t(`pecasApp.${chaveErroConfirmar(res.d?.codigo)}`));
          if (res.d?.codigo === 'FEEDBACK_PENDENTE') carregarP7();
        }
        setConfirmandoId(null);
        await recarregar();
      } },
    ]);
  };
  const reabrir = async () => {
    setReabrindo(true); setErroReabrir(null);
    const r = await chamar('/api/cotacao-peca/reabrir', { cotacaoId: c.id });
    if (!r.ok) setErroReabrir(t(`pecasApp.${chaveErroReabrir(r.d?.codigo)}`, { n: TETO_REABERTURAS }));
    setReabrindo(false);
    await recarregar();
  };
  const salvarEdicao = async () => {
    if (!editForm.peca_descricao.trim()) return;
    setSalvandoEdicao(true);
    await supabase.from('cotacoes_pecas').update({
      peca_descricao: editForm.peca_descricao.trim(),
      quantidade: v3 ? lerQuantidade(editForm.quantidade) : lerQuantidadeInteira(editForm.quantidade),
      observacao: editForm.observacao.trim() || null,
    }).eq('id', c.id).in('status', ['aberta', 'respondida']);
    setSalvandoEdicao(false); setEditando(false);
    await recarregar();
  };
  const cancelarCotacao = async () => {
    setSalvandoEdicao(true);
    await supabase.from('cotacoes_pecas').update({ status: 'cancelada' }).eq('id', c.id).in('status', ['aberta', 'respondida']);
    setSalvandoEdicao(false); setCancelando(false);
    await recarregar();
  };
  const pedirDeNovo = () => router.push({ pathname: '/pecas/nova', params: { repetir: c.id } });

  return (
    <RolagemTeclado className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled" bottomOffset={24}
      refreshControl={<RefreshControl refreshing={puxando} onRefresh={async () => { setPuxando(true); await recarregar(); setPuxando(false); }} />}>
      {v3 ? <BannerP7 dados={p7} podeAvaliar={dona} aoAvaliar={(x) => { if (x.cotacaoId !== c.id) router.push({ pathname: '/pecas/[id]', params: { id: x.cotacaoId, pedido: x.id } }); else setFechados((f) => { const n = new Set(f); n.delete(x.id); return n; }); }} /> : null}

      {faltaAvisar ? (
        <Cartao testID="cotacao-falta-avisar">
          <Text className="text-sm text-amber-900 mb-2">{t('fixApp.fornecedoresNaoAvisados')}</Text>
          <Botao texto={t('fixApp.avisarFornecedores')} carregando={avisando} testID="cotacao-avisar-de-novo" onPress={async () => {
            setAvisando(true);
            const r = await chamar('/api/notificar-fornecedores-cotacao-peca', { cotacaoId: c.id });
            setAvisando(false);
            if (r.ok) setFaltaAvisar(false); else avisar(t('common.semConexao'));
          }} />
        </Cartao>
      ) : null}
      <Cartao testID="cotacao-detalhe">
        <View className="flex-row items-start gap-3">
          <View className="flex-1">
            <Text className="text-lg font-semibold text-gray-900">{c.peca_descricao}</Text>
            {v3 && c.alvo === 'fornecedor_unico' ? (
              <View className="flex-row flex-wrap items-center gap-2 mt-1" testID="cotacao-pedido-direto">
                <Selo texto={c.origem === 'pedir_de_novo' ? t('pecasApp.etiquetaPedirDeNovo') : t('pecasApp.etiquetaPedidoDireto')} cor="azul" />
                {c.preco_referencia != null && Number(c.preco_referencia) > 0 ? <Text className="text-sm text-gray-600">{t('pecasApp.precoCatalogo', { preco: formatCurrency(Number(c.preco_referencia), currencyForCountry(oficina.pais || 'EE'), locale) })}</Text> : null}
              </View>
            ) : null}
            {v3 && c.tipo === 'sem_carro' ? <View className="mt-1"><Selo texto={t('pecasApp.semCarro')} cor="ambar" testID="cotacao-sem-carro" /></View> : carroDaCotacao(c) ? <Text className="text-sm text-gray-500 mt-1">{carroDaCotacao(c)}</Text> : null}
            <Text className="text-sm text-gray-500">{t('pecasApp.qtd')}: <Text testID="cotacao-quantidade-valor">{v3 ? qtdTexto(c.quantidade, c.unidade) : c.quantidade}</Text></Text>
            {v3 && c.tipo !== 'sem_carro' && placas[c.id] ? <Text className="text-sm text-gray-500">{t('pecasApp.placa')}: <Text testID="cotacao-placa-valor" style={{ fontFamily: 'monospace' }}>{placas[c.id]}</Text></Text> : null}
            {v3 && c.urgencia ? <Text className="text-sm text-gray-500">{t('pecasApp.urgencia')}: {t(`pecasApp.urgencias.${chaveUrgencia(c.urgencia)}`)}</Text> : null}
            {v3 && naoTem[c.id]?.n > 0 ? (
              <Text testID="cotacao-nao-tem-contagem" className="text-sm text-gray-500">
                {plural('naoTemContagemP', naoTem[c.id].n)}
                {Object.keys(naoTem[c.id].motivos).length > 0 ? ` (${Object.entries(naoTem[c.id].motivos).map(([m, q]) => `${t(`pecasApp.naoTenhoMotivos.${chaveNaoTenho(m)}`)}: ${q}`).join(', ')})` : ''}
              </Text>
            ) : null}
          </View>
          <View className="items-end gap-1">
            <Selo texto={t(`pecasApp.${chaveStatus(c, cardNovo, pedido)}`)} cor={corStatus(c.status)} testID="cotacao-status" />
            <Text className="text-xs text-gray-400">{timeAgo(c.created_at, locale)}</Text>
            {v3 && aberta ? <Text testID="cotacao-expira-em" className="text-xs text-gray-500">{plural('expiraEmP', diasParaExpirar(c.expira_em), { dias: diasParaExpirar(c.expira_em) })}</Text> : null}
          </View>
        </View>

        {!editando ? <DetalhesPeca observacao={c.observacao} fotos={c.fotos} /> : null}
        <Erro texto={erroConfirmar} />

        {/* vencida (7 dias): reabrir por mais 7 dias, ate 3 vezes (tambem sem a v3, para nao ficar presa) */}
        {c.status === 'expirada' && dona ? (
          <View className="mt-3">
            {(c.reaberta_vezes || 0) < TETO_REABERTURAS
              ? <View className="flex-row"><Botao texto={`↻ ${reabrindo ? t('pecasApp.reabrindo') : t('pecasApp.reabrir')}`} tipo="secundario" onPress={reabrir} desativado={reabrindo} testID="cotacao-reabrir" /></View>
              : <Text className="text-sm text-gray-600">{t('pecasApp.reabrirTeto', { n: TETO_REABERTURAS })}</Text>}
          </View>
        ) : null}
        <Erro texto={erroReabrir} />

        {aberta && !editando && dona ? (
          <View className="flex-row flex-wrap items-center gap-2 mt-3">
            <Botao texto={`✏️ ${t('pecasApp.editarPedido')}`} tipo="secundario" testID="cotacao-editar"
              onPress={() => { setCancelando(false); setEditando(true); setEditForm({ peca_descricao: c.peca_descricao || '', quantidade: String(c.quantidade || 1), observacao: c.observacao || '' }); }} />
            {!cancelando ? <Botao texto={`✕ ${t('pecasApp.cancelarPedido')}`} tipo="perigoClaro" onPress={() => setCancelando(true)} testID="cotacao-cancelar" /> : null}
          </View>
        ) : null}
        {cancelando ? (
          <View className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3">
            <Text className="text-sm text-red-700 mb-2">{t('pecasApp.confirmarCancelarPedido')}</Text>
            <View className="flex-row flex-wrap gap-2">
              <Botao texto={t('pecasApp.simCancelar')} tipo="perigo" onPress={cancelarCotacao} desativado={salvandoEdicao} testID="cotacao-cancelar-sim" />
              <Botao texto={t('pecasApp.naoManter')} tipo="secundario" onPress={() => setCancelando(false)} />
            </View>
          </View>
        ) : null}
        {editando ? (
          <View className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
            <Campo rotulo={t('pecasApp.oQueVocePrecisa')} value={editForm.peca_descricao} onChangeText={(v) => setEditForm({ ...editForm, peca_descricao: v })} testID="editar-descricao" />
            <View style={{ width: 140 }}>
              <Campo rotulo={t('pecasApp.quantidade')} keyboardType={v3 ? 'decimal-pad' : 'number-pad'} value={editForm.quantidade}
                onChangeText={(v) => setEditForm({ ...editForm, quantidade: v3 ? soDecimal(v) : soInteiro(v) })} testID="editar-quantidade" />
            </View>
            <Campo rotulo={t('pecasApp.detalhesLabel')} multiline value={editForm.observacao} onChangeText={(v) => setEditForm({ ...editForm, observacao: v })} testID="editar-detalhes" />
            <View className="flex-row justify-end gap-2">
              <Botao texto={t('pecasApp.cancelar')} tipo="secundario" onPress={() => setEditando(false)} />
              <Botao texto={t('pecasApp.salvarPedido')} onPress={salvarEdicao} desativado={!editForm.peca_descricao.trim()} carregando={salvandoEdicao} testID="editar-salvar" />
            </View>
          </View>
        ) : null}
      </Cartao>

      {ofertas.length > 0 ? (
        <View>
          {ofertas.map((r) => {
            const escolhida = !!pedido && pedido.resposta_id === r.id;
            const qtdOferta = Number(r.quantidade_ofertada ?? c.quantidade) || 1;
            const moedaR = currencyForCountry(paisFornecedor(r));
            const total = Math.round(Number(r.preco) * qtdOferta * 100) / 100;
            const iva = v3 ? ivaDaLinha(r, total) : null;
            const fornId = fornecedorIdDe(r);
            const naoLidas = conversas[chaveConversa(c.id, r.fornecedor_tipo, fornId)]?.naoLidas || 0;
            const podeConfirmar = dona && c.status !== 'fechada' && c.status !== 'expirada' && !falhou(r.id);
            return (
              <View key={r.id} testID={escolhida ? 'oferta-escolhida' : 'oferta'} className={`rounded-2xl p-4 mb-3 border ${escolhida ? 'bg-green-50 border-green-300' : 'bg-white border-gray-200'}`} style={pedido && !escolhida ? { opacity: 0.6 } : undefined}>
                <View className="flex-row flex-wrap items-center gap-1.5">
                  <Text className="text-sm font-semibold text-gray-900">{nomeFornecedor(r)}</Text>
                  {r.fornecedor_tipo === 'oficina' ? <Selo texto={t('pecasApp.oficinaTag')} cor="ceu" /> : null}
                  {escolhida ? <Selo texto={`✓ ${t('pecasApp.ofertaEscolhida')}`} cor="verde" /> : null}
                </View>
                {v3 ? <NotaOferta resumo={resumos[`${r.fornecedor_tipo}:${fornId}`]} aoVer={() => setModalForn({ tipo: r.fornecedor_tipo, id: fornId, nome: nomeFornecedor(r) })} /> : null}
                {v3 && r.condicao ? <Text testID="oferta-condicao" className="text-xs text-gray-600">{t('pecasApp.condicao')}: {t(`pecasApp.condicoes.${chaveCondicao(r.condicao)}`)}</Text> : null}
                {v3 ? (
                  <>
                    <Text className="text-sm text-gray-600 mt-1">
                      {formatCurrency(Number(r.preco), moedaR, locale)} × {qtdTexto(qtdOferta, c.unidade)} = <Text testID="oferta-total" className="font-semibold text-gray-900">{formatCurrency(total, moedaR, locale)}</Text> · {plural('prazoDiasP', r.prazo_dias, { dias: r.prazo_dias })}
                    </Text>
                    {iva ? <Text testID="oferta-iva" className="text-xs text-gray-500">{iva.chave === 'semIva' ? t('pecasApp.semIva', { valor: formatCurrency(iva.valor, moedaR, locale), pct: numeroDaQuantidade(iva.pct || 0, locale) }) : t(`pecasApp.${iva.chave}`)}</Text> : null}
                    {r.quantidade_ofertada != null && Number(r.quantidade_ofertada) < Number(c.quantidade)
                      ? <Text testID="oferta-parcial" className="text-xs font-medium text-amber-800">{t('pecasApp.ofertaParcial', { ofertada: qtdTexto(Number(r.quantidade_ofertada), c.unidade), pedida: qtdTexto(c.quantidade, c.unidade) })}</Text> : null}
                  </>
                ) : (
                  <Text className="text-sm text-gray-600 mt-1">
                    {formatCurrency(Number(r.preco), moedaR, locale)}{c.quantidade > 1 ? ` x ${c.quantidade} = ${formatCurrency(Number(r.preco) * c.quantidade, moedaR, locale)}` : ''} · {plural('prazoDiasP', r.prazo_dias, { dias: r.prazo_dias })}
                  </Text>
                )}
                {r.observacao ? <Text className="text-xs text-gray-500 mt-0.5">{r.observacao}</Text> : null}
                <View className="flex-row flex-wrap items-center gap-2 mt-3">
                  <Pressable onPress={() => router.push(`/pecas/conversa/${r.id}`)} accessibilityRole="button" testID="oferta-conversar"
                    className="flex-row items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3" style={{ minHeight: 44 }}>
                    <Ionicons name="chatbubble-outline" size={16} color="#2563eb" />
                    <Text className="text-sm font-medium text-primary-600">{t('pecasApp.conversar')}</Text>
                    {naoLidas > 0 ? <View className="rounded-full bg-red-600 px-1.5" accessibilityLabel={plural('mensagensNaoLidasP', naoLidas)}><Text className="text-[11px] font-bold text-white">{naoLidas}</Text></View> : null}
                  </Pressable>
                  {podeConfirmar ? (v3 && p7?.bloqueado
                    ? <Botao texto={t('pecasApp.p7.confirmarBloqueado')} onPress={() => {}} desativado testID="p7-confirmar-bloqueado" />
                    : <Botao texto={confirmandoId === r.id ? t('pecasApp.confirmando') : t('pecasApp.confirmarPedidoBtn')} onPress={() => confirmarOferta(r)} desativado={confirmandoId === r.id} testID="oferta-confirmar" />) : null}
                </View>
                {escolhida && contato && (contato.telefone || contato.endereco) ? (
                  <View testID="contato-fornecedor" className="mt-3 border-t border-green-200 pt-2">
                    <Text className="text-xs font-semibold text-green-800">{t('pecasApp.contatoFornecedor')}</Text>
                    {contato.telefone ? <Text className="text-sm text-gray-700">{t('pecasApp.telefoneLabel')}: <Text className="text-primary-700 underline" onPress={() => Linking.openURL(`tel:${contato.telefone!.replace(/[^\d+]/g, '')}`)}>{contato.telefone}</Text></Text> : null}
                    {contato.endereco ? <Text className="text-sm text-gray-700">{t('pecasApp.enderecoLabel')}: {contato.endereco}</Text> : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* ciclo do pedido v3 (recebi/problema, cancelar, avaliar, depois do cancelamento) */}
      {blocos.map((p: PedidoV3) => {
        const pend = pendenteDe(p.id);
        const faltaAvaliacao = pend?.falta === 'avaliacao' && !enviadas.has(p.id);
        const semRetorno = p.status === 'confirmado' || (p.status === 'entregue' && !p.recebido_em && !p.problema);
        // fechado com "Depois" vira o botao "Falta avaliar"
        const fechado = fechados.has(p.id);
        return (
          <Cartao key={p.id} testID={`pedido-${p.id}`}>
            {p.recebido_em ? <Text className="text-sm text-gray-600">{t('pecasApp.recebidoEm', { data: formatDate(p.recebido_em, locale) })}</Text> : null}
            {p.problema && p.status !== 'cancelado' ? <Text className="text-sm text-amber-800">{t('pecasApp.problemaInfo', { problema: t(`pecasApp.problemas.${chaveProblema(p.problema)}`) })}</Text> : null}
            {p.status === 'cancelado' ? <CanceladoInfo pedido={p} /> : null}
            {dona && semRetorno ? <RecebiProblema pedidoId={p.id} aoTerminar={recarregar} /> : null}
            {dona && p.status === 'confirmado' ? <CancelarPedidoV3 pedidoId={p.id} lado="compradora" aoTerminar={recarregar} /> : null}
            {dona && faltaAvaliacao ? (fechado ? (
              <View className="flex-row mt-3"><Botao texto={`★ ${t('pecasApp.faltaAvaliar')}`} tipo="aviso" testID="pedido-falta-avaliar" onPress={() => setFechados((f) => { const n = new Set(f); n.delete(p.id); return n; })} /></View>
            ) : (
              <AvaliarForm pedidoId={p.id} aoFechar={() => setFechados((f) => new Set(f).add(p.id))}
                aoEnviar={() => { setEnviadas((e) => new Set(e).add(p.id)); setAvaliados((a) => new Set(a).add(p.id)); recarregar(); }} />
            )) : null}
            {enviadas.has(p.id) || (avaliados.has(p.id) && !pend) ? <Text testID="avaliacao-enviada" className="mt-2 text-sm text-green-700">✓ {t('pecasApp.avaliacao.enviada')}</Text> : null}
            {dona && p.status === 'cancelado' && !p.pos_cancelamento && !pedido && p7 !== null && !(pend && !enviadas.has(p.id)) ? (
              <PosCancelamento pedidoId={p.id} vencida={vencida} semOutrasOfertas={!(c.respostas || []).some((r) => !falhou(r.id))} aoReaberta={recarregar} aoPedirDeNovo={pedirDeNovo} />
            ) : null}
          </Cartao>
        );
      })}
      {ultimoCancelado ? <Cartao><CanceladoInfo pedido={ultimoCancelado} /></Cartao> : null}

      {/* pergunta de fornecedor antes de mandar oferta */}
      {semOferta.length > 0 ? (
        <Cartao testID="perguntas-fornecedores">
          <Titulo texto={t('pecasApp.perguntasFornecedores')} />
          {semOferta.map((cv) => (
            <Pressable key={`${cv.tipo}:${cv.fornecedorId}`} accessibilityRole="button" className="flex-row items-center gap-3 rounded-xl bg-gray-50 p-3 mb-2" style={{ minHeight: 44 }}
              onPress={() => router.push({ pathname: '/pecas/conversa/[respostaId]', params: { respostaId: 'nova', cotacaoId: c.id, fornecedorTipo: cv.tipo, fornecedorId: cv.fornecedorId, pecaDescricao: c.peca_descricao || '' } })}>
              <Text className="flex-1 text-sm font-medium text-gray-900" numberOfLines={1}>{cv.nome || t('pecasApp.fornecedorFallback')}{cv.tipo === 'oficina' ? ` · ${t('pecasApp.oficinaTag')}` : ''}</Text>
              {cv.naoLidas > 0 ? <View className="rounded-full bg-red-600 px-1.5" accessibilityLabel={plural('mensagensNaoLidasP', cv.naoLidas)}><Text className="text-[11px] font-bold text-white">{cv.naoLidas}</Text></View> : null}
              <Text className="text-xs font-medium text-primary-600">{t('pecasApp.abrirConversa')}</Text>
            </Pressable>
          ))}
        </Cartao>
      ) : null}

      {v3 && modalForn ? <ModalAvaliacoes tipo={modalForn.tipo} id={modalForn.id} nome={modalForn.nome} aoFechar={() => setModalForn(null)} /> : null}
    </RolagemTeclado>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function CotacaoScreenRota() {
  return <SoOficina><CotacaoScreen /></SoOficina>;
}
