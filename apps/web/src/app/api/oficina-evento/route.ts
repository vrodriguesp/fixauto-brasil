import { NextRequest, NextResponse } from 'next/server';
import { limitarPorIp } from '@/lib/rate-limit';
import { ehRobo } from '@/lib/robo';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { ehEventoOficina } from '@/lib/oficina-eventos';

export const dynamic = 'force-dynamic';

// Contador anonimo por oficina (dono 11/12; migracao 127): pagina publica da oficina e pagina do
// orcamento do motorista. So soma 1 no dia da oficina - sem IP guardado, sem cookie, sem usuario.
// Rota propria (e nao /api/funil): leva a oficina, confere no banco que ela existe e grava noutra
// tabela; o funil do pedido fica como esta. Resposta sempre { ok: true } (nada a descobrir por aqui).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// oficina existe, esta ativa e nao e de conta de teste: guardado 10 min por processo (uma consulta
// por oficina, nao por toque). Erro de banco nao fica guardado e nao conta.
const CACHE_MS = 10 * 60 * 1000;
const contavel = new Map<string, { ok: boolean; ate: number }>();

async function oficinaContavel(id: string): Promise<boolean> {
  const agora = Date.now();
  const c = contavel.get(id);
  if (c && c.ate > agora) return c.ok;
  const { data, error } = await supabaseAdmin
    .from('oficinas')
    .select('ativa, profile:profiles!oficinas_profile_id_fkey(conta_teste)')
    .eq('id', id)
    .maybeSingle();
  if (error) return false;
  const ok = !!data && data.ativa !== false && !(data as { profile?: { conta_teste?: boolean | null } | null }).profile?.conta_teste;
  if (contavel.size > 5000) contavel.clear();
  contavel.set(id, { ok, ate: agora + CACHE_MS });
  return ok;
}

export async function POST(req: NextRequest) {
  const ok = NextResponse.json({ ok: true });
  // previas de anuncio e outros robos que rodam JavaScript nao contam (lib/robo.ts)
  if (ehRobo(req.headers.get('user-agent'))) return ok;
  if (!limitarPorIp(req, 'oficina-evento', 120, 60 * 60 * 1000)) return ok;
  // sendBeacon manda texto simples; fetch tambem pode mandar JSON - os dois chegam como texto
  const b = await req.text().then((t) => JSON.parse(t), () => null).catch(() => null);
  const oficina = b?.oficina;
  if (typeof oficina !== 'string' || !UUID.test(oficina) || !ehEventoOficina(b?.evento)) return ok;
  try {
    if (!(await oficinaContavel(oficina.toLowerCase()))) return ok;
    // tabela ainda nao criada (site novo antes da migracao 127) ou erro: so nao conta
    await supabaseAdmin.rpc('oficina_evento_incrementar', { p_oficina: oficina, p_evento: b.evento }).then(() => {}, () => {});
  } catch { /* nunca falha para o navegador */ }
  return ok;
}
