// Link curto bipfix.com/r/<numero> (apps/web/src/app/r/[numero]/route.ts) aberto pelo app (App Links).
// O app so trata o link PURO (SMS do motorista) ou com ?o=<idioma> (e-mail de pedido novo da oficina): os dois
// pedem login no site tambem. Qualquer outra variante o site resolve SEM login ou por token e por isso vai ao
// navegador, igual a antes (regra do dono 19/11: link compartilhado nunca morre; revisao Fable S2):
//  ?s=<token>            parar lembretes do motorista (115)
//  ?k=<token> [&o= &d=1] acesso sem senha (089): "ver pedido" / "nao tenho interesse"
//  ?c=1 [&g=1 &of=]      chat com a oficina (agendamento / "a oficina te escreveu", pagador do acidente)
//  ?l=<idioma>           orcamento para quem nao e o dono do pedido
// Desde o reteste 28/11 o app TAMBEM trata (rota nativa, B7 das mensagens):
//  ?o=<idioma>&p=1       pagina do pedido da oficina (novas datas 079, e-mail "orcamento aceito") -> /pedido-oficina
//                        (o app responde novas datas desde o P2; antes ia ao navegador com login novo)
//  ?o=<idioma>&m=1[&pg=] mensagem do cliente sem ler (120) -> a conversa no app (antes caia no formulario do orcamento)
// Espelho: PARAMS_SO_SITE em apps/web/src/lib/link-curto-params.ts (exclusoes do AASA no iPhone).
export const PARAMS_SO_SITE = ['s', 'k', 'c', 'g', 'd', 'of', 'l'];

export type DecisaoLink = { tipo: 'app'; rota?: 'pedido' | 'conversa'; pagador?: string } | { tipo: 'navegador'; query: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function destinoDoLinkCurto(params: Record<string, string | string[] | undefined> | null | undefined): DecisaoLink {
  const p = params || {};
  const soSite = Object.keys(p).some((k) => PARAMS_SO_SITE.includes(k) && p[k] !== undefined && p[k] !== '');
  if (!soSite) {
    const um = (k: string) => { const v = p[k]; return Array.isArray(v) ? v[0] : v; };
    if (um('o') && um('m') === '1') { const pg = um('pg') || ''; return UUID.test(pg) ? { tipo: 'app', rota: 'conversa', pagador: pg.toLowerCase() } : { tipo: 'app', rota: 'conversa' }; }
    if (um('o') && um('p')) return { tipo: 'app', rota: 'pedido' };
    return { tipo: 'app' };
  }
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (k === 'numero' || v === undefined) continue;
    q.set(k, Array.isArray(v) ? v[0] : v);
  }
  return { tipo: 'navegador', query: q.toString() };
}
