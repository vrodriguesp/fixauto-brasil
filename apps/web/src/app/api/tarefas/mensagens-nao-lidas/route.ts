import { NextRequest, NextResponse } from 'next/server';
import { iguaisSeguro } from '@/lib/segredos';
import { emailsMensagensNaoLidas } from '@/lib/email-mensagem-nao-lida-oficina';

export const dynamic = 'force-dynamic';

// Mensagem do motorista 15 min sem a oficina ler -> 1 e-mail a dona da oficina (dono 28/11, ponto 5; migracao 120,
// lib/email-mensagem-nao-lida-oficina.ts). Chamada a cada 5 min pelo agendador do servidor (crontab), com a chave
// TAREFAS_CHAVE. { agora } no corpo (hora simulada) so vale com TAREFAS_SIMULAR_HORA=1 (so no .env do teste local).
export async function POST(req: NextRequest) {
  const chave = process.env.TAREFAS_CHAVE;
  if (!chave || !iguaisSeguro(req.headers.get('x-tarefa-chave') || '', chave)) return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
  try {
    let agora = Date.now();
    if (process.env.TAREFAS_SIMULAR_HORA === '1') {
      const corpo = await req.json().catch(() => ({}));
      const t = typeof corpo?.agora === 'string' ? Date.parse(corpo.agora) : NaN;
      if (Number.isFinite(t)) agora = t;
    }
    return NextResponse.json({ ok: true, ...(await emailsMensagensNaoLidas(agora)) });
  } catch (err) {
    console.error('[mensagens-nao-lidas]', (err as Error).message);
    return NextResponse.json({ error: 'falha' }, { status: 500 });
  }
}
