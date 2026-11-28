// B10 / B1-EE (reteste 28/11): o motorista muda o endereco do pedido digitando sem escolher a sugestao
// ("Tatari 25 Tallinn", "Ruutli 25 Parnu"). O gatilho da 102 (area_do_endereco) nao separa a rua de uma parte so
// com numero e a area ficava NULL: as oficinas viam so "EE" como local. Antes de gravar, a rota confere a area com a
// MESMA regra do banco; sem area, acrescenta a cidade das coordenadas (geocodificacao reversa, nomes locais) ao
// endereco. Sem cidade nenhuma: ENDERECO_INVALIDO (a tela pede para escolher uma sugestao).

/** Copia em TS de public.area_do_endereco (migracao 103). Mudou la, muda aqui (teste-endereco-area.ts). */
export function areaDoEndereco(p: string | null | undefined): string | null {
  if (p == null || p.trim() === '') return null;
  const partes = p.split(/\s*,\s*/);
  const n = partes.length;
  if (n === 1 && /\d/.test(partes[0]) && !/^\s*\d{4,6}\s+\D+$/.test(partes[0])) return null;
  const r: string[] = [];
  for (let i = 0; i < n; i++) {
    let p2 = partes[i].trim();
    if (p2 === '') continue;
    if (i === 0 && /\d/.test(p2) && !/^\d{4,6}\s+\D+$/.test(p2)) continue; // rua + numero
    if (/^-?\d+([.,]\d+)?$/.test(p2)) continue; // coordenada ou codigo postal solto
    p2 = p2.replace(/^\d{4,6}\s+/, '').trim();
    p2 = p2.replace(/\s+\d{4,6}$/, '').trim();
    if (p2 === '' || /\d/.test(p2)) continue;
    if (!r.includes(p2)) r.push(p2);
  }
  return r.length ? r.join(', ') : null;
}

export type Reverso = (lat: number, lon: number) => Promise<string | null>;

const USER_AGENT = 'BipFix/1.0 (+https://bipfix.com; support@bipfix.com)';

/** Cidade (ou vila/municipio) das coordenadas, no nome local (sem Accept-Language). null se nao achou. */
export const cidadePorCoordenadas: Reverso = async (lat, lon) => {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=14&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
    const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const d = await r.json();
    const a = (d && d.address) || {};
    const cidade = String(a.city || a.town || a.village || a.municipality || a.county || '').trim();
    return cidade && !/\d/.test(cidade) ? cidade : null;
  } catch {
    return null;
  }
};

/**
 * Endereco pronto para gravar: o mesmo texto quando o banco tira uma area dele; senao o texto + ", <cidade>".
 * null = nao deu para saber nem a cidade (a rota responde ENDERECO_INVALIDO).
 */
export async function enderecoComArea(endereco: string, lat: number, lon: number, reverso: Reverso = cidadePorCoordenadas): Promise<string | null> {
  if (areaDoEndereco(endereco)) return endereco;
  const cidade = await reverso(lat, lon);
  if (!cidade) return null;
  // a cidade ja esta no texto ("Tatari 25 Tallinn"): mesmo assim vira a 2a parte, que e o que a regra le como area
  const junto = `${endereco}, ${cidade}`;
  return areaDoEndereco(junto) ? junto : null;
}
