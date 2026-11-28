// P4 (28/11) - fotos da peca: miniaturas que abrem grandes (espelho de components/pecas/DetalhesPedidoPeca.tsx do site)
// e o seletor do formulario (ate 4; camera ou galeria). As fotos escolhidas sobem DEPOIS de criar a cotacao, pela rota
// /api/pecas/foto (o servidor tira EXIF/GPS) - components/pecas/api.ts enviarFotoPeca.
import { useState } from 'react';
import { Image, Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { avisar } from '../../lib/confirmar';
import { FOTOS_POR_COTACAO } from '../../lib/pecas';
import { TextoTraduzido } from '../../lib/traducao';

export function DetalhesPeca({ observacao, fotos, traduzir = false }: { observacao?: string | null; fotos?: string[] | null; traduzir?: boolean }) {
  const [grande, setGrande] = useState<string | null>(null);
  if (!observacao && !(fotos && fotos.length)) return null;
  return (
    <View className="mt-2">
      {observacao ? <TextoTraduzido texto={observacao} ativo={traduzir} className="text-sm text-gray-700" /> : null}
      {fotos && fotos.length > 0 ? (
        <View className="flex-row flex-wrap gap-2 mt-2" testID="peca-fotos">
          {fotos.map((url) => (
            <Pressable key={url} onPress={() => setGrande(url)} accessibilityRole="imagebutton">
              <Image source={{ uri: url }} style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: '#f3f4f6' }} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {grande ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setGrande(null)}>
          <Pressable className="flex-1 bg-black/90 items-center justify-center" onPress={() => setGrande(null)}>
            <Image source={{ uri: grande }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

/** seletor de ate 4 fotos (uri locais) */
export function SeletorFotos({ fotos, setFotos }: { fotos: string[]; setFotos: (f: string[]) => void }) {
  const { t } = useTranslation();
  const cabe = FOTOS_POR_COTACAO - fotos.length;
  const juntar = (uris: string[]) => setFotos([...fotos, ...uris].slice(0, FOTOS_POR_COTACAO));
  const camera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') { avisar(t('emergencia.cameraNegadaTitulo'), t('pecasApp.cameraNegada')); return; }
    const r = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!r.canceled) juntar(r.assets.map((a) => a.uri));
  };
  const galeria = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ quality: 0.7, allowsMultipleSelection: true, selectionLimit: Math.max(1, cabe), preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible });
    if (!r.canceled) juntar(r.assets.map((a) => a.uri));
  };
  return (
    <View className="mb-3">
      <Text className="text-sm font-medium text-gray-700 mb-1">{t('pecasApp.fotosLabel')}</Text>
      <View className="flex-row flex-wrap gap-2">
        {fotos.map((uri, i) => (
          <View key={uri}>
            <Image source={{ uri }} style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: '#f3f4f6' }} />
            <Pressable onPress={() => setFotos(fotos.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={t('pedidoSemConta.removerFoto')}
              className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-gray-800 items-center justify-center" hitSlop={6}>
              <Ionicons name="close" size={16} color="#fff" />
            </Pressable>
          </View>
        ))}
      </View>
      {cabe > 0 ? (
        <View className="flex-row gap-2 mt-2">
          <Pressable onPress={camera} testID="peca-foto-camera" accessibilityRole="button" className="flex-row items-center gap-1.5 rounded-xl border border-gray-300 px-3" style={{ minHeight: 44 }}>
            <Ionicons name="camera-outline" size={18} color="#374151" /><Text className="text-sm text-gray-800">{t('acompanhamento.fotosCamera')}</Text>
          </Pressable>
          <Pressable onPress={galeria} testID="peca-foto-galeria" accessibilityRole="button" className="flex-row items-center gap-1.5 rounded-xl border border-gray-300 px-3" style={{ minHeight: 44 }}>
            <Ionicons name="images-outline" size={18} color="#374151" /><Text className="text-sm text-gray-800">{t('acompanhamento.fotosGaleria')}</Text>
          </Pressable>
        </View>
      ) : null}
      <Text className="text-xs text-gray-500 mt-1">{t('pecasApp.fotosAjuda')}{fotos.length ? ` (${fotos.length})` : ''}</Text>
    </View>
  );
}
