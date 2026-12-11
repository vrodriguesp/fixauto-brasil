import { routing, hreflangsDe, X_DEFAULT_LOCALE, localePrefix, hrefNoIdioma } from '@/i18n/routing';
import { indexavel } from '@/lib/mercados';
import { MIN_HISTORICO_SELOS } from '@/lib/oficina-publica';

interface OficinaSchema {
  id: string;
  nome_fantasia: string;
  endereco: string;
  cidade: string;
  estado: string;
  cep?: string;
  pais?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  especialidades?: string[];
  /** descricao na lingua da pagina (traducao guardada) - auditoria 18/11 */
  descricao?: string | null;
  logo_url?: string | null;
  profile?: {
    telefone?: string | null;
    nome?: string;
  } | null;
  horario_funcionamento?: Partial<Record<keyof typeof DIA_SCHEMA, { aberto: boolean; inicio: string; fim: string }>> | null;
}

// Chaves de oficinas.horario_funcionamento -> dia da semana do schema.org
const DIA_SCHEMA = {
  seg: 'Monday',
  ter: 'Tuesday',
  qua: 'Wednesday',
  qui: 'Thursday',
  sex: 'Friday',
  sab: 'Saturday',
  dom: 'Sunday',
} as const;

interface AvaliacaoSchema {
  nota: number;
  comentario?: string | null;
  cliente?: {
    nome?: string;
  } | null;
}

interface FAQItem {
  pergunta: string;
  resposta: string;
}

const BASE_URL = 'https://bipfix.com';

// Oficinas digitam a cidade livremente no cadastro (ex: "sao paulo", tudo
// minusculo, sem acento) - isso vaza pro title/description exibido no
// Google, entao pelo menos capitaliza cada palavra aqui na exibicao, sem
// mexer no valor salvo no banco.
export function capitalizarCidade(cidade: string): string {
  return cidade
    .trim()
    .split(/\s+/)
    .map((palavra) => (palavra.length > 2 ? palavra.charAt(0).toUpperCase() + palavra.slice(1) : palavra))
    .join(' ');
}

// Nome da cidade na lingua da pagina (Fable 11/12, item 9): quem busca em russo escreve
// "автосервис Таллинн", e o cadastro guarda "Tallinn". SO PARA EXIBIR (texto, title, description):
// URL, filtro (?cidade=) e banco continuam com o valor salvo. Chave = slugCidade (sem acento).
// nom = nominativo ("Таллинн"), prep = preposicional, para textos com "в ..." ("в Таллинне").
const CIDADES_NO_IDIOMA: Record<string, Record<string, { nom: string; prep: string }>> = {
  ru: {
    tallinn: { nom: 'Таллинн', prep: 'Таллинне' },
    tartu: { nom: 'Тарту', prep: 'Тарту' },
    parnu: { nom: 'Пярну', prep: 'Пярну' },
    narva: { nom: 'Нарва', prep: 'Нарве' },
    maardu: { nom: 'Маарду', prep: 'Маарду' },
    saue: { nom: 'Сауэ', prep: 'Сауэ' },
    loo: { nom: 'Лоо', prep: 'Лоо' },
    keila: { nom: 'Кейла', prep: 'Кейле' },
    viljandi: { nom: 'Вильянди', prep: 'Вильянди' },
    rakvere: { nom: 'Раквере', prep: 'Раквере' },
    haapsalu: { nom: 'Хаапсалу', prep: 'Хаапсалу' },
    sillamae: { nom: 'Силламяэ', prep: 'Силламяэ' },
    'kohtla-jarve': { nom: 'Кохтла-Ярве', prep: 'Кохтла-Ярве' },
  },
};

export function cidadeNoIdioma(cidade: string, locale: string, caso: 'nom' | 'prep' = 'nom'): string {
  const nome = capitalizarCidade(cidade || '');
  return CIDADES_NO_IDIOMA[locale]?.[slugCidade(nome)]?.[caso] || nome;
}

// Chave estavel de cidade pra filtro/URL (?cidade=sao-paulo): "São Paulo",
// "sao paulo" e "SAO PAULO " viram a mesma cidade.
export function slugCidade(cidade: string): string {
  return cidade
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Cidades cuja lista (/oficinas?cidade=<slug>) e consolidada na lista geral
// (Fable 11/12, secao 3.2 e item 9; OK do dono 11/12): enquanto quase todas as
// oficinas estao em Tallinn, "?cidade=tallinn" e quase a mesma pagina que a lista
// geral (13 x 14 oficinas) e o Google nao indexa nenhuma das duas. A pagina continua
// funcionando (filtro, title), mas o canonical e o hreflang apontam pra lista geral e
// ela sai do sitemap. As outras cidades (ex.: Loo, decisao do dono 24/11) seguem com
// canonical proprio. Rever quando outras cidades tiverem oficinas proprias.
const CIDADES_NA_LISTA_GERAL = new Set(['tallinn']);

/** Caminho canonico da lista de oficinas filtrada por `slug` de cidade (slugCidade). */
export function caminhoListaCidade(slug: string | null | undefined): string {
  return slug && !CIDADES_NA_LISTA_GERAL.has(slug) ? `/oficinas?cidade=${slug}` : '/oficinas';
}

/** A cidade tem pagina propria (canonical + sitemap) ou esta consolidada na lista geral? */
export function cidadeTemListaPropria(slug: string): boolean {
  return Boolean(slug) && !CIDADES_NA_LISTA_GERAL.has(slug);
}

/**
 * Gera Schema.org JSON-LD para AutoRepair / LocalBusiness
 */
export function generateAutoRepairSchema(oficina: OficinaSchema, locale: string = routing.defaultLocale) {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': ['AutoRepair', 'LocalBusiness'],
    // @id identifica a oficina (mesma em todos os idiomas); url e a pagina
    // deste idioma, igual ao canonical dela.
    '@id': `${BASE_URL}/oficinas/${oficina.id}`,
    name: oficina.nome_fantasia,
    url: localizedUrl(locale, `/oficinas/${oficina.id}`),
    ...(oficina.descricao ? { description: oficina.descricao } : {}),
    ...(oficina.logo_url ? { image: oficina.logo_url, logo: oficina.logo_url } : {}),
    address: {
      '@type': 'PostalAddress',
      streetAddress: oficina.endereco,
      addressLocality: oficina.cidade,
      addressRegion: oficina.estado,
      postalCode: oficina.cep || undefined,
      // Sem fallback fixo pra 'BR': a oficina pode ser de qualquer pais
      // (piloto e europeu) - melhor omitir o campo que declarar um pais
      // errado quando o cadastro ainda nao tem `pais` preenchido.
      addressCountry: oficina.pais || undefined,
    },
    areaServed: {
      '@type': 'City',
      name: oficina.cidade,
    },
  };

  // Horario REAL cadastrado pela oficina; sem horario o campo fica de fora.
  // Antes era Seg-Sex 08-18 / Sab 08-12 fixo para toda oficina, mais um
  // priceRange '$$' inventado - dado estruturado falso e pior que ausente.
  const horario = oficina.horario_funcionamento;
  if (horario) {
    const abertos = (Object.keys(DIA_SCHEMA) as (keyof typeof DIA_SCHEMA)[])
      .map((chave) => ({ dayOfWeek: DIA_SCHEMA[chave], h: horario[chave] }))
      .filter(({ h }) => h?.aberto && h.inicio && h.fim);
    if (abertos.length) {
      schema.openingHoursSpecification = abertos.map(({ dayOfWeek, h }) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek,
        opens: h!.inicio,
        closes: h!.fim,
      }));
    }
  }

  if (oficina.profile?.telefone) {
    schema.telephone = oficina.profile.telefone;
  }

  if (oficina.latitude && oficina.longitude) {
    schema.geo = {
      '@type': 'GeoCoordinates',
      latitude: oficina.latitude,
      longitude: oficina.longitude,
    };
  }

  return schema;
}

/**
 * Gera Schema.org JSON-LD para AggregateRating
 */
export function generateReviewSchema(
  oficina: OficinaSchema,
  avaliacoes: AvaliacaoSchema[]
) {
  // sem historico (menos de MIN_HISTORICO_SELOS avaliacoes) nem nota agregada nos dados estruturados (dono 18/11)
  if (avaliacoes.length < MIN_HISTORICO_SELOS) return null;

  const totalNotas = avaliacoes.reduce((sum, a) => sum + a.nota, 0);
  const media = totalNotas / avaliacoes.length;

  return {
    '@context': 'https://schema.org',
    '@type': 'AutoRepair',
    '@id': `${BASE_URL}/oficinas/${oficina.id}`,
    name: oficina.nome_fantasia,
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: media.toFixed(1),
      bestRating: '5',
      worstRating: '1',
      ratingCount: avaliacoes.length,
    },
    review: avaliacoes
      .filter((a) => a.comentario)
      .slice(0, 10)
      .map((a) => ({
        '@type': 'Review',
        reviewRating: {
          '@type': 'Rating',
          ratingValue: a.nota,
          bestRating: '5',
        },
        author: {
          '@type': 'Person',
          name: a.cliente?.nome || 'Cliente',
        },
        reviewBody: a.comentario,
      })),
  };
}

/**
 * Gera { canonical, languages } pro campo `alternates` do generateMetadata.
 *
 * IMPORTANTE: quando uma pagina/layout define seu proprio `alternates` no
 * generateMetadata, isso SUBSTITUI por completo o `alternates` herdado do
 * layout pai (Next.js nao faz merge profundo de campos de objeto aninhados,
 * so merge raso por chave de topo) - o `languages` (hreflang) do
 * `[locale]/layout.tsx`, que so cobre a home, se perde silenciosamente em
 * qualquer pagina com metadata propria. Toda pagina que define `alternates`
 * deve usar este helper para nao perder o hreflang.
 *
 * `path` e relativo ao locale, sem prefixo (ex: '/seja-parceiro', '/oficinas/123').
 */
export function hreflangAlternates(locale: string, path: string) {
  // Chaves idioma-PAIS (et-EE, ru-EE, pt-BR, pt-PT...) + catch-all et/it
  // (routing.ts). x-default: raiz na home, /ee/en nas demais.
  // home: x-default = raiz "https://bipfix.com/" (pagina de escolha de idioma);
  // demais paginas: a versao em ingles
  const languages: Record<string, string> = { 'x-default': path === '' || path === '/' ? 'https://bipfix.com/' : localizedUrl(X_DEFAULT_LOCALE, path) };
  // so versoes que vao aos buscadores (mercados so de recrutamento: ver lib/mercados.ts)
  for (const l of routing.locales) {
    if (!indexavel(l, path)) continue;
    for (const codigo of hreflangsDe(l)) languages[codigo] = localizedUrl(l, path);
  }

  return {
    canonical: localizedUrl(locale, path),
    languages,
  };
}

/** URL absoluta de `path` no idioma `locale` (ex: localizedUrl('pt-PT', '/termos') -> https://bipfix.com/pt/pt/termos). */
export function localizedUrl(locale: string, path: string): string {
  return `${BASE_URL}${hrefNoIdioma(locale, path)}`;
}

/**
 * Gera Schema.org JSON-LD para FAQPage
 */
export function generateFAQSchema(faqs: FAQItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.pergunta,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.resposta,
      },
    })),
  };
}

// Imagem de compartilhamento (og:image) pelo endereco publico do idioma.
// Paginas que definem `openGraph` proprio substituem o do layout inteiro e
// perdiam a imagem; por isso cada uma repassa esta.
export function imagemCompartilhamento(locale: string) {
  return [{ url: `${BASE_URL}${localePrefix(locale)}/opengraph-image`, width: 1200, height: 630, alt: 'BipFix' }];
}
