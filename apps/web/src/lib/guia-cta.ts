// Convite do assunto logo depois da 1a parte de cada guia (analise Fable 11/12, item 2).
// O toque conta no funil de sempre (/api/funil, tabela funil_contagem da 073): funil 'guia_site',
// etapa 'cta_<chave>_<idioma>' (ex.: cta_pneus_ru). Sem tabela nova, sem dado pessoal.
// A chave vem do arquivo do guia (content/guias/<slug>.json -> ctaMeio.chave); chave fora desta
// lista nao conta (o servidor confere).
export const CHAVES_CTA_GUIA = ['inspecao', 'pneus', 'acidente', 'seguro', 'precos', 'comparar', 'escolher', 'geral'] as const;
export type ChaveCtaGuia = (typeof CHAVES_CTA_GUIA)[number];

export const FUNIL_GUIA = 'guia_site';
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];

export const etapaCtaGuia = (chave: string, locale: string) =>
  `cta_${(CHAVES_CTA_GUIA as readonly string[]).includes(chave) ? chave : 'geral'}_${locale}`;

/** Todas as etapas validas do funil dos guias (lista fechada para o /api/funil). */
export const ETAPAS_GUIA = CHAVES_CTA_GUIA.flatMap((c) => IDIOMAS.map((l) => etapaCtaGuia(c, l)));
