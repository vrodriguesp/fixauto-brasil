import { useCallback, useContext, useEffect, useRef, useState, type Ref } from 'react';
import { View, Text, TextInput, Pressable, Keyboard, Platform, Dimensions } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import * as Localization from 'expo-localization';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../lib/api';
import { centroPara } from '../lib/centro-regiao';
import { metricasTeclado } from '../lib/folga-teclado';

const centroDaRegiao = (idioma: string) => centroPara(Localization.getLocales()[0]?.regionCode, idioma);

export interface SugestaoEndereco {
  rotulo: string;
  endereco: string;
  cidade: string;
  estado: string;
  cep: string;
  paisCodigo: string;
  latitude: number;
  longitude: number;
}

// Endereco com sugestoes enquanto digita (mesma rota do site, a partir de 3
// letras). Aceita texto livre; ao escolher, devolve coordenadas e pais.
export default function EnderecoAutocomplete({
  value, onChange, onSelect, placeholder, perto, rotulo, aoFocar, aoSugestoes, campoRef, erro, maxSugestoes, rolarPor,
}: {
  /** a tela rola dy para cima (lib/folga-endereco.ts): o campo + as sugestoes inteiros acima do teclado */
  rolarPor?: (dy: number) => void;
  /** quantas sugestoes cabem acima do teclado (lib/folga-endereco.ts); as outras nao aparecem */
  maxSugestoes?: number;
  rotulo?: string;
  /** referencia do campo (para a tela levar o foco ate ele) */
  campoRef?: Ref<TextInput>;
  /** obrigatorio em falta: borda vermelha + mensagem embaixo */
  erro?: string;
  /** a tela rola para deixar o campo no alto: a lista de sugestoes fica acima do teclado */
  aoFocar?: () => void;
  /** quantas sugestoes estao abertas embaixo do campo (0 = nenhuma): a tela reserva esse espaco acima do teclado
   *  (bottomOffset do KeyboardAwareScrollView), em vez de rolar com um timer fixo (teste do dono 28/11) */
  aoSugestoes?: (n: number) => void;
  value: string;
  onChange: (v: string) => void;
  onSelect: (s: SugestaoEndereco) => void;
  placeholder?: string;
  perto?: { lat: number; lon: number } | null;
}) {
  const { i18n } = useTranslation();
  const [todas, setSugestoes] = useState<SugestaoEndereco[]>([]);
  const sugestoes = maxSugestoes && maxSugestoes > 0 ? todas.slice(0, maxSugestoes) : todas;
  const escolhido = useRef('');
  const focado = useRef(false);
  useEffect(() => { if (Platform.OS !== 'web') aoSugestoes?.(sugestoes.length); }, [sugestoes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // I-165/I-161 (reteste 28/11, teclado FIXO no emulador): mudar so o bottomOffset do KeyboardAwareScrollView nao
  // rolava a tela quando as sugestoes chegavam com o teclado ja aberto (a lista ficava atras dele). Agora o campo
  // mede onde a caixa (campo + sugestoes) esta e pede a tela para subir o que falta - nunca mais que o topo do campo
  // abaixo do cabecalho (I-161: o campo sumia atras do cabecalho).
  const caixa = useRef<View>(null);
  const alturaTeclado = useKeyboardState((s) => (s.isVisible ? s.height : 0));
  const cabecalho = useContext(HeaderHeightContext) ?? 0;
  const conferirVisivel = useCallback(() => {
    // altura do teclado: a do keyboard-controller ou, se ele nao souber (janela principal no Expo Go), a do React Native
    const m = metricasTeclado();
    const kb = alturaTeclado || m?.height || 0;
    if (Platform.OS === 'web' || !rolarPor || !kb || !focado.current) return;
    caixa.current?.measureInWindow((_x, y, _w, h) => {
      // topo do teclado nas coordenadas da janela (measureInWindow): janela - teclado (com ou sem barra de status na janela)
      const topoTeclado = Dimensions.get('window').height - kb;
      const falta = y + h + 8 - topoTeclado;
      const podeSubir = y - Math.max(cabecalho, 0) - 8;
      const dy = Math.min(falta, podeSubir);
      if (dy > 2) rolarPor(dy);
    });
  }, [rolarPor, alturaTeclado, cabecalho]);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 3 || q === escolhido.current || !focado.current) { setSugestoes([]); return; }
    let cancelado = false;
    const tmr = setTimeout(async () => {
      try {
        const ref = perto || centroDaRegiao(i18n.language);
        const p = ref ? `&lat=${ref.lat}&lon=${ref.lon}` : '';
        const r = await fetch(`${API_BASE_URL}/api/endereco/sugestoes?q=${encodeURIComponent(q)}${p}`);
        const d = r.ok ? ((await r.json()) as SugestaoEndereco[]) : [];
        if (!cancelado) setSugestoes(d);
      } catch { /* segue texto livre */ }
    }, 300);
    return () => { cancelado = true; clearTimeout(tmr); };
  }, [value, perto]);

  return (
    <View className="mb-6" ref={caixa} collapsable={false}>
      <TextInput
        ref={campoRef}
        aria-invalid={!!erro}
        accessibilityLabel={rotulo || placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        // na versao web o navegador ja rola ate o campo; a rolagem do app tirava o foco no
        // Safari e nada mais entrava no endereco (teste do dono 08/11, "trava")
        onFocus={() => { focado.current = true; if (Platform.OS !== 'web') { aoFocar?.(); aoSugestoes?.(sugestoes.length); } }}
        onBlur={() => { focado.current = false; if (Platform.OS !== 'web') aoSugestoes?.(0); }}
        autoCorrect={false}
        className={`border rounded-lg px-4 py-3 text-[16px] ${erro ? 'border-red-500' : 'border-gray-300'}`}
      />
      {erro ? <Text role="alert" className="text-sm text-red-700 mt-1">{erro}</Text> : null}
      {sugestoes.length > 0 && (
        <View className="border border-gray-200 rounded-lg mt-1 bg-white overflow-hidden" onLayout={() => setTimeout(conferirVisivel, 60)}>
          {sugestoes.map((s) => (
            <Pressable
              key={s.rotulo}
              onPress={() => { Keyboard.dismiss(); escolhido.current = s.rotulo; onSelect(s); setSugestoes([]); }}
              className="px-4 py-3 border-b border-gray-100 active:bg-gray-50"
              accessibilityRole="button"
            >
              <Text className="text-sm text-gray-800">{s.rotulo}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
