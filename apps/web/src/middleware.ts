import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { routing, LOCALE_PREFIX, HREFLANG, X_DEFAULT_LOCALE, caminhoLocal, hrefNoIdioma, type Locale } from '@/i18n/routing';
import { COOKIE_IDIOMA } from '@/lib/idioma-escolhido';
import { indexavelPublico } from '@/lib/mercados';

// O refresh token do Supabase renova a sessao silenciosamente pra sempre -
// sem isso, um admin que loga uma vez fica autenticado por dias/semanas,
// mesmo sem usar o painel. Painel administrativo exige reautenticacao
// periodica independente de atividade (nao é so timeout por inatividade).
const ADMIN_MAX_SESSION_HOURS = 8;

const intlMiddleware = createIntlMiddleware(routing);

// Toda versao tem prefixo pais/idioma na URL (/ee/et, /ee/ru, /ee/en, /it/it, /pt/pt, /br/pt).
// Separa o prefixo do resto do path pra comparar rotas protegidas independente
// do idioma, e pra poder remontar redirects preservando o idioma atual.
const PREFIX_TO_LOCALE: [string, Locale][] = (Object.entries(LOCALE_PREFIX) as [Locale, string][])
  .filter(([, p]) => p)
  .map(([l, p]) => [p, l]);

function splitLocalePrefix(pathname: string): { prefix: string; path: string; locale: Locale } {
  for (const [prefix, locale] of PREFIX_TO_LOCALE) {
    if (pathname === prefix || pathname.startsWith(prefix + '/')) {
      return { prefix, path: pathname.slice(prefix.length) || '/', locale };
    }
  }
  return { prefix: '', path: pathname, locale: 'pt' };
}

const PREFIXOS_IDIOMA = Object.values(LOCALE_PREFIX);

// Enderecos por idioma usados ate 09/10/2026 -> versao pais/idioma (301)
const PREFIXOS_ANTIGOS: [string, Locale][] = [
  ['/pt-br', 'pt'], ['/pt-pt', 'pt-PT'], ['/et', 'et'], ['/ru', 'ru'], ['/en', 'en'],
];
// So o pais (/ee, /it...) ou pais + pagina sem idioma (inclui os antigos
// /it/... do italiano) -> idioma principal do pais
const IDIOMA_DO_PAIS: Record<string, Locale> = { ee: 'et', it: 'it', pt: 'pt-PT', br: 'pt' };
// Nome interno das versoes (pasta app/[locale]); o Next anuncia a imagem de
// compartilhamento por ele (/et/opengraph-image...)
const IMAGEM_INTERNA = /^\/(pt|pt-PT|en|et|it|ru)\/opengraph-image(\/|$)/;

function comPrefixo(pathname: string, prefixo: string) {
  return pathname === prefixo || pathname.startsWith(prefixo + '/');
}

// Primeiro trecho dos enderecos publicos da versao do Brasil antes de 30/09/2026
const CAMINHOS_ANTIGOS_BR = new Set([
  'para-oficinas', 'seja-parceiro', 'emergencia', 'oficinas', 'guias', 'termos', 'privacidade', 'docs',
  'login', 'cadastro', 'escolher-tipo', 'reset-password', 'definir-senha', 'cliente', 'oficina', 'loja',
]);

export async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;

  // Home internacional: 307 (temporario - depende de quem pede), nao cacheavel.
  if (pathname === '/') {
    // "/" e a pagina de escolha de idioma (app/page.tsx, x-default), sem
    // redirecionar ninguem: recomendacao do Google para x-default e o
    // padrao de IKEA/Wise (pesquisa de 09/10, docs/PROGRESSO_2026-10-08.md).
    const h = new Headers(req.headers);
    h.set('x-locale-html', 'en');
    const res = NextResponse.next({ request: { headers: h } });
    res.headers.set('Content-Language', 'et, ru, en');
    return res;
  }

  // Painel admin nao tem idioma: /br/pt/admin/... (qualquer versao, nova ou antiga) -> /admin/...
  const adminComIdioma = pathname.match(/^\/(?:(?:ee|it|pt|br)\/(?:et|ru|en|it|pt)|pt-br|pt-pt|en|et|it|ru|pt|pt-PT)(\/admin(?:\/.*)?)$/);
  if (adminComIdioma) {
    return NextResponse.redirect(new URL(`${adminComIdioma[1]}${req.nextUrl.search}`, req.url), 308);
  }

  // A imagem de compartilhamento (app/[locale]/opengraph-image.tsx) e anunciada
  // pelo Next com o nome INTERNO da versao (/et/opengraph-image). Redes sociais
  // e IAs nao seguem redirect de imagem: passa direto para a rota, que existe
  // para esses segmentos (antes de tratar /et como endereco antigo).
  if (IMAGEM_INTERNA.test(pathname)) return NextResponse.next();

  // Enderecos sem prefixo pais/idioma: 301 para a versao certa (preserva o
  // que os buscadores ja indexaram) ou 404.
  const isAdminOrApiEarly = pathname.startsWith('/admin') || pathname.startsWith('/api');
  const temPrefixo = PREFIXOS_IDIOMA.some((p) => comPrefixo(pathname, p));
  if (!isAdminOrApiEarly && !temPrefixo) {
    const destino = (locale: Locale, resto: string) =>
      NextResponse.redirect(new URL(`${hrefNoIdioma(locale, resto)}${req.nextUrl.search}`, req.url), 301);
    // 1) por idioma (ate 09/10/2026): /et/tookojad -> /ee/et/tookojad
    const antigo = PREFIXOS_ANTIGOS.find(([p]) => comPrefixo(pathname, p));
    if (antigo) return destino(antigo[1], pathname.slice(antigo[0].length) || '/');
    // 2) pais sem idioma: /ee -> /ee/et; /it/officine (italiano antigo) -> /it/it/officine
    const primeiro = pathname.split('/')[1] || '';
    if (IDIOMA_DO_PAIS[primeiro]) return destino(IDIOMA_DO_PAIS[primeiro], pathname.slice(primeiro.length + 1) || '/');
    // 3) versao do Brasil sem prefixo (ate 30/09/2026)
    if (CAMINHOS_ANTIGOS_BR.has(primeiro)) return destino('pt', pathname);
    // qualquer outro: direto para o 404 (sem cadeia de redirecionamentos)
    return NextResponse.rewrite(new URL(`/en/pagina-inexistente`, req.url), { status: 404 });
  }

  // Nome antigo (interno, em portugues) dentro de um idioma que tem nome
  // proprio para a pagina: /ee/et/seja-parceiro -> /ee/et/hakka-partneriks (301).
  if (temPrefixo) {
    const { prefix, path: resto, locale } = splitLocalePrefix(pathname);
    const traduzido = caminhoLocal(locale, resto);
    if (prefix && resto !== '/' && traduzido !== resto) {
      return NextResponse.redirect(new URL(`${prefix}${traduzido}${req.nextUrl.search}`, req.url), 301);
    }
  }

  // /admin e /api nunca tem prefixo de idioma - next-intl so cuida do
  // resto (matcher abaixo ja exclui essas rotas do intlMiddleware).
  const isAdminOrApi = req.nextUrl.pathname.startsWith('/admin') || req.nextUrl.pathname.startsWith('/api');
  const intlRes = isAdminOrApi ? null : intlMiddleware(req);

  const rawPath = req.nextUrl.pathname;
  const { prefix: localePrefix, path, locale: pathLocale } = isAdminOrApi
    ? { prefix: '', path: rawPath, locale: 'pt' as Locale } // painel admin e em portugues
    : splitLocalePrefix(rawPath);

  // Repassa o idioma resolvido pro layout raiz via header de REQUISICAO
  // (headers() no server component so le headers de request, nao de
  // response) - precisa reconstruir a response com os headers novos,
  // preservando os cookies que o next-intl ja tenha setado (ex: NEXT_LOCALE).
  const htmlLang = HREFLANG[pathLocale];

  let res: NextResponse;
  if (intlRes && !intlRes.headers.get('location')) {
    // next-intl faz um rewrite interno (locale "pt" sem prefixo -> internamente
    // /pt/...) via header "x-middleware-rewrite". Reconstruir a response do
    // zero aqui perderia esse rewrite (a pagina real vive em /[locale]/*,
    // entao "/" sem rewrite vira 404) - precisa copiar esse header especifico
    // pra cima da nossa response, que carrega o x-locale-html.
    const forwardedHeaders = new Headers(req.headers);
    forwardedHeaders.set('x-locale-html', htmlLang);
    res = NextResponse.next({ request: { headers: forwardedHeaders } });
    const rewrite = intlRes.headers.get('x-middleware-rewrite');
    if (rewrite) res.headers.set('x-middleware-rewrite', rewrite);
    intlRes.cookies.getAll().forEach((c) => res.cookies.set(c));
    // Bing usa o Content-Language (mais que hreflang) para saber o idioma da
    // pagina; o Google usa hreflang + <html lang>. Mandar os tres.
    res.headers.set('Content-Language', htmlLang);
  } else if (intlRes) {
    res = intlRes; // redirect do proprio next-intl (ex: "/" -> "/et" na 1a visita)
  } else {
    const forwardedHeaders = new Headers(req.headers);
    forwardedHeaders.set('x-locale-html', htmlLang);
    res = NextResponse.next({ request: { headers: forwardedHeaders } });
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // getAll/setAll (@supabase/ssr atual): le e grava TODOS os pedacos do
      // cookie de login juntos. A versao antiga (get/set por nome) deixava
      // pedacos do login anterior ao trocar de conta - o servidor lia um
      // login ja encerrado e mandava de volta para a tela de entrar.
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(lista, cabecalhos) {
          lista.forEach(({ name, value, options }) =>
            res.cookies.set(name, value, { ...options, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
          );
          Object.entries(cabecalhos || {}).forEach(([k, v]) => res.headers.set(k, v));
        },
      },
    }
  );

  // getUser() valida o token no servidor de autenticacao (e renova a sessao);
  // getSession() so lia o cookie e aceitaria um token forjado (docs do Supabase).
  const { data: { user: usuario } } = await supabase.auth.getUser();

  // path.startsWith('/oficina') tambem casava com "/oficinas" (perfil publico
  // de oficina, sem login) - a pagina de SEO mais importante do site
  // redirecionando pro login antes mesmo de carregar. Precisa checar limite
  // de segmento (path === prefixo OU prefixo seguido de "/").
  const isUnderPath = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  const isProtected = isUnderPath('/cliente') || isUnderPath('/oficina') || isUnderPath('/admin') || isUnderPath('/loja');
  // nomes publicos por idioma (/sign-up, /registreeru...) tambem contam (auditoria B1)
  const isAuthPage = ['/login', '/cadastro', '/escolher-tipo'].some((p) => path === p || path === caminhoLocal(pathLocale as Locale, p));

  // /admin nao tem idioma: o login dele e o da versao em portugues
  const withLocale = (target: string) => new URL(`${localePrefix || LOCALE_PREFIX.pt}${target}`, req.url);

  // depois de entrar, volta para a pagina pedida (link de e-mail, ex.: Interessados no admin - dono 15/10)
  const voltar = `voltar=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  if (isProtected && !usuario) {
    return NextResponse.redirect(withLocale(`/login?${voltar}`));
  }

  if (isProtected && usuario) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('tipo, ativo')
      .eq('id', usuario.id)
      .single();

    // Deactivated accounts (admin action) can't use any protected area
    if (profile && profile.ativo === false) {
      await supabase.auth.signOut();
      return NextResponse.redirect(withLocale('/login?desativado=1'));
    }

    // Admin route protection: verify user tipo is 'admin'
    if (isUnderPath('/admin') && (!profile || profile.tipo !== 'admin')) {
      return NextResponse.redirect(new URL('/', req.url));
    }

    // Admin exige reautenticacao periodica - o refresh token do Supabase
    // renovaria a sessao silenciosamente por tempo indefinido, o que nao
    // e aceitavel pra um painel administrativo (diferente de cliente/
    // oficina, onde ficar logado por dias e ate desejavel).
    if (isUnderPath('/admin') && profile?.tipo === 'admin') {
      const lastSignIn = usuario.last_sign_in_at ? new Date(usuario.last_sign_in_at).getTime() : 0;
      const hoursSinceSignIn = (Date.now() - lastSignIn) / (1000 * 60 * 60);
      if (!lastSignIn || hoursSinceSignIn > ADMIN_MAX_SESSION_HOURS) {
        await supabase.auth.signOut({ scope: 'local' });
        return NextResponse.redirect(withLocale(`/login?sessao_expirada=1&${voltar}`));
      }
    }

    // Loja route protection: verify user tipo is 'loja_pecas'
    if (isUnderPath('/loja') && (!profile || profile.tipo !== 'loja_pecas')) {
      return NextResponse.redirect(withLocale('/'));
    }
  }

  // cadastro com login ativo: a pagina mostra "voce ja esta conectado" + Sair. Antes ia
  // calado para a pagina inicial e o link do e-mail para oficinas parecia quebrado (dono 01/11)
  if (isAuthPage && usuario && !(path === '/cadastro' || path === caminhoLocal(pathLocale as Locale, '/cadastro'))) {
    return NextResponse.redirect(withLocale('/'));
  }

  // Italia, Portugal e Brasil: so as paginas para oficinas vao aos buscadores (lib/mercados.ts)
  if (!isAdminOrApi && localePrefix && !indexavelPublico(pathLocale, path)) res.headers.set('X-Robots-Tag', 'noindex, follow');

  return res;
}

export const config = {
  matcher: [
    // tudo, exceto arquivos estaticos/internos do Next, a pasta /api e o link
    // curto do SMS /r/<numero> (app/r/[numero]/route.ts), o link neutro das pecas /v/<c>
    // (app/v/[c]/route.ts), o link "nao tenho" das pecas /n/<token> (app/n/[token]/route.ts) e o link fixo do video-guia
    // da oficina /guias/video-oficina-<idioma> (app/guias/[video]/route.ts; os outros /guias/... seguem aqui)
    // e o link curto da pagina publica da loja /p/<numero> (app/p/[numero]/route.ts, pecas lote 4)
    // e o link curto do SMS da oficina /o e /o/<idioma> (app/o/[[...l]]/route.ts, 19/11)
    // e o link com chave dos SMS /s/<chave> (app/s/[c]/route.ts, 07/12)
    '/((?!api|r/|s/|v/|n/|p/|o/|o$|guias/video-oficina-|_next|_vercel|.*\\..*).*)',
  ],
};
