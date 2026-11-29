import { useEffect, useCallback, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, FlatList, Pressable, RefreshControl, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, router } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { useAvisos } from '../../lib/avisos';
import { listarConversasMotorista, type ConversaMotorista } from '../../lib/conversas';
import { TextoTraduzido } from '../../lib/traducao';
import { textoReferencia } from '../../components/ReferenciaPedido';
import { rotuloTipoOficina } from '../../lib/rotulo-pedido';

type ConversaItem = ConversaMotorista;

// v1: so cobre a conversa com a oficina por solicitacao (paridade com o
// caso de uso principal). O fluxo de chat entre motoristas de um acidente
// (emergencia_mensagens) fica pra uma proxima leva - ver
// docs/ESPECIFICACAO_APP_MOBILE_CLIENTE.md.
export default function MensagensScreen() {
  // topo pela area segura (Dynamic Island / Android edge-to-edge) - auditoria E16
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { user } = useAuth();
  const [conversas, setConversas] = useState<ConversaItem[]>([]);
  const [loading, setLoading] = useState(true);

  const carregar = useCallback(async () => {
    if (!user) return;
    // mesma lista que da o numero da aba (lib/conversas.ts - Mensagens B1)
    setConversas(await listarConversasMotorista(user.id, t('mensagens.pagamentoReparo')));
    setLoading(false);
  }, [user, t]);

  // aviso novo (orcamento, etapa do conserto, mensagem): recarrega na hora
  const { chegou: avisoChegou } = useAvisos();
  useEffect(() => { if (avisoChegou) carregar(); }, [avisoChegou]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar])
  );

  return (
    <View className="flex-1 bg-gray-50 px-4" style={{ paddingTop: insets.top + 8 }}>
      <Text className="text-2xl font-bold text-gray-900 mb-4">{t('mensagens.titulo')}</Text>
      <FlatList keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'} keyboardShouldPersistTaps="handled"
        data={conversas}
        keyExtractor={(item) => `${item.solicitacaoId}-${item.oficinaId}-${item.pagador ? 'p' : 'c'}`}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={carregar} />}
        ListEmptyComponent={!loading ? <Text className="text-gray-500 text-center mt-8">{t('mensagens.nenhumaConversa')}</Text> : null}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/conversa/[id]', params: { id: item.solicitacaoId, oficina: item.oficinaId, ...(item.pagador ? { pagador: '1' } : {}) } })}
            className="bg-white rounded-xl p-4 mb-3 border border-gray-200 flex-row justify-between items-center"
          >
            <View className="flex-1 mr-2">
              <Text className="font-semibold text-gray-900">{item.oficinaNome}</Text>
              {/* ponto 8 do dono (29/11): cada conversa e de um trabalho - numero · servico · carro */}
              {(() => { const ref = item.pagador ? item.veiculoDesc : textoReferencia({ numero: item.numero, servico: rotuloTipoOficina(t as any, item.tipo, item.descricao), carro: item.veiculoDesc }, (n) => t('constants.numeroPedido', { n })); return ref ? <Text className="text-gray-500 text-xs" testID="conversa-lista-referencia">{ref}</Text> : null; })()}
              {/* H4/B14 (reteste 28/11): a previa na lingua de quem le, como dentro da conversa */}
              <TextoTraduzido texto={item.ultimaMensagem} ativo={item.ultimaMensagem !== '🎤'} className="text-gray-500 text-sm" numberOfLines={1} />
            </View>
            {item.naoLidas > 0 && (
              <View className="bg-primary-600 rounded-full w-5 h-5 items-center justify-center">
                <Text className="text-white text-xs font-bold">{item.naoLidas > 9 ? '9+' : item.naoLidas}</Text>
              </View>
            )}
          </Pressable>
        )}
      />
    </View>
  );
}
