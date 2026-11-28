// Abre o destino de um aviso tocado (banner do app ou push): tela do app ou, com o prefixo "site:"
// (lib/destino-aviso.ts), a pagina do painel no site, no navegador do sistema e no idioma do app.
import { router } from 'expo-router';
import i18n from '../i18n';
import { PREFIXO_SITE } from './destino-aviso';
import { abrirNoSite, urlDoSite } from './links-site';

export function abrirDestinoDoAviso(para: string) {
  if (para.startsWith(PREFIXO_SITE)) { abrirNoSite(urlDoSite(i18n.language, para.slice(PREFIXO_SITE.length))); return; }
  router.push(para as any);
}
