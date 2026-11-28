import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { atribuirMecanico, nomeFuncionario } from '../../lib/servico-api';
import { textoDoResultado, ErroFolha } from './FolhaBase';

// Mecanico do carro no servico (P1): mostra quem esta; a DONA troca ou tira (/api/servico acao 'atribuir' - o
// servidor so aceita dela, P0). Os outros so veem o nome. Reservas de posto e o Quadro ficam no site.
export default function TrocarMecanico({ eventoId, funcionarioId, funcionarios, podeTrocar, aoMudar }: {
  eventoId: string; funcionarioId?: string | null; funcionarios: any[]; podeTrocar: boolean; aoMudar: () => void;
}) {
  const { t } = useTranslation();
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const atual = funcionarios.find((f) => f.id === funcionarioId);
  const escolher = async (id: string | null) => {
    if (ocupado) return;
    if ((id || null) === (funcionarioId || null)) { setAberto(false); return; }
    setOcupado(true); setErro(null);
    const r = await atribuirMecanico(eventoId, id);
    setOcupado(false);
    const txt = textoDoResultado(t, r);
    if (txt) { setErro(txt); return; }
    setAberto(false); aoMudar();
  };
  return (
    <View className="mt-4 bg-white rounded-xl border border-gray-200 p-4" testID="mecanico-do-carro">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text className="font-semibold text-gray-900">{t('servico.mecanicoTitulo')}</Text>
          <Text className="text-gray-700" testID="mecanico-atual">{atual ? nomeFuncionario(atual) : funcionarioId ? '—' : t('servico.semMecanico')}</Text>
        </View>
        {podeTrocar && funcionarios.length > 0 ? (
          <Pressable onPress={() => setAberto(!aberto)} accessibilityRole="button" accessibilityState={{ expanded: aberto }} testID="trocar-mecanico" className="border border-primary-600 rounded-lg px-3 py-2 min-h-[44px] justify-center">
            <Text className="text-primary-700 font-semibold">{t('servico.trocarMecanico')}</Text>
          </Pressable>
        ) : null}
      </View>
      {aberto ? (
        <View className="mt-3" accessibilityRole="radiogroup">
          {[{ id: '', nome: t('servico.ninguemAinda') }, ...funcionarios.map((f) => ({ id: f.id as string, nome: nomeFuncionario(f) || '—' }))].map((f) => {
            const ativo = (funcionarioId || '') === f.id;
            return (
              <Pressable key={f.id || 'sem'} onPress={() => escolher(f.id || null)} disabled={ocupado} accessibilityRole="radio" accessibilityState={{ checked: ativo, disabled: ocupado }} testID={`atribuir-${f.id || 'sem'}`}
                className="flex-row items-center gap-3 py-2.5">
                <Ionicons name={ativo ? 'radio-button-on' : 'radio-button-off'} size={22} color={ativo ? '#2563eb' : '#9ca3af'} />
                <Text className="text-gray-800 flex-1">{f.nome}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <ErroFolha texto={erro} />
    </View>
  );
}
