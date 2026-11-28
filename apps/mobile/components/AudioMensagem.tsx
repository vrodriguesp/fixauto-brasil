import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { supabase } from '../lib/supabase';
import { apiFetch } from '../lib/api';
import { estadoTranscricao } from '../lib/ia';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Caminho no espaco privado a partir do endereco gravado na mensagem
// (.../storage/v1/object/public/damage-photos/audio/...)
const caminhoPrivado = (url: string) => {
  const m = url.match(/\/damage-photos\/(.+?)(\?|$)/);
  return m ? decodeURIComponent(m[1]) : null;
};

// Audio da conversa (antes o app mostrava so "[Audio]"): toca pelo link
// temporario do espaco privado e mostra a transcricao quando existe.
// Sem transcricao: botao "Transcrever" (28/11, = AudioMessage do site), mesma rota /api/transcrever-audio (so quem
// participa da conversa; 30 por hora; transcricao pronta volta do banco sem custo; fila de modelos do Gemini).
export default function AudioMensagem({ url, duracao, transcricao, transcricaoStatus, mensagemId, minha }: {
  url: string;
  duracao?: number | null;
  transcricao?: string | null;
  transcricaoStatus?: string | null;
  mensagemId?: string;
  minha: boolean;
}) {
  const { t } = useTranslation();
  const [texto, setTexto] = useState<string | null>(transcricao || null);
  const [statusTr, setStatusTr] = useState<string | null | undefined>(transcricaoStatus);
  const [pedindo, setPedindo] = useState(false);
  // a transcricao pode chegar depois pelo canal (UPDATE da mensagem)
  useEffect(() => { if (transcricao) { setTexto(transcricao); setStatusTr(transcricaoStatus || 'concluida'); } }, [transcricao, transcricaoStatus]);
  const transcrever = async () => {
    if (!mensagemId || pedindo) return;
    setPedindo(true);
    try {
      const d = await apiFetch('/api/transcrever-audio', { method: 'POST', body: JSON.stringify({ mensagemId }) });
      if (d?.transcricao) { setTexto(d.transcricao); setStatusTr('concluida'); } else setStatusTr('erro');
    } catch {
      setStatusTr('erro');
    }
    setPedindo(false);
  };
  const estadoTr = estadoTranscricao(texto, statusTr, pedindo);
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'erro'>('carregando');

  useEffect(() => {
    let vivo = true;
    const caminho = caminhoPrivado(url);
    (caminho
      ? supabase.storage.from('damage-photos').createSignedUrl(caminho, 3600).then(({ data }) => data?.signedUrl || null)
      : Promise.resolve(url)
    ).then((assinada) => {
      if (!vivo) return;
      if (!assinada) { setEstado('erro'); return; }
      player.replace({ uri: assinada });
      setEstado('pronto');
    }).catch(() => vivo && setEstado('erro'));
    return () => { vivo = false; };
  }, [url, player]);

  // terminou: volta ao inicio para poder ouvir de novo
  useEffect(() => {
    if (status.didJustFinish) player.seekTo(0).catch(() => {});
  }, [status.didJustFinish, player]);

  const cor = minha ? '#fff' : '#2563eb';
  const total = duracao || 0;
  return (
    <View style={{ minWidth: 180 }}>
      <View className="flex-row items-center gap-3">
        {estado === 'carregando' ? (
          <ActivityIndicator color={cor} />
        ) : (
          <Pressable
            onPress={() => (status.playing ? player.pause() : player.play())}
            disabled={estado === 'erro'}
            accessibilityRole="button"
            accessibilityLabel={status.playing ? t('mensagens.pausar') : t('mensagens.ouvir')}
            hitSlop={8}
          >
            <Ionicons name={status.playing ? 'pause-circle' : 'play-circle'} size={34} color={estado === 'erro' ? '#9ca3af' : cor} />
          </Pressable>
        )}
        <Text className={minha ? 'text-white' : 'text-gray-700'}>
          {estado === 'erro' ? t('mensagens.audioIndisponivel') : `${mmss(status.currentTime || 0)} / ${mmss(total)}`}
        </Text>
      </View>
      {estadoTr === 'pronta' && texto ? <Text testID="audio-transcricao" className={`text-xs mt-1 italic ${minha ? 'text-primary-100' : 'text-gray-500'}`}>“{texto}”</Text>
        : !mensagemId ? null
        : estadoTr === 'processando' ? (
          <View className="flex-row items-center gap-1.5 mt-1"><ActivityIndicator size="small" color={cor} /><Text className={`text-[11px] ${minha ? 'text-primary-100' : 'text-gray-500'}`}>{t('iaApp.au_transcribing')}</Text></View>
        ) : (
          <Pressable onPress={transcrever} accessibilityRole="button" hitSlop={8} testID="audio-transcrever" className="mt-1 self-start py-1">
            <Text className={`text-[11px] underline ${minha ? 'text-primary-100' : 'text-gray-600'}`}>{estadoTr === 'erro' ? t('iaApp.au_errorRetry') : t('iaApp.au_transcribe')}</Text>
          </Pressable>
        )}
    </View>
  );
}
