/** Conta de teste (dono 18/11): e-mail pulado - EXCETO o codigo que a propria pessoa pediu (codigo de login, pedido
 *  sem login, confirmar e-mail; decisao A do dono 28/11): sem ele o revisor da loja e as contas de teste do dono nao
 *  terminam esses fluxos. Avisos (orcamento, mensagem, lembretes...) continuam bloqueados. */
export function pularPorContaTeste(contaTeste: boolean, codigo: boolean | undefined): boolean {
  return contaTeste && !codigo;
}
