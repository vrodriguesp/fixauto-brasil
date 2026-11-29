import { useRef, type ReactNode } from 'react';
import { Modal, View, Text, Pressable, ScrollView, Platform, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Resultado } from '../../lib/hoje-blocos';
import { useAlturaTecladoNaModal } from '../../lib/teclado-modal';
import TextoLongo from '../TextoLongo';

// Folha de baixo das acoes do carro (Chegou, Etapa, Entregar, Nao veio) - P1, 28/11. Mesmo desenho da folha do
// Hoje do site (titulo + carro + fechar; tocar fora fecha). Nunca fecha sozinha no meio de uma gravacao.
// Teclado (I-90/H1, reteste 28/11; ponto 1 do dono): com o teclado FIXO do Android a folha ficava atras dele
// (KeyboardAvoidingView sem behavior no Android, dentro do Modal). Agora a folha sobe a altura do teclado
// (lib/teclado-modal.ts), encolhe se faltar espaco (a lista rola) e, ao abrir o teclado, rola ate o fim: a
// observacao e o botao de confirmar ficam sempre no fim da folha, acima do teclado.
export default function FolhaBase({ visivel, titulo, subtitulo, aoFechar, ocupado, children, testID }: {
  visivel: boolean; titulo: string; subtitulo?: string; aoFechar: () => void; ocupado?: boolean; children: ReactNode; testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const fechar = () => { if (!ocupado) aoFechar(); };
  const rolagem = useRef<ScrollView>(null);
  const teclado = useAlturaTecladoNaModal(visivel, () => rolagem.current?.scrollToEnd({ animated: true }));
  return (
    <Modal visible={visivel} transparent animationType={Platform.OS === 'web' ? 'none' : 'slide'} onRequestClose={fechar}>
      <View className="flex-1" style={{ paddingTop: insets.top, paddingBottom: teclado }}>
        <Pressable className="flex-1 bg-black/30" onPress={fechar} accessibilityLabel={t('servico.fechar')} />
        <View className="bg-white rounded-t-2xl px-5 pt-4" style={{ paddingBottom: teclado ? 12 : insets.bottom + 16, maxHeight: '90%', flexShrink: 1 }} accessibilityViewIsModal testID={testID}>
          <View className="flex-row items-start justify-between gap-3 mb-3">
            <View className="flex-1">
              <Text className="text-lg font-semibold text-gray-900" accessibilityRole="header">{titulo}</Text>
              {subtitulo ? <Text className="text-sm text-gray-600">{subtitulo}</Text> : null}
            </View>
            <Pressable onPress={fechar} accessibilityRole="button" accessibilityLabel={t('servico.fechar')} testID="folha-fechar" className="min-w-[44px] min-h-[44px] items-center justify-center -m-2">
              <Text className="text-xl text-gray-500">✕</Text>
            </Pressable>
          </View>
          <ScrollView ref={rolagem} keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14 }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** botao grande da folha (48 px), primario ou de alerta */
export function BotaoFolha({ texto, aoTocar, desativado, cor = 'primario', testID }: { texto: string; aoTocar: () => void; desativado?: boolean; cor?: 'primario' | 'laranja'; testID?: string }) {
  return (
    <Pressable onPress={aoTocar} disabled={desativado} accessibilityRole="button" accessibilityState={{ disabled: !!desativado }} testID={testID}
      className={`rounded-xl min-h-[48px] items-center justify-center px-4 ${cor === 'laranja' ? 'bg-orange-600' : 'bg-primary-600'}`} style={{ opacity: desativado ? 0.5 : 1 }}>
      <Text className="text-white font-semibold text-base">{texto}</Text>
    </Pressable>
  );
}

/** grade de opcoes (mecanico, posto) em 2 colunas */
export function OpcoesFolha({ legenda, opcoes, valor, aoEscolher, prefixoTestID }: { legenda: string; opcoes: { id: string; nome: string }[]; valor: string; aoEscolher: (id: string) => void; prefixoTestID: string }) {
  return (
    <View accessibilityRole="radiogroup">
      <Text className="mb-2 text-sm font-medium text-gray-700">{legenda}</Text>
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {opcoes.map((o) => {
          const ativo = valor === o.id;
          return (
            <Pressable key={o.id || 'sem'} onPress={() => aoEscolher(o.id)} accessibilityRole="radio" accessibilityState={{ checked: ativo }} testID={`${prefixoTestID}-${o.id || 'sem'}`}
              className={`min-h-[48px] rounded-lg border px-3 items-center justify-center ${ativo ? 'border-primary-600 bg-primary-50' : 'border-gray-300'}`} style={{ flexBasis: '47%', flexGrow: 1 }}>
              <Text className={`text-sm text-center ${ativo ? 'font-semibold text-primary-800' : 'text-gray-800'}`}>{o.nome}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** resposta da rota -> texto da tela (null = deu certo) */
export function textoDoResultado(t: (k: string) => string, r: Resultado): string | null {
  switch (r) {
    case 'ok': case 'repetida': return null;
    case 'conflitoPosto': return t('servico.postoOcupado');
    case 'janela': return t('servico.erroJanela');
    case 'jaFeito': return t('erros.CHECKIN_JA_FEITO');
    case 'semCheckin': return t('erros.SEM_CHECKIN');
    case 'naoEmServico': return t('erros.NAO_EM_SERVICO');
    case 'naoAgendado': return t('erros.NAO_AGENDADO');
    case 'semAcesso': return t('erros.SEM_ACESSO');
    case 'sessao': return t('fixApp.sessaoExpirada');
    case 'semRede': return t('common.semConexao');
    default: return t('servico.erroSalvar');
  }
}

/** campo "Observacao (opcional)" (500 letras, como o servidor corta) */
export function CampoObservacao({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const { t } = useTranslation();
  return (
    <View>
      <Text className="text-sm text-gray-700 mb-1">{t('servico.observacaoOpcional')}</Text>
      <TextoLongo value={valor} onChangeText={aoMudar} maxLength={500} multiline testID="folha-observacao"
        className="border border-gray-300 rounded-xl px-3 py-2 text-[16px]" style={{ minHeight: 48 }} />
    </View>
  );
}

/** linha de erro da folha */
export function ErroFolha({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return <Text accessibilityRole="alert" className="text-sm text-red-700" testID="folha-erro">{texto}</Text>;
}
