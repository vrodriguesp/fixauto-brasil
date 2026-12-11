import { createClient } from '@supabase/supabase-js';
import { indexavel } from '@/lib/mercados';
import { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { cidadeTemListaPropria, hreflangAlternates, localizedUrl, slugCidade } from '@/lib/seo-utils';
import { alternatesDoGuia, caminhoDoGuia, todosOsGuias } from '@/lib/guias';
import { perfisDeTeste } from '@/lib/oficinas-teste';
import { fetchSemCache } from '@/lib/fetch-sem-cache';
import { listarLojasPublicas } from '@/lib/loja-publica';
import { LOCALES_LOJA } from '@/lib/loja-publica-regras';
import { alternatesLoja } from './[locale]/lojas/loja-seo';


// Sem isso, o sitemap fica congelado com os dados de quando a build rodou -
// oficinas novas so apareceriam apos o proximo deploy manual.
// 10 min: oficina apagada/desativada sai rapido (com 1 h, cadastros de teste
// ficavam no sitemap respondendo 404 - auditoria SEO de 08/10).
export const revalidate = 600;

function localizedEntries(
  path: string,
  opts: { changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']; priority: number; lastModified: Date }
): MetadataRoute.Sitemap {
  const { languages } = hreflangAlternates(routing.defaultLocale, path);
  return routing.locales.filter((locale) => indexavel(locale, path)).map((locale) => ({
    url: localizedUrl(locale, path),
    lastModified: opts.lastModified,
    changeFrequency: opts.changeFrequency,
    priority: opts.priority,
    alternates: { languages },
  }));
}

// Data real da ultima mudanca de conteudo de cada pagina estatica. Antes era
// new Date() (a hora do pedido) em todas: o Google passa a ignorar lastmod que
// muda a cada leitura. ATUALIZE a data da pagina quando mudar o texto dela.
const MUDOU = {
  paginas: new Date('2026-10-09'), // home, emergencia, para-oficinas, seja-parceiro, docs (enderecos por pais em 09/10)
  legal: new Date('2026-09-28'), // termos e privacidade
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '', { global: { fetch: fetchSemCache } });

  // Paginas estaticas, uma entrada por idioma (com hreflang cruzado)
  const staticPages: MetadataRoute.Sitemap = [
    // raiz: pagina de escolha de idioma (x-default)
    { url: 'https://bipfix.com/', lastModified: new Date('2026-10-09'), changeFrequency: 'monthly', priority: 0.5, alternates: { languages: hreflangAlternates(routing.defaultLocale, '').languages } },
    // '' e nao '/': a home de cada versao e https://bipfix.com/it/it (sem barra),
    // como declara o canonical.
    ...localizedEntries('', { changeFrequency: 'weekly', priority: 1, lastModified: MUDOU.paginas }),
    ...localizedEntries('/emergencia', { changeFrequency: 'monthly', priority: 0.8, lastModified: MUDOU.paginas }),
    ...localizedEntries('/para-oficinas', { changeFrequency: 'monthly', priority: 0.9, lastModified: MUDOU.paginas }),
    ...localizedEntries('/para-motoristas', { changeFrequency: 'monthly', priority: 0.9, lastModified: new Date('2026-11-06') }),
    ...localizedEntries('/seja-parceiro', { changeFrequency: 'monthly', priority: 0.9, lastModified: MUDOU.paginas }),
    ...localizedEntries('/sobre', { changeFrequency: 'monthly', priority: 0.6, lastModified: MUDOU.paginas }),
    ...localizedEntries('/termos', { changeFrequency: 'yearly', priority: 0.3, lastModified: MUDOU.legal }),
    ...localizedEntries('/privacidade', { changeFrequency: 'yearly', priority: 0.3, lastModified: MUDOU.legal }),
    ...localizedEntries('/docs', { changeFrequency: 'monthly', priority: 0.6, lastModified: MUDOU.paginas }),
    ...localizedEntries('/docs/cliente', { changeFrequency: 'monthly', priority: 0.5, lastModified: MUDOU.paginas }),
    ...localizedEntries('/docs/oficina', { changeFrequency: 'monthly', priority: 0.5, lastModified: MUDOU.paginas }),
  ];

  // Paginas dinamicas de oficinas ativas.
  // Cuidado: a tabela "oficinas" nao tem coluna "updated_at" (so
  // "created_at") - selecionar/ordenar por "updated_at" fazia essa query
  // falhar silenciosamente (o erro era descartado no destructuring) e o
  // sitemap nunca listava nenhuma oficina, mesmo com oficinas ativas no banco.
  const { data: todasAtivas } = await supabase
    .from('oficinas')
    .select('id, profile_id, cidade, created_at, nome_fantasia, endereco, especialidades')
    .eq('ativa', true)
    .order('created_at', { ascending: false });
  // conta de teste nunca vai ao Google; se nao der para saber quais sao, o
  // sitemap sai desta vez sem os perfis de oficina (melhor que expor a de teste)
  const teste = await perfisDeTeste().catch(() => null);
  // So perfis completos e com mais de 24 h: cadastro de teste ou pela metade
  // nunca vai ao Google (e some antes de virar 404 no sitemap).
  const umDiaAtras = Date.now() - 24 * 3600 * 1000;
  const oficinas = !teste ? [] : (todasAtivas || []).filter((o: any) =>
    !teste.has(o.profile_id) &&
    o.nome_fantasia && o.endereco && o.cidade && (o.especialidades || []).length > 0 && new Date(o.created_at).getTime() < umDiaAtras);

  const oficinasPages: MetadataRoute.Sitemap = (oficinas || []).flatMap((oficina) =>
    localizedEntries(`/oficinas/${oficina.id}`, {
      changeFrequency: 'weekly',
      priority: 0.8,
      lastModified: oficina.created_at ? new Date(oficina.created_at) : new Date(),
    })
  );

  // Listagem /oficinas (e uma pagina por cidade) so entra no sitemap quando
  // ha oficina ativa - vazia ela sai com noindex (ver oficinas/page.tsx).
  // A lista muda quando entra uma oficina: data da mais recente (consulta ja
  // vem ordenada por created_at desc).
  const oficinaMaisRecente = oficinas?.[0]?.created_at ? new Date(oficinas[0].created_at) : MUDOU.paginas;
  // Cidades consolidadas na lista geral (Tallinn) ficam de fora: o canonical delas e a lista geral.
  const cidadeSlugs = Array.from(new Set((oficinas || []).map((o) => slugCidade(o.cidade || '')).filter(cidadeTemListaPropria)));
  const listagemPages: MetadataRoute.Sitemap =
    (oficinas || []).length > 0
      ? [
          ...localizedEntries('/oficinas', { changeFrequency: 'daily', priority: 0.9, lastModified: oficinaMaisRecente }),
          ...cidadeSlugs.flatMap((slug) =>
            localizedEntries(`/oficinas?cidade=${slug}`, { changeFrequency: 'daily', priority: 0.8, lastModified: oficinaMaisRecente })
          ),
        ]
      : [];

  // Guias: cada guia so nos idiomas em que existe, com hreflang so entre eles
  // (mesma regra da pagina - ver lib/guias.ts). O indice /guias entra so nos
  // idiomas que tem pelo menos um guia (vazio ele sai com noindex).
  const guias = todosOsGuias();
  const guiasPages: MetadataRoute.Sitemap = guias.flatMap((guia) => {
    const { languages } = alternatesDoGuia(guia, routing.defaultLocale);
    return routing.locales
      .filter((l) => guia.versoes[l] && indexavel(l, '/guias'))
      .map((l) => ({
        url: localizedUrl(l, caminhoDoGuia(guia, l)),
        lastModified: new Date(guia.atualizado),
        changeFrequency: 'monthly' as const,
        priority: 0.8,
        alternates: { languages },
      }));
  });
  const idiomasComGuia = routing.locales.filter((l) => indexavel(l, '/guias') && guias.some((g) => g.versoes[l]));
  const guiasIndex: MetadataRoute.Sitemap = idiomasComGuia.map((l) => ({
    url: localizedUrl(l, '/guias'),
    lastModified: new Date(guias.filter((g) => g.versoes[l]).map((g) => g.atualizado).sort().pop()!),
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  // Pecas lote 4: paginas publicas das lojas - so as indexaveis (interruptor proprio ligado, nao teste,
  // perfil completo), so nos idiomas da Estonia; a lista entra quando ha pelo menos uma. Erro = sem lojas.
  const lojas = (await listarLojasPublicas().catch(() => [])).filter((l) => l.indexavel);
  const entradaLoja = (interno: string, lastModified: Date, priority: number): MetadataRoute.Sitemap => {
    const { languages } = alternatesLoja('et', interno);
    return LOCALES_LOJA.map((l) => ({ url: localizedUrl(l, interno), lastModified, changeFrequency: 'weekly' as const, priority, alternates: { languages } }));
  };
  const lojasPages: MetadataRoute.Sitemap = lojas.length
    ? [
        ...entradaLoja('/lojas', new Date(lojas.map((l) => l.created_at).sort().pop()!), 0.7),
        ...lojas.flatMap((l) => entradaLoja(`/lojas/${l.segmento}`, new Date(l.created_at), 0.6)),
      ]
    : [];

  return [...staticPages, ...listagemPages, ...guiasIndex, ...guiasPages, ...oficinasPages, ...lojasPages];
}
