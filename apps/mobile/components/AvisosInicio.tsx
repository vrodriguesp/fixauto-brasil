import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useAvisos } from '../lib/avisos';
import { useAuth } from '../lib/auth-context';
import { TextoTraduzido } from '../lib/traducao';
import { semQuebra } from '../lib/turnos';
import { supabase } from '../lib/supabase';
import { avisosVisiveis, MAX_AVISOS_INICIO } from '../lib/dispensar-avisos';

// Avisos nao lidos no inicio (motorista e oficina): tocar abre; o X so dispensa (marca como lido);
// "Limpar todos" dispensa todos os nao lidos (teste do dono 28/11, ponto 8 - antes so saiam ao abrir).
export default function AvisosInicio({ max = MAX_AVISOS_INICIO }: { max?: number }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { naoLidos, abrir, atualizar } = useAvisos();
  // some na hora; a lista do contexto recarrega depois da gravacao
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const lista = avisosVisiveis(naoLidos, ocultos, max);
  if (!lista.length) return null;
  const dispensar = async (id: string) => {
    setOcultos((s) => new Set(s).add(id));
    await supabase.from('notificacoes').update({ lida: true }).eq('id', id);
    atualizar();
  };
  const limparTodos = async () => {
    if (!user) return;
    setOcultos(new Set(naoLidos.map((a) => a.id)));
    // todos os nao lidos da conta (nao so os do inicio), como "marcar todas" no sino
    await supabase.from('notificacoes').update({ lida: true }).eq('profile_id', user.id).eq('lida', false);
    atualizar();
  };
  return (
    <View className="mb-4" testID="avisos-inicio">
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-base font-semibold text-gray-900">{t('dashboard.avisos')}</Text>
        <Pressable onPress={limparTodos} accessibilityRole="button" hitSlop={8} className="py-1 px-1" testID="avisos-limpar-todos">
          <Text className="text-primary-700 text-sm font-medium">{t('appCiclo.limparAvisos')}</Text>
        </Pressable>
      </View>
      {lista.map((a) => (
        <View key={a.id} className="bg-amber-50 border border-amber-200 rounded-xl mb-2 flex-row items-center" testID="aviso-inicio">
          <Pressable onPress={() => abrir(a)} accessibilityRole="button" className="flex-1 px-4 py-3 flex-row items-center gap-3">
            <Ionicons name="notifications-outline" size={18} color="#92400e" />
            <View className="flex-1">
              <Text className="text-amber-900 font-semibold" numberOfLines={1}>{a.titulo}</Text>
              {a.mensagem ? <TextoTraduzido texto={a.tipo === 'nova_mensagem' ? a.mensagem : semQuebra(a.mensagem)} ativo={a.tipo === 'nova_mensagem'} className="text-amber-800 text-sm" numberOfLines={2} /> : null}
            </View>
          </Pressable>
          <Pressable onPress={() => dispensar(a.id)} accessibilityRole="button" accessibilityLabel={t('appCiclo.dispensarAviso')} hitSlop={6} testID="aviso-dispensar"
            className="self-stretch px-3 items-center justify-center min-w-[44px]">
            <Ionicons name="close" size={20} color="#92400e" />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
