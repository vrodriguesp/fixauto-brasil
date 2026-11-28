import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { abrirNoSite, urlPedidoNoSite, urlOrcamentoNoSite } from '../../lib/links-site';

// ESQUELETO (P0, 28/11) - dono: P2. Acoes depois do aceite no pedido da oficina (app/pedido-oficina/[id].tsx):
// - parte "datas": o motorista pediu novas datas (079) -> P2 poe "Responder novas datas";
// - parte "revisao": orcamento aceito e pedido aberto -> P2 poe "Revisar orcamento" (/revisao/<orcamento.id>),
//   "Mudar data" e "Cancelar agendamento".
// Por enquanto mostra EXATAMENTE os dois blocos "Abrir no site" de hoje (mesmos textos e testID), para a troca
// no pedido nao mudar nada ate o P2 preencher.
export type PropsAcoesPosAceite = {
  parte: 'datas' | 'revisao';
  solicitacaoId: string;
  orcamento: { id: string; status: string } | null | undefined;
  pedemDatas?: boolean;
  aceito?: boolean;
  fechado?: boolean;
};

export default function AcoesPosAceite({ parte, solicitacaoId, orcamento, pedemDatas, aceito, fechado }: PropsAcoesPosAceite) {
  const { t, i18n } = useTranslation();
  if (parte === 'datas') {
    if (!pedemDatas || !orcamento || !['enviado', 'visualizado'].includes(orcamento.status)) return null;
    return (
      <View className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4" testID="selo-novas-datas">
        <Text className="font-semibold text-amber-900">📅 {t('oficina.novasDatasPedidas')}</Text>
        <Text className="text-sm text-amber-900 mt-1">{t('oficina.novasDatasPedidasTexto')}</Text>
        <Pressable onPress={() => abrirNoSite(urlPedidoNoSite(i18n.language, solicitacaoId))} accessibilityRole="button" testID="abrir-no-site-datas" className="mt-2 self-start border border-amber-700 rounded-lg px-3 py-2"><Text className="text-amber-900 font-semibold">{t('oficina.abrirNoSite')}</Text></Pressable>
      </View>
    );
  }
  if (!aceito || fechado) return null;
  return (
    <View className="mt-3">
      <Text className="text-xs text-gray-500">{t('oficina.revisaoNoSite')}</Text>
      <Pressable onPress={() => abrirNoSite(urlOrcamentoNoSite(i18n.language, solicitacaoId))} accessibilityRole="button" testID="abrir-no-site-revisao" className="mt-2 self-start border border-primary-600 rounded-lg px-3 py-2"><Text className="text-primary-700 font-semibold">{t('oficina.abrirNoSite')}</Text></Pressable>
    </View>
  );
}
