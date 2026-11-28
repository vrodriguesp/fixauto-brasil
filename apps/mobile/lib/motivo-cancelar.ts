// Motivo do cancelamento do pedido pelo motorista: chave do texto na tela -> valor que o servidor guarda e traduz
// (apps/web/src/lib/notif-i18n.ts MOTIVOS_CANCELAMENTO). B01 (reteste 28/11): o app mandava 'outraOficina' e a
// oficina recebia o codigo cru no aviso e no e-mail ("Põhjus: outraOficina").
export const MOTIVOS_CANCELAR_TELA = ['resolvido', 'outraOficina', 'desisti'] as const;
const PARA_API: Record<string, string> = { resolvido: 'resolvido', outraOficina: 'outra_oficina', desisti: 'desisti' };
export const motivoCancelarParaApi = (chave: string | null | undefined): string | null => (chave ? PARA_API[chave] || null : null);
