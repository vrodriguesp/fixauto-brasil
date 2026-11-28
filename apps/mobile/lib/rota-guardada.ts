// Endereco da tela para voltar depois do login (components/oficina/SoOficina.tsx): o caminho + os parametros que
// NAO sao segmentos do caminho (ex.: /pecas/<id>?pedido=<p>). Puro (teste no node: scripts/teste-oficina.ts).
export function rotaParaVoltar(caminho: string, params: Record<string, string | string[] | undefined>): string {
  const segmentos = new Set(String(caminho || '/').split('/').filter(Boolean).map((s) => decodeURIComponent(s)));
  const q: string[] = [];
  for (const [k, v] of Object.entries(params || {})) {
    if (v == null) continue;
    const valor = Array.isArray(v) ? v[0] : v;
    if (valor == null || segmentos.has(String(valor))) continue;
    q.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(valor))}`);
  }
  return `${caminho || '/'}${q.length ? `?${q.join('&')}` : ''}`;
}
