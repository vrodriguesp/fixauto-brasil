import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

import pt from './locales/pt.json';
import en from './locales/en.json';
import et from './locales/et.json';
import it from './locales/it.json';
import ptPT from './locales/pt-PT.json';
import ru from './locales/ru.json';
import { comPacotes } from './pacotes';
import { instalarPluralRules } from '../lib/plural';

// PB02 (reteste 28/11): o Hermes nao tem Intl.PluralRules (russo "7 дня"); antes do i18next, um minimo com as regras
// dos 6 idiomas (lib/plural.ts). Num motor com o Intl completo nada muda.
instalarPluralRules();

const SUPPORTED = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'] as const;
export type SupportedLocale = (typeof SUPPORTED)[number];

// Portugues de Portugal pela regiao do aparelho; idioma sem versao -> ingles
// (antes caia no portugues do Brasil, inclusive para quem usa russo).
function detectDeviceLocale(): SupportedLocale {
  const l = Localization.getLocales()[0];
  const idioma = l?.languageCode || '';
  // idioma escolhido so para o app nos Ajustes vem na etiqueta (pt-PT), nao na regiao do aparelho
  if (idioma === 'pt') return /^pt-PT/i.test(l?.languageTag || '') || l?.regionCode === 'PT' ? 'pt-PT' : 'pt';
  return (SUPPORTED as readonly string[]).includes(idioma) ? (idioma as SupportedLocale) : 'en';
}

i18n.use(initReactI18next).init({
  // + textos dos pacotes do ciclo da oficina (i18n/locales/<ns>/<idioma>.json -> translation.<ns>; i18n/pacotes.ts)
  resources: {
    pt: { translation: comPacotes('pt', pt) },
    en: { translation: comPacotes('en', en) },
    et: { translation: comPacotes('et', et) },
    it: { translation: comPacotes('it', it) },
    'pt-PT': { translation: comPacotes('pt-PT', ptPT) },
    ru: { translation: comPacotes('ru', ru) },
  },
  lng: detectDeviceLocale(),
  fallbackLng: 'en',
  // i18next por padrao interpola com chave DUPLA ({{variavel}}), mas todos
  // os textos em locales/*.json foram escritos com chave SIMPLES
  // ({variavel} - mesma convencao usada no site e no lib/notif-i18n.ts) -
  // sem isso, toda string com variavel (ex: "Ola, {nome}") aparecia
  // literal na tela, sem nunca substituir pelo valor de verdade. Achado
  // testando o app de verdade (nao so tsc), corrigido configurando o
  // interpolador pra chave simples em vez de reescrever ~50 chaves de
  // traducao.
  interpolation: { escapeValue: false, prefix: '{', suffix: '}' },
});

export default i18n;

// quantidade de dias: com 1 usa a chave "<chave>_um" (singular: "1 day", "1 päev", "1 giorno"...),
// senao a chave normal com a variavel ({n} ou {dias})
export function tDias(t: (k: string, v?: Record<string, unknown>) => string, chave: string, n: number, variavel: 'n' | 'dias' = 'dias') {
  return n === 1 ? t(`${chave}_um`) : t(chave, { [variavel]: n });
}
