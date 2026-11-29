// P4 (28/11) - conversa de uma cotacao de peca entre a compradora e UM fornecedor (lance fechado: por par cotacao +
// fornecedor). Espelho de apps/web/src/components/pecas/ChatCotacaoPeca.tsx: texto e foto, marca as da outra parte
// como lidas, avisa a outra parte (/api/notificar-mensagem-peca), tempo real. A foto sobe pelo servidor
// (/api/pecas/foto destino 'mensagem': sem EXIF/GPS, mesma pasta pecas-mensagens/<cotacao>/<fornecedor>/ do site).
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../../lib/supabase';
import { urlAssinada } from '../../lib/midia';
import { avisar } from '../../lib/confirmar';
import { TextoTraduzido } from '../../lib/traducao';
import { chaveErroFoto, intlDe, nomeCanal } from '../../lib/pecas';
import { chamar, enviarFotoPeca } from './api';
import TextoLongo from '../TextoLongo';

type Msg = { id: string; remetente_id: string; texto: string | null; imagem_url: string | null; lida: boolean; created_at: string; remetente?: { nome: string | null } | null };
const SELECT = '*, remetente:profiles!cotacoes_pecas_mensagens_remetente_id_fkey(nome, tipo)';

function FotoMensagem({ url }: { url: string }) {
  const { t } = useTranslation();
  const [u, setU] = useState<string | null>(null);
  const [grande, setGrande] = useState(false);
  useEffect(() => { urlAssinada(url).then(setU); }, [url]);
  if (!u) return <View style={{ width: 180, height: 140, borderRadius: 10, backgroundColor: '#e5e7eb' }} />;
  return (
    <>
      <Pressable onPress={() => setGrande(true)} accessibilityRole="imagebutton" accessibilityLabel={t('pecasApp.chatFotoEnviada')}>
        <Image source={{ uri: u }} style={{ width: 180, height: 140, borderRadius: 10 }} />
      </Pressable>
      {grande ? (
        <Modal visible transparent onRequestClose={() => setGrande(false)}>
          <Pressable className="flex-1 bg-black/90 items-center justify-center" onPress={() => setGrande(false)}>
            <Image source={{ uri: u }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

export default function ChatPeca({ cotacaoId, fornecedorTipo, fornecedorId, userId }: { cotacaoId: string; fornecedorTipo: 'loja' | 'oficina'; fornecedorId: string; userId: string }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [subindo, setSubindo] = useState(false);
  const lista = useRef<FlatList>(null);

  const marcarLidas = () => supabase.from('cotacoes_pecas_mensagens').update({ lida: true })
    .eq('cotacao_id', cotacaoId).eq('fornecedor_tipo', fornecedorTipo).eq('fornecedor_id', fornecedorId).neq('remetente_id', userId).eq('lida', false)
    .then(() => {});
  const avisarOutra = (mensagemId?: string) => { if (mensagemId) chamar('/api/notificar-mensagem-peca', { mensagemId }); };

  const carregar = async () => {
    const { data } = await supabase.from('cotacoes_pecas_mensagens').select(SELECT)
      .eq('cotacao_id', cotacaoId).eq('fornecedor_tipo', fornecedorTipo).eq('fornecedor_id', fornecedorId).order('created_at', { ascending: true });
    const l = ((data as any[]) || []) as Msg[];
    setMsgs(l);
    if (l.some((m) => !m.lida && m.remetente_id !== userId)) marcarLidas();
  };
  useEffect(() => { carregar(); }, [cotacaoId, fornecedorTipo, fornecedorId, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canal = supabase.channel(nomeCanal(`pecas-msgs-app-${cotacaoId}-${fornecedorId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cotacoes_pecas_mensagens', filter: `cotacao_id=eq.${cotacaoId}` }, async (payload) => {
        const n = payload.new as any;
        if (n.fornecedor_id !== fornecedorId || n.fornecedor_tipo !== fornecedorTipo) return;
        const { data } = await supabase.from('cotacoes_pecas_mensagens').select(SELECT).eq('id', n.id).single();
        if (data) {
          setMsgs((prev) => (prev?.some((m) => m.id === (data as any).id) ? prev : [...(prev || []), data as any]));
          if ((data as any).remetente_id !== userId) marcarLidas();
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [cotacaoId, fornecedorTipo, fornecedorId, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = async () => {
    const v = texto.trim();
    if (!v || enviando) return;
    setEnviando(true);
    const { data: nova, error } = await supabase.from('cotacoes_pecas_mensagens')
      .insert({ cotacao_id: cotacaoId, fornecedor_tipo: fornecedorTipo, fornecedor_id: fornecedorId, remetente_id: userId, texto: v }).select('id').single();
    setEnviando(false);
    // falhou: o texto fica na caixa para tentar de novo
    if (error || !nova) { avisar(t('common.erroGenerico'), t('mensagens.erroEnviar')); return; }
    setTexto('');
    avisarOutra(nova.id);
    await carregar();
  };

  const mandarFoto = async (uri: string) => {
    setSubindo(true);
    const r = await enviarFotoPeca(uri, { destino: 'mensagem', cotacaoId, fornecedorId });
    if ('url' in r) {
      const { data: nova, error } = await supabase.from('cotacoes_pecas_mensagens')
        .insert({ cotacao_id: cotacaoId, fornecedor_tipo: fornecedorTipo, fornecedor_id: fornecedorId, remetente_id: userId, imagem_url: r.url }).select('id').single();
      if (error || !nova) avisar(t('pecasApp.fotoErro'));
      else { avisarOutra(nova.id); await carregar(); }
    } else avisar(t(`pecasApp.${chaveErroFoto(r.codigo)}`));
    setSubindo(false);
  };
  const escolherFoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ quality: 0.7, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible });
    if (!r.canceled && r.assets[0]) mandarFoto(r.assets[0].uri);
  };
  const tirarFoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') { avisar(t('emergencia.cameraNegadaTitulo'), t('pecasApp.cameraNegada')); return; }
    const r = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!r.canceled && r.assets[0]) mandarFoto(r.assets[0].uri);
  };
  const hora = (d: string) => new Date(d).toLocaleTimeString(intlDe(i18n.language), { hour: '2-digit', minute: '2-digit' });

  const Envolve = Platform.OS === 'web' ? View : KeyboardAvoidingView;
  return (
    <Envolve behavior="padding" className="flex-1 bg-gray-50" keyboardVerticalOffset={insets.top + (Platform.OS === 'ios' ? 44 : 56)} testID="chat-peca">
      {msgs === null ? (
        <View className="flex-1 items-center justify-center"><ActivityIndicator color="#2563eb" /></View>
      ) : msgs.length === 0 ? (
        <View className="flex-1 items-center justify-center px-6">
          <Text className="text-gray-500 text-sm text-center">{t('pecasApp.chatNenhuma')}</Text>
          <Text className="text-gray-400 text-xs text-center mt-1">{t('pecasApp.chatDica')}</Text>
        </View>
      ) : (
        <FlatList ref={lista} data={msgs} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => lista.current?.scrollToEnd({ animated: true })}
          renderItem={({ item }) => {
            const minha = item.remetente_id === userId;
            return (
              <View className={`max-w-[80%] rounded-2xl px-3 py-2 mb-2 ${minha ? 'self-end bg-primary-600' : 'self-start bg-white border border-gray-200'}`}>
                {!minha && item.remetente?.nome ? <Text className="text-xs font-medium text-primary-600 mb-0.5">{item.remetente.nome}</Text> : null}
                {item.imagem_url ? <FotoMensagem url={item.imagem_url} /> : <TextoTraduzido texto={item.texto} ativo={!minha} className={minha ? 'text-white' : 'text-gray-900'} />}
                <Text className={`text-[10px] mt-1 text-right ${minha ? 'text-blue-100' : 'text-gray-400'}`}>{hora(item.created_at)}</Text>
              </View>
            );
          }} />
      )}
      <View className="flex-row items-center gap-2 px-3 pt-3 bg-white border-t border-gray-200" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
        {subindo ? (
          <View className="flex-1 flex-row items-center justify-center gap-2" style={{ minHeight: 44 }}>
            <ActivityIndicator color="#2563eb" /><Text className="text-sm text-gray-500">{t('pecasApp.chatEnviandoFoto')}</Text>
          </View>
        ) : (
          <>
            {Platform.OS !== 'web' ? (
              <Pressable onPress={tirarFoto} accessibilityRole="button" accessibilityLabel={t('acompanhamento.fotosCamera')} testID="chat-peca-camera" className="w-11 h-11 rounded-full bg-gray-100 items-center justify-center">
                <Ionicons name="camera-outline" size={20} color="#4b5563" />
              </Pressable>
            ) : null}
            <Pressable onPress={escolherFoto} accessibilityRole="button" accessibilityLabel={t('pecasApp.chatEnviarFoto')} testID="chat-peca-foto" className="w-11 h-11 rounded-full bg-gray-100 items-center justify-center">
              <Ionicons name="image-outline" size={20} color="#4b5563" />
            </Pressable>
            <TextoLongo value={texto} onChangeText={setTexto} placeholder={t('pecasApp.chatPlaceholder')} accessibilityLabel={t('pecasApp.chatPlaceholder')} testID="chat-peca-texto"
              className="flex-1 border border-gray-300 rounded-3xl px-4 py-2 text-[16px]" style={{ minHeight: 44, maxHeight: 120 }} multiline />
            <Pressable onPress={enviar} disabled={enviando || !texto.trim()} accessibilityRole="button" accessibilityLabel={t('mensagens.enviar')} testID="chat-peca-enviar"
              className="w-11 h-11 rounded-full bg-primary-600 items-center justify-center" style={{ opacity: enviando || !texto.trim() ? 0.5 : 1 }}>
              <Ionicons name="send" size={18} color="#fff" />
            </Pressable>
          </>
        )}
      </View>
    </Envolve>
  );
}
