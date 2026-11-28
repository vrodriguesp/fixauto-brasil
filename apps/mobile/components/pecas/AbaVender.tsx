// P4 (28/11) - aba "Vender excedente" no app (a oficina como FORNECEDORA): ligar vende_pecas, cotacoes das vizinhas
// (raio ou pais inteiro), responder (v3: quantidade, usada, condicao, IVA), "nao tenho", tirar duvida, pedidos ganhos
// (marcar entregue, cancelar v3, contato), "sua nota como fornecedora" + avaliacoes. Espelho do ramo 'vender' de
// apps/web/src/app/[locale]/oficina/pecas/page.tsx - mesmas consultas, inserts e rotas.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { currencyForCountry, formatCurrency, formatDate, timeAgo } from '@fixauto/shared';
import { supabase } from '../../lib/supabase';
import { useAvisos } from '../../lib/avisos';
import {
  CONDICOES, camposOfertaV3, chaveProblema, chaveUrgencia, distanciaKm, filtrarVizinhas, lerPreco, nomeCanal, numeroDaQuantidade, type PedidoV3, type ResumoFornecedor,
} from '../../lib/pecas';
import { chamar, lerResumo, usePlural } from './api';
import { AvaliacoesDoFornecedor, CancelarPedidoV3, CanceladoInfo, ResumoProprio } from './Confianca';
import { DetalhesPeca } from './FotosPeca';
import { CamposRespostaV3, NaoTenhoCartao } from './Fornecedor';
import { Botao, Campo, Cartao, Erro, Opcao, Selo } from './ui';
import type { Contato } from './useCompras';
import { FaixaSemRede } from '../SemRede';

type Vizinha = {
  id: string; oficina_id: string; peca_descricao: string; fipe_marca: string | null; fipe_modelo: string | null; fipe_ano: string | null; quantidade: number; unidade?: string | null;
  tipo?: string | null; enviar_placa?: boolean | null; urgencia?: string | null; observacao?: string | null; fotos?: string[] | null; created_at: string;
  oficina: { nome_fantasia: string; cidade: string; estado: string; latitude: number; longitude: number; pais?: string | null } | null;
  minhaResposta?: { id: string; preco: number; prazo_dias: number } | null;
};
type PedidoFornecedora = PedidoV3 & { preco_total: number; cotacao?: { peca_descricao: string } | null; oficina?: { nome_fantasia: string; cidade: string; estado: string } | null };

export default function AbaVender({ oficina, userId, v3, dona, refreshProfile }: { oficina: any; userId: string; v3: boolean | null; dona: boolean; refreshProfile: () => Promise<void> | void }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const plural = usePlural();
  const moeda = currencyForCountry(oficina?.pais ?? null);
  const [vende, setVende] = useState<boolean>(!!oficina?.vende_pecas);
  const [salvandoVende, setSalvandoVende] = useState(false);
  const [vizinhas, setVizinhas] = useState<Vizinha[] | null>(null);
  const [pedidos, setPedidos] = useState<PedidoFornecedora[]>([]);
  const [contatos, setContatos] = useState<Record<string, Contato>>({});
  const [placas, setPlacas] = useState<Record<string, string>>({});
  const placasPedidas = useRef(new Set<string>());
  const [resumo, setResumo] = useState<ResumoFornecedor | null>(null);
  const [marcando, setMarcando] = useState<string | null>(null);
  // PB03: sem rede nao diz "nenhuma cotacao aberta" - mostra a faixa "sem conexao"
  const [falhouVizinhas, setFalhouVizinhas] = useState(false);
  const { chegou } = useAvisos();

  useEffect(() => { setVende(!!oficina?.vende_pecas); }, [oficina?.vende_pecas]);

  const carregarPedidos = useCallback(async () => {
    const { data } = await supabase.from('pedidos_pecas')
      .select('*, cotacao:cotacoes_pecas!pedidos_pecas_cotacao_id_fkey(peca_descricao), oficina:oficinas!pedidos_pecas_oficina_id_fkey(nome_fantasia, cidade, estado)')
      .eq('fornecedor_tipo', 'oficina').eq('oficina_fornecedora_id', oficina.id).order('created_at', { ascending: false });
    const lista = ((data as any[]) || []) as PedidoFornecedora[];
    setPedidos(lista);
    if (lista.length) {
      const r = await chamar('/api/contato-pedido-peca', { pedidoIds: lista.map((p) => p.id) });
      if (r.ok && r.d?.contatos) setContatos((a) => ({ ...a, ...r.d.contatos }));
    }
  }, [oficina.id]);

  const carregarVizinhas = useCallback(async () => {
    if (!oficina?.latitude || !oficina?.longitude) { setVizinhas([]); return; }
    let r3: any[];
    try {
      r3 = await Promise.all([
      supabase.from('cotacoes_pecas').select('*, oficina:oficinas!cotacoes_pecas_oficina_id_fkey(nome_fantasia, cidade, estado, latitude, longitude, pais)')
        .in('status', ['aberta', 'respondida']).neq('oficina_id', oficina.id).order('created_at', { ascending: false }),
      supabase.from('cotacoes_pecas_respostas').select('id, cotacao_id, preco, prazo_dias').eq('fornecedor_tipo', 'oficina').eq('oficina_fornecedora_id', oficina.id),
      supabase.from('cotacoes_pecas_dispensas').select('cotacao_id').eq('fornecedor_tipo', 'oficina').eq('fornecedor_id', oficina.id),
      ]);
    } catch { setFalhouVizinhas(true); setVizinhas((v) => v ?? []); return; }
    const [{ data: abertas, error: eAbertas }, { data: minhas }, { data: dispensas }] = r3;
    if (eAbertas) { setFalhouVizinhas(true); setVizinhas((v) => v ?? []); return; }
    setFalhouVizinhas(false);
    const porCotacao = new Map(((minhas as any[]) || []).map((r) => [r.cotacao_id, r]));
    const fora = new Set(((dispensas as any[]) || []).map((d) => d.cotacao_id as string));
    setVizinhas(filtrarVizinhas(((abertas as any[]) || []) as Vizinha[], oficina, fora).map((c) => ({ ...c, minhaResposta: porCotacao.get(c.id) || null })));
  }, [oficina]);

  // os pedidos ja ganhos aparecem mesmo com o interruptor desligado (M15 do site)
  useEffect(() => { carregarPedidos(); }, [carregarPedidos]);
  useEffect(() => { if (vende) carregarVizinhas(); }, [vende, carregarVizinhas]);
  useEffect(() => { if (chegou) { carregarPedidos(); if (vende) carregarVizinhas(); } }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps
  // PB10 (reteste 28/11): a nota so era lida ao abrir; agora tambem quando chega aviso (avaliacao nova)
  useEffect(() => { if (v3) lerResumo('oficina', oficina.id).then(setResumo); }, [v3, oficina.id, chegou]);

  // placa das cotacoes das vizinhas: so pela rota do servidor (regra ao vivo), 1 vez por cotacao
  useEffect(() => {
    if (!v3 || !vizinhas) return;
    const novas = vizinhas.filter((c) => c.tipo !== 'sem_carro' && c.enviar_placa !== false && !placasPedidas.current.has(c.id)).slice(0, 40);
    if (!novas.length) return;
    novas.forEach((c) => placasPedidas.current.add(c.id));
    Promise.all(novas.map(async (c) => { const r = await chamar(`/api/cotacao-peca/placa?cotacao=${encodeURIComponent(c.id)}`); return [c.id, typeof r.d?.placa === 'string' && r.ok ? r.d.placa : ''] as const; }))
      .then((l) => { const achadas = l.filter(([, p]) => p); if (achadas.length) setPlacas((a) => ({ ...a, ...Object.fromEntries(achadas) })); });
  }, [v3, vizinhas]);

  // tempo real: pedido novo de vizinha, pedido confirmado
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | null = null;
    const de = () => { if (espera) clearTimeout(espera); espera = setTimeout(() => { carregarPedidos(); if (vende) carregarVizinhas(); }, 500); };
    const canal = supabase.channel(nomeCanal(`pecas-vender-${oficina.id}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotacoes_pecas' }, de)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos_pecas' }, de)
      .subscribe();
    return () => { if (espera) clearTimeout(espera); supabase.removeChannel(canal); };
  }, [oficina.id, vende, carregarPedidos, carregarVizinhas]);

  const alternarVende = async () => {
    setSalvandoVende(true);
    const novo = !vende;
    const { error } = await supabase.from('oficinas').update({ vende_pecas: novo }).eq('id', oficina.id);
    if (!error) { setVende(novo); await refreshProfile(); }
    setSalvandoVende(false);
  };

  const marcarEntregue = async (pedidoId: string) => {
    setMarcando(pedidoId);
    await chamar('/api/marcar-pedido-peca-entregue', { pedidoId });
    setMarcando(null);
    await carregarPedidos();
    if (v3) lerResumo('oficina', oficina.id).then(setResumo); // PB10: a nota de fornecedora atualiza na hora
  };

  const naoTenho = async (cotacaoId: string, motivo: string | null) => {
    const { error } = await supabase.from('cotacoes_pecas_dispensas').insert({ cotacao_id: cotacaoId, fornecedor_tipo: 'oficina', fornecedor_id: oficina.id, profile_id: userId, motivo, origem: 'painel' });
    if (error) return false;
    await carregarVizinhas();
    return true;
  };

  return (
    <View>
      <Cartao>
        <View className="flex-row items-center gap-3">
          <View className="flex-1">
            <Text className="font-semibold text-gray-900">{t('pecasApp.venderPecasExcedentes')}</Text>
            <Text className="text-sm text-gray-500 mt-1">{t('pecasApp.ativeParaReceberAvisos', { raio: oficina.raio_atendimento_km || 30 })}</Text>
          </View>
          <Switch value={vende} onValueChange={alternarVende} disabled={salvandoVende} testID="vende-pecas" accessibilityLabel={t('pecasApp.venderPecasExcedentes')} />
        </View>
      </Cartao>

      {!vende ? <Cartao><Text className="text-gray-500 text-center py-6">{t('pecasApp.ativeOpcaoAcima')}</Text></Cartao> : null}

      {pedidos.length > 0 ? (
        <Cartao testID="pedidos-como-fornecedora">
          <Text className="font-semibold text-gray-900 mb-2">{t('pecasApp.meusPedidosComoFornecedora')}</Text>
          {pedidos.map((p) => {
            const ct = contatos[p.id];
            return (
              <View key={p.id} className="bg-gray-50 rounded-xl p-3 mb-2">
                <View className="flex-row items-start gap-2">
                  <View className="flex-1">
                    <Text className="text-sm font-medium text-gray-900">{p.cotacao?.peca_descricao}</Text>
                    <Text className="text-xs text-gray-500">{[p.oficina?.nome_fantasia, formatCurrency(Number(p.preco_total), moeda, locale), formatDate(p.created_at, locale)].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <Selo texto={p.status === 'entregue' ? t('pecasApp.entregue') : p.status === 'cancelado' ? t('pecasApp.cancelada') : t('pecasApp.confirmado')} cor={p.status === 'entregue' ? 'verde' : p.status === 'cancelado' ? 'cinza' : 'amarelo'} />
                </View>
                {v3 && p.v3 && p.recebido_em ? <Text className="text-xs text-gray-600 mt-1">{t('pecasApp.recebidoEm', { data: formatDate(p.recebido_em, locale) })}</Text> : null}
                {v3 && p.v3 && p.problema && p.status !== 'cancelado' ? <Text className="text-xs text-amber-800 mt-1">{t('pecasApp.problemaInfo', { problema: t(`pecasApp.problemas.${chaveProblema(p.problema)}`) })}</Text> : null}
                {v3 && p.v3 && p.status === 'cancelado' ? <CanceladoInfo pedido={p} /> : null}
                {ct?.telefone || ct?.endereco ? (
                  <Text className="text-xs text-gray-600 mt-1">
                    {ct.telefone ? <Text className="text-primary-700 underline" onPress={() => Linking.openURL(`tel:${ct.telefone!.replace(/[^\d+]/g, '')}`)}>{ct.telefone}</Text> : null}
                    {ct.telefone && ct.endereco ? ' · ' : ''}{ct.endereco || ''}
                  </Text>
                ) : null}
                <View className="flex-row flex-wrap items-center gap-2 mt-2">
                  <Botao texto={t('pecasApp.conversar')} tipo="secundario" icone="chatbubble-outline" onPress={() => router.push(`/pecas/conversa/${p.resposta_id}`)} />
                  {p.status === 'confirmado' ? <Botao texto={marcando === p.id ? t('pecasApp.marcando') : t('pecasApp.marcarEntregue')} onPress={() => marcarEntregue(p.id)} desativado={marcando === p.id} testID="fornecedora-marcar-entregue" /> : null}
                </View>
                {v3 && p.v3 && p.status === 'confirmado' && dona ? <CancelarPedidoV3 pedidoId={p.id} lado="fornecedor" aoTerminar={carregarPedidos} /> : null}
              </View>
            );
          })}
        </Cartao>
      ) : null}

      {v3 && (vende || (resumo?.total || 0) > 0) ? (
        <Cartao>
          <Text className="font-semibold text-gray-900 mb-2">{t('pecasApp.suaNotaFornecedora')}</Text>
          <ResumoProprio resumo={resumo} testID="fornecedora-nota" />
          {(resumo?.total || 0) > 0 ? <View className="mt-3"><AvaliacoesDoFornecedor tipo="oficina" id={oficina.id} podeAgir={dona} aoMudar={() => lerResumo('oficina', oficina.id).then(setResumo)} /></View> : null}
        </Cartao>
      ) : null}

      {vende && falhouVizinhas ? <View className="-mx-4"><FaixaSemRede aoTentar={() => { carregarVizinhas(); }} /></View> : null}
      {vende ? (vizinhas === null || v3 === null ? (
        <View className="h-32 bg-gray-100 rounded-2xl" />
      ) : vizinhas.length === 0 ? (
        falhouVizinhas ? null : <Cartao><Text className="text-gray-500 text-center py-6">{t('pecasApp.nenhumaCotacaoAbertaVizinhas')}</Text></Cartao>
      ) : (
        vizinhas.map((c) => (
          <CartaoVizinha key={c.id} c={c} oficina={oficina} v3={v3} dona={dona} placa={placas[c.id]} moeda={moeda} plural={plural}
            aoResponder={carregarVizinhas} aoNaoTenho={(m) => naoTenho(c.id, m)} />
        ))
      )) : null}
    </View>
  );
}

function CartaoVizinha({ c, oficina, v3, dona, placa, moeda, aoResponder, aoNaoTenho, plural }: {
  c: Vizinha; oficina: any; v3: boolean; dona: boolean; placa?: string; moeda: string; aoResponder: () => Promise<void>; aoNaoTenho: (m: string | null) => Promise<boolean>;
  plural: ReturnType<typeof usePlural>;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const [aberto, setAberto] = useState(false);
  const [preco, setPreco] = useState('');
  const [prazo, setPrazo] = useState('2');
  const [obs, setObs] = useState('');
  const [qtd, setQtd] = useState(String(Number(c.quantidade) || 1));
  const [usada, setUsada] = useState(false);
  const [condicao, setCondicao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(false);
  const km = c.oficina && oficina.latitude ? Math.round(distanciaKm(oficina.latitude, oficina.longitude, c.oficina.latitude, c.oficina.longitude)) : null;
  const qtdTexto = (q: number) => `${numeroDaQuantidade(q, locale)} ${t(`pecasApp.unidades.${c.unidade || 'un'}`)}`;

  const enviar = async () => {
    const p = lerPreco(preco);
    if (!p) { setErro(true); return; }
    setSalvando(true); setErro(false);
    const { error } = await supabase.from('cotacoes_pecas_respostas').insert({
      cotacao_id: c.id, fornecedor_tipo: 'oficina', oficina_fornecedora_id: oficina.id, preco: p, prazo_dias: parseInt(prazo, 10) || 1, observacao: obs.trim() || null,
      ...(v3 ? camposOfertaV3(qtd, Number(c.quantidade), oficina, usada) : {}),
      ...(v3 && condicao ? { condicao } : {}),
    });
    if (error) { setErro(true); setSalvando(false); return; }
    // marca a cotacao como respondida e avisa a compradora (no servidor, como o site)
    await chamar('/api/marcar-cotacao-respondida', { cotacaoId: c.id });
    setSalvando(false);
    setAberto(false);
    await aoResponder();
  };
  const tirarDuvida = () => router.push({ pathname: '/pecas/conversa/[respostaId]', params: { respostaId: 'nova', cotacaoId: c.id, compradoraNome: c.oficina?.nome_fantasia || t('pecasApp.oficinaFallback'), pecaDescricao: c.peca_descricao || '' } });

  return (
    <Cartao testID="cotacao-vizinha">
      <View className="flex-row items-start gap-3">
        <View className="flex-1">
          <Text className="font-semibold text-gray-900">{c.peca_descricao}</Text>
          <Text className="text-sm text-gray-500">{c.oficina?.nome_fantasia} - {c.oficina?.cidade}{km != null ? ` · ${km} km` : ''}</Text>
          {v3 && c.tipo === 'sem_carro' ? <View className="mt-1"><Selo texto={t('pecasApp.semCarro')} cor="ambar" testID="cotacao-sem-carro" /></View>
            : c.fipe_marca || c.fipe_modelo ? <Text className="text-sm text-gray-500">{t('pecasApp.veiculoLabel')}: {[c.fipe_marca, c.fipe_modelo, c.fipe_ano].filter(Boolean).join(' ')}</Text> : null}
          {v3 && c.enviar_placa !== false && placa ? <Text className="text-sm text-gray-500">{t('pecasApp.placa')}: <Text testID="cotacao-placa-valor" style={{ fontFamily: 'monospace' }}>{placa}</Text></Text> : null}
          <Text className="text-sm text-gray-500">{t('pecasApp.quantidadeLabel')}: {v3 ? qtdTexto(Number(c.quantidade)) : c.quantidade}</Text>
          {v3 && c.urgencia ? <Text className="text-sm text-gray-500">{t('pecasApp.urgencia')}: {t(`pecasApp.urgencias.${chaveUrgencia(c.urgencia)}`)}</Text> : null}
          <DetalhesPeca observacao={c.observacao} fotos={c.fotos} traduzir />
        </View>
        <Text className="text-xs text-gray-400">{timeAgo(c.created_at, locale)}</Text>
      </View>

      {!c.minhaResposta ? (
        <Pressable onPress={tirarDuvida} accessibilityRole="link" hitSlop={8} className="mt-2" style={{ minHeight: 36, justifyContent: 'center' }}>
          <Text className="text-sm font-medium text-primary-600">{t('pecasApp.tirarDuvida')}</Text>
        </Pressable>
      ) : null}

      {c.minhaResposta ? (
        <View className="bg-green-50 border border-green-200 rounded-xl p-3 mt-3">
          <Text className="text-sm text-green-800">{plural('vocesRespondeuP', c.minhaResposta.prazo_dias, { preco: formatCurrency(Number(c.minhaResposta.preco), moeda, locale), dias: c.minhaResposta.prazo_dias })}</Text>
        </View>
      ) : aberto ? (
        <View className="mt-3 border-t border-gray-100 pt-3">
          <View className="flex-row gap-3">
            <View className="flex-1"><Campo rotulo={t('pecasApp.precoReais')} testID="resposta-preco" keyboardType="decimal-pad" value={preco} onChangeText={setPreco} /></View>
            <View className="flex-1"><Campo rotulo={t('pecasApp.prazoDiasLabel')} testID="resposta-prazo" keyboardType="number-pad" value={prazo} onChangeText={(v) => setPrazo(v.replace(/\D/g, ''))} /></View>
          </View>
          <Campo placeholder={t('pecasApp.placeholderObservacaoOpcional')} value={obs} onChangeText={setObs} testID="resposta-observacao" />
          {v3 ? <CamposRespostaV3 quantidadePedida={Number(c.quantidade) || 1} unidade={c.unidade} quantidade={qtd} setQuantidade={setQtd} usada={usada} setUsada={setUsada} preco={preco} perfil={oficina} moeda={moeda} /> : null}
          {v3 ? (
            <View className="mb-2">
              <Text className="text-xs font-medium text-gray-700">{t('pecasApp.condicao')}</Text>
              {CONDICOES.map(([valor, chave]) => <Opcao key={valor} rotulo={t(`pecasApp.condicoes.${chave}`)} ativo={condicao === valor} onPress={() => setCondicao(valor)} testID={`resposta-condicao-${valor}`} />)}
            </View>
          ) : null}
          {erro ? <Erro texto={t('pecasApp.respostaErro')} testID="resposta-erro" /> : null}
          <View className="flex-row justify-end gap-2">
            <Botao texto={t('pecasApp.cancelar')} tipo="secundario" onPress={() => { setAberto(false); setErro(false); }} />
            <Botao texto={salvando ? t('pecasApp.enviando') : t('pecasApp.enviarResposta')} onPress={enviar} desativado={!preco} carregando={salvando} testID="resposta-enviar" />
          </View>
        </View>
      ) : (
        <View className="flex-row flex-wrap items-center justify-between gap-3 mt-2">
          <Botao texto={t('pecasApp.responderCotacao')} onPress={() => { setAberto(true); setErro(false); setQtd(String(Number(c.quantidade) || 1)); setUsada(false); setCondicao(''); }} testID="responder-cotacao" />
          {v3 && dona ? <NaoTenhoCartao aoConfirmar={aoNaoTenho} /> : null}
        </View>
      )}
    </Cartao>
  );
}
