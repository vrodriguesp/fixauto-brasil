// Textos por PACOTE do ciclo completo da oficina (P0, 28/11): cada pacote so mexe na propria pasta
// i18n/locales/<ns>/<idioma>.json (gerada por scripts/gerar-traducoes-oficina.mjs --pacote <ns> a partir de
// scripts/traducoes/<ns>.mjs). i18n/index.ts junta cada pasta em translation.<ns> (merge raso por cima do que ja
// existir nos locales principais). Pasta nova = registrar aqui (scripts/checar-traducoes.mjs confere).
// Arquivo sem dependencias do React Native: tambem roda no node (scripts/teste-oficina.ts).
import oficinaApp_pt from './locales/oficinaApp/pt.json';
import oficinaApp_ptPT from './locales/oficinaApp/pt-PT.json';
import oficinaApp_en from './locales/oficinaApp/en.json';
import oficinaApp_et from './locales/oficinaApp/et.json';
import oficinaApp_it from './locales/oficinaApp/it.json';
import oficinaApp_ru from './locales/oficinaApp/ru.json';
import servico_pt from './locales/servico/pt.json';
import servico_ptPT from './locales/servico/pt-PT.json';
import servico_en from './locales/servico/en.json';
import servico_et from './locales/servico/et.json';
import servico_it from './locales/servico/it.json';
import servico_ru from './locales/servico/ru.json';
import posAceite_pt from './locales/posAceite/pt.json';
import posAceite_ptPT from './locales/posAceite/pt-PT.json';
import posAceite_en from './locales/posAceite/en.json';
import posAceite_et from './locales/posAceite/et.json';
import posAceite_it from './locales/posAceite/it.json';
import posAceite_ru from './locales/posAceite/ru.json';
import andamento_pt from './locales/andamento/pt.json';
import andamento_ptPT from './locales/andamento/pt-PT.json';
import andamento_en from './locales/andamento/en.json';
import andamento_et from './locales/andamento/et.json';
import andamento_it from './locales/andamento/it.json';
import andamento_ru from './locales/andamento/ru.json';
import pecasApp_pt from './locales/pecasApp/pt.json';
import pecasApp_ptPT from './locales/pecasApp/pt-PT.json';
import pecasApp_en from './locales/pecasApp/en.json';
import pecasApp_et from './locales/pecasApp/et.json';
import pecasApp_it from './locales/pecasApp/it.json';
import pecasApp_ru from './locales/pecasApp/ru.json';
import oficinaMais_pt from './locales/oficinaMais/pt.json';
import oficinaMais_ptPT from './locales/oficinaMais/pt-PT.json';
import oficinaMais_en from './locales/oficinaMais/en.json';
import oficinaMais_et from './locales/oficinaMais/et.json';
import oficinaMais_it from './locales/oficinaMais/it.json';
import oficinaMais_ru from './locales/oficinaMais/ru.json';
import balcao_pt from './locales/balcao/pt.json';
import balcao_ptPT from './locales/balcao/pt-PT.json';
import balcao_en from './locales/balcao/en.json';
import balcao_et from './locales/balcao/et.json';
import balcao_it from './locales/balcao/it.json';
import balcao_ru from './locales/balcao/ru.json';
import appCiclo_pt from './locales/appCiclo/pt.json';
import appCiclo_ptPT from './locales/appCiclo/pt-PT.json';
import appCiclo_en from './locales/appCiclo/en.json';
import appCiclo_et from './locales/appCiclo/et.json';
import appCiclo_it from './locales/appCiclo/it.json';
import appCiclo_ru from './locales/appCiclo/ru.json';
import iaApp_pt from './locales/iaApp/pt.json';
import iaApp_ptPT from './locales/iaApp/pt-PT.json';
import iaApp_en from './locales/iaApp/en.json';
import iaApp_et from './locales/iaApp/et.json';
import iaApp_it from './locales/iaApp/it.json';
import iaApp_ru from './locales/iaApp/ru.json';
import fixApp_pt from './locales/fixApp/pt.json';
import fixApp_ptPT from './locales/fixApp/pt-PT.json';
import fixApp_en from './locales/fixApp/en.json';
import fixApp_et from './locales/fixApp/et.json';
import fixApp_it from './locales/fixApp/it.json';
import fixApp_ru from './locales/fixApp/ru.json';
import linkSms_pt from './locales/linkSms/pt.json';
import linkSms_ptPT from './locales/linkSms/pt-PT.json';
import linkSms_en from './locales/linkSms/en.json';
import linkSms_et from './locales/linkSms/et.json';
import linkSms_it from './locales/linkSms/it.json';
import linkSms_ru from './locales/linkSms/ru.json';

export const IDIOMAS_APP = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'] as const;
export type IdiomaApp = (typeof IDIOMAS_APP)[number];
type Textos = Record<string, unknown>;

export const PACOTES: Record<string, Record<IdiomaApp, Textos>> = {
  oficinaApp: { pt: oficinaApp_pt, 'pt-PT': oficinaApp_ptPT, en: oficinaApp_en, et: oficinaApp_et, it: oficinaApp_it, ru: oficinaApp_ru },
  servico: { pt: servico_pt, 'pt-PT': servico_ptPT, en: servico_en, et: servico_et, it: servico_it, ru: servico_ru },
  posAceite: { pt: posAceite_pt, 'pt-PT': posAceite_ptPT, en: posAceite_en, et: posAceite_et, it: posAceite_it, ru: posAceite_ru },
  andamento: { pt: andamento_pt, 'pt-PT': andamento_ptPT, en: andamento_en, et: andamento_et, it: andamento_it, ru: andamento_ru },
  pecasApp: { pt: pecasApp_pt, 'pt-PT': pecasApp_ptPT, en: pecasApp_en, et: pecasApp_et, it: pecasApp_it, ru: pecasApp_ru },
  oficinaMais: { pt: oficinaMais_pt, 'pt-PT': oficinaMais_ptPT, en: oficinaMais_en, et: oficinaMais_et, it: oficinaMais_it, ru: oficinaMais_ru },
  balcao: { pt: balcao_pt, 'pt-PT': balcao_ptPT, en: balcao_en, et: balcao_et, it: balcao_it, ru: balcao_ru },
  appCiclo: { pt: appCiclo_pt, 'pt-PT': appCiclo_ptPT, en: appCiclo_en, et: appCiclo_et, it: appCiclo_it, ru: appCiclo_ru },
  iaApp: { pt: iaApp_pt, 'pt-PT': iaApp_ptPT, en: iaApp_en, et: iaApp_et, it: iaApp_it, ru: iaApp_ru },
  // correcoes do reteste 28/11 (fix-ciclo-app)
  fixApp: { pt: fixApp_pt, 'pt-PT': fixApp_ptPT, en: fixApp_en, et: fixApp_et, it: fixApp_it, ru: fixApp_ru },
  // link curto do SMS bipfix.com/s/<chave> aberto pelo app (07/12, app/s/[chave].tsx)
  linkSms: { pt: linkSms_pt, 'pt-PT': linkSms_ptPT, en: linkSms_en, et: linkSms_et, it: linkSms_it, ru: linkSms_ru },
};

/** locale principal + pastas dos pacotes: translation.<ns> = { ...principal[ns], ...pasta } (merge raso) */
export function comPacotes(idioma: IdiomaApp, base: Textos): Textos {
  const out: Textos = { ...base };
  for (const [ns, porIdioma] of Object.entries(PACOTES)) {
    const atual = base[ns];
    out[ns] = { ...(atual && typeof atual === 'object' ? (atual as Textos) : {}), ...porIdioma[idioma] };
  }
  return out;
}
