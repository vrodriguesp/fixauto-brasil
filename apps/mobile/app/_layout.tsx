import '../global.css';
import '../i18n';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { View, Text, Pressable } from 'react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '../lib/auth-context';
import { usePush } from '../lib/push';
import { usePresenca } from '../lib/presenca';
import { restaurarIdioma } from '../lib/idiomas';
import { AvisosProvider } from '../lib/avisos';
import { instalarCapturaDeErros, enviarDiagnostico } from '../lib/diagnostico';
import { centrarCampoAoDigitar } from '../lib/centrar-campo-web';

// erros de JavaScript do aparelho chegam ao monitoramento do admin
instalarCapturaDeErros();

// Link aberto com o app fechado (bipfix.com/r/<numero>, toque no aviso): as abas ficam POR BAIXO da tela aberta,
// entao ha o botao de voltar e o Android "voltar" nao fecha o app (teste 27/11: o formulario do orcamento abria
// sem saida). (tabs) manda a oficina para as abas dela.
export const unstable_settings = { anchor: '(tabs)' };

restaurarIdioma();

// tela que quebra ao desenhar: em vez de tela branca, aviso com "tentar de novo"; o erro vai ao monitoramento
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  useEffect(() => { enviarDiagnostico('tela-quebrou', error?.message || String(error), { stack: error?.stack?.slice(0, 2000) }); }, [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#f9fafb' }}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: '#111827', textAlign: 'center' }}>{t('erroTela.titulo')}</Text>
      <Text style={{ fontSize: 15, color: '#4b5563', textAlign: 'center', marginTop: 8 }}>{t('erroTela.texto')}</Text>
      <Pressable onPress={retry} accessibilityRole="button" style={{ marginTop: 20, backgroundColor: '#2563eb', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 24 }}>
        <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16 }}>{t('erroTela.tentar')}</Text>
      </Pressable>
    </View>
  );
}

// push com o app fechado: registra o aparelho da conta e abre a tela do aviso tocado
function PushDaConta() {
  const { user, papel } = useAuth();
  usePush(user?.id, papel);
  // "online agora" no admin (dono 19/11): sinal por minuto com o app em primeiro plano
  usePresenca(user?.id);
  return null;
}

export default function RootLayout() {
  const { t } = useTranslation();
  useEffect(() => { centrarCampoAoDigitar(); }, []);
  return (
    <SafeAreaProvider>
      {/* teclado: no Android edge-to-edge (SDK 54+) a janela nao encolhe mais
          sozinha; o keyboard-controller move os campos (guia de teclado da Expo) */}
      <KeyboardProvider>
      <AuthProvider>
        <AvisosProvider>
        <PushDaConta />
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          {/* abas da OFICINA (27/11): Pedidos, Mensagens, Perfil */}
          <Stack.Screen name="(oficina)" />
          <Stack.Screen name="pedido-oficina/[id]" options={{ headerShown: true, title: t('oficina.pedidoTitulo') }} />
          <Stack.Screen name="orcamento/[id]" options={{ headerShown: true, title: t('oficina.orcamentoTitulo') }} />
          {/* ciclo completo da oficina (P0, 28/11): telas de cada pacote, com o cabecalho fixo aqui (a tela nao liga o seu) */}
          <Stack.Screen name="servico/[id]" options={{ headerShown: true, title: t('oficinaApp.tituloServico') }} />
          <Stack.Screen name="revisao/[id]" options={{ headerShown: true, title: t('oficinaApp.tituloRevisao') }} />
          <Stack.Screen name="pecas/[id]" options={{ headerShown: true, title: t('oficinaApp.tituloCotacao') }} />
          <Stack.Screen name="pecas/nova" options={{ headerShown: true, title: t('oficinaApp.tituloNovaCotacao') }} />
          <Stack.Screen name="pecas/conversa/[respostaId]" options={{ headerShown: true, title: t('oficinaApp.tituloConversaPeca') }} />
          <Stack.Screen name="oficina-mais/garantias" options={{ headerShown: true, title: t('oficinaApp.tituloGarantias') }} />
          <Stack.Screen name="oficina-mais/avaliacoes" options={{ headerShown: true, title: t('oficinaApp.tituloAvaliacoes') }} />
          <Stack.Screen name="oficina-mais/equipe" options={{ headerShown: true, title: t('oficinaApp.tituloEquipe') }} />
          {/* "Kirjuta BipFixile": chat de suporte com o admin (dono 29/11, ponto 5) - motorista e oficina */}
          <Stack.Screen name="suporte" options={{ headerShown: true, title: t('fixApp.sup_titulo') }} />
          {/* Modais com o cabecalho fixo desde a abertura: no iPhone, ligar o
              cabecalho de dentro da tela (Stack.Screen) recria a tela e ela
              recomeca sem parar (novo pedido carregando sem fim, teste 09/10) */}
          <Stack.Screen name="emergencia" options={{ presentation: 'modal', headerShown: true, title: t('emergencia.titulo') }} />
          <Stack.Screen name="nova-solicitacao" options={{ presentation: 'modal', headerShown: true, title: t('novaSolicitacao.titulo') }} />
          <Stack.Screen name="pedido" options={{ presentation: 'modal', headerShown: true, title: t('auth.pedirSemConta') }} />
          {/* pagina da oficina dentro do app (voltar = de onde veio, sem sair do app - dono 09/11) */}
          <Stack.Screen name="oficina/[id]" options={{ headerShown: true, title: t('oficinaPerfil.titulo') }} />
        </Stack>
        </AvisosProvider>
      </AuthProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
