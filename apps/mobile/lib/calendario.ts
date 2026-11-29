// Calendario do mes do seletor de datas da oficina (dono 29/11, ponto 3). Puro (teste: scripts/teste-fix-app.ts).
export const mesDe = (ymd: string) => ymd.slice(0, 7);

/** grade do mes (segunda a domingo): null = casa vazia antes do dia 1 / depois do ultimo */
export function gradeDoMes(mes: string): (string | null)[] {
  const [a, m] = mes.split('-').map(Number);
  const primeiro = new Date(Date.UTC(a, m - 1, 1));
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const antes = (primeiro.getUTCDay() + 6) % 7; // segunda = 0
  const casas: (string | null)[] = Array.from({ length: antes }, () => null);
  for (let d = 1; d <= dias; d++) casas.push(`${mes}-${String(d).padStart(2, '0')}`);
  while (casas.length % 7) casas.push(null);
  return casas;
}
export const somarMes = (mes: string, n: number) => { const [a, m] = mes.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

