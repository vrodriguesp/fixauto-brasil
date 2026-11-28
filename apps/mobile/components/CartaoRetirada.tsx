import { View, Text, Pressable, Linking, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { enderecoDaOficina, urlDoMapa, telDe } from '../lib/andamento';

// P3 (28/11) - carro PRONTO para retirar (motorista): onde fica a oficina, abrir no mapa, telefone da oficina,
// conversar, e o que levar/fazer na retirada e na entrega (para o motorista saber os passos). Renderizado pelo
// AndamentoServico. Textos sem promessa em nome da oficina nem de tempo (scripts/traducoes/andamento.mjs).
// Telefone: o do perfil da oficina, o mesmo que o site mostra ao motorista depois do aceite.
export type OficinaRetirada = {
  id?: string;
  nome_fantasia?: string | null;
  endereco?: string | null;
  complemento?: string | null;
  cep?: string | null;
  cidade?: string | null;
  pais?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  profile?: { telefone?: string | null } | null;
};

export default function CartaoRetirada({ solicitacaoId, oficina }: { solicitacaoId: string; oficina: OficinaRetirada }) {
  const { t } = useTranslation();
  const endereco = enderecoDaOficina(oficina);
  const mapa = urlDoMapa(oficina, Platform.OS);
  const telefone = (oficina.profile?.telefone || '').trim();
  const tel = telDe(telefone);
  const passos = [t('andamento.naRetirada1'), t('andamento.naRetirada2'), t('andamento.naRetirada3'), t('andamento.pagaDireto'), t('andamento.naRetirada4')];

  return (
    <View className="bg-emerald-50 rounded-xl p-4 mb-3 border border-emerald-200" testID="cartao-retirada">
      <Text className="text-base font-semibold text-emerald-900">✅ {t('andamento.retiradaTitulo')}</Text>
      {oficina.nome_fantasia ? <Text className="text-sm font-medium text-gray-900 mt-2">{oficina.nome_fantasia}</Text> : null}
      {endereco ? (
        <View className="mt-1" testID="retirada-endereco">
          <Text className="text-xs text-gray-500">{t('oficinaPerfil.endereco')}</Text>
          <Text className="text-sm text-gray-800" selectable>{endereco}</Text>
        </View>
      ) : null}

      <View className="flex-row flex-wrap gap-2 mt-3">
        {mapa ? (
          <Pressable onPress={() => Linking.openURL(mapa).catch(() => {})} accessibilityRole="link" testID="retirada-mapa"
            className="bg-white border border-emerald-300 rounded-lg px-3 py-2">
            <Text className="text-emerald-800 text-sm font-medium">📍 {t('oficinaPerfil.abrirMapa')}</Text>
          </Pressable>
        ) : null}
        {tel ? (
          <Pressable onPress={() => Linking.openURL(tel).catch(() => {})} accessibilityRole="button" accessibilityLabel={`${t('andamento.ligarOficina')} ${telefone}`} testID="retirada-ligar"
            className="bg-white border border-emerald-300 rounded-lg px-3 py-2">
            <Text className="text-emerald-800 text-sm font-medium">📞 {t('andamento.ligarOficina')} · {telefone}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => router.push({ pathname: '/conversa/[id]', params: oficina.id ? { id: solicitacaoId, oficina: oficina.id } : { id: solicitacaoId } })}
          accessibilityRole="button" testID="retirada-conversar" className="bg-white border border-emerald-300 rounded-lg px-3 py-2">
          <Text className="text-emerald-800 text-sm font-medium">💬 {t('agendaMudanca.conversar')}</Text>
        </Pressable>
      </View>

      <View className="border-t border-emerald-200 mt-4 pt-3" testID="retirada-passos">
        <Text className="text-sm font-semibold text-emerald-900 mb-2">{t('andamento.naRetiradaTitulo')}</Text>
        {passos.map((p, i) => (
          <View key={i} className="flex-row gap-2 mb-1.5">
            <Text className="text-sm text-emerald-900 font-semibold">{i + 1}.</Text>
            <Text className="flex-1 text-sm text-gray-800">{p}</Text>
          </View>
        ))}
        <Text className="text-xs text-gray-600 mt-2">{t('andamento.naEntrega')}</Text>
      </View>
    </View>
  );
}
