import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link, redirect, rota } from '@/i18n/navigation';
import StructuredData from '@/components/seo/StructuredData';
import { OG_LOCALE, HREFLANG, hrefNoIdioma, type Locale } from '@/i18n/routing';
import { localizedUrl, imagemCompartilhamento } from '@/lib/seo-utils';
import { alternatesDoGuia, caminhoDoGuia, guiaPorSlug, guiasDoIdioma } from '@/lib/guias';
import { formatDate } from '@/lib/utils';
import { etapaCtaGuia } from '@/lib/guia-cta';
import GuiaCtaMeio from '@/components/guias/GuiaCtaMeio';

// Pais pelo nome (e sameAs no Wikidata), nao pelo codigo ISO - schema.org
// espera o nome do pais em Country.name.
const PAISES: Record<string, { name: string; sameAs: string }> = {
  EE: { name: 'Estonia', sameAs: 'https://www.wikidata.org/wiki/Q191' },
};

type Params = { params: Promise<{ locale: string; slug: string }> };

// Conteudo lido de arquivos do repositorio; muda so com deploy.
export const dynamicParams = true;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params;
  const achado = guiaPorSlug(slug, locale);
  const guia = achado?.guia;
  const v = guia?.versoes[locale as Locale];
  if (!guia || !v || !achado.exato) return {};
  const alternates = alternatesDoGuia(guia, locale);
  return {
    title: v.tituloSeo || v.titulo,
    description: v.descricao,
    alternates,
    openGraph: {
      images: imagemCompartilhamento(locale),
      type: 'article',
      locale: OG_LOCALE[locale as Locale],
      siteName: 'BipFix',
      title: v.tituloSeo || v.titulo,
      description: v.descricao,
      url: alternates.canonical,
      publishedTime: guia.publicado,
      modifiedTime: guia.atualizado,
    },
    twitter: { card: 'summary', title: v.tituloSeo || v.titulo, description: v.descricao },
  };
}

// Os textos dos guias sao arquivos nossos, versionados no repositorio, e so
// usam <strong> e <a> - por isso podem ir como HTML.
// Links internos escritos sem idioma nos arquivos (href="/emergencia") ganham o
// prefixo do idioma do guia; sem isso levavam o leitor estoniano a versao brasileira.
const htmlNoIdioma = (locale: string) => (s: string) => ({
  __html: s.replace(/href="(\/(?!\/)[^"]*)"/g, (_, p) => `href="${hrefNoIdioma(locale, p)}"`),
});

export default async function GuiaPage({ params }: Params) {
  const { locale, slug } = await params;
  const achado = guiaPorSlug(slug, locale);
  if (!achado) notFound();
  const { guia } = achado;
  const v = guia.versoes[locale as Locale];
  // Guia que existe, mas nao neste idioma (ex: regras da Estonia em italiano):
  // o seletor de idioma e o rodape linkam todas as versoes da pagina atual, entao
  // em vez de um 404 (link interno quebrado) leva para os guias deste idioma.
  if (!v) {
    redirect({ href: '/guias', locale });
    return null;
  }
  // Slug de outro idioma ou antigo -> endereco deste idioma (301)
  if (!achado.exato) permanentRedirect(hrefNoIdioma(locale, caminhoDoGuia(guia, locale)));

  const t = await getTranslations({ locale, namespace: 'guias' });
  const html = htmlNoIdioma(locale);
  const url = localizedUrl(locale, caminhoDoGuia(guia, locale));
  const texto = (s: string) => s.replace(/<[^>]+>/g, '');

  const artigo = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: v.titulo,
    description: v.descricao,
    inLanguage: HREFLANG[locale as Locale],
    datePublished: guia.publicado,
    dateModified: guia.atualizado,
    mainEntityOfPage: url,
    image: imagemCompartilhamento(locale).map((i) => i.url),
    author: { '@type': 'Organization', name: 'BipFix', url: 'https://bipfix.com' },
    publisher: {
      '@type': 'Organization',
      name: 'BipFix',
      logo: { '@type': 'ImageObject', url: 'https://bipfix.com/apple-touch-icon.png' },
    },
    ...(guia.pais && PAISES[guia.pais] ? { about: { '@type': 'Country', ...PAISES[guia.pais] } } : {}),
  };
  const faq = v.faq?.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        inLanguage: HREFLANG[locale as Locale],
        mainEntity: v.faq.map((q) => ({
          '@type': 'Question',
          name: q.pergunta,
          acceptedAnswer: { '@type': 'Answer', text: texto(q.resposta) },
        })),
      }
    : null;
  const trilha = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'BipFix', item: localizedUrl(locale, '') || 'https://bipfix.com' },
      { '@type': 'ListItem', position: 2, name: t('indexTitulo'), item: localizedUrl(locale, '/guias') },
      { '@type': 'ListItem', position: 3, name: v.titulo, item: url },
    ],
  };

  const cta = v.cta || 'pedido';
  const ctaHref = cta === 'emergencia' ? '/emergencia' : cta === 'parceiro' ? '/seja-parceiro' : rota('/pedido');

  // Convite do assunto depois da 1a parte (Fable 11/12, item 2): texto do guia ou o generico;
  // o pedido ja abre no tipo certo (?servico=, ?tema= como nos anuncios)
  const meio = guia.ctaMeio;
  const meioQuery = Object.fromEntries(Object.entries({ servico: meio?.servico, tema: meio?.tema }).filter(([, x]) => x)) as Record<string, string>;
  const meioHref = meio?.destino === 'emergencia' ? '/emergencia' : rota('/pedido', undefined, Object.keys(meioQuery).length ? meioQuery : undefined);
  const meioTextos = v.ctaMeio || { titulo: t('ctaMeio.titulo'), texto: t('ctaMeio.texto'), botao: t('ctaMeio.botao') };
  const ctaMeio = (
    <GuiaCtaMeio href={meioHref} etapa={etapaCtaGuia(meio?.chave || 'geral', locale)} {...meioTextos} />
  );

  return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <StructuredData data={artigo} />
      <StructuredData data={faq} />
      <StructuredData data={trilha} />

      <nav aria-label="breadcrumb" className="text-sm text-gray-500 mb-6">
        <Link href="/" className="hover:underline">BipFix</Link>
        <span className="mx-2">/</span>
        <Link href="/guias" className="hover:underline">{t('indexTitulo')}</Link>
      </nav>

      <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 leading-tight">{v.titulo}</h1>
      <p className="text-sm text-gray-500 mt-3">
        {t('atualizadoEm', { data: formatDate(guia.atualizado, locale) })}
      </p>
      <p className="text-lg text-gray-700 leading-relaxed mt-6" dangerouslySetInnerHTML={html(v.resumo)} />

      <div className="mt-8 text-gray-700 leading-relaxed [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-gray-900 [&_h2]:mt-10 [&_h2]:mb-3 [&_p]:mb-3 [&_li]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-4 [&_a]:text-primary-600 [&_a:hover]:underline">
        {v.secoes.map((s, n) => (
          <section key={s.titulo}>
            <h2>{s.titulo}</h2>
            {s.paragrafos?.map((p, i) => <p key={i} dangerouslySetInnerHTML={html(p)} />)}
            {s.itens && (
              <ul>
                {s.itens.map((item, i) => <li key={i} dangerouslySetInnerHTML={html(item)} />)}
              </ul>
            )}
            {n === 0 && ctaMeio}
          </section>
        ))}

        {v.faq?.length ? (
          <section>
            <h2>{t('faqTitulo')}</h2>
            {v.faq.map((q) => (
              <div key={q.pergunta} className="mb-5">
                <h3 className="font-semibold text-gray-900 mb-1">{q.pergunta}</h3>
                <p dangerouslySetInnerHTML={html(q.resposta)} />
              </div>
            ))}
          </section>
        ) : null}
      </div>

      <aside className="mt-10 rounded-xl bg-primary-50 border border-primary-100 p-6">
        <p className="font-semibold text-gray-900">{t(`cta.${cta}.titulo`)}</p>
        <p className="text-gray-700 mt-1">{t(`cta.${cta}.texto`)}</p>
        <Link href={ctaHref} className="btn-primary inline-block mt-4">{t(`cta.${cta}.botao`)}</Link>
      </aside>

      {/* outros guias do mesmo idioma (antes os guias nao se linkavam) */}
      {(() => {
        const outros = guiasDoIdioma(locale).filter((g) => g.guia.slug !== guia.slug).slice(0, 4);
        return outros.length ? (
          <nav aria-label={t('leiaTambem')} className="mt-10">
            <h2 className="text-lg font-semibold text-gray-900 mb-3">{t('leiaTambem')}</h2>
            <ul className="space-y-2">
              {outros.map((o) => (
                <li key={o.guia.slug}><a href={hrefNoIdioma(locale, caminhoDoGuia(o.guia, locale))} className="text-primary-600 hover:underline">{o.versao.titulo}</a></li>
              ))}
            </ul>
          </nav>
        ) : null;
      })()}

      {v.fontes?.length ? (
        <section className="mt-10 border-t pt-6">
          <h2 className="text-base font-semibold text-gray-900 mb-2">{t('fontesTitulo')}</h2>
          <ul className="text-sm text-gray-600 space-y-1 list-disc pl-5">
            {v.fontes.map((f) => (
              <li key={f.url}>
                <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:underline">{f.nome}</a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
