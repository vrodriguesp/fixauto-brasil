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
