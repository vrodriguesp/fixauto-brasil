import { useCallback, useEffect, useState } from 'react';
import { View, Text, FlatList, Pressable, RefreshControl, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, router } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { useAvisos } from '../../lib/avisos';
import { intlLocale } from '../../lib/intl';
import { listarConversasOficina, type ConversaOficina } from '../../lib/conversas';
import { cargoDaConta } from '../../lib/permissoes-oficina';
import { rotuloTipoOficina } from '../../lib/rotulo-pedido';
import { TextoTraduzido } from '../../lib/traducao';

type Conversa = ConversaOficina;

// Conversas da oficina (27/11): espelho de apps/web/src/app/[locale]/oficina/mensagens/page.tsx. Uma linha
// por pedido (e por responsavel pelo pagamento, nos acidentes), a mais recente em cima. Regra do dono (27/10):
// pedidos ativos; servicos entregues so aparecem se a garantia vale E o cliente reabriu a conversa.
export default function MensagensOficinaScreen() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const { user, oficina, funcionario } = useAuth();
  const [conversas, setConversas] = useState<Conversa[] | null>(null);
  const [puxando, setPuxando] = useState(false);

  const carregar = useCallback(async () => {
    if (!oficina?.id || !user?.id) return;
    // mesma lista que da o numero da aba (lib/conversas.ts): mecanico so os carros dele (I-13/B4), so mensagem do
    // cliente conta como nova, pedido que a oficina nao le mais fica fora (B3)
    setConversas(await listarConversasOficina({ oficina, userId: user.id, funcionarioId: funcionario?.id, cargo: cargoDaConta(funcionario), rotuloCodigo: (codigo) => t('fixApp.codigoCliente', { codigo }) }));
    setPuxando(false);
  }, [oficina?.id, user?.id, funcionario?.id, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const { chegou } = useAvisos();
  useEffect(() => { if (chegou) carregar(); }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  const quando = (iso: string) => {
    const d = new Date(iso);
    const hoje = new Date().toDateString() === d.toDateString();
    return d.toLocaleString(intlLocale(i18n.language), hoje ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <View className="flex-1 bg-gray-50 px-4" style={{ paddingTop: insets.top + 8 }}>
      <Text className="text-2xl font-bold text-gray-900 mb-4">{t('mensagens.titulo')}</Text>
      <FlatList keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'} keyboardShouldPersistTaps="handled"
        data={conversas || []}
        keyExtractor={(c) => `${c.solicitacaoId}|${c.pagadorId || ''}`}
        refreshControl={<RefreshControl refreshing={puxando} onRefresh={() => { setPuxando(true); carregar(); }} />}
        ListEmptyComponent={conversas ? <Text className="text-gray-500 text-center mt-8">{t('oficina.semConversas')}</Text> : null}
        renderItem={({ item: c }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/conversa/[id]', params: { id: c.solicitacaoId, oficina: oficina!.id, ...(c.pagadorId ? { pagador: c.pagadorId } : {}) } })}
            accessibilityRole="button" testID="conversa-oficina"
            className={`rounded-xl p-4 mb-3 border flex-row justify-between items-center ${c.novas ? 'bg-primary-50 border-primary-200' : 'bg-white border-gray-200'}`}>
            <View className="flex-1 mr-2">
              <Text className={`text-gray-900 ${c.novas ? 'font-bold' : 'font-semibold'}`} numberOfLines={1}>{[c.carro, c.placa].filter(Boolean).join(' · ') || t('oficina.semCarro')}</Text>
              <Text className="text-gray-500 text-xs" numberOfLines={1}>{[c.cliente, c.numero ? t('constants.numeroPedido', { n: c.numero }) : '', rotuloTipoOficina(t as any, c.tipo, c.descricao), c.pagadorId ? t('oficina.pagador') : ''].filter(Boolean).join(' · ')}</Text>
              <Text className={`text-sm mt-0.5 ${c.novas ? 'text-gray-900' : 'text-gray-600'}`} numberOfLines={1}>{c.ultima.minha ? `${t('oficina.voce')}: ` : ''}{c.ultima.tipo === 'audio' ? '🎤' : <TextoTraduzido texto={c.ultima.texto} />}</Text>
            </View>
            <View className="items-end gap-1">
              <Text className="text-xs text-gray-500">{quando(c.ultima.created_at)}</Text>
              {c.novas > 0 ? (
                <View className="bg-primary-600 rounded-full min-w-[20px] h-5 px-1.5 items-center justify-center">
                  <Text className="text-white text-xs font-bold">{c.novas > 9 ? '9+' : c.novas}</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}
