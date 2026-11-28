import { intlLocale } from './intl';

// Nota das oficinas para o motorista (reteste 28/11):
// - H10/B20: regra do dono (18/11) - nenhuma nota/selo de reputacao antes de 3 avaliacoes. Com 1 ou 2 o motorista via
//   "4.5 ★ (2 hinnangut)" (e "1 hinnangut"); agora ve "ainda poucas avaliacoes". O marcador "melhor avaliada" tambem
//   so com 3 ou mais.
// - I-148: "4.5" com ponto em et/ru/pt/it e 5 estrelas cheias para 4,5. Agora "4,5" no formato do idioma e meia estrela.
export const MIN_AVALIACOES_PUBLICAS = 3;

export const notaPublica = (total: number | null | undefined): boolean => Number(total || 0) >= MIN_AVALIACOES_PUBLICAS;

/** "4,5" (et/ru/pt/it) / "4.5" (en), sempre 1 casa */
export function notaNoIdioma(media: number | null | undefined, idioma: string): string {
  return new Intl.NumberFormat(intlLocale(idioma), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(media) || 0);
}

/** 5 icones: cheia, meia ou vazia (4,5 = 4 cheias + meia) */
export function iconesEstrelas(media: number | null | undefined): ('star' | 'star-half' | 'star-outline')[] {
  const m = Math.max(0, Math.min(5, Math.round((Number(media) || 0) * 2) / 2));
  return [1, 2, 3, 4, 5].map((i) => (i <= m ? 'star' : i - 0.5 === m ? 'star-half' : 'star-outline'));
}
