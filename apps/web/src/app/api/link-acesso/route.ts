import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getSessionUserId } from '@/lib/api-auth';
import { dentroDoLimite, ipDe, limitarPorIp } from '@/lib/rate-limit';
import { hashChaveLink } from '@/lib/link-acesso';
import { loginPorToken } from '@/lib/login-token';
import { emailMascarado } from '@/lib/chave-sms';
import { idiomaDoSite } from '@/lib/site-url';
import { idiomaSmsOficina } from '@/lib/sms-oficinas';
import { enviarCodigoLogin, guardarCodigoLogin, limparCodigosLogin, novoCodigoLogin } from '@/lib/codigo-login';
import { TIPOS } from '@/lib/avisar-oficinas-pedido';

export const dynamic = 'force-dynamic';

// Pagina "ver pedido" do link do e-mail (lib/link-acesso.ts). Nada acontece ao
// abrir o link: so o toque no botao gasta o token.
//   acao 'ver'    -> nome e numero do pedido para a saudacao (nao gasta o token);
//                    quem ja esta logado como o dono do pedido recebe jaLogado
//   acao 'entrar' -> gasta o token (uso unico, num passo so no banco) e devolve o
//                    login de uso unico (tokenHash) + se ainda falta criar senha
// Link da OFICINA (089, finalidade 'oficina'): as mesmas acoes + 'dispensar' e
// 'desfazer' ("nao tenho interesse" pelo e-mail), que NAO gastam o token: so
// "Abrir o pedido" entra na conta. Pedido fechado nunca entra (410 PEDIDO_FECHADO).
// Link do SMS (07/12, canal 'sms', chave curta de lib/chave-sms.ts): as mesmas acoes; o 'ver' do
// motorista NAO devolve o nome (telefone do perfil nao e verificado): so numero e carro.
//   acao 'codigo' -> link usado, vencido ou ainda valido: manda o codigo de login (o mesmo da tela de
//                    login, lib/codigo-login.ts) para o e-mail da CONTA do link, sem a pessoa digitar o
//                    e-mail; devolve { id, email mascarado }. A pagina confirma em /api/conta/codigo-login/confirmar.
//   Toda resposta 410 de um link de SMS que existe leva podeCodigo: true (a pagina mostra o botao).

// mesma lista de components/oficina/DispensarPedido.tsx (componente de cliente: nao da para importar aqui)
const MOTIVOS_DISPENSA = ['nao_faz', 'faz_parte', 'sem_agenda', 'longe', 'outro'];
const ABERTO = ['aberta', 'em_orcamento'];

export async function POST(req: NextRequest) {
  if (!limitarPorIp(req, 'link-acesso', 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Muitas tentativas', codigo: 'MUITAS_TENTATIVAS' }, { status: 429 });
  }
  const b = await req.json().catch(() => ({}));
  const token = typeof b?.k === 'string' ? b.k : '';
  const acao = b?.acao;
  const invalido = (extra: Record<string, unknown> = {}) => NextResponse.json({ error: 'Link inválido', codigo: 'LINK_INVALIDO', ...extra }, { status: 410 });
  const hash = hashChaveLink(token);
  if (!hash || !['ver', 'entrar', 'dispensar', 'desfazer', 'codigo'].includes(acao)) return invalido();
  const l = await linhaDoLink(hash);
  if (!l) return invalido();
  // codigo por e-mail so pelo link do SMS (a pagina so o oferece ai; o e-mail tem o login por codigo)
  if (acao === 'codigo') return l.canal === 'sms' ? enviarCodigoDoLink(req, l.user_id, b?.idioma) : invalido();
  // rede de seguranca so no link do SMS (o fluxo do e-mail fica como estava: "Saada kood e-postiga" no login)
  const invalidoComCodigo = (extra: Record<string, unknown> = {}) => invalido(l.canal === 'sms' ? { ...extra, podeCodigo: true, canal: 'sms' } : extra);
  // ja esta logado como o dono: vai direto ao pedido (mesmo com o link gasto)
  const sessao = await getSessionUserId(req);
  const jaLogado = !!sessao && sessao === l.user_id;
  const vencido = !!l.usado_em || new Date(l.expira_em).getTime() < Date.now();

  if (l.finalidade === 'oficina') return linkDaOficina(req, b, acao, hash, l, jaLogado, vencido, invalidoComCodigo);
  if (acao === 'dispensar' || acao === 'desfazer') return invalido();

  if (acao === 'ver') {
    if (jaLogado) return NextResponse.json({ jaLogado: true, solicitacaoId: l.solicitacao_id });
    // idioma do perfil: /s/<chave> nao consulta o banco (abre no idioma do navegador); a pagina troca para este
    const { data: perfil } = await supabaseAdmin.from('profiles').select('nome, ativo, tipo, idioma').eq('id', l.user_id).maybeSingle();
    const idioma = l.canal === 'sms' && perfil?.idioma ? { idioma: idiomaDoSite(perfil.idioma) } : {};
    if (vencido) return invalidoComCodigo({ solicitacaoId: l.solicitacao_id, ...idioma });
    // conta admin nunca entra por link (so com senha, revisao Fable I-1); desativada tambem nao
    if (!perfil || perfil.ativo === false || perfil.tipo === 'admin') return invalido();
    if (l.canal === 'sms') {
      // SMS: telefone nao verificado (pode ser de outra pessoa) -> sem o nome antes do toque
      const { data: sol } = await supabaseAdmin.from('solicitacoes').select('numero, veiculo:veiculos(fipe_marca, fipe_modelo)').eq('id', l.solicitacao_id).maybeSingle();
      const v = (sol as any)?.veiculo as { fipe_marca?: string | null; fipe_modelo?: string | null } | null;
      return NextResponse.json({ canal: 'sms', ...idioma, numero: sol?.numero ?? null, carro: [v?.fipe_marca, v?.fipe_modelo].filter(Boolean).join(' ') || null, solicitacaoId: l.solicitacao_id });
    }
    const { data: sol } = await supabaseAdmin.from('solicitacoes').select('numero').eq('id', l.solicitacao_id).maybeSingle();
    return NextResponse.json({ nome: perfil.nome, numero: sol?.numero ?? null, solicitacaoId: l.solicitacao_id });
  }

  // entrar: gasta o token num passo so (dois toques ao mesmo tempo entram uma vez)
  const { data: usado } = await supabaseAdmin.rpc('link_acesso_usar', { p_hash: hash });
  const linha = (usado as { user_id: string; solicitacao_id: string }[] | null)?.[0];
  if (!linha) return jaLogado ? NextResponse.json({ jaLogado: true, solicitacaoId: l.solicitacao_id }) : invalidoComCodigo({ solicitacaoId: l.solicitacao_id });
  const { data: perfil } = await supabaseAdmin.from('profiles').select('ativo, tipo').eq('id', linha.user_id).maybeSingle();
  if (!perfil || perfil.ativo === false || perfil.tipo === 'admin') return NextResponse.json({ error: 'Sem acesso', codigo: 'SEM_ACESSO' }, { status: 403 });
  const login = await loginPorToken(linha.user_id);
  if (!login.tokenHash) return NextResponse.json({ error: 'Erro interno', codigo: 'GENERICO' }, { status: 500 });
  return NextResponse.json({ ...login, solicitacaoId: linha.solicitacao_id });
}

const HORA = 60 * 60 * 1000;

const COLUNAS = 'id, user_id, solicitacao_id, oficina_id, finalidade, usado_em, expira_em, visto_em';
type Linha = { id: string; user_id: string; solicitacao_id: string; oficina_id: string | null; finalidade: string; canal: string; usado_em: string | null; expira_em: string; visto_em: string | null };

/**
 * Linha do link pelo hash. Se a coluna canal (migracao 126) faltar - deploy fora de ordem -, repete sem ela
 * e trata como 'email': os links dos e-mails nunca caem por isso (revisao Fable I-2).
 */
async function linhaDoLink(hash: string): Promise<Linha | null> {
  const r = await supabaseAdmin.from('links_acesso').select(`${COLUNAS}, canal`).eq('token_hash', hash).maybeSingle();
  if (!r.error) return (r.data as Linha | null) ?? null;
  if (!/canal/.test(r.error.message || '')) { console.error('[link-acesso] select', r.error.message); return null; }
  console.error('[link-acesso] sem a coluna canal (migracao 126?) - links tratados como e-mail');
  const r2 = await supabaseAdmin.from('links_acesso').select(COLUNAS).eq('token_hash', hash).maybeSingle();
  return r2.data ? ({ ...(r2.data as object), canal: 'email' } as Linha) : null;
}

// Rede de seguranca do link (opcao E, 07/12): "enviar codigo para o e-mail" sem digitar o e-mail.
// O codigo vai so para o e-mail da propria conta do link, entao quem tem um link alheio nao ganha
// nada. Mesmos limites do /api/conta/codigo-login (10/h por IP e 1 por e-mail por minuto, as mesmas
// chaves: um nao dribla o outro); admin nunca entra por codigo; conta desativada nao recebe.
async function enviarCodigoDoLink(req: NextRequest, userId: string, idiomaTela: unknown) {
  const semAcesso = () => NextResponse.json({ error: 'Sem acesso', codigo: 'SEM_ACESSO' }, { status: 403 });
  const muitas = () => NextResponse.json({ error: 'Muitas tentativas', codigo: 'MUITAS_TENTATIVAS' }, { status: 429 });
  if (!dentroDoLimite(`codigo-login:${ipDe(req)}`, 10, HORA)) return muitas();
  const [{ data: u }, { data: perfil }] = await Promise.all([
    supabaseAdmin.auth.admin.getUserById(userId),
    supabaseAdmin.from('profiles').select('nome, idioma, tipo, ativo').eq('id', userId).maybeSingle(),
  ]);
  const email = u?.user?.email || '';
  if (!email || !perfil || perfil.ativo === false || perfil.tipo === 'admin') return semAcesso();
  if (!dentroDoLimite(`codigo-login-email:${email.toLowerCase()}`, 1, 60 * 1000)) return muitas();
  limparCodigosLogin().catch(() => {});
  try {
    const codigo = novoCodigoLogin();
    const id = await guardarCodigoLogin(email, userId, codigo);
    const enviado = await enviarCodigoLogin(email, perfil.nome || '', codigo, perfil.idioma || (typeof idiomaTela === 'string' ? idiomaTela : null));
    if (!enviado) {
      await supabaseAdmin.from('codigos_login').delete().eq('id', id);
      return NextResponse.json({ error: 'Falha ao enviar e-mail', codigo: 'GENERICO' }, { status: 502 });
    }
    return NextResponse.json({ id, email: emailMascarado(email) });
  } catch (e) {
    console.error('[link-acesso] codigo', (e as Error).message);
    return NextResponse.json({ error: 'Erro interno', codigo: 'GENERICO' }, { status: 500 });
  }
}

type LinhaLink = { id: string; user_id: string; solicitacao_id: string; oficina_id: string | null; usado_em: string | null; visto_em: string | null; canal?: string };

async function linkDaOficina(
  req: NextRequest, b: any, acao: string, hash: string, l: LinhaLink, jaLogado: boolean, vencido: boolean,
  invalido: (extra?: Record<string, unknown>) => NextResponse,
) {
  const base = { finalidade: 'oficina', solicitacaoId: l.solicitacao_id };
  const destino = `/oficina/orcamento/${l.solicitacao_id}`;
  const semAcessoResp = () => NextResponse.json({ error: 'Sem acesso', codigo: 'SEM_ACESSO', ...base }, { status: 403 });
  const fechado = () => NextResponse.json({ error: 'Pedido encerrado', codigo: 'PEDIDO_FECHADO', ...base }, { status: 410 });

  const [{ data: of }, { data: perfil }, { data: sol }] = await Promise.all([
    supabaseAdmin.from('oficinas').select('id, nome_fantasia, profile_id, ativa').eq('id', l.oficina_id as string).maybeSingle(),
    supabaseAdmin.from('profiles').select('ativo, tipo, idioma').eq('id', l.user_id).maybeSingle(),
    supabaseAdmin.from('solicitacoes').select('numero, tipo, status, endereco, veiculo:veiculos(fipe_marca, fipe_modelo, fipe_ano)').eq('id', l.solicitacao_id).maybeSingle(),
  ]);
  // link do SMS: /s/<chave> abre no idioma do navegador; a pagina troca para o idioma do SMS da oficina
  if (l.canal === 'sms') Object.assign(base, { idioma: idiomaSmsOficina(perfil?.idioma) });
  const semAcesso = !of || of.profile_id !== l.user_id || !of.ativa || !perfil || perfil.ativo === false || perfil.tipo !== 'oficina' || !sol;
  const aberto = !!sol && ABERTO.includes(sol.status);

  if (acao === 'ver') {
    if (vencido && !jaLogado) return invalido(base);
    if (semAcesso) return semAcessoResp();
    if (!l.visto_em) await supabaseAdmin.from('links_acesso').update({ visto_em: new Date().toISOString() }).eq('id', l.id).is('visto_em', null);
    const [{ count: orcs }, { data: disp }] = await Promise.all([
      supabaseAdmin.from('orcamentos').select('id', { count: 'exact', head: true }).eq('solicitacao_id', l.solicitacao_id).eq('oficina_id', of!.id),
      supabaseAdmin.from('pedido_dispensas').select('motivo').eq('solicitacao_id', l.solicitacao_id).eq('oficina_id', of!.id).maybeSingle(),
    ]);
    const idioma = typeof b?.idioma === 'string' && TIPOS[b.idioma] ? b.idioma : 'en';
    const v = (sol as any).veiculo as { fipe_marca?: string | null; fipe_modelo?: string | null } | null;
    // so bairro/cidade: partes do endereco sem numero (rua com numero, CEP) e sem o pais;
    // nada de contato do cliente
    const partes = String(sol!.endereco || '').split(',').map((x) => x.trim())
      .filter((x) => x && !/\d/.test(x) && !/^(eesti|estonia|эстония|estônia|itália|italia|portugal|brasil)$/i.test(x));
    return NextResponse.json({
      ...base, oficina: { nome: of!.nome_fantasia || '' }, numero: sol!.numero ?? null,
      tipo: sol!.tipo, tipoNome: TIPOS[idioma]?.[sol!.tipo] || sol!.tipo,
      carro: [v?.fipe_marca, v?.fipe_modelo].filter(Boolean).join(' ') || null,
      cidade: partes.slice(-2).join(', ') || null,
      aberto, jaOrcou: (orcs ?? 0) > 0, dispensa: disp ? { motivo: disp.motivo } : null, jaLogado,
      vencido,
    });
  }

  if (acao === 'entrar') {
    if (semAcesso) return semAcessoResp();
    if (!aberto) return fechado();
    if (jaLogado) return NextResponse.json({ jaLogado: true, ...base, destino });
    const { data: usado } = await supabaseAdmin.rpc('link_acesso_usar', { p_hash: hash });
    const linha = (usado as { user_id: string; solicitacao_id: string }[] | null)?.[0];
    if (!linha) return invalido(base);
    const login = await loginPorToken(linha.user_id);
    if (!login.tokenHash) return NextResponse.json({ error: 'Erro interno', codigo: 'GENERICO' }, { status: 500 });
    return NextResponse.json({ ...login, ...base, destino });
  }

  // dispensar / desfazer: nao gastam o token (o "Desfazer" funciona sem login)
  if (vencido) return invalido(base);
  if (semAcesso) return semAcessoResp();
  if (!aberto) return fechado();
  if (acao === 'desfazer') {
    const { error } = await supabaseAdmin.from('pedido_dispensas').delete().eq('solicitacao_id', l.solicitacao_id).eq('oficina_id', of!.id);
    if (error) return NextResponse.json({ error: 'Erro interno', codigo: 'GENERICO' }, { status: 500 });
    return NextResponse.json({ ok: true, ...base });
  }
  const motivo = typeof b?.motivo === 'string' ? b.motivo : '';
  if (!MOTIVOS_DISPENSA.includes(motivo)) return NextResponse.json({ error: 'Motivo inválido', codigo: 'DADOS_INVALIDOS' }, { status: 400 });
  const comentario = typeof b?.comentario === 'string' ? b.comentario.trim().slice(0, 500) || null : null;
  const { count: orcs } = await supabaseAdmin.from('orcamentos').select('id', { count: 'exact', head: true }).eq('solicitacao_id', l.solicitacao_id).eq('oficina_id', of!.id);
  if ((orcs ?? 0) > 0) return NextResponse.json({ error: 'Já orçou', codigo: 'JA_ORCOU', ...base }, { status: 409 });
  const { error } = await supabaseAdmin.from('pedido_dispensas').upsert(
    { solicitacao_id: l.solicitacao_id, oficina_id: of!.id, motivo, comentario, autor_id: l.user_id, origem: 'email' },
    { onConflict: 'solicitacao_id,oficina_id' },
  );
  if (error) { console.error('[link-acesso] dispensar', error.message); return NextResponse.json({ error: 'Erro interno', codigo: 'GENERICO' }, { status: 500 }); }
  return NextResponse.json({ ok: true, ...base, dispensa: { motivo } });
}
