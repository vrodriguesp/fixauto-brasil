// P4 (28/11) - linha da lista "Comprar": peca, carro/sem carro, quantidade, estado, ofertas e mensagens nao lidas.
// O detalhe (ofertas, confirmar, ciclo v3) fica na tela da cotacao (app/pecas/[id].tsx).
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { timeAgo } from '@fixauto/shared';
import { carroDaCotacao, chaveStatus, cicloDaCotacao, corStatus, diasParaExpirar, naoLidasDaCotacao, numeroDaQuantidade, type ConversaResumo, type Cotacao, type DadosP7 } from '../../lib/pecas';
import { usePlural } from './api';
import { Selo } from './ui';

export default function CartaoCotacao({ c, v3, p7, conversas, onPress }: { c: Cotacao; v3: boolean | null; p7: DadosP7 | null; conversas: Record<string, ConversaResumo>; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const plural = usePlural();
  const { cardNovo, pedido } = cicloDaCotacao(c, v3, p7);
  const ofertas = (c.respostas || []).length;
  const naoLidas = naoLidasDaCotacao(c.id, conversas);
  const qtd = v3 ? `${numeroDaQuantidade(c.quantidade, i18n.language)} ${t(`pecasApp.unidades.${c.unidade || 'un'}`)}` : String(c.quantidade);
  const carro = carroDaCotacao(c);
  const pendente = p7?.pedidos.some((x) => x.cotacaoId === c.id && x.falta === 'avaliacao');
  return (
    <Pressable onPress={onPress} testID="cotacao-peca" accessibilityRole="button" className="bg-white border border-gray-200 rounded-2xl p-4 mb-3" style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View className="flex-row items-start gap-3">
        <View className="flex-1">
          <Text className="font-semibold text-gray-900" numberOfLines={2}>{c.peca_descricao}</Text>
          <Text className="text-sm text-gray-500 mt-0.5" numberOfLines={2}>
            {v3 && c.tipo === 'sem_carro' ? t('pecasApp.semCarro') : carro}{carro || (v3 && c.tipo === 'sem_carro') ? ' · ' : ''}{t('pecasApp.qtd')}: {qtd}
          </Text>
        </View>
        <View className="items-end gap-1">
          <Selo texto={t(`pecasApp.${chaveStatus(c, cardNovo, pedido)}`)} cor={corStatus(c.status)} testID="cotacao-status" />
          <Text className="text-xs text-gray-400">{timeAgo(c.created_at, i18n.language)}</Text>
        </View>
      </View>
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 mt-2">
        {ofertas > 0 ? <Text className="text-sm font-medium text-blue-700" testID="cotacao-n-ofertas">{plural('ofertasP', ofertas)}</Text> : null}
        {naoLidas > 0 ? (
          <View className="flex-row items-center gap-1" accessibilityLabel={plural('mensagensNaoLidasP', naoLidas)}>
            <Ionicons name="chatbubble-ellipses" size={14} color="#dc2626" />
            <Text className="text-sm font-semibold text-red-600">{naoLidas}</Text>
          </View>
        ) : null}
        {v3 && ['aberta', 'respondida'].includes(c.status) ? <Text className="text-xs text-gray-500" testID="cotacao-expira-em">{plural('expiraEmP', diasParaExpirar(c.expira_em), { dias: diasParaExpirar(c.expira_em) })}</Text> : null}
        {pendente ? <Text className="text-xs font-semibold text-amber-700">★ {t('pecasApp.faltaAvaliar')}</Text> : null}
        <View className="flex-1" />
        <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
      </View>
    </Pressable>
  );
}
