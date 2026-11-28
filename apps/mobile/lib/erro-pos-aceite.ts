import i18n from '../i18n';
import { ErroApi, mensagemErro } from './erro';

// Erros das rotas do pos-aceite (P2, 28/11): codigos do site que o app nao tinha em erros.* vivem em
// posAceite.erro_<CODIGO> (mesmo texto do site); o resto cai na regra geral (lib/erro.ts).
export function mensagemErroPosAceite(e: unknown): string {
  if (e instanceof ErroApi && e.codigo && i18n.exists(`posAceite.erro_${e.codigo}`)) return i18n.t(`posAceite.erro_${e.codigo}`);
  return mensagemErro(e);
}
