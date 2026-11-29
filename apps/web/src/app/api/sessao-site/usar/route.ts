import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { limitarPorIp } from '@/lib/rate-limit';
import { TOKEN_SESSAO_SITE, destinoDoCargo } from '@/lib/sessao-site-regras';
import { conferirConta, gastarPassagem } from '@/lib/sessao-site';

export const dynamic = 'force-dynamic';

// POST /api/sessao-site/usar  { t: <token> }  - chamado pela pagina /entrar-app (o token veio no #fragmento, que o
// navegador nunca manda ao servidor; aqui ele vai no CORPO de um POST: fora de logs de acesso e do Referer).
// Gasta o token num passo so (uso unico, 60 s, migracao 122), confere de novo a conta (desativada entre o pedido e o
// toque = nao entra) e grava o login do Supabase nos cookies DESTA resposta (o mesmo usuario do app; um login
// anterior de outra conta neste navegador e trocado). Devolve so o destino (sem prefixo de idioma). Qualquer falha =
// 410 PASSAGEM_INVALIDA: a pagina segue para o destino e o painel pede login com volta (link nunca morre).
const SEM_CACHE = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const invalida = () => NextResponse.json({ error: 'Link vencido', codigo: 'PASSAGEM_INVALIDA' }, { status: 410, headers: SEM_CACHE });

export async function POST(req: NextRequest) {
  if (!limitarPorIp(req, 'sessao-site-usar', 30, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Muitas tentativas', codigo: 'MUITAS_TENTATIVAS' }, { status: 429, headers: SEM_CACHE });
  }
  const corpo = await req.json().catch(() => ({}));
  const token = typeof corpo?.t === 'string' ? corpo.t : '';
  if (!TOKEN_SESSAO_SITE.test(token)) return invalida();
  const passagem = await gastarPassagem(token);
  if (!passagem) return invalida();
  const conta = await conferirConta(passagem.userId);
  if (!conta.ok) return invalida();
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(passagem.userId);
  const email = u?.user?.email;
  if (!email) return invalida();
  // login de uso unico do proprio Supabase (generateLink nao manda e-mail) trocado aqui mesmo por sessao
  const { data: link, error: eLink } = await supabaseAdmin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link?.properties?.hashed_token;
  if (eLink || !tokenHash) { console.error('[sessao-site] generateLink', eLink?.message); return invalida(); }

  const res = NextResponse.json({ ok: true, destino: destinoDoCargo(passagem.destino, conta.cargo) }, { headers: SEM_CACHE });
  const https = (req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '')) === 'https';
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    // mesmas opcoes do cookie do navegador (lib/supabase.ts): o cliente do site le esta sessao normalmente
    cookieOptions: { path: '/', sameSite: 'lax', secure: https },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista) => lista.forEach(({ name, value, options }) => res.cookies.set(name, value, options)),
    },
  });
  const { data: sessao, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error || sessao?.user?.id !== passagem.userId) { console.error('[sessao-site] verifyOtp', error?.message); return invalida(); }
  return res;
}
