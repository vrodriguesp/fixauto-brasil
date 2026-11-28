// Preferencia do motorista (114; igual ao site apps/web/src/lib/preferencia-horario.ts): dias da semana
// (1 = segunda ... 6 = sabado) + manha/tarde + 'qualquer' (dia util) / 'urgente'. O app da oficina mostra a faixa
// "Quando o motorista pode levar o carro" e marca os dias/faixas que servem no formulario do orcamento (28/11),
// com o mesmo ponto azul (sky-500) do mini calendario do site.
export type PreferenciaHorario = { v: 1; dias: number[]; partes: ('manha' | 'tarde')[]; opcao: 'qualquer' | 'urgente' | null };

export const ehPreferencia = (x: unknown): x is PreferenciaHorario => !!x && typeof x === 'object' && Array.isArray((x as any).dias);

/** tem algo a mostrar (dias, parte do dia ou opcao) */
export const temPreferencia = (p: unknown): p is PreferenciaHorario =>
  ehPreferencia(p) && (!!p.dias?.length || !!p.partes?.length || !!p.opcao);

/** dias preferidos como dia da semana do JS (0 = domingo ... 6 = sabado) */
export function diasSemanaPreferidos(p: PreferenciaHorario | null | undefined): number[] {
  if (!p) return [];
  if (p.opcao === 'qualquer' && !p.dias.length) return [1, 2, 3, 4, 5];
  return (p.dias || []).slice();
}

/** a data (AAAA-MM-DD) e um dia que o motorista marcou (sem dias marcados = nenhum dia realcado) */
export function diaPreferido(ymd: string, p: PreferenciaHorario | null | undefined): boolean {
  const dias = diasSemanaPreferidos(p);
  return dias.length > 0 && dias.includes(new Date(`${ymd}T12:00:00Z`).getUTCDay());
}

/** so uma parte do dia marcada = essa e a preferida; as duas (ou nenhuma) = sem preferencia de parte */
export function partePreferida(p: PreferenciaHorario | null | undefined): 'manha' | 'tarde' | null {
  return p?.partes?.length === 1 ? p.partes[0] : null;
}

/** "ter., qui. · à tarde" / "o quanto antes" (t = i18next do app, chaves oficina.*) */
export function textoPreferencia(p: PreferenciaHorario | null | undefined, t: (k: string) => string): string {
  if (!temPreferencia(p)) return '';
  return [
    p.opcao === 'urgente' ? t('oficina.prefUrgente') : p.opcao === 'qualquer' ? t('oficina.prefQualquerDia') : (p.dias || []).map((d) => t(`oficina.diaSemana_${d}`)).join(', '),
    (p.partes || []).map((x) => t(`oficina.${x}`)).join(' / '),
  ].filter(Boolean).join(' · ');
}
