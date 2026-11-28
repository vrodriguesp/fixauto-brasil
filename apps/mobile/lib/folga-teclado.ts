// Espaco entre o campo focado e o teclado (bottomOffset do KeyboardAwareScrollView, react-native-keyboard-controller).
// Teste do dono 28/11: no endereco (acidente / novo pedido) a tela rolava com um timer fixo de 250 ms, que perdia
// para a rolagem da propria biblioteca quando o teclado demorava mais a abrir; o campo ficava colado no teclado e as
// sugestoes (que aparecem EMBAIXO do campo) atras dele. Agora a tela so muda o bottomOffset: a biblioteca rola de novo
// sozinha quando ele muda (useEffect [bottomOffset] -> synchronize) e ao terminar de abrir o teclado.
export const FOLGA_TECLADO = 24;
/** altura aproximada de uma sugestao (py-3 + texto-sm + borda) */
export const ALTURA_SUGESTAO = 45;
/** teto: num celular pequeno com o teclado aberto o campo nunca sai pelo alto da tela */
export const FOLGA_MAXIMA = 240;

/** bottomOffset com n sugestoes abertas embaixo do campo */
export function folgaComSugestoes(n: number): number {
  if (!n || n < 0) return FOLGA_TECLADO;
  return Math.min(FOLGA_TECLADO + Math.round(n) * ALTURA_SUGESTAO + 8, FOLGA_MAXIMA);
}
