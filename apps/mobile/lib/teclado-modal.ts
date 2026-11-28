import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { KeyboardEvents } from 'react-native-keyboard-controller';

// Altura do teclado DENTRO de um Modal (I-90/H1, reteste 28/11; ponto 1 do dono: "o teclado nunca cobre o campo").
// No Android o Modal e outra janela: o KeyboardProvider (keyboard-controller) a acompanha e a poe em adjustNothing
// (a janela nao encolhe). Por isso:
//  - o KeyboardAvoidingView do react-native sem behavior no Android nao fazia nada (folha atras do teclado fixo);
//  - o KeyboardAvoidingView da biblioteca tambem nao serve aqui: ele mede o teclado contra a altura da janela
//    PRINCIPAL, que encolhe (adjustResize) quando o teclado abre - a conta dobrava e a folha sumia pelo alto
//    (visto no emulador com o Gboard fixo).
// A janela do Modal ocupa a tela inteira, entao o teclado cobre exatamente a sua altura a partir de baixo:
// paddingBottom = altura do teclado. Na web o navegador cuida do teclado (0).
export function useAlturaTecladoNaModal(visivel: boolean, aoAbrir?: () => void): number {
  const [altura, setAltura] = useState(0);
  useEffect(() => {
    if (!visivel || Platform.OS === 'web') { setAltura(0); return; }
    const subs = [
      KeyboardEvents.addListener('keyboardWillShow', (e) => setAltura(e.height || 0)),
      KeyboardEvents.addListener('keyboardDidShow', (e) => { setAltura(e.height || 0); setTimeout(() => aoAbrir?.(), 30); }),
      KeyboardEvents.addListener('keyboardWillHide', () => setAltura(0)),
      KeyboardEvents.addListener('keyboardDidHide', () => setAltura(0)),
    ];
    return () => { subs.forEach((s) => s.remove()); };
  }, [visivel]); // eslint-disable-line react-hooks/exhaustive-deps
  return altura;
}
