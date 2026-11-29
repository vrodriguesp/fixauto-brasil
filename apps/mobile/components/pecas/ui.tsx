// P4 (28/11) - pecas pequenas de tela das pecas (botao, selo, opcao, campo, caixa de erro). So as telas de pecas usam.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import TextoLongo from '../TextoLongo';

type TipoBotao = 'primario' | 'secundario' | 'perigo' | 'perigoClaro' | 'aviso';
const FUNDO: Record<TipoBotao, string> = {
  primario: 'bg-primary-600 border-primary-600',
  secundario: 'bg-white border-gray-300',
  perigo: 'bg-red-600 border-red-600',
  perigoClaro: 'bg-white border-red-200',
  aviso: 'bg-amber-50 border-amber-300',
};
const LETRA: Record<TipoBotao, string> = { primario: 'text-white', secundario: 'text-gray-800', perigo: 'text-white', perigoClaro: 'text-red-700', aviso: 'text-amber-900' };

export function Botao({ texto, onPress, tipo = 'primario', desativado, carregando, testID, icone, cheio }: {
  texto: string; onPress: () => void; tipo?: TipoBotao; desativado?: boolean; carregando?: boolean; testID?: string; icone?: keyof typeof Ionicons.glyphMap; cheio?: boolean;
}) {
  const off = !!desativado || !!carregando;
  return (
    <Pressable onPress={onPress} disabled={off} testID={testID} accessibilityRole="button" accessibilityState={{ disabled: off }}
      // PB01 (reteste 28/11): o minHeight ia num style em forma de funcao junto com className e o NativeWind o descartava
      // (botoes com ~19 dp). Agora objeto simples + min-h na classe: 48 dp, como os botoes das folhas.
      className={`flex-row items-center justify-center gap-1.5 rounded-xl border px-4 py-2 min-h-[48px] active:opacity-80 ${FUNDO[tipo]} ${cheio ? 'w-full' : ''}`}
      style={{ minHeight: 48, opacity: off ? 0.5 : 1 }}>
      {carregando ? <ActivityIndicator size="small" color={tipo === 'primario' || tipo === 'perigo' ? '#fff' : '#2563eb'} /> : icone ? <Ionicons name={icone} size={16} color={tipo === 'primario' || tipo === 'perigo' ? '#fff' : tipo === 'perigoClaro' ? '#b91c1c' : '#374151'} /> : null}
      <Text className={`text-sm font-semibold text-center ${LETRA[tipo]}`}>{texto}</Text>
    </Pressable>
  );
}

const SELO: Record<string, string> = { verde: 'bg-green-100 text-green-700', azul: 'bg-blue-100 text-blue-700', cinza: 'bg-gray-100 text-gray-600', amarelo: 'bg-yellow-100 text-yellow-700', ambar: 'bg-amber-100 text-amber-800', ceu: 'bg-sky-100 text-sky-700' };
export function Selo({ texto, cor, testID }: { texto: string; cor: keyof typeof SELO | string; testID?: string }) {
  const c = SELO[cor] || SELO.cinza;
  const [fundo, letra] = c.split(' ');
  return (
    <View className={`self-start rounded-full px-2 py-0.5 ${fundo}`} testID={testID}>
      <Text className={`text-[11px] font-semibold ${letra}`}>{texto}</Text>
    </View>
  );
}

/** opcao de radio (uma de varias) */
export function Opcao({ rotulo, ativo, onPress, testID, ajuda }: { rotulo: string; ativo: boolean; onPress: () => void; testID?: string; ajuda?: string }) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="radio" accessibilityState={{ checked: ativo }} className="flex-row items-start gap-2 py-2" style={{ minHeight: 40 }}>
      <Ionicons name={ativo ? 'radio-button-on' : 'radio-button-off'} size={20} color={ativo ? '#2563eb' : '#9ca3af'} />
      <View className="flex-1">
        <Text className="text-sm text-gray-800">{rotulo}</Text>
        {ajuda ? <Text className="text-xs text-gray-500">{ajuda}</Text> : null}
      </View>
    </Pressable>
  );
}

/** caixa de marcar */
export function Marca({ rotulo, ativo, onPress, testID, ajuda }: { rotulo: string; ativo: boolean; onPress: () => void; testID?: string; ajuda?: string }) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: ativo }} className="flex-row items-start gap-2 py-2" style={{ minHeight: 40 }}>
      <Ionicons name={ativo ? 'checkbox' : 'square-outline'} size={20} color={ativo ? '#2563eb' : '#9ca3af'} />
      <View className="flex-1">
        <Text className="text-sm text-gray-800">{rotulo}</Text>
        {ajuda ? <Text className="text-xs text-gray-500 mt-0.5">{ajuda}</Text> : null}
      </View>
    </Pressable>
  );
}

export function Campo({ rotulo, ajuda, testID, multiline, ...props }: { rotulo?: string; ajuda?: string; testID?: string } & TextInputProps) {
  return (
    <View className="mb-3">
      {rotulo ? <Text className="text-sm font-medium text-gray-700 mb-1">{rotulo}</Text> : null}
      <TextoLongo testID={testID} accessibilityLabel={rotulo} placeholderTextColor="#9ca3af" multiline={multiline}
        className="border border-gray-300 rounded-xl px-3 py-2.5 text-[16px] text-gray-900 bg-white"
        style={multiline ? { minHeight: 80, textAlignVertical: 'top' } : { minHeight: 44 }} {...props} />
      {ajuda ? <Text className="text-xs text-gray-500 mt-1">{ajuda}</Text> : null}
    </View>
  );
}

export function Erro({ texto, testID }: { texto: string | null | undefined; testID?: string }) {
  if (!texto) return null;
  return <Text accessibilityRole="alert" testID={testID} className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700 my-2">{texto}</Text>;
}

export function Cartao({ children, testID, className = '' }: { children: ReactNode; testID?: string; className?: string }) {
  return <View testID={testID} className={`bg-white border border-gray-200 rounded-2xl p-4 mb-3 ${className}`}>{children}</View>;
}

export function Titulo({ texto }: { texto: string }) {
  return <Text className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{texto}</Text>;
}
