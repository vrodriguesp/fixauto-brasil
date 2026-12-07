import { NextRequest, NextResponse } from 'next/server';
import { urlNoIdioma } from '@/lib/site-url';
import { CHAVE_SMS } from '@/lib/chave-sms';
import { limitarPorIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

// Link dos SMS (dono 07/12; lib/chave-sms.ts, lib/link-acesso.ts linkPedidoSms/linkOficinaSms):
// bipfix.com/s/<chave de 10 caracteres> -> pagina "ver pedido" com a chave. Fica fora do middleware de idioma
// (matcher, como /r/ e /v/). So redireciona: NADA e gasto aqui (pre-visualizacao do iMessage/WhatsApp e
// antivirus abrem links sozinhos); quem gasta e o toque em "Vaata pakkumist"/"Ava paring" (POST /api/link-acesso).
// Revisao Fable (M-1): nao consulta o banco e responde igual para chave existente ou nao (sem oraculo, sem custo):
// abre no idioma do navegador e a pagina troca para o idioma de quem recebeu o SMS (a API 'ver' devolve 'idioma',
// com o limite de 30/h por IP). Formato errado ou mais de 120 aberturas/h no mesmo IP: a pagina sem chave
// (cartao "link usado ou vencido" com "Logi sisse"; nunca 404 - links nunca mortos, dono 19/11).
function idiomaDoNavegador(req: NextRequest): string {
  const a = (req.headers.get('accept-language') || '').toLowerCase();
  return a.startsWith('ru') ? 'ru' : a.startsWith('en') ? 'en' : 'et';
}

export function GET(req: NextRequest, { params }: { params: { c: string } }) {
  const chave = String(params.c || '').trim();
  const pagina = urlNoIdioma(idiomaDoNavegador(req), '/ver-pedido');
  if (!CHAVE_SMS.test(chave) || !limitarPorIp(req, 'link-sms', 120, 60 * 60 * 1000)) return NextResponse.redirect(pagina, 302);
  return NextResponse.redirect(`${pagina}?k=${chave}`, 302);
}
