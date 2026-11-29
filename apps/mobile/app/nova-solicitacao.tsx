import { type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import RolagemTeclado from '../components/RolagemTeclado';
import { useFolgaEndereco } from '../lib/folga-endereco';
import IconeServico from '../components/IconeServico';
import PreferenciaHorarioMotorista from '../components/PreferenciaHorarioMotorista';
import { useCallback, useEffect, useState, useRef } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, Image, Linking, Keyboard } from 'react-native';
import { confirmar, avisar } from '../lib/confirmar';
import { useTranslation } from 'react-i18next';
import { router, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TIPOS_SERVICO, URGENCIAS, FOTOS_POR_PEDIDO } from '@fixauto/shared';
import { rotuloTipoMotorista } from '../lib/tipo-servico';
import type { Veiculo } from '@fixauto/shared';
import { useAuth } from '../lib/auth-context';
import { supabase } from '../lib/supabase';
import { API_BASE_URL, apiFetch } from '../lib/api';
import { fetchComPrazo } from '../lib/rede';
import { mensagemErro, ErroUsuario } from '../lib/erro';
import EnderecoAutocomplete from '../components/EnderecoAutocomplete';
import OpcaoCartao from '../components/OpcaoCartao';
import { obterPosicao, permissaoLocal, useLocalizacaoAoVoltar } from '../lib/posicao';
import { arquivoDaFoto } from '../lib/anexo';
import { useAvaliacaoPendente } from '../components/AvaliacaoPendente';
import TextoLongo from '../components/TextoLongo';


export default function NovaSolicitacaoScreen() {
  const { t } = useTranslation();
  // campo de endereco: ao focar, a tela rola para ele ficar no alto e as sugestoes aparecerem acima do teclado
  const rolagem = useRef<KeyboardAwareScrollViewRef>(null);
  // sugestoes do endereco abertas: a biblioteca do teclado deixa o espaco delas acima do teclado (28/11)
  // folga do teclado com as sugestoes do endereco, limitada pela tela (I-161/I-163: o campo nao sobe para tras do cabecalho)
  const folgaEnd = useFolgaEndereco(rolagem);
  // Android ponta a ponta: a barra do sistema cobria o botao Enviar (teste do dono 26/10)
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // servico entregue sem avaliacao: avaliar antes de pedir de novo (como no Uber)
  const [versaoAval, setVersaoAval] = useState(0);
  const avaliacaoPendente = useAvaliacaoPendente(versaoAval);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [veiculoId, setVeiculoId] = useState('');
  const [tipo, setTipo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [urgencia, setUrgencia] = useState('media');
  const [fotos, setFotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [endereco, setEndereco] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [pais, setPais] = useState<string | null>(null);
  const [buscandoLocal, setBuscandoLocal] = useState(false);
  const [enviando, setEnviando] = useState(false);
  // id do pedido enviado (a tela de sucesso pergunta a preferencia de dia/turno - B09)
  const [enviado, setEnviado] = useState<string | null>(null);
  // B2: o que falta para enviar, dito na tela (como o site), em vez do botao parado sem resposta
  const [faltando, setFaltando] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      supabase.from('veiculos').select('*').eq('profile_id', user.id).then(({ data }) => {
        const lista = ((data as Veiculo[]) || []).filter((v) => v.fipe_marca);
        setVeiculos(lista);
        // B2 (teste Safari 29/11): com UM carro so, ele ja vem escolhido (antes "Enviar" nao fazia nada e nao dizia por que)
        if (lista.length === 1) setVeiculoId((atual) => atual || lista[0].id);
      });
    }, [user])
  );

  const buscarLocal = async () => {
    setBuscandoLocal(true);
    try {
      const { status } = await permissaoLocal(true);
      if (status !== 'granted') return;
      const pos = await obterPosicao();
      setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      const res = await fetchComPrazo(`${API_BASE_URL}/api/geocode?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`);
      const data = await res.json();
      // nao apaga um endereco que a pessoa ja digitou
      if (data.cidade) setEndereco((atual) => atual || [data.cidade, data.estado, data.pais].filter(Boolean).join(', '));
      if (data.paisCodigo) setPais(data.paisCodigo);
    } catch {
      // Localização indisponível (GPS desligado, indoors, timeout) - o
      // campo de endereço continua editável manualmente, sem bloquear o
      // fluxo nem precisar de Alert (falha silenciosa e recuperável).
    } finally {
      setBuscandoLocal(false);
    }
  };
  useEffect(() => {
    buscarLocal();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // permitiu a localizacao nos Ajustes e voltou: busca sozinha (teste do dono 31/10)
  useLocalizacaoAoVoltar(!coords && !buscandoLocal, () => { buscarLocal(); });

  // camera (so a galeria nao bastava - teste do dono 26/10); mesma regra da emergencia
  const handleCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      confirmar(t('emergencia.cameraNegadaTitulo'), t('emergencia.cameraNegadaTexto'), [
        { text: t('common.cancelar'), style: 'cancel' },
        { text: t('emergencia.abrirAjustes'), onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!result.canceled) setFotos((prev) => [...prev, ...result.assets]);
  };

  const handleFoto = async () => {
    // o seletor de fotos do sistema nao precisa de permissao (iOS 14+, Android
    // 13+); pedir antes bloqueava a galeria no Android antigo (auditoria L2)
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.7, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible, allowsMultipleSelection: true });
    if (!result.canceled) setFotos((prev) => [...prev, ...result.assets]);
  };

  const handleEnviar = async () => {
    Keyboard.dismiss();
    if (!user || !veiculoId || !tipo || !endereco) return;
    setEnviando(true);
    try {
      let finalCoords = coords;
      if (!finalCoords) {
        const res = await fetchComPrazo(`${API_BASE_URL}/api/geocode?q=${encodeURIComponent(endereco)}`).catch(() => null);
        const data = res ? await res.json().catch(() => ({})) : {};
        if (data.latitude && data.longitude) finalCoords = { lat: data.latitude, lon: data.longitude };
      }
      // sem coordenadas nao cria o pedido (antes ia com Sao Paulo e as oficinas
      // erradas eram avisadas - auditoria E1); igual ao fluxo do acidente
      if (!finalCoords) throw new ErroUsuario(t('emergencia.erroLocalizacao'));

      const { data: sol, error } = await supabase
        .from('solicitacoes')
        .insert({
          cliente_id: user.id,
          veiculo_id: veiculoId,
          tipo,
          descricao: descricao || t(`novaSolicitacao.passoServico`),
          urgencia,
          latitude: finalCoords.lat,
          longitude: finalCoords.lon,
          endereco,
          pais,
        })
        .select()
        .single();

      // banco recusou por avaliacao pendente: mostra o aviso para avaliar
      if (error && /row-level security/i.test(error.message || '')) { setVersaoAval((v) => v + 1); return; }
      if (error || !sol) throw error || new Error('solicitacao nao criada');

      // fotos pelo servidor (19/11; mesma rota das fotos adicionadas, origem=criacao): reencode sem
      // EXIF/GPS, lado maior 1600 px. Uma chamada por foto: uma foto ruim nao derruba as outras.
      if (fotos.length > 0) {
        const { data: { session } } = await supabase.auth.getSession();
        for (const [i, foto] of fotos.slice(0, FOTOS_POR_PEDIDO).entries()) {
          try {
            const form = new FormData();
            form.append('fotos', await arquivoDaFoto(foto.uri), `foto-${i}.jpg`);
            form.append('origem', 'criacao');
            await fetch(`${API_BASE_URL}/api/solicitacoes/${sol.id}/fotos`, {
              method: 'POST', body: form,
              headers: { 'x-bipfix-origem': 'app', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
            });
          } catch { /* segue com as outras fotos (antes: continue no erro do upload) */ }
        }
      }

      // aviso as oficinas do raio e ao admin: no servidor (antes o celular
      // avisava uma a uma todas as oficinas ativas - auditoria E9)
      apiFetch('/api/pedido-criado', { method: 'POST', body: JSON.stringify({ solicitacaoId: sol.id }) }).catch(() => {});

      setEnviado(sol.id);
    } catch (e) {
      avisar(t('common.erroGenerico'), mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  };

  if (enviado) {
    return (
      <ScrollView className="flex-1 bg-white" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, paddingBottom: 24 + insets.bottom }}>
        <Text className="text-xl font-bold text-gray-900 mb-2 text-center">{t('novaSolicitacao.sucessoTitulo')}</Text>
        <Text className="text-gray-600 text-center mb-6">{t('novaSolicitacao.sucessoTexto')}</Text>
        {/* B09 (reteste 28/11): a mesma pergunta opcional do site depois do envio */}
        <View className="self-stretch mb-6"><PreferenciaHorarioMotorista solicitacaoId={enviado} modo="sucesso" urgencia={urgencia} /></View>
        <Pressable onPress={() => router.replace('/(tabs)')} className="bg-primary-600 rounded-lg px-6 py-3 min-h-[48px] justify-center">
          <Text className="text-white font-semibold">{t('tabs.inicio')}</Text>
        </Pressable>
      </ScrollView>
    );
  }

  if (avaliacaoPendente === undefined) {
    return (
      <View className="flex-1 bg-white items-center justify-center">
        <ActivityIndicator color="#2563eb" />
      </View>
    );
  }
  if (avaliacaoPendente) {
    return (
      <View className="flex-1 bg-white items-center justify-center px-6">
        <Text className="text-4xl mb-3">⭐</Text>
        <Text className="text-xl font-bold text-gray-900 mb-2 text-center">{t('avaliacao.pendenteTitulo', { oficina: avaliacaoPendente.oficina })}</Text>
        <Text className="text-gray-600 text-center mb-8">{t('avaliacao.bloqueio')}</Text>
        <Pressable onPress={() => router.replace(`/solicitacao/${avaliacaoPendente.solicitacaoId}`)} accessibilityRole="button" className="bg-primary-600 rounded-lg px-6 py-3 mb-3 w-full items-center">
          <Text className="text-white font-semibold">{t('avaliacao.avaliarAgora')}</Text>
        </Pressable>
        <Pressable onPress={() => router.replace('/emergencia')} accessibilityRole="button" className="bg-red-600 rounded-lg px-6 py-3 w-full items-center">
          <Text className="text-white font-semibold">{t('dashboard.emergenciaBotao')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <RolagemTeclado bottomOffset={folgaEnd.folga} onScroll={folgaEnd.aoRolar} keyboardDismissMode="on-drag" ref={rolagem} className="flex-1 bg-white px-4 pt-4" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom }}>

      {/* o problema primeiro, depois o carro (auditoria 10/10, B3) */}
      <Text className="text-sm font-medium text-gray-700 mb-2">{t('novaSolicitacao.passoServico')}</Text>
      <View className="flex-row flex-wrap gap-2 mb-6">
        {TIPOS_SERVICO.map((s) => (
          <Pressable
            key={s.value}
            onPress={() => setTipo(s.value)}
            className={`px-4 py-2 rounded-full border ${tipo === s.value ? 'bg-primary-600 border-primary-600' : 'border-gray-300'}`}
          >
            <Text className={tipo === s.value ? 'text-white' : 'text-gray-700'}><IconeServico tipo={s.value} icon={s.icon} tamanho={14} /> {rotuloTipoMotorista(t, s.value)}</Text>
          </Pressable>
        ))}
      </View>

      <Text className="text-sm font-medium text-gray-700 mb-1">{t('novaSolicitacao.passoSintomas')}</Text>
      <TextoLongo accessibilityLabel={t('novaSolicitacao.passoSintomas')}
        value={descricao}
        onChangeText={setDescricao}
        multiline
        numberOfLines={3}
        className="border border-gray-300 rounded-lg px-4 py-3 mb-6 text-[16px]"
        style={{ textAlignVertical: 'top' }}
      />

      <Text className="text-sm font-medium text-gray-700 mb-2">{t('novaSolicitacao.passoVeiculo')}</Text>
      {/* cartoes de largura total com radio (antes pilulas pequenas; teste do dono 31/10) */}
      <View accessibilityRole="radiogroup" className="mb-1">
        {veiculos.map((v) => (
          <OpcaoCartao
            key={v.id}
            selecionado={veiculoId === v.id}
            onPress={() => setVeiculoId(v.id)}
            icone="car-outline"
            titulo={v.fipe_marca ? `${v.fipe_marca} ${v.fipe_modelo}` : v.placa || t('veiculos.semDados')}
            subtitulo={v.fipe_marca ? [v.fipe_ano, v.placa].filter(Boolean).join(' · ') : null}
          />
        ))}
      </View>
      <Pressable onPress={() => router.push('/veiculo/novo')} accessibilityRole="button" hitSlop={8} className="mb-6 min-h-[44px] flex-row items-center gap-1">
        <Ionicons name="add-circle-outline" size={20} color="#0284c7" />
        <Text className="text-primary-600 font-medium">{t('novaSolicitacao.adicionarVeiculo')}</Text>
      </Pressable>

      <Text className="text-sm font-medium text-gray-700 mb-2">{t('novaSolicitacao.passoFotos')}</Text>
      <View className="flex-row flex-wrap gap-2 mb-2">
        {fotos.map((f, i) => (
          <Image key={i} source={{ uri: f.uri }} className="w-20 h-20 rounded-lg" />
        ))}
      </View>
      <View className="flex-row gap-2 mb-6">
        <Pressable onPress={handleCamera} accessibilityRole="button" className="flex-1 border border-gray-300 rounded-lg py-3 items-center flex-row justify-center gap-2">
          <Ionicons name="camera-outline" size={18} color="#374151" />
          <Text className="text-gray-700">{t('novaSolicitacao.camera')}</Text>
        </Pressable>
        <Pressable onPress={handleFoto} accessibilityRole="button" className="flex-1 border border-gray-300 rounded-lg py-3 items-center flex-row justify-center gap-2">
          <Ionicons name="images-outline" size={18} color="#374151" />
          <Text className="text-gray-700">{t('novaSolicitacao.galeria')}</Text>
        </Pressable>
      </View>

      <Text className="text-sm font-medium text-gray-700 mb-1">
        {t('novaSolicitacao.passoLocal')} {buscandoLocal && <ActivityIndicator size="small" color="#2563eb" />}
      </Text>
      <EnderecoAutocomplete
        aoSugestoes={folgaEnd.aoSugestoes} maxSugestoes={folgaEnd.maxSugestoes} rolarPor={folgaEnd.rolarPor}
        value={endereco}
        onChange={setEndereco}
        perto={coords}
        rotulo={t('novaSolicitacao.passoLocal')}
        placeholder={t('novaSolicitacao.enderecoPlaceholder')}
        onSelect={(s) => { setEndereco(s.rotulo); setCoords({ lat: s.latitude, lon: s.longitude }); if (s.paisCodigo) setPais(s.paisCodigo); }}
      />

      <Text className="text-sm font-medium text-gray-700 mb-2">{t('novaSolicitacao.passoUrgencia')}</Text>
      <View className="gap-2 mb-8">
        {URGENCIAS.map((u) => (
          <Pressable
            key={u.value}
            onPress={() => setUrgencia(u.value)}
            className={`border rounded-lg px-4 py-3 ${urgencia === u.value ? 'border-primary-600 bg-primary-50' : 'border-gray-200'}`}
          >
            <Text className="font-medium text-gray-900">{t(`constants.urgencias.${u.value}`)}</Text>
            <Text className="text-gray-500 text-sm">{t(`constants.urgencias.${u.value}Desc`)}</Text>
          </Pressable>
        ))}
      </View>

      {faltando.length ? (
        <Text accessibilityRole="alert" testID="nova-faltando" className="text-sm text-red-700 bg-red-50 rounded-lg p-3 mb-3">{t('fixApp.faltaPreencher', { campos: faltando.join(', ') })}</Text>
      ) : null}
      <Pressable
        onPress={() => {
          const falta = [!tipo && t('novaSolicitacao.passoServico'), !veiculoId && t('novaSolicitacao.passoVeiculo'), !endereco && t('novaSolicitacao.passoLocal')].filter(Boolean) as string[];
          setFaltando(falta);
          if (falta.length) return;
          handleEnviar();
        }}
        disabled={enviando}
        accessibilityRole="button"
        accessibilityState={{ disabled: enviando }}
        testID="nova-enviar"
        className="bg-primary-600 rounded-lg py-4 items-center mb-10"
        style={{ opacity: enviando || !veiculoId || !tipo || !endereco ? 0.5 : 1 }}
      >
        {enviando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold text-base">{t('novaSolicitacao.enviarSolicitacao')}</Text>}
      </Pressable>
    </RolagemTeclado>
  );
}
