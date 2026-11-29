import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserId } from '@/lib/api-auth';
import { dentroDoLimite, limitarPorIp } from '@/lib/rate-limit';
import { destinoPermitido, destinoDoCargo, VALIDADE_SESSAO_SITE_S } from '@/lib/sessao-site-regras';
import { conferirConta, criarPassagem } from '@/lib/sessao-site';

export const dynamic = 'force-dynamic';

// POST /api/sessao-site  (APP, Authorization: Bearer)  { destino: '/oficina/agenda?vista=quadro[&ev=...]' }
// Passagem do app para o site ja logado (dono 29/11, botao "Ver no quadro"; migracao 122). Devolve um token de uso
// unico (60 s) que o app poe no #fragmento de <site>/<pais>/<idioma>/entrar-app (nunca na consulta: nao vai a logs
// nem ao Referer). So conta ativa de oficina (dona de oficina ativa ou funcionario ativo); motorista, conta inativa
// e funcionario desativado = 403. Destino so /oficina/* (lista fechada); o mecanico so Hoje/agenda.
const SEM_CACHE = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const resposta = (corpo: Record<string, unknown>, status = 200) => NextResponse.json(corpo, { status, headers: SEM_CACHE });

export async function POST(req: NextRequest) {
  // so o app (Bearer): um site aberto nao pede passagem para si mesmo
  if (!req.headers.get('authorization')?.startsWith('Bearer ')) return resposta({ error: 'Não autenticado', codigo: 'NAO_AUTENTICADO' }, 401);
  if (!limitarPorIp(req, 'sessao-site', 30, 10 * 60 * 1000)) return resposta({ error: 'Muitas tentativas', codigo: 'MUITAS_TENTATIVAS' }, 429);
  const userId = await getSessionUserId(req);
  if (!userId) return resposta({ error: 'Não autenticado', codigo: 'NAO_AUTENTICADO' }, 401);
  if (!dentroDoLimite(`sessao-site-user:${userId}`, 10, 10 * 60 * 1000)) return resposta({ error: 'Muitas tentativas', codigo: 'MUITAS_TENTATIVAS' }, 429);
  const corpo = await req.json().catch(() => ({}));
  const destino = destinoPermitido(corpo?.destino);
  if (!destino) return resposta({ error: 'Destino inválido', codigo: 'DESTINO_INVALIDO' }, 400);
  const conta = await conferirConta(userId);
  if (!conta.ok) return resposta({ error: 'Sem acesso', codigo: 'SEM_ACESSO', motivo: conta.motivo }, 403);
  const p = await criarPassagem(userId, destinoDoCargo(destino, conta.cargo));
  if (!p) return resposta({ error: 'Erro interno', codigo: 'GENERICO' }, 500);
  return resposta({ token: p.token, expiraEm: p.expiraEm, validadeS: VALIDADE_SESSAO_SITE_S });
}
