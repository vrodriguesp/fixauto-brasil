import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { contarResolveu } from '@/lib/resolveu';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

// Linha do dashboard do admin: respostas a "Ja resolveu o carro?" (migracao 128), por resposta e por origem
export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const c = await contarResolveu();
  if (!c) return NextResponse.json({ error: 'Tabela pedido_resolveu indisponível (migração 128)' }, { status: 503 });
  return NextResponse.json(c, { headers: { 'Cache-Control': 'no-store' } });
}
