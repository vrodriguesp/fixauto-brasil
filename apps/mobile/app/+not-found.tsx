import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Stack, router } from 'expo-router';
import { useAuth } from '../lib/auth-context';

// I-4 (reteste 28/11): link desconhecido abria a tela de desenvolvedor do Expo ("Unmatched Route", em ingles, com
// "Sitemap"), tambem no app da loja. Agora uma tela simples no idioma do app com o caminho para o inicio
// (link nunca morre - regra do dono 19/11).
export default function NaoEncontrada() {
  const { t } = useTranslation();
  const { user, papel } = useAuth();
  const inicio = !user ? '/(auth)/login' : papel === 'oficina' ? '/(oficina)' : '/(tabs)';
  return (
    <View className="flex-1 items-center justify-center bg-gray-50 p-6" testID="tela-nao-encontrada">
      <Stack.Screen options={{ headerShown: false }} />
      <Text className="text-lg font-semibold text-gray-900 text-center">{t('fixApp.naoEncontradaTitulo')}</Text>
      <Text className="text-gray-600 text-center mt-2">{t('fixApp.naoEncontradaTexto')}</Text>
      <Pressable onPress={() => router.replace(inicio as any)} accessibilityRole="button" className="mt-5 bg-primary-600 rounded-xl px-6 min-h-[48px] items-center justify-center" testID="nao-encontrada-inicio">
        <Text className="text-white font-semibold">{t('fixApp.irInicio')}</Text>
      </Pressable>
    </View>
  );
}
