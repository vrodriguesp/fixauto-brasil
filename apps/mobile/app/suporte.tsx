import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, FlatList, ActivityIndicator, Platform } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../lib/auth-context';
import { apiFetch } from '../lib/api';
import { ErroApi } from '../lib/erro';
import { intlLocale } from '../lib/intl';
import LoginScreen from './(auth)/login';
import TextoLongo from '../components/TextoLongo';

// "Kirjuta BipFixile" no app (dono 29/11, ponto 5: "tiraram o chat com o admin do app?"). O chat de suporte so existia
// no site (botao "Küsi meilt", components/suporte/ChatSuporte.tsx); o app nunca o teve. Agora uma tela nativa com a MESMA
// conversa da conta (rota /api/suporte com o login do app - Bearer): o que a pessoa escreveu no site aparece aqui e
// vice-versa; o admin responde pelo painel de sempre. Motorista, dona, admin e mecanico (qualquer conta logada).
// Sem login: a tela de login aparece aqui. Le de novo a cada 10 s com a tela aberta (o site faz o mesmo).
type Msg = { id: string; autor: 'usuario' | 'admin' | 'sistema' | string; texto: string; original?: string | null; created_at: string };

export default function SuporteScreen() {
  const { t, i18n } = useTranslation();
  const { user, loading } = useAuth();
  const insets = useSafeAreaInsets();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const lista = useRef<FlatList>(null);
  const fmt = new Intl.DateTimeFormat(intlLocale(i18n.language), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  const carregar = useCallback(async () => {
    if (!user) return;
    try {
      const d = await apiFetch('/api/suporte?aberto=1');
      setMsgs(Array.isArray(d?.mensagens) ? d.mensagens : []);
    } catch { setMsgs((m) => m ?? []); }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => {
    carregar();
    const i = setInterval(carregar, 10000);
    return () => clearInterval(i);
  }, [carregar]));
  useEffect(() => { if (msgs?.length) setTimeout(() => lista.current?.scrollToEnd({ animated: false }), 50); }, [msgs?.length]);

  const enviar = async () => {
    const txt = texto.trim();
    if (!txt || enviando) return;
    setEnviando(true); setErro('');
    try {
      await apiFetch('/api/suporte', { method: 'POST', body: JSON.stringify({ acao: 'enviar', texto: txt.slice(0, 2000), idioma: i18n.language, pagina: 'app' }) });
      setTexto('');
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroApi ? t('fixApp.sup_erro') : t('common.semConexao'));
    } finally { setEnviando(false); }
  };

  if (loading) return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#2563eb" /></View>;
  if (!user) return <LoginScreen />;

  const Envolve = (Platform.OS === 'web' ? View : KeyboardAvoidingView) as typeof KeyboardAvoidingView;
  return (
    <Envolve behavior="padding" className="flex-1 bg-gray-50" keyboardVerticalOffset={insets.top + (Platform.OS === 'ios' ? 44 : 56)} testID="tela-suporte">
      <FlatList ref={lista} data={msgs || []} keyExtractor={(m) => m.id} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        contentContainerStyle={{ padding: 16, flexGrow: 1 }}
        ListEmptyComponent={msgs === null ? <ActivityIndicator color="#2563eb" className="mt-8" /> : <Text className="text-gray-600 text-center mt-8" testID="suporte-vazio">{t('fixApp.sup_vazio')}</Text>}
        renderItem={({ item }) => {
          const minha = item.autor === 'usuario';
          return (
            <View className={`max-w-[85%] rounded-2xl px-4 py-2 mb-2 ${minha ? 'self-end bg-primary-600' : 'self-start bg-white border border-gray-200'}`} testID={minha ? 'suporte-msg-minha' : 'suporte-msg-bipfix'}>
              {!minha ? <Text className="text-xs font-semibold text-primary-700 mb-0.5">BipFix</Text> : null}
              <Text className={minha ? 'text-white' : 'text-gray-900'}>{item.texto}</Text>
              <Text className={`text-[11px] mt-0.5 ${minha ? 'text-primary-100' : 'text-gray-400'}`}>{fmt.format(new Date(item.created_at))}{item.original ? ` · ${t('fixApp.sup_traduzida')}` : ''}</Text>
            </View>
          );
        }} />
      {erro ? <Text accessibilityRole="alert" className="text-sm text-red-700 px-4 pb-1">{erro}</Text> : null}
      <View className="border-t border-gray-200 bg-white px-3 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 10) }}>
        <View className="flex-row items-end gap-2">
          <TextoLongo value={texto} onChangeText={setTexto} placeholder={t('fixApp.sup_placeholder')} multiline maxLength={2000} accessibilityLabel={t('fixApp.sup_placeholder')} testID="suporte-texto"
            className="flex-1 border border-gray-300 rounded-2xl px-4 py-2 text-[16px] bg-white" style={{ maxHeight: 140, minHeight: 44 }} />
          <Pressable onPress={enviar} disabled={enviando || !texto.trim()} accessibilityRole="button" testID="suporte-enviar"
            className="bg-primary-600 rounded-full px-4 min-h-[44px] items-center justify-center" style={{ opacity: enviando || !texto.trim() ? 0.5 : 1 }}>
            {enviando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold">{t('fixApp.sup_enviar')}</Text>}
          </Pressable>
        </View>
      </View>
    </Envolve>
  );
}
