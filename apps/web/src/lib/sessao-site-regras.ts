// Passagem do APP para o SITE ja logado (decisao do dono 29/11, botao "Ver no quadro"; migracao 122). Regras PURAS
// (teste: scripts/teste-sessao-site.ts). O servidor (lib/sessao-site.ts) usa estas funcoes.
//
// Token: 256 bits base64url (43 letras), so o hash no banco, ~60 s, uso unico, preso ao usuario e ao destino.
// Destino: so caminhos do painel da oficina (/oficina/...), sem prefixo de pais/idioma, sem esquema, sem "//",
// sem "..", sem barra invertida, sem caracteres de controle; o mecanico so vai ao Hoje e a agenda (o resto do painel
// nao e do cargo dele - cai no Hoje).
export const VALIDADE_SESSAO_SITE_S = 60;
export const TOKEN_SESSAO_SITE = /^[A-Za-z0-9_-]{43}$/;
const MAX_DESTINO = 300;
const QUERY_OK = /^[A-Za-z0-9_\-=&.%]*$/;

/** caminho /oficina/... seguro ou null */
export function destinoPermitido(bruto: unknown): string | null {
  if (typeof bruto !== 'string') return null;
  const d = bruto; // sem trim: espaco ou quebra de linha = recusado
  if (!d || d.length > MAX_DESTINO) return null;
  if (!d.startsWith('/oficina')) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(d) || d.includes('//') || /\.\.|%2e|%2f|%5c|%00/i.test(d) || d.includes('#') || d.includes('@')) return null;
  const q = d.indexOf('?');
  const caminho = q >= 0 ? d.slice(0, q) : d;
  const consulta = q >= 0 ? d.slice(q + 1) : '';
  if (!/^\/oficina(\/[A-Za-z0-9_-]+)*\/?$/.test(caminho)) return null;
  if (!QUERY_OK.test(consulta)) return null;
  // a URL montada continua no mesmo site
  try {
    const u = new URL(d, 'https://bipfix.invalid');
    if (u.origin !== 'https://bipfix.invalid' || !/^\/oficina(\/|$)/.test(u.pathname)) return null;
  } catch { return null; }
  return d;
}

export type CargoSite = 'dona' | 'admin' | 'mecanico';

/** destino conforme o cargo: o mecanico so Hoje e agenda (como o painel do site para ele) */
export function destinoDoCargo(destino: string, cargo: CargoSite): string {
  if (cargo !== 'mecanico') return destino;
  return /^\/oficina\/(hoje|agenda)(\/|\?|$)/.test(destino) ? destino : '/oficina/hoje';
}

/** quem pode receber a passagem: conta ativa de oficina, dona de oficina ativa ou funcionario ativo */
export function contaPodeEntrar(p: {
  perfil: { tipo?: string | null; ativo?: boolean | null } | null;
  donaDeOficinaAtiva: boolean;
  funcionarioAtivo: { cargo?: string | null } | null;
}): { ok: true; cargo: CargoSite } | { ok: false; motivo: 'SEM_CONTA' | 'CONTA_INATIVA' | 'NAO_OFICINA' | 'SEM_OFICINA' } {
  if (!p.perfil) return { ok: false, motivo: 'SEM_CONTA' };
  if (p.perfil.ativo === false) return { ok: false, motivo: 'CONTA_INATIVA' };
  if (p.perfil.tipo !== 'oficina') return { ok: false, motivo: 'NAO_OFICINA' };
  if (p.donaDeOficinaAtiva) return { ok: true, cargo: 'dona' };
  if (p.funcionarioAtivo) return { ok: true, cargo: p.funcionarioAtivo.cargo === 'mecanico' ? 'mecanico' : 'admin' };
  return { ok: false, motivo: 'SEM_OFICINA' };
}
