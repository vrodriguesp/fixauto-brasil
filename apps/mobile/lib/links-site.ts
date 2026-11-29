import * as WebBrowser from 'expo-web-browser';
import { SITE_URL, apiFetch } from './api';

// Paginas do painel da oficina no site, no mercado/idioma do app (prefixo /{pais}/{idioma} de
// apps/web/src/i18n/routing.ts LOCALE_PREFIX; as rotas /oficina/* nao sao traduzidas). Auditoria 27/11 (M3):
// "use o site" sem link era um beco sem saida - agora e um botao "Abrir no site".
const PREFIXO: Record<string, string> = { pt: '/br/pt', 'pt-PT': '/pt/pt', en: '/ee/en', et: '/ee/et', it: '/it/it', ru: '/ee/ru' };

export function urlDoSite(idioma: string, caminho: string): string {
  return `${SITE_URL}${PREFIXO[idioma] || PREFIXO.en}${caminho}`;
}
export const urlPedidoNoSite = (idioma: string, solicitacaoId: string) => urlDoSite(idioma, `/oficina/pedidos/${solicitacaoId}`);
export const urlOrcamentoNoSite = (idioma: string, solicitacaoId: string) => urlDoSite(idioma, `/oficina/orcamento/${solicitacaoId}`);
export const urlPerfilNoSite = (idioma: string) => urlDoSite(idioma, '/oficina/perfil');

/** abre no navegador do sistema (Custom Tab / Safari View); nunca lanca */
export function abrirNoSite(url: string) {
  WebBrowser.openBrowserAsync(url).catch(() => {});
}

/**
 * Painel da oficina no site JA LOGADO como esta conta (dono 29/11, botao "Ver no quadro"; migracao 122): pede ao
 * servidor uma passagem de uso unico (60 s) e abre <site>/<pais>/<idioma>/entrar-app#t=<token>&d=<destino>. O token
 * vai no #fragmento (nunca ao servidor na URL, nem a logs, nem ao Referer). Sem passagem (sem rede, conta sem
 * acesso) abre o endereco normal: o site pede login e volta para la (link nunca morre).
 */
export async function abrirPainelLogado(idioma: string, destino: string): Promise<void> {
  let url = urlDoSite(idioma, destino);
  try {
    const r = await apiFetch('/api/sessao-site', { method: 'POST', body: JSON.stringify({ destino }) });
    if (typeof r?.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(r.token)) url = urlDoSite(idioma, `/entrar-app#t=${r.token}&d=${encodeURIComponent(destino)}`);
  } catch { /* abre o endereco normal */ }
  abrirNoSite(url);
}
