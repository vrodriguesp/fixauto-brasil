import { NextRequest, NextResponse } from 'next/server';
import { SITE_URL, urlNoIdioma } from '@/lib/site-url';

// Link neutro dos e-mails do portal de pecas (auditoria Fable 16/11, H1): o
// e-mail nao leva nome de pagina em portugues (/loja/..., /oficina/pecas). O
// caminho interno vai codificado (base64url) e so pode ser uma pagina logada
// das pecas; ?o=<idioma> de quem recebe. Fica fora do middleware (matcher).
// So redireciona: a pagina de destino exige o login de quem e parte do pedido.
// 20/11: + caixa de pedidos da oficina (e-mail "oficina aprovada")
// 28/11: + agenda da oficina (e-mail "o cliente cancelou"; antes /oficina/agenda sem idioma caia em /br/pt - B9)
const PERMITIDOS = [/^\/oficina\/agenda$/, /^\/loja\/(cotacoes|pedidos|conversa\/[\w-]+)(\?[\w=&%.\-~+!*'()]*)?$/, /^\/oficina\/pecas(\/conversa\/[\w-]+)?(\?[\w=&%.\-~+!*'()]*)?$/, /^\/oficina\/pedidos$/,
  // 29/11 (Fable L-5): pedido do motorista sem numero (dado antigo) nos e-mails de entrega/carro pronto
  /^\/cliente\/orcamentos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/];

export function GET(req: NextRequest, { params }: { params: { c: string } }) {
  let interno = '';
  try { interno = Buffer.from(String(params.c || ''), 'base64url').toString('utf8'); } catch { /* invalido */ }
  if (!PERMITIDOS.some((r) => r.test(interno))) return NextResponse.redirect(SITE_URL, 302);
  return NextResponse.redirect(urlNoIdioma(req.nextUrl.searchParams.get('o'), interno), 302);
}
