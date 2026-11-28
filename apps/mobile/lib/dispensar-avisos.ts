// "X" nos avisos do inicio e "Limpar todos" (teste do dono 28/11, ponto 8): so marca como lido (coluna lida,
// RLS notificacoes_update = o proprio usuario), sem abrir a tela do aviso. Igual ao site (cliente/dashboard).
// Sem dependencias do React Native (roda no node: scripts/teste-oficina.ts); a gravacao fica no componente.
export const MAX_AVISOS_INICIO = 3;

/** avisos que aparecem no inicio: os nao lidos que a pessoa nao dispensou agora (antes de a lista recarregar) */
export function avisosVisiveis<T extends { id: string }>(naoLidos: T[], ocultos: ReadonlySet<string>, max = MAX_AVISOS_INICIO): T[] {
  return naoLidos.filter((a) => !ocultos.has(a.id)).slice(0, max);
}
