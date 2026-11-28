import { useEffect, type ReactNode } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { guardarDestino } from '../../lib/destino-pendente';
import { rotaParaVoltar } from '../../lib/rota-guardada';
import LoginScreen from '../../app/(auth)/login';
import { cargoDaConta, type CargoOficina } from '../../lib/permissoes-oficina';
import SemPermissaoEquipe from './SemPermissaoEquipe';

// Telas so da oficina abertas por link/aviso (I-11/I-12, reteste 28/11): /servico, /revisao, /pecas/<id>,
// /oficina-mais/*... Sem login giravam para sempre (a tela esperava a oficina que nunca vinha); como motorista
// tambem. Regra do dono (19/11): link nunca morre. Agora:
//  - carregando a conta: roda (no maximo o limite de 8 s do AuthProvider);
//  - sem login: a tela de login aparece AQUI e, ao entrar, volta a esta mesma tela (destino-pendente, como /r/<n>);
//  - conta de motorista: tela clara "esta tela e da oficina" com o botao para o inicio.
//  - cargo sem acesso (so nas telas sem trava propria: revisao e nova cotacao): a tela SemPermissaoEquipe.
//    Pedido, orcamento e pecas tem a trava dentro da tela (fix-ciclo-seg). As rotas do servidor continuam conferindo.
export default function SoOficina({ children, cargos }: { children: ReactNode; /** cargos que podem abrir (padrao: todos) */ cargos?: CargoOficina[] }) {
  const { t } = useTranslation();
  const { user, papel, oficina, funcionario, loading } = useAuth();
  const caminho = usePathname();
  const params = useGlobalSearchParams() as Record<string, string | string[] | undefined>;
  const semLogin = !loading && !user;
  useEffect(() => { if (semLogin) guardarDestino(rotaParaVoltar(caminho, params)); }, [semLogin, caminho]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#2563eb" /></View>;
  if (semLogin) return <LoginScreen />;
  if (papel !== 'oficina' || !oficina) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 p-6" testID="so-oficina">
        <Text className="text-lg font-semibold text-gray-900 text-center">{t('fixApp.soOficinaTitulo')}</Text>
        <Text className="text-gray-600 text-center mt-2">{t('fixApp.soOficinaTexto')}</Text>
        <Pressable onPress={() => router.replace('/(tabs)')} accessibilityRole="button" className="mt-5 bg-primary-600 rounded-xl px-6 min-h-[48px] items-center justify-center" testID="so-oficina-inicio">
          <Text className="text-white font-semibold">{t('fixApp.irInicio')}</Text>
        </Pressable>
      </View>
    );
  }
  // a mesma tela da trava de cargo das outras telas (SemPermissaoEquipe, reteste 28/11) - uma trava por tela
  if (cargos && !cargos.includes(cargoDaConta(funcionario))) return <SemPermissaoEquipe testID="so-cargo" />;
  return <>{children}</>;
}
