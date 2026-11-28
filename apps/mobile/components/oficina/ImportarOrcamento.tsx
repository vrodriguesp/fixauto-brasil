import { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../../lib/supabase';
import { API_BASE_URL } from '../../lib/api';
import { arquivoDaFoto } from '../../lib/anexo';
import { confirmar } from '../../lib/confirmar';
import { estadoDaLeitura, tipoDoArquivo, extensaoDoTipo, MAX_DOCUMENTO, type DocumentoLido, type EstadoLeitura } from '../../lib/ia';

// "Ja tem o orcamento pronto noutro sistema?" no formulario do orcamento do app (28/11): espelho do cartao do site
// (oficina/orcamento/[id]/page.tsx, lerDocumento), mesma rota /api/ler-orcamento (multipart, token no header).
// A IA so PREENCHE: a oficina confere e envia. O app tira a foto ou escolhe da galeria (PDF: pelo site - o binario
// atual nao tem seletor de documentos). Limites na rota: 20 leituras por hora, 10 MB, fila de modelos do Gemini.
export default function ImportarOrcamento({ aoLer }: { aoLer: (d: DocumentoLido) => void }) {
  const { t, i18n } = useTranslation();
  const [estado, setEstado] = useState<EstadoLeitura>('');
  const [nome, setNome] = useState('');

  const ler = async (a: ImagePicker.ImagePickerAsset) => {
    if (a.fileSize && a.fileSize > MAX_DOCUMENTO) { setEstado('grande'); return; }
    setEstado('lendo');
    const tipo = tipoDoArquivo(a.uri, a.mimeType);
    const nomeArq = a.fileName || `orcamento.${extensaoDoTipo(tipo)}`;
    setNome(nomeArq);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const form = new FormData();
      form.append('arquivo', await arquivoDaFoto(a.uri), nomeArq);
      form.append('idioma', i18n.language);
      // nunca fica "lendo" para sempre: o servidor responde em ate ~50 s (prazo do Gemini), aqui 70 s como no site
      const ctl = new AbortController();
      const prazo = setTimeout(() => ctl.abort(), 70_000);
      const r = await fetch(`${API_BASE_URL}/api/ler-orcamento`, {
        method: 'POST', body: form, signal: ctl.signal,
        headers: { 'x-bipfix-origem': 'app', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      }).finally(() => clearTimeout(prazo));
      const d = await r.json().catch(() => ({}));
      const e = estadoDaLeitura(r.status, d?.codigo);
      if (e === 'ok' && Array.isArray(d?.itens) && d.itens.length) aoLer(d as DocumentoLido);
      setEstado(e === 'ok' && !(Array.isArray(d?.itens) && d.itens.length) ? 'erro' : e);
    } catch {
      setEstado('erro');
    }
  };

  const camera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      confirmar(t('emergencia.cameraNegadaTitulo'), t('emergencia.cameraNegadaTexto'), [
        { text: t('common.cancelar'), style: 'cancel' },
        { text: t('emergencia.abrirAjustes'), onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    // qualidade 0.85 como a compressao do site (2400 px): texto pequeno do orcamento continua legivel
    const r = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (!r.canceled && r.assets[0]) await ler(r.assets[0]);
  };
  const galeria = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ quality: 0.85, mediaTypes: ['images'], preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible });
    if (!r.canceled && r.assets[0]) await ler(r.assets[0]);
  };

  const lendo = estado === 'lendo';
  return (
    <View className="bg-white rounded-xl border-2 border-dashed border-primary-200 p-3 mb-4" testID="importar-orcamento">
      <Text className="text-base font-semibold text-gray-900 mb-1">{t('iaApp.orc_importarTitulo')}</Text>
      <Text className="text-sm text-gray-600 mb-3">{t('iaApp.orc_importarTextoApp')}</Text>
      <View className="flex-row flex-wrap gap-2">
        <Pressable onPress={camera} disabled={lendo} accessibilityRole="button" testID="importar-foto"
          className="border border-gray-300 bg-white rounded-xl px-3 min-h-[44px] items-center justify-center" style={{ opacity: lendo ? 0.5 : 1 }}>
          <Text className="text-gray-800 font-medium">📷 {t('iaApp.orc_importarFoto')}</Text>
        </Pressable>
        <Pressable onPress={galeria} disabled={lendo} accessibilityRole="button" testID="importar-galeria"
          className="border border-gray-300 bg-white rounded-xl px-3 min-h-[44px] items-center justify-center" style={{ opacity: lendo ? 0.5 : 1 }}>
          <Text className="text-gray-800 font-medium">🖼️ {t('iaApp.orc_importarGaleria')}</Text>
        </Pressable>
      </View>
      {lendo ? <View className="flex-row items-center gap-2 mt-2"><ActivityIndicator color="#2563eb" /><Text className="text-sm text-primary-700">{t('iaApp.orc_importarLendo')}</Text></View> : null}
      {nome && estado !== '' ? <Text className="text-xs text-gray-500 mt-2" numberOfLines={1}>{nome}</Text> : null}
      {estado === 'ok' ? <Text testID="importar-ok" className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 mt-2">{t('iaApp.orc_importarConfira')}</Text> : null}
      {estado === 'erro' ? <Text accessibilityRole="alert" testID="importar-erro" className="text-sm text-red-700 mt-2">{t('iaApp.orc_importarErro')}</Text> : null}
      {estado === 'ocupada' ? <Text accessibilityRole="alert" testID="importar-ocupada" className="text-sm text-red-700 mt-2">{t('iaApp.orc_importarOcupada')}</Text> : null}
      {estado === 'grande' ? <Text accessibilityRole="alert" testID="importar-grande" className="text-sm text-red-700 mt-2">{t('iaApp.orc_importarGrande')}</Text> : null}
    </View>
  );
}
