import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { urlNoIdioma } from '@/lib/site-url';
import { CHAVE_SMS, hashChaveSms } from '@/lib/chave-sms';
import { idiomaSmsOficina } from '@/lib/sms-oficinas';

export const dynamic = 'force-dynamic';

// Link dos SMS (dono 07/12; lib/chave-sms.ts, lib/link-acesso.ts linkPedidoSms/linkOficinaSms):
// bipfix.com/s/<chave de 10 caracteres> -> pagina "ver pedido" no idioma de quem recebeu, com a
// chave. Fica fora do middleware de idioma (matcher, como /r/ e /v/). So redireciona: NADA e gasto
// aqui (pre-visualizacao do iMessage/WhatsApp e antivirus abrem links sozinhos); quem gasta e o
// toque em "Ver pakkumist"/"Ava paring" (POST /api/link-acesso). Chave usada/vencida/desconhecida
// tambem vai para a pagina, que oferece o codigo por e-mail (links nunca mortos, dono 19/11).
function idiomaDoNavegador(req: NextRequest): string {
  const a = (req.headers.get('accept-language') || '').toLowerCase();
  return a.startsWith('ru') ? 'ru' : a.startsWith('en') ? 'en' : 'et';
}

export async function GET(req: NextRequest, { params }: { params: { c: string } }) {
  const chave = String(params.c || '').trim();
  // formato errado: a pagina abre direto no "link usado ou vencido" (com o login por codigo)
  if (!CHAVE_SMS.test(chave)) return NextResponse.redirect(urlNoIdioma(idiomaDoNavegador(req), '/ver-pedido'), 302);
  const { data: l } = await supabaseAdmin.from('links_acesso')
    .select('finalidade, user_id').eq('token_hash', hashChaveSms(chave)).eq('canal', 'sms').maybeSingle();
  // links_acesso.user_id aponta para auth.users (sem embed para profiles): segunda consulta
  const { data: perfil } = l ? await supabaseAdmin.from('profiles').select('idioma').eq('id', l.user_id).maybeSingle() : { data: null };
  const idiomaPerfil = perfil?.idioma as string | null | undefined;
  if (l?.finalidade === 'oficina') {
    return NextResponse.redirect(`${urlNoIdioma(idiomaSmsOficina(idiomaPerfil), '/ver-pedido')}?k=${chave}&o=1`, 302);
  }
  return NextResponse.redirect(`${urlNoIdioma(l ? (idiomaPerfil || 'et') : idiomaDoNavegador(req), '/ver-pedido')}?k=${chave}`, 302);
}
