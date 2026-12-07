import { createHash } from 'node:crypto';
import { supabaseAdmin } from './supabase-admin';
import { tokenAleatorio } from './segredos';
import { SITE_URL } from './site-url';
import { CHAVE_SMS, LINK_SMS_HORAS, chaveSmsAleatoria, hashChaveSms } from './chave-sms';

// Link de acesso dos e-mails do pedido ("Ver orcamento"; dono 12/11; migracao
// 080, tabela links_acesso). Token de 256 bits por e-mail, so o hash no banco,
// preso ao usuario e ao pedido, 7 dias, uso unico. O link curto continua o
// mesmo (bipfix.com/r/<numero>, sem portugues), com ?k=<token>: app/r/[numero]
// manda para a pagina "ver pedido", que NAO entra sozinha ao abrir (Outlook,
// antivirus e previas abrem links antes da pessoa - caso 29/10); so o toque em
// "Ver orcamento" (POST /api/link-acesso) gasta o token e entra na conta.
export const LINK_ACESSO_DIAS = 7;
export const hashLinkAcesso = (token: string) => createHash('sha256').update(`acesso:${token}`).digest('hex');
export const TOKEN_ACESSO = /^[A-Za-z0-9_-]{43}$/;

const site = () => SITE_URL.replace('://www.', '://');

/** Hash da chave do link: a do e-mail (43 car.) ou a curta do SMS (10 car., lib/chave-sms.ts); null = formato invalido */
export function hashChaveLink(k: string): string | null {
  if (TOKEN_ACESSO.test(k)) return hashLinkAcesso(k);
  if (CHAVE_SMS.test(k)) return hashChaveSms(k);
  return null;
}

/**
 * URL do botao do e-mail para o DONO do pedido. Sem usuario (outro motorista do
 * acidente) ou se o banco falhar, volta o link curto simples (pede login).
 */
export async function linkPedido(numero: string | number | null | undefined, userId?: string | null, solicitacaoId?: string | null, consulta = ''): Promise<string> {
  const base = `${site()}/r/${numero ?? ''}`;
  if (!numero || !userId || !solicitacaoId) return `${base}${consulta ? `?${consulta}` : ''}`;
  const token = tokenAleatorio();
  const { error } = await supabaseAdmin.from('links_acesso').insert({
    user_id: userId, solicitacao_id: solicitacaoId, token_hash: hashLinkAcesso(token),
    expira_em: new Date(Date.now() + LINK_ACESSO_DIAS * 24 * 3600 * 1000).toISOString(),
  });
  if (error) {
    console.error('[link-acesso] insert', error.message);
    return `${base}${consulta ? `?${consulta}` : ''}`;
  }
  return `${base}?k=${token}${consulta ? `&${consulta}` : ''}`;
}

// Link de acesso dos e-mails de pedido para a OFICINA (dono 16/11; migracao 089):
// a oficina clicava no link do e-mail, caia no login e saia. Mesmo mecanismo do
// cliente (nada ao abrir; so o toque gasta), 72 h, preso ao dono da oficina, a
// oficina e ao pedido. Um token por e-mail serve aos dois links (Abrir / Nao tenho
// interesse); "nao tenho interesse" nao gasta o token (api/link-acesso).
export const LINK_ACESSO_OFICINA_HORAS = 72;

/**
 * Links do e-mail de pedido para a oficina. So gera token para o dono ativo
 * (tipo oficina) de oficina ativa; senao, ou se o banco falhar, os dois links
 * sao o link curto de hoje (/r/<numero>?o=<idioma>), que pede login.
 */
export async function linkPedidoOficina(p: { numero: string | number | null | undefined; idioma: string; oficinaId: string; solicitacaoId: string }): Promise<{ abrir: string; naoTenhoInteresse: string }> {
  const simples = `${site()}/r/${p.numero ?? ''}?o=${encodeURIComponent(p.idioma)}`;
  const semToken = { abrir: simples, naoTenhoInteresse: simples };
  if (!p.numero) return semToken;
  const dono = await donoAtivoDaOficina(p.oficinaId);
  if (!dono) return semToken;
  const token = tokenAleatorio();
  const { error } = await supabaseAdmin.from('links_acesso').insert({
    user_id: dono, solicitacao_id: p.solicitacaoId, oficina_id: p.oficinaId, finalidade: 'oficina',
    token_hash: hashLinkAcesso(token),
    expira_em: new Date(Date.now() + LINK_ACESSO_OFICINA_HORAS * 3600 * 1000).toISOString(),
  });
  if (error) {
    console.error('[link-acesso] insert oficina', error.message);
    return semToken;
  }
  const abrir = `${simples}&k=${token}`;
  return { abrir, naoTenhoInteresse: `${abrir}&d=1` };
}

/** dono (profile_id) da oficina se a oficina esta ativa e o dono e uma conta de oficina ativa; senao null */
async function donoAtivoDaOficina(oficinaId: string): Promise<string | null> {
  const { data: of } = await supabaseAdmin.from('oficinas')
    .select('id, profile_id, ativa, profile:profiles!oficinas_profile_id_fkey(tipo, ativo)')
    .eq('id', oficinaId).maybeSingle();
  const perfil = (of as any)?.profile as { tipo?: string; ativo?: boolean | null } | null;
  if (!of?.profile_id || !of.ativa || !perfil || perfil.tipo !== 'oficina' || perfil.ativo === false) return null;
  return of.profile_id;
}

// Links dos SMS (dono 07/12, migracao 126): chave curta propria (lib/chave-sms.ts) num caminho
// proprio, bipfix.com/s/<chave> (app/s/[c]/route.ts), para caber em 1 SMS tambem em russo.
// Mesma mecanica do e-mail: abrir nao entra, so o toque gasta; 72 h; uso unico; canal 'sms'.
// Chave usada ou vencida: a pagina oferece o codigo para o e-mail da conta (api/link-acesso, 'codigo').
// Base igual ao SMS_LINK_BASE de lib/notifications.ts (que importa este arquivo; nao da para importar de la).
export const baseLinkSms = () => (process.env.SMS_LINK_BASE || site()).replace(/\/$/, '');

async function gravarChaveSms(linha: Record<string, unknown>): Promise<string | null> {
  const chave = chaveSmsAleatoria();
  const { error } = await supabaseAdmin.from('links_acesso').insert({
    ...linha, canal: 'sms', token_hash: hashChaveSms(chave),
    expira_em: new Date(Date.now() + LINK_SMS_HORAS * 3600 * 1000).toISOString(),
  });
  if (error) { console.error('[link-acesso] insert sms', error.message); return null; }
  return `${baseLinkSms()}/s/${chave}`;
}

/**
 * Link do SMS ao MOTORISTA dono do pedido ("chegou orcamento", lembrete "vencem").
 * Sem usuario/pedido ou se o banco falhar, volta o link curto de antes (/r/<numero>, pede login).
 */
export async function linkPedidoSms(numero: string | number | null | undefined, userId?: string | null, solicitacaoId?: string | null): Promise<string> {
  const simples = `${baseLinkSms()}/r/${numero ?? ''}`;
  if (!numero || !userId || !solicitacaoId) return simples;
  // conta admin (pedido de teste) nunca ganha chave: admin entra so com senha (revisao Fable I-1)
  const { data: perfil } = await supabaseAdmin.from('profiles').select('tipo').eq('id', userId).maybeSingle();
  if (!perfil || perfil.tipo === 'admin') return simples;
  return (await gravarChaveSms({ user_id: userId, solicitacao_id: solicitacaoId })) || simples;
}

/**
 * Link do SMS "uus paring" a OFICINA (admin, lib/sms-oficinas.ts). So para o dono ativo de oficina
 * ativa; senao, ou se o banco falhar, o link de antes (/r/<numero>?o=<idioma>, pede login).
 */
export async function linkOficinaSms(p: { numero: string | number | null | undefined; idioma: string; oficinaId: string; solicitacaoId: string }): Promise<string> {
  const simples = `${baseLinkSms()}/r/${p.numero ?? ''}?o=${encodeURIComponent(p.idioma)}`;
  if (!p.numero) return simples;
  const dono = await donoAtivoDaOficina(p.oficinaId);
  if (!dono) return simples;
  return (await gravarChaveSms({ user_id: dono, solicitacao_id: p.solicitacaoId, oficina_id: p.oficinaId, finalidade: 'oficina' })) || simples;
}

/** dias que a linha da chave do SMS fica no banco depois de vencer: o link velho ainda sabe a conta e oferece o codigo por e-mail */
export const LINK_SMS_GUARDA_DIAS = 30;

/** Apaga links vencidos ha mais de 1 dia (e-mail) ou 30 dias (SMS) (tarefa de hora em hora). */
export async function limparLinksAcesso(): Promise<void> {
  const antes = (dias: number) => new Date(Date.now() - dias * 24 * 3600 * 1000).toISOString();
  const r = await supabaseAdmin.from('links_acesso').delete().neq('canal', 'sms').lt('expira_em', antes(1)).then((x) => x, () => null);
  // sem a coluna canal (migracao 126 ainda nao aplicada): limpeza de antes
  if (r?.error) await supabaseAdmin.from('links_acesso').delete().lt('expira_em', antes(1)).then(() => {}, () => {});
  await supabaseAdmin.from('links_acesso').delete().eq('canal', 'sms').lt('expira_em', antes(LINK_SMS_GUARDA_DIAS)).then(() => {}, () => {});
}
