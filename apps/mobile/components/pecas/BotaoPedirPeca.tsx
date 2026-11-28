// P4 (28/11) - botao "Pedir peca para este carro" no pedido do motorista (espelho de /oficina/pedidos/[id] do site,
// migracao 113). So aparece quando o SERVIDOR diz que vale (GET /api/pecas-v3?botao=1: v3 E (conta de teste OU
// pecas_botao_pedido_ativo) E lojas ao alcance >= pecas_botao_min_lojas, so a dona) e o carro tem marca.
// Abre a nova cotacao com o carro e a placa do pedido (?solicitacao=). Nada do motorista vai a cotacao.
// ENCAIXE PENDENTE (arquivo do agente das correcoes): app/pedido-oficina/[id].tsx, no cartao do veiculo:
//   import BotaoPedirPeca from '../../components/pecas/BotaoPedirPeca';
//   <BotaoPedirPeca solicitacaoId={sol.id} temMarca={!!veiculo?.fipe_marca} />
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { usePecasBotaoPedido } from './api';
import { Botao } from './ui';

export default function BotaoPedirPeca({ solicitacaoId, temMarca }: { solicitacaoId: string; temMarca: boolean }) {
  const { t } = useTranslation();
  const vale = usePecasBotaoPedido();
  if (vale !== true || !temMarca) return null;
  return (
    <View className="mt-3">
      <Botao texto={`🔧 ${t('pecasApp.pedirPeca')}`} tipo="secundario" cheio testID="pedir-peca" onPress={() => router.push({ pathname: '/pecas/nova', params: { solicitacao: solicitacaoId } })} />
    </View>
  );
}
