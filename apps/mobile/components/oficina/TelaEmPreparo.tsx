import { View, Text, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { abrirNoSite, urlDoSite } from '../../lib/links-site';

// Tela-esqueleto do ciclo completo da oficina (P0, 28/11): rota ja existe (aviso, aba, link) e o pacote dono
// (P1/P2/P4/P5) troca este conteudo pela tela de verdade. Ate la nao e beco sem saida: "Abrir no site" na
// mesma pagina do painel. `aba` = tela de aba (sem cabecalho da pilha): mostra o titulo no topo.
export default function TelaEmPreparo({ caminhoSite, titulo, aba = false }: { caminhoSite: string; titulo?: string; aba?: boolean }) {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  return (
    <View className="flex-1 bg-gray-50" style={aba ? { paddingTop: insets.top } : undefined} testID="tela-em-preparo">
      {aba && titulo ? <Text className="text-2xl font-bold text-gray-900 px-5 pt-4">{titulo}</Text> : null}
      <View className="flex-1 items-center justify-center px-8">
        <Ionicons name="globe-outline" size={40} color="#6b7280" />
        <Text className="text-gray-700 text-center mt-3 mb-4">{t('oficinaApp.emPreparo')}</Text>
        <Pressable onPress={() => abrirNoSite(urlDoSite(i18n.language, caminhoSite))} accessibilityRole="button" testID="abrir-no-site-preparo" className="border border-primary-600 rounded-xl px-5 py-3">
          <Text className="text-primary-700 font-semibold">{t('oficina.abrirNoSite')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
