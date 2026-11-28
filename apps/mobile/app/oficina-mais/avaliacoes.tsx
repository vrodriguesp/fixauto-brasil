import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { formatDate } from '@fixauto/shared';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { resumoAvaliacoes, estrelasCheias, rotuloCliente } from '../../lib/oficina-mais';
import { iconesEstrelas, notaNoIdioma } from '../../lib/avaliacoes';
import SoOficina from '../../components/oficina/SoOficina';

// Avaliacoes que a oficina recebeu (P5, 28/11), so leitura: media, distribuicao e lista, como
// oficina/avaliacoes/page.tsx do site. Sem resposta (o site nao tem) e SEM selo de reputacao (regra do dono:
// selo so com >= 3 avaliacoes/servicos, e so nas paginas publicas).
// Privacidade (086/102): o site embute cliente:profiles!avaliacoes_cliente_id_fkey, que volta VAZIO para a
// oficina, e completa por resumo_clientes_pedidos (nome so depois do aceite) / resumo_clientes (codigo). Aqui
// sem o embed (mesmo resultado) e as mesmas duas RPCs.
type Avaliacao = { id: string; nota: number; comentario: string | null; created_at: string; solicitacao_id: string | null; cliente_id: string | null };

function Estrelas({ nota, tamanho = 14 }: { nota: number; tamanho?: number }) {
  // meia estrela para 4,5 (I-148: eram 5 cheias)
  const icones = iconesEstrelas(nota);
  return (
    <View className="flex-row" accessibilityLabel={`${estrelasCheias(nota)}/5`}>
      {icones.map((nome, i) => <Ionicons key={i} name={nome} size={tamanho} color="#facc15" />)}
    </View>
  );
}

function AvaliacoesOficinaScreen() {
  const { t, i18n } = useTranslation();
  const { oficina } = useAuth();
  const [lista, setLista] = useState<(Avaliacao & { quem: string })[] | null>(null);
  const [erro, setErro] = useState(false);
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    if (!oficina?.id) return;
    setErro(false);
    const { data, error } = await supabase.from('avaliacoes').select('id, nota, comentario, created_at, solicitacao_id, cliente_id')
      .eq('oficina_id', oficina.id).order('created_at', { ascending: false });
    if (error) { console.warn('[avaliacoes]', error.code, error.message); setErro(true); return; }
    const avs = (data as Avaliacao[]) || [];
    const sols = Array.from(new Set(avs.map((a) => a.solicitacao_id).filter(Boolean))) as string[];
    const porSol = new Map<string, any>();
    if (sols.length) {
      const { data: r } = await supabase.rpc('resumo_clientes_pedidos', { p_sols: sols });
      for (const c of (r as any[]) || []) porSol.set(c.solicitacao_id, c);
    }
    const faltam = Array.from(new Set(avs.filter((a) => !porSol.has(a.solicitacao_id || '') && a.cliente_id).map((a) => a.cliente_id as string)));
    const porId = new Map<string, any>();
    if (faltam.length) {
      const { data: r } = await supabase.rpc('resumo_clientes', { p_ids: faltam });
      for (const c of (r as any[]) || []) porId.set(c.id, c);
    }
    setLista(avs.map((a) => ({ ...a, quem: rotuloCliente(porSol.get(a.solicitacao_id || '') || porId.get(a.cliente_id || ''), t('oficina.cliente')) })));
  }, [oficina?.id, t]);

  useEffect(() => { carregar(); }, [carregar]);
  const puxar = async () => { setAtualizando(true); await carregar(); setAtualizando(false); };
  const r = resumoAvaliacoes(lista || []);

  return (
    <ScrollView className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingBottom: 32 }} testID="tela-avaliacoes"
      refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxar} />}>
      <Text className="text-gray-600 mb-4">{t('oficinaMais.av_subtitulo')}</Text>
      {erro ? (
        <Text className="text-red-700" testID="avaliacoes-erro">{t('oficinaMais.erroCarregar')}</Text>
      ) : lista === null ? (
        <ActivityIndicator className="mt-6" />
      ) : (
        <>
          <View className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex-row items-center gap-4" testID="avaliacoes-resumo">
            <View className="items-center">
              <Text className="text-4xl font-bold text-gray-900" testID="avaliacoes-media">{r.total ? notaNoIdioma(r.media, i18n.language) : r.mediaTexto}</Text>
              <Estrelas nota={r.media} tamanho={16} />
              <Text className="text-sm text-gray-500 mt-1">{r.total === 1 ? t('oficinaMais.av_total_um') : t('oficinaMais.av_total', { n: r.total })}</Text>
            </View>
            <View className="flex-1">
              {r.distribuicao.map((d) => (
                <View key={d.nota} className="flex-row items-center gap-2">
                  <Text className="text-sm text-gray-500 w-3">{d.nota}</Text>
                  <Ionicons name="star" size={12} color="#facc15" />
                  <View className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                    <View className="h-full bg-yellow-400 rounded-full" style={{ width: `${d.pct}%` }} />
                  </View>
                  <Text className="text-sm text-gray-500 w-6 text-right">{d.n}</Text>
                </View>
              ))}
            </View>
          </View>
          {!lista.length ? (
            <View className="bg-white rounded-xl border border-gray-200 p-6 items-center" testID="avaliacoes-vazio">
              <Text className="text-gray-500 text-center">{t('oficinaMais.av_vazio')}</Text>
            </View>
          ) : lista.map((a) => (
            <View key={a.id} className="bg-white rounded-xl border border-gray-200 p-4 mb-3" testID={`avaliacao-${a.id}`}>
              <View className="flex-row items-start justify-between gap-2">
                <View className="flex-row items-center gap-3 flex-1">
                  <View className="w-10 h-10 bg-gray-100 rounded-full items-center justify-center">
                    <Text className="text-gray-600 font-semibold">{(a.quem || 'C').charAt(0).toUpperCase()}</Text>
                  </View>
                  <View className="flex-1">
                    <Text className="font-medium text-gray-900" numberOfLines={1}>{a.quem}</Text>
                    <Estrelas nota={a.nota} />
                  </View>
                </View>
                <Text className="text-xs text-gray-500">{formatDate(a.created_at, i18n.language)}</Text>
              </View>
              {a.comentario ? <Text className="text-gray-600 text-sm mt-2">{a.comentario}</Text> : null}
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function AvaliacoesOficinaScreenRota() {
  return <SoOficina><AvaliacoesOficinaScreen /></SoOficina>;
}
