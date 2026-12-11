import { NextRequest, NextResponse } from 'next/server';
import { limitarPorIp } from '@/lib/rate-limit';
import { lerPedidoResolveu, responderPorToken } from '@/lib/resolveu-regras';
import { depsResolveu } from '@/lib/resolveu';
import { ehRobo } from '@/lib/robo';

export const dynamic = 'force-dynamic';

// "Ja resolveu o carro?" no e-mail "venceram" (migracao 128). Sem login: o token do e-mail de lembrete
// (o mesmo do "parar lembretes") prova que a pessoa recebeu o e-mail do pedido. So grava a resposta
// (nunca entra na conta). Corpo { k, n, r, a }: sem r so devolve a resposta atual; com r grava (a ultima vale);
// a=1 = gravacao automatica ao abrir a pagina (guarda contra verificadores de e-mail: lib/resolveu-regras.ts).
export async function POST(req: NextRequest) {
  // robos que rodam JavaScript (previas, verificadores com UA de robo) nao gravam (como /api/funil; revisao Fable M1)
  if (ehRobo(req.headers.get('user-agent'))) return NextResponse.json({ numero: null, resposta: null, recusadaAuto: true }, { headers: { 'Cache-Control': 'no-store' } });
  if (!limitarPorIp(req, 'resolveu', 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Muitas tentativas', codigo: 'MUITAS_TENTATIVAS' }, { status: 429 });
  }
  const p = lerPedidoResolveu(await req.json().catch(() => ({})));
  if (!p) return NextResponse.json({ error: 'Link inválido', codigo: 'LINK_INVALIDO' }, { status: 410 });
  const r = await responderPorToken(p, depsResolveu);
  if (!r.ok) {
    return r.codigo === 'LINK_INVALIDO'
      ? NextResponse.json({ error: 'Link inválido', codigo: 'LINK_INVALIDO' }, { status: 410 })
      : NextResponse.json({ error: 'Erro ao gravar', codigo: 'ERRO' }, { status: 500 });
  }
  return NextResponse.json({ numero: r.numero, resposta: r.resposta, recusadaAuto: !!r.recusadaAuto }, { headers: { 'Cache-Control': 'no-store' } });
}
