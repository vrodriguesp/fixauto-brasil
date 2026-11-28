import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

// Tela de quem da equipe chegou (aviso, link /r/, link direto) a algo que nao e do cargo dele - reteste 28/11
// B12/B6/PB13: o mecanico abria o pedido com precos, o orcamento e as pecas. Texto: "so a dona ou um admin"
// (posAceite.semPermissao, 6 idiomas). O botao leva a aba Hoje (a inicial do mecanico).
export default function SemPermissaoEquipe({ testID = 'sem-permissao-equipe' }: { testID?: string }) {
  const { t } = useTranslation();
  return (
    <View className="flex-1 bg-gray-50 items-center justify-center px-6" testID={testID}>
      <Ionicons name="lock-closed-outline" size={44} color="#6b7280" />
      <Text className="text-gray-800 text-center mt-3 mb-5" accessibilityRole="alert">{t('posAceite.semPermissao')}</Text>
      <Pressable onPress={() => router.replace('/(oficina)/hoje' as any)} accessibilityRole="button" testID={`${testID}-hoje`}
        className="bg-primary-600 rounded-xl px-5 min-h-[48px] justify-center self-stretch items-center">
        <Text className="text-white font-semibold">{t('oficinaApp.abaHoje')}</Text>
      </Pressable>
    </View>
  );
}
