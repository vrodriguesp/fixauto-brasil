import { Redirect, Tabs, useSegments } from 'expo-router';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../lib/auth-context';
import { useAvisos } from '../../lib/avisos';
import { abaInicial, abasDoCargo, cargoDaConta, type AbaOficina } from '../../lib/permissoes-oficina';

const WEB_ROTULO = Platform.OS === 'web' ? { lineHeight: 14, flexShrink: 0 } : {};

// Abas da OFICINA (27/11, pedido do dono): Pedidos, Mensagens, Perfil. Motorista logado cai nas abas dele.
// Ciclo completo (P0, 28/11): + Hoje e Pecas, por cargo (lib/permissoes-oficina.ts, mesma regra do Navbar do
// site): mecanico so Hoje, Mensagens e Perfil e abre em Hoje; Pecas so a dona.
// Aba fora do cargo = href null (some da barra). A dona e o admin abrem em Pedidos ate o dono decidir (P-2).
export default function OficinaTabsLayout() {
  const { isLoggedIn, loading, papel, funcionario } = useAuth();
  const { naoLidos, mensagensNaoLidas } = useAvisos();
  const avisosPedidos = naoLidos.filter((a) => a.tipo !== 'nova_mensagem').length;
  const { t } = useTranslation();
  const cargo = cargoDaConta(funcionario);
  const abas = abasDoCargo(cargo);
  const visivel = (aba: AbaOficina) => (abas.includes(aba) ? {} : { href: null });
  // a raiz do grupo e a caixa de Pedidos (index): quem abre em Hoje (mecanico) e mandado para la - tambem
  // quando outra tela volta para "/(oficina)" (orcamento enviado, link curto)
  const segmentos = useSegments() as string[];
  const naRaiz = segmentos[0] === '(oficina)' && (!segmentos[1] || segmentos[1] === 'index');

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator color="#2563eb" />
      </View>
    );
  }
  if (!isLoggedIn) return <Redirect href="/(auth)/login" />;
  if (papel !== 'oficina') return <Redirect href="/(tabs)" />;
  if (naRaiz && abaInicial(cargo) === 'hoje') return <Redirect href="/(oficina)/hoje" />;

  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#2563eb', tabBarLabelStyle: { fontSize: 11, ...WEB_ROTULO }, ...(Platform.OS === 'web' ? { tabBarStyle: { height: 58 } } : {}) }}>
      <Tabs.Screen
        name="hoje"
        options={{ title: t('oficinaApp.abaHoje'), ...visivel('hoje'), tabBarIcon: ({ color, size }) => <Ionicons name="today-outline" size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="index"
        options={{ title: t('oficina.abaPedidos'), ...visivel('pedidos'), tabBarBadge: avisosPedidos || undefined, tabBarIcon: ({ color, size }) => <Ionicons name="document-text-outline" size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="mensagens"
        options={{ title: t('tabs.mensagens'), ...visivel('mensagens'), tabBarBadge: mensagensNaoLidas || undefined, tabBarIcon: ({ color, size }) => <Ionicons name="chatbubble-outline" size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="pecas"
        options={{ title: t('oficinaApp.abaPecas'), ...visivel('pecas'), tabBarIcon: ({ color, size }) => <Ionicons name="construct-outline" size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="perfil"
        options={{ title: t('tabs.perfil'), ...visivel('perfil'), tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" size={size} color={color} /> }}
      />
    </Tabs>
  );
}
