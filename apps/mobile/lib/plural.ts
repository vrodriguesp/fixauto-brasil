// Plural dos 6 idiomas do app SEM depender do Intl.PluralRules (PB02, reteste 28/11): o Hermes do app nao tem
// Intl.PluralRules, a reserva antiga so devolvia one/other e o russo saia "через 7 дня" (devia ser "7 дней"). O
// teste em Node (teste-plural-dias) passava porque o Node tem o Intl completo. Regras do CLDR (as mesmas do Intl):
//   en, et, it, pt-PT: one = inteiro 1;  pt (Brasil): one = parte inteira 0 ou 1;
//   ru: one = termina em 1 (nao 11); few = termina em 2-4 (nao 12-14); many = outros inteiros; other = fracao.
export type CategoriaPlural = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

function partes(n: number): { i: number; v: number } {
  const abs = Math.abs(Number(n) || 0);
  const txt = String(abs);
  const ponto = txt.indexOf('.');
  return { i: Math.floor(abs), v: ponto >= 0 ? txt.length - ponto - 1 : 0 };
}

export function categoriaCardinal(n: number, locale: string): CategoriaPlural {
  const { i, v } = partes(n);
  const l = String(locale || '').toLowerCase();
  const base = l.split(/[-_]/)[0];
  if (base === 'ru') {
    if (v !== 0) return 'other';
    const m10 = i % 10, m100 = i % 100;
    if (m10 === 1 && m100 !== 11) return 'one';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'few';
    return 'many';
  }
  if (base === 'pt' && !/^pt[-_]pt/.test(l)) return i === 0 || i === 1 ? 'one' : 'other';
  return i === 1 && v === 0 ? 'one' : 'other';
}

export function categoriaOrdinal(n: number, locale: string): CategoriaPlural {
  const base = String(locale || '').toLowerCase().split(/[-_]/)[0];
  const { i } = partes(n);
  if (base === 'en') {
    const m10 = i % 10, m100 = i % 100;
    if (m10 === 1 && m100 !== 11) return 'one';
    if (m10 === 2 && m100 !== 12) return 'two';
    if (m10 === 3 && m100 !== 13) return 'few';
    return 'other';
  }
  if (base === 'it' && [8, 11, 80, 800].includes(i)) return 'many';
  return 'other';
}

/** o Intl.PluralRules deste motor funciona de verdade? (no Hermes ou nao existe ou nao conhece o russo) */
export function pluralRulesFunciona(): boolean {
  try {
    const PR = (globalThis as any).Intl?.PluralRules;
    if (typeof PR !== 'function') return false;
    return new PR('ru').select(7) === 'many' && new PR('ru').select(3) === 'few' && new PR('en').select(1) === 'one';
  } catch {
    return false;
  }
}

/** Intl.PluralRules minimo (select + resolvedOptions) para o i18next e o resto do app, so se o motor nao tiver um que funcione */
export function instalarPluralRules(): boolean {
  if (pluralRulesFunciona()) return false;
  class PluralRules {
    private locale: string;
    private type: 'cardinal' | 'ordinal';
    constructor(locales?: string | string[], opts?: { type?: 'cardinal' | 'ordinal' }) {
      this.locale = (Array.isArray(locales) ? locales[0] : locales) || 'en';
      this.type = opts?.type === 'ordinal' ? 'ordinal' : 'cardinal';
    }
    select(n: number) { return this.type === 'ordinal' ? categoriaOrdinal(n, this.locale) : categoriaCardinal(n, this.locale); }
    resolvedOptions() {
      const ru = this.locale.toLowerCase().startsWith('ru');
      return { locale: this.locale, type: this.type, pluralCategories: ru ? ['one', 'few', 'many', 'other'] : this.type === 'ordinal' ? ['one', 'two', 'few', 'other'] : ['one', 'other'] };
    }
    static supportedLocalesOf(l: string | string[]) { return Array.isArray(l) ? l : [l]; }
  }
  const g = globalThis as any;
  if (!g.Intl) g.Intl = {};
  g.Intl.PluralRules = PluralRules;
  return true;
}
