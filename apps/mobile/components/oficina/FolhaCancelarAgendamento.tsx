import { useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../lib/api';
import { mensagemErroPosAceite } from '../../lib/erro-pos-aceite';
import { confirmar } from '../../lib/confirmar';
import { MOTIVO_MIN } from '../../lib/pos-aceite';
import TextoLongo from '../TextoLongo';

// "Cancelar agendamento" pela oficina, antes do check-in (P2, 28/11) - mesma rota do site (AcoesAgendamento):
// POST /api/agenda/[id]/cancelar com a justificativa (>= MOTIVO_MIN). O servidor (lib/mudanca-data.ts
// cancelarAgendamento) reabre o pedido, devolve ao cliente os orcamentos das outras oficinas recusados no aceite e
// ainda validos, e avisa o cliente (aviso, linha no chat, e-mail com o .ics que tira o evento do calendario).
export default function FolhaCancelarAgendamento({ agendaId, aoFechar, aoFeito }: {
  agendaId: string;
  aoFechar: () => void;
  aoFeito: (orcamentosDeVolta: number) => void;
}) {
  const { t } = useTranslation();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const travado = useRef(false);

  const enviar = async () => {
    if (travado.current) return;
    travado.current = true; setEnviando(true);
    try {
      const d = await apiFetch(`/api/agenda/${agendaId}/cancelar`, { method: 'POST', body: JSON.stringify({ motivo: motivo.trim() }) });
      aoFeito(Number(d?.orcamentosDeVolta) || 0);
    } catch (err) {
      setErro(mensagemErroPosAceite(err));
      travado.current = false;
    } finally {
      setEnviando(false);
    }
  };
  const pedirConfirmacao = () => {
    Keyboard.dismiss();
    setErro('');
    if (motivo.trim().length < MOTIVO_MIN) { setErro(t('posAceite.md_motivoCurto')); return; }
    confirmar(t('posAceite.confirmarCancelarTitulo'), t('posAceite.md_cancelarTexto'), [
      { text: t('posAceite.md_voltar'), style: 'cancel' },
      { text: t('posAceite.md_cancelarAgendamento'), style: 'destructive', onPress: enviar },
    ]);
  };

  return (
    <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3" testID="form-cancelar">
      <Text className="text-base font-semibold text-gray-900">{t('posAceite.md_cancelarAgendamento')}</Text>
      <Text className="text-sm text-gray-700 mt-1">{t('posAceite.md_cancelarTexto')}</Text>
      <Text className="text-sm font-medium text-gray-700 mt-3 mb-1">{t('posAceite.md_motivo')}</Text>
      <TextoLongo value={motivo} onChangeText={setMotivo} placeholder={t('posAceite.md_motivoPlaceholder')} multiline maxLength={500} testID="cancelar-motivo"
        className="border border-gray-300 rounded-lg px-3 py-2 text-[16px] bg-white min-h-[64px]" textAlignVertical="top" />
      {erro ? <Text accessibilityRole="alert" className="text-sm text-red-700 mt-2" testID="cancelar-erro">{erro}</Text> : null}
      <View className="flex-row flex-wrap gap-2 mt-3">
        <Pressable onPress={pedirConfirmacao} disabled={enviando} accessibilityRole="button" testID="cancelar-enviar"
          className="flex-1 bg-red-600 rounded-xl min-h-[48px] items-center justify-center px-3" style={{ opacity: enviando ? 0.6 : 1 }}>
          {enviando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold text-center">{t('posAceite.md_cancelarAgendamento')}</Text>}
        </Pressable>
        <Pressable onPress={aoFechar} disabled={enviando} accessibilityRole="button" testID="cancelar-voltar" className="border border-gray-300 bg-white rounded-xl min-h-[48px] items-center justify-center px-4">
          <Text className="text-gray-700 font-medium">{t('posAceite.md_voltar')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
