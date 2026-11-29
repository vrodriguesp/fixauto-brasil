import { supabaseAdmin } from './supabase-admin';
import { tokenAleatorio, hashToken } from './segredos';
import { contaPodeEntrar, type CargoSite, VALIDADE_SESSAO_SITE_S } from './sessao-site-regras';

// Passagem do APP para o SITE ja logado (dono 29/11, botao "Ver no quadro"; migracao 122, regras em
// sessao-site-regras.ts). Token de uso unico, 60 s, so o hash no banco (prefixo proprio: o hash de um token de outro
// mecanismo nunca serve aqui).
export const hashSessaoSite = (token: string) => hashToken(`sessao-site:${token}`);

/** a conta pode ir ao painel da oficina? (lida com a chave de servico; nada vem do cliente) */
export async function conferirConta(userId: string): Promise<ReturnType<typeof contaPodeEntrar>> {
  const [{ data: perfil }, { data: dona }, { data: func }] = await Promise.all([
    supabaseAdmin.from('profiles').select('tipo, ativo').eq('id', userId).maybeSingle(),
    supabaseAdmin.from('oficinas').select('id').eq('profile_id', userId).eq('ativa', true).limit(1),
    supabaseAdmin.from('funcionarios').select('cargo, oficina:oficinas!inner(ativa)').eq('profile_id', userId).eq('ativo', true).eq('oficina.ativa', true).limit(1),
  ]);
  return contaPodeEntrar({
    perfil: (perfil as any) || null,
    donaDeOficinaAtiva: ((dona as any[]) || []).length > 0,
    funcionarioAtivo: ((func as any[]) || [])[0] || null,
  });
}

/** cria o token (so o hash vai ao banco); null se o banco falhar */
export async function criarPassagem(userId: string, destino: string): Promise<{ token: string; expiraEm: string } | null> {
  const token = tokenAleatorio();
  const expiraEm = new Date(Date.now() + VALIDADE_SESSAO_SITE_S * 1000).toISOString();
  const { error } = await supabaseAdmin.from('sessoes_site_app').insert({ user_id: userId, token_hash: hashSessaoSite(token), destino, expira_em: expiraEm });
  if (error) { console.error('[sessao-site] insert', error.code); return null; }
  return { token, expiraEm };
}

/** gasta o token num passo so (sessao_site_usar); null = invalido, usado ou vencido */
export async function gastarPassagem(token: string): Promise<{ userId: string; destino: string } | null> {
  const { data, error } = await supabaseAdmin.rpc('sessao_site_usar', { p_hash: hashSessaoSite(token) });
  if (error) { console.error('[sessao-site] usar', error.code); return null; }
  const linha = ((data as { user_id: string; destino: string }[] | null) || [])[0];
  return linha ? { userId: linha.user_id, destino: linha.destino } : null;
}

/** apaga passagens vencidas ha mais de 1 dia (tarefa de hora em hora, junto com os links de acesso) */
export async function limparSessoesSite(): Promise<void> {
  await supabaseAdmin.from('sessoes_site_app').delete().lt('expira_em', new Date(Date.now() - 24 * 3600 * 1000).toISOString()).then(() => {}, () => {});
}

export type { CargoSite };
