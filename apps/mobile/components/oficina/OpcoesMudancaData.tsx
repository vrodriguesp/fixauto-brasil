import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

// Perguntas da mudanca de data (migracao 077), iguais ao site (components/oficina/OpcoesMudancaData.tsx):
//  - a data marcada ainda serve? (se nao, o cliente nao tera "manter a data")
//  - ja combinei com o cliente? (muda na hora; sem marcar, o cliente precisa aceitar)
// Mudanca no MESMO dia so com "ja combinei". Area de toque >= 44 px.
export default function OpcoesMudancaData({ serve, setServe, combinado, setCombinado, mesmoDia }: {
  serve: boolean | null; setServe: (v: boolean) => void; combinado: boolean; setCombinado: (v: boolean) => void; mesmoDia: boolean;
}) {
  const { t } = useTranslation();
  const Radio = ({ valor, rotulo, testID }: { valor: boolean; rotulo: string; testID: string }) => (
    <Pressable onPress={() => setServe(valor)} accessibilityRole="radio" accessibilityState={{ checked: serve === valor }} testID={testID}
      className="flex-row items-center gap-2 min-h-[44px]">
      <Ionicons name={serve === valor ? 'radio-button-on' : 'radio-button-off'} size={22} color={serve === valor ? '#2563eb' : '#6b7280'} />
      <Text className="text-sm text-gray-800 flex-1">{rotulo}</Text>
    </Pressable>
  );
  return (
    <View testID="opcoes-mudanca">
      <Text className="text-sm font-medium text-gray-700 mb-1">{t('posAceite.md_dataAtualServe')}</Text>
      <View accessibilityRole="radiogroup">
        <Radio valor={true} rotulo={t('posAceite.md_simServe')} testID="serve-sim" />
        <Radio valor={false} rotulo={t('posAceite.md_naoServe')} testID="serve-nao" />
      </View>
      <Pressable onPress={() => setCombinado(!combinado)} accessibilityRole="checkbox" accessibilityState={{ checked: combinado }} testID="ja-combinei"
        className="flex-row items-start gap-2 min-h-[44px] py-1 mt-2">
        <Ionicons name={combinado ? 'checkbox' : 'square-outline'} size={22} color={combinado ? '#2563eb' : '#6b7280'} />
        <View className="flex-1">
          <Text className="text-sm font-medium text-gray-800">{t('posAceite.md_combinado')}</Text>
          <Text className="text-xs text-gray-600">{combinado ? t('posAceite.md_combinadoAjuda') : t('posAceite.md_pedirAjuda')}</Text>
        </View>
      </Pressable>
      {mesmoDia && !combinado ? (
        <Text accessibilityRole="alert" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900" testID="aviso-mesmo-dia">{t('posAceite.md_mesmoDia')}</Text>
      ) : null}
    </View>
  );
}
