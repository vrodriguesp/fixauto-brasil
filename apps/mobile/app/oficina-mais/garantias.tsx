import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, RefreshControl, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { formatDate } from '@fixauto/shared';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { montarGarantias, rotuloCliente, type Garantia } from '../../lib/oficina-mais';
import SoOficina from '../../components/oficina/SoOficina';

// Garantias da oficina no app (P5, 28/11), so leitura. Mesma consulta e regra de oficina/garantias/page.tsx do
// site (lib/oficina-mais.ts montarGarantias), SEM o embed do perfil do cliente: a 086 devolve vazio para a
// oficina; o nome vem de resumo_clientes_pedidos (so depois do aceite, 102), senao "Cliente · codigo".
const SELECT = 'solicitacao_id, garantia_dias, solicitacao:solicitacoes(id, numero, status, cliente_id, veiculo:veiculos!solicitacoes_veiculo_id_fkey(fipe_marca, fipe_modelo, placa))';

function GarantiasOficinaScreen() {
  const { t, i18n } = useTranslation();
  const { oficina } = useAuth();
  const [dados, setDados] = useState<{ ativas: Garantia[]; vencidas: Garantia[] } | null>(null);
  const [erro, setErro] = useState(false);
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    if (!oficina?.id) return;
    setErro(false);
    const { data, error } = await supabase.from('orcamentos').select(SELECT)
      .eq('oficina_id', oficina.id).eq('status', 'aceito').gt('garantia_dias', 0);
    if (error) { console.warn('[garantias]', error.code, error.message); setErro(true); return; }
    const orcs = (data as any[]) || [];
    const ids = orcs.map((o) => o.solicitacao_id);
    if (!ids.length) { setDados({ ativas: [], vencidas: [] }); return; }
    const [{ data: ags, error: e2 }, { data: resumo }] = await Promise.all([
      supabase.from('agenda').select('solicitacao_id, data_fim').eq('oficina_id', oficina.id).eq('status', 'concluido').in('solicitacao_id', ids),
      supabase.rpc('resumo_clientes_pedidos', { p_sols: ids }),
    ]);
    if (e2) { console.warn('[garantias] agenda', e2.code, e2.message); setErro(true); return; }
    const porSol = new Map(((resumo as any[]) || []).map((c) => [c.solicitacao_id, c]));
    const comNome = orcs.map((o) => (o.solicitacao
      ? { ...o, solicitacao: { ...o.solicitacao, cliente: { nome: rotuloCliente(porSol.get(o.solicitacao_id), t('oficina.cliente')) } } }
      : o));
    setDados(montarGarantias(comNome, (ags as any[]) || []));
  }, [oficina?.id, t]);

  useEffect(() => { carregar(); }, [carregar]);
  const puxar = async () => { setAtualizando(true); await carregar(); setAtualizando(false); };
  const data = (d: Date) => formatDate(d.toISOString(), i18n.language);

  const Linha = ({ g, ativa }: { g: Garantia; ativa: boolean }) => (
    <View className="px-4 py-3 border-b border-gray-100" testID={`garantia-${g.solicitacaoId}`}>
      <Text className="font-medium text-gray-900" numberOfLines={1}>{[g.carro, g.placa].filter(Boolean).join(' · ') || '—'}</Text>
      <Text className="text-xs text-gray-500 mt-0.5">
        {[g.cliente, g.numero ? t('oficinaMais.g_pedido', { n: g.numero }) : '', t('oficinaMais.g_entregue', { data: data(g.entregue) })].filter(Boolean).join(' · ')}
      </Text>
      {ativa ? (
        <View className="mt-1">
          <Text className="font-semibold text-emerald-700">{g.dias === 1 ? t('oficinaMais.g_diasRestantes_um') : t('oficinaMais.g_diasRestantes', { n: g.dias })}</Text>
          <Text className="text-xs text-gray-500">{t('oficinaMais.g_ate', { data: data(g.fim) })}</Text>
        </View>
      ) : (
        <Text className="mt-1 text-sm text-gray-500">{t('oficinaMais.g_encerrada', { data: data(g.fim) })}</Text>
      )}
      <View className="flex-row flex-wrap gap-2 mt-2">
        <Pressable onPress={() => router.push(`/pedido-oficina/${g.solicitacaoId}`)} accessibilityRole="button" className="border border-gray-300 rounded-lg px-3 py-2">
          <Text className="text-gray-800 text-sm font-medium">{t('oficinaMais.g_verPedido')}</Text>
        </Pressable>
        <Pressable onPress={() => router.push(`/conversa/${g.solicitacaoId}`)} accessibilityRole="button" className="bg-primary-600 rounded-lg px-3 py-2">
          <Text className="text-white text-sm font-medium">{t('oficinaMais.g_conversa')}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <ScrollView className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingBottom: 32 }} testID="tela-garantias"
      refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxar} />}>
      <Text className="text-gray-600 mb-4">{t('oficinaMais.g_subtitulo')}</Text>
      {erro ? (
        <Text className="text-red-700" testID="garantias-erro">{t('oficinaMais.erroCarregar')}</Text>
      ) : dados === null ? (
        <ActivityIndicator className="mt-6" />
      ) : !dados.ativas.length && !dados.vencidas.length ? (
        <View className="bg-white rounded-xl border border-gray-200 p-4" testID="garantias-vazio"><Text className="text-gray-600">{t('oficinaMais.g_vazio')}</Text></View>
      ) : (
        <>
          <Text className="text-lg font-semibold text-gray-900 mb-2">{t('oficinaMais.g_ativas', { n: dados.ativas.length })}</Text>
          {dados.ativas.length ? (
            <View className="bg-white rounded-xl border border-gray-200 mb-6 overflow-hidden" testID="garantias-ativas">
              {dados.ativas.map((g) => <Linha key={g.solicitacaoId} g={g} ativa />)}
            </View>
          ) : <Text className="text-gray-500 mb-6">{t('oficinaMais.g_nenhumaAtiva')}</Text>}
          {dados.vencidas.length > 0 && (
            <>
              <Text className="text-lg font-semibold text-gray-900 mb-2">{t('oficinaMais.g_vencidas')}</Text>
              <View className="bg-white rounded-xl border border-gray-200 overflow-hidden" testID="garantias-vencidas">
                {dados.vencidas.map((g) => <Linha key={g.solicitacaoId} g={g} ativa={false} />)}
              </View>
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function GarantiasOficinaScreenRota() {
  return <SoOficina><GarantiasOficinaScreen /></SoOficina>;
}
