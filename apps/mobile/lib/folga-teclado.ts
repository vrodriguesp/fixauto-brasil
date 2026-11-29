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

// I-161/I-163/I-165 (reteste 28/11): com 5 sugestoes a folga de 240 empurrava o campo para tras do cabecalho num
// celular pequeno com o teclado fixo (o campo sumia enquanto se digitava). O teto agora vem da tela: o campo
// (ALTURA_CAMPO) precisa caber entre o cabecalho e o teclado; as sugestoes que nao cabem nao aparecem (digitar mais
// letras afina a lista).
/** altura do campo de endereco (py-3 + texto 16 + borda) */
export const ALTURA_CAMPO = 52;

/** as 5 sugestoes que a rota devolve, inteiras */
export const FOLGA_5_SUGESTOES = FOLGA_TECLADO + 5 * ALTURA_SUGESTAO + 8;

/** maior folga que ainda deixa o campo inteiro abaixo do cabecalho: tela - teclado - topo - campo - margem
 *  (sem saber o teclado: o teto antigo, 240) */
export function tetoDaFolga({ alturaTela, alturaTeclado, topo }: { alturaTela: number; alturaTeclado: number; topo: number }): number {
  if (!alturaTeclado || alturaTeclado <= 0 || !alturaTela) return FOLGA_MAXIMA;
  const livre = Math.floor(alturaTela - alturaTeclado - Math.max(0, topo) - ALTURA_CAMPO - 8);
  return Math.max(FOLGA_TECLADO, Math.min(FOLGA_5_SUGESTOES, livre));
}

/** quantas sugestoes cabem embaixo do campo com esse teto (pelo menos 1) */
export function sugestoesQueCabem(teto: number): number {
  return Math.max(1, Math.floor((teto - FOLGA_TECLADO - 8) / ALTURA_SUGESTAO));
}

/** folga com n sugestoes, sem passar do teto da tela */
export function folgaNaTela(n: number, teto: number): number {
  const m = Math.min(Math.max(0, Math.round(n || 0)), sugestoesQueCabem(teto));
  if (!m) return FOLGA_TECLADO;
  return Math.min(FOLGA_TECLADO + m * ALTURA_SUGESTAO + 8, Math.max(FOLGA_TECLADO, teto));
}

/** Keyboard.metrics() do React Native, so no celular: o react-native-web nao tem a funcao e a tela quebrava
 *  ("Keyboard.metrics is not a function" em /solicitacao e /nova-solicitacao no app web - teste Safari 29/11) */
export function metricasTeclado(): { height: number } | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Keyboard, Platform } = require('react-native');
    if (Platform.OS === 'web' || typeof Keyboard?.metrics !== 'function') return undefined;
    return Keyboard.metrics() || undefined;
  } catch { return undefined; }
}
