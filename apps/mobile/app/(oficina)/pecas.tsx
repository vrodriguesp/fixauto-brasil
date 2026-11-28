// P4 (28/11) - aba Pecas da oficina: Comprar (minhas cotacoes) e Vender excedente, como /oficina/pecas do site (v3
// quando o interruptor vale para a conta: GET /api/pecas-v3). O Shop NAO entra no app (regra do dono).
// Parametros: ?pedido=<id> (avisos de pedido de peca: abre a cotacao daquele pedido), ?aba=vender.
import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import SemPermissaoEquipe from '../../components/oficina/SemPermissaoEquipe';
import { cargoDaConta } from '../../lib/permissoes-oficina';
import { cotacaoDoPedido, uuidOuNulo } from '../../lib/pecas';
import { usePecasV3 } from '../../components/pecas/api';
import { useCompras } from '../../components/pecas/useCompras';
import { BannerP7 } from '../../components/pecas/Confianca';
import CartaoCotacao from '../../components/pecas/CartaoCotacao';
import AbaVender from '../../components/pecas/AbaVender';
import { Botao, Cartao } from '../../components/pecas/ui';
import { FaixaSemRede } from '../../components/SemRede';
import SoOficina from '../../components/oficina/SoOficina';

function PecasOficinaScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { user, oficina, refreshProfile, funcionario } = useAuth();
  const params = useLocalSearchParams<{ pedido?: string; aba?: string }>();
  const [aba, setAba] = useState<'comprar' | 'vender'>(params.aba === 'vender' ? 'vender' : 'comprar');
  // PB09 (reteste 28/11): o ?aba=vender e consumido (setParams) - um link/aviso novo com a mesma aba troca de novo,
  // mesmo depois de a pessoa ter voltado para Comprar
  useEffect(() => { if (params.aba === 'vender') { setAba('vender'); router.setParams({ aba: undefined } as any); } }, [params.aba]);
  const v3 = usePecasV3(user?.id);
  const dados = useCompras(oficina?.id, user?.id, v3);
  const { cotacoes, conversas, p7, recarregar } = dados;
  const [puxando, setPuxando] = useState(false);
  const dona = !!oficina && oficina.profile_id === user?.id;

  // aviso de pedido de peca (?pedido=<id>): abre a cotacao dele uma vez
  const abriuPedido = useRef<string | null>(null);
  useEffect(() => {
    const pedido = uuidOuNulo(params.pedido);
    if (!pedido || !cotacoes || abriuPedido.current === pedido) return;
    abriuPedido.current = pedido;
    const cot = cotacaoDoPedido(cotacoes, pedido);
    if (cot) router.push({ pathname: '/pecas/[id]', params: { id: cot, pedido } });
  }, [params.pedido, cotacoes]);

  if (!oficina || !user) return null;
  // pecas nao sao do mecanico (PB13 28/11: chegava pela lista/link direto e via precos e fornecedores)
  if (cargoDaConta(funcionario) === 'mecanico') return <SemPermissaoEquipe testID="pecas-sem-permissao" />;

  return (
    <ScrollView className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={puxando} onRefresh={async () => { setPuxando(true); await recarregar(); setPuxando(false); }} />}>
      <Text className="text-2xl font-bold text-gray-900">{t('pecasApp.titulo')}</Text>
      <Text className="text-gray-600 mt-1 mb-4">{t('pecasApp.subtitulo')}</Text>

      <View className="flex-row bg-gray-200 rounded-xl p-1 mb-4" accessibilityRole="tablist">
        {(['comprar', 'vender'] as const).map((a) => (
          <Pressable key={a} onPress={() => setAba(a)} testID={`pecas-aba-${a}`} accessibilityRole="tab" accessibilityState={{ selected: aba === a }}
            className={`flex-1 items-center justify-center rounded-lg min-h-[44px] ${aba === a ? 'bg-white' : ''}`} style={{ minHeight: 44 }}>
            <Text className={`text-sm font-semibold ${aba === a ? 'text-gray-900' : 'text-gray-600'}`}>{a === 'comprar' ? t('pecasApp.tabComprar') : t('pecasApp.tabVenderExcedente')}</Text>
          </Pressable>
        ))}
      </View>

      {/* P-7: aviso/bloqueio (as duas abas); avaliar leva a cotacao do pedido */}
      {v3 ? <BannerP7 dados={p7} podeAvaliar={dona} aoAvaliar={(x) => router.push({ pathname: '/pecas/[id]', params: { id: x.cotacaoId, pedido: x.id } })} /> : null}

      {aba === 'comprar' ? (
        <View>
          {/* so a dona cria cotacao (RLS 093) */}
          {dona ? <View className="mb-3"><Botao texto={t('pecasApp.novaCotacao')} onPress={() => router.push('/pecas/nova')} testID="nova-cotacao" cheio /></View> : null}
          {dados.falhou ? <View className="-mx-4"><FaixaSemRede aoTentar={() => { recarregar(); }} /></View> : null}
          {cotacoes === null || v3 === null ? (
            <View className="h-32 bg-gray-100 rounded-2xl" />
          ) : cotacoes.length === 0 && dados.falhou ? null : cotacoes.length === 0 ? (
            <Cartao><Text className="text-gray-500 text-center py-8">{t('pecasApp.nenhumaCotacaoAinda')}</Text></Cartao>
          ) : (
            cotacoes.map((c) => <CartaoCotacao key={c.id} c={c} v3={v3} p7={p7} conversas={conversas} onPress={() => router.push(`/pecas/${c.id}`)} />)
          )}
        </View>
      ) : (
        <AbaVender oficina={oficina} userId={user.id} v3={v3} dona={dona} refreshProfile={refreshProfile} />
      )}
    </ScrollView>
  );
}

// PB13 (reteste 28/11): pecas so da dona (a aba nem aparece para admin/mecanico; por link chegavam a precos e fornecedores)
export default function PecasOficinaScreenRota() {
  return <SoOficina><PecasOficinaScreen /></SoOficina>;
}
