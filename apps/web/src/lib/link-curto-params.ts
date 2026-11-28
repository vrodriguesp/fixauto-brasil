// parametros de bipfix.com/r/<numero> que o APP nao trata (o site resolve sem login / por token): ficam fora dos
// Universal Links (AASA, api/app-links) e o app Android abre no navegador. Espelho de apps/mobile/lib/link-curto.ts.
// 28/11 (B7): sem o 'p' - o app abre o pedido da oficina (&p=1) e a conversa (&m=1) nativos
export const PARAMS_SO_SITE = ['s', 'k', 'c', 'g', 'd', 'of', 'l'];
