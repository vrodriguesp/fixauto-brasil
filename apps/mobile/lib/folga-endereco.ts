import { useContext, useRef, useState, type RefObject } from 'react';
import { Dimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { folgaNaTela, metricasTeclado, sugestoesQueCabem, tetoDaFolga } from './folga-teclado';

// Folga do teclado para um campo de endereco com sugestoes embaixo (acidente, novo pedido, mudar endereco B1).
// Ponto 1 do dono: o campo e as sugestoes ficam acima do teclado, e o campo nunca sobe para tras do cabecalho.
// Uso: const f = useFolgaEndereco(rolagem);
//      <RolagemTeclado ref={rolagem} bottomOffset={f.folga} onScroll={f.aoRolar}> ...
//      <EnderecoAutocomplete aoSugestoes={f.aoSugestoes} maxSugestoes={f.maxSugestoes} rolarPor={f.rolarPor} />
// O bottomOffset sozinho nao rolava quando as sugestoes chegavam com o teclado ja aberto (emulador, teclado fixo):
// o campo mede o que falta e chama rolarPor (I-165/I-161).
export function useFolgaEndereco(rolagem?: RefObject<any>) {
  // keyboard-controller ou, se ele nao souber (janela principal no Expo Go: altura 0), o React Native
  const alturaTeclado = useKeyboardState((s) => (s.isVisible ? s.height : 0)) || metricasTeclado()?.height || 0;
  const cabecalho = useContext(HeaderHeightContext) ?? 0;
  const insets = useSafeAreaInsets();
  const [n, setN] = useState(0);
  const yAtual = useRef(0);
  // tela fisica (o teclado e medido a partir de baixo da tela; a janela pode encolher com o teclado no Android)
  const teto = tetoDaFolga({ alturaTela: Dimensions.get('screen').height, alturaTeclado, topo: Math.max(cabecalho, insets.top) });
  return {
    folga: folgaNaTela(n, teto),
    aoSugestoes: setN,
    maxSugestoes: sugestoesQueCabem(teto),
    aoRolar: (e: NativeSyntheticEvent<NativeScrollEvent>) => { yAtual.current = e.nativeEvent.contentOffset.y; },
    rolarPor: (dy: number) => { rolagem?.current?.scrollTo?.({ y: Math.max(0, yAtual.current + dy), animated: true }); },
  };
}
