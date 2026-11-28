// Idioma do app -> locale do Intl (mesma tabela do site, INTL_LOCALE): datas e numeros no formato do idioma.
// H13 (reteste 28/11): o app passava 'en' direto ao Intl e saia data americana (11/28, "Fri, 11/13") numa tela e
// britanica (28/11/2026) em outra; 'pt' sem regiao tambem variava. Agora todas as telas usam en-GB, pt-BR, et-EE...
const INTL: Record<string, string> = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };
export const intlLocale = (idioma: string | null | undefined): string => INTL[idioma || ''] || INTL[(idioma || '').split('-')[0]] || 'en-GB';
