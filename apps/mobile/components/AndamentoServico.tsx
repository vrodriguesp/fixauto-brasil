import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ManutencaoEtapa } from '@fixauto/shared';
import { formatDate } from '@fixauto/shared';

// ESQUELETO (P0, 28/11) - dono: P3. Andamento do servico para o MOTORISTA (app/solicitacao/[id].tsx).
// Hoje: a lista de etapas que estava no pedido, movida sem mudanca. P3 troca por barra de 6 passos, check-in /
// entrega, previsao da oficina, mecanico, observacoes e tempo real (pode ler os proprios dados pelo
// solicitacaoId e ignorar `etapas`), e pode renderizar o CartaoRetirada aqui dentro.
export default function AndamentoServico({ etapas, locale }: { solicitacaoId: string; etapas: ManutencaoEtapa[]; locale: string }) {
  const { t } = useTranslation();
  if (etapas.length === 0) return null;
  return (
    <>
      <Text className="text-base font-semibold text-gray-900 mb-3 mt-2">{t('acompanhamento.titulo')}</Text>
      <View className="bg-white rounded-xl p-4 mb-6 border border-gray-200">
        {etapas.map((etapa, i) => (
          <View key={etapa.id} className={`flex-row items-start gap-3 ${i < etapas.length - 1 ? 'pb-4' : ''}`}>
            <View className={`w-3 h-3 rounded-full mt-1 ${i === etapas.length - 1 ? 'bg-primary-600' : 'bg-gray-300'}`} />
            <View className="flex-1">
              <Text className={`text-sm ${i === etapas.length - 1 ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>
                {t(`constants.statusManutencao.${etapa.status}`, etapa.status)}
              </Text>
              <Text className="text-xs text-gray-400">{formatDate(etapa.created_at, locale)}</Text>
            </View>
          </View>
        ))}
      </View>
    </>
  );
}
