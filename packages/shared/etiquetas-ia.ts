// Etiquetas da analise IA (pecas_afetadas) no formulario de orcamento da OFICINA (dono 01/12, pedido 100172: a
// oficina clicava nas etiquetas e nada acontecia). Clicar adiciona uma linha com o texto da etiqueta e SEM preco
// (a oficina preenche; nunca vem valor da estimativa da IA); clicar de novo tira a mesma linha.
// Regra pura, usada pelo site (oficina/orcamento/[id]) e pelo app (app/orcamento/[id]).
//  - a linha guarda `ia` = posicao da etiqueta na lista mostrada; editar o TEXTO da linha desfaz a ligacao
//    (a etiqueta volta a ficar desmarcada e um novo clique cria outra linha);
//  - segundo clique so APAGA a linha se ela ainda nao tem preco; com preco digitado nao apaga nada, so leva a ela
//    (o "Remover" normal da linha continua la);
//  - a primeira linha vazia do formulario (sem texto e sem preco) e usada em vez de criar uma segunda.
// Nada e gravado aqui: o orcamento so vai ao cliente quando a oficina aperta enviar.

export type LinhaComEtiqueta = { descricao: string; valor_unitario: number; ia?: number };

export type AcaoEtiquetaIA =
  /** linha nova no fim (substituir = null) ou preencher a linha vazia `substituir` */
  | { acao: 'adicionar'; substituir: number | null }
  /** linha ligada e ainda sem preco: sai */
  | { acao: 'remover'; indice: number }
  /** linha ligada ja com preco: nao apaga, so mostra a linha */
  | { acao: 'mostrar'; indice: number };

const vazia = (l: LinhaComEtiqueta) => !String(l.descricao || '').trim() && !((Number(l.valor_unitario) || 0) > 0) && l.ia == null;

export function acaoEtiquetaIA(itens: LinhaComEtiqueta[], k: number): AcaoEtiquetaIA {
  const i = itens.findIndex((l) => l.ia === k);
  if (i >= 0) return (Number(itens[i].valor_unitario) || 0) > 0 ? { acao: 'mostrar', indice: i } : { acao: 'remover', indice: i };
  return { acao: 'adicionar', substituir: itens.length === 1 && vazia(itens[0]) ? 0 : null };
}

/** etiquetas marcadas agora (posicoes com linha ligada) */
export const etiquetasMarcadas = (itens: LinhaComEtiqueta[]): Set<number> =>
  new Set(itens.map((l) => l.ia).filter((x): x is number => typeof x === 'number'));

// Ajustes do dono (01/12, tarde): no ENVIO, linha da etiqueta sem preco nao bloqueia - sai do orcamento sozinha.
// "Sem preco" = o mesmo criterio do 2o clique: vazio, 0 ou invalido (ex.: "abc" no app) -> preco <= 0 / NaN.
// Linhas feitas a mao ("Adicionar item") nao passam por aqui: continuam como antes (0 € permitido).
// Se depois de tirar nao sobra nenhuma linha com preco, a tela mantem o bloqueio "falta preco" de sempre.

/** preco preenchido e > 0 (vazio, 0, NaN e negativo = sem preco) */
export const temPreco = (l: { valor_unitario: number }) => (Number(l.valor_unitario) || 0) > 0;

/** linha criada pela etiqueta da IA e ainda sem preco (fica fora do envio; mostra a nota perto do botao) */
export const linhaIASemPreco = (l: LinhaComEtiqueta) => l.ia != null && !temPreco(l);

/** itens que vao no envio: tira as linhas da etiqueta sem preco; o resto fica exatamente como esta */
export const semLinhasIASemPreco = <T extends LinhaComEtiqueta>(itens: T[]): T[] => itens.filter((l) => !linhaIASemPreco(l));

/**
 * Campo vazio em vermelho (dono 01/12): preco/quantidade vazios ficam destacados ate serem preenchidos, em todas as
 * linhas - menos na linha inicial em branco, enquanto e a unica e ninguem mexeu nela (nada vermelho ao abrir a tela).
 * Depois de "Enviar" com o bloqueio de preco, a linha inicial tambem fica (o site/app ja a pintavam nesse caso).
 */
export const linhaInicialIntocada = (itens: LinhaComEtiqueta[], i: number) =>
  itens.length === 1 && i === 0 && !String(itens[0].descricao || '').trim() && !temPreco(itens[0]) && itens[0].ia == null;
