import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

// Contador anonimo por oficina (dono 11/12; migracao 127) para o admin: ?oficinas=a,b ->
// { totais: { oficina_id: { evento: total } } } dos ultimos 30 dias (dia de Tallinn, contando hoje).
// Ate 300 oficinas; so admin. Sem a migracao (ou erro), totais vazios + erro - a tela mostra "sem dados".
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const ids = (new URL(req.url).searchParams.get('oficinas') || '').split(',').map((x) => x.trim()).filter((x) => UUID.test(x)).slice(0, 300);
  if (!ids.length) return NextResponse.json({ totais: {} });
  const { data, error } = await supabaseAdmin.rpc('oficina_eventos_totais', { p_oficinas: ids, p_dias: 30 });
  if (error) return NextResponse.json({ totais: {}, erro: true });
  const totais: Record<string, Record<string, number>> = {};
  for (const l of (data || []) as { oficina_id: string; evento: string; total: number }[]) {
    (totais[l.oficina_id] ||= {})[l.evento] = Number(l.total) || 0;
  }
  return NextResponse.json({ totais });
}
