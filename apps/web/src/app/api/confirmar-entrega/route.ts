import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserId } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { entregarServico } from '@/lib/entrega';
import { cargoNaOficina, cargoPodeEntregarERevisar } from '@/lib/acesso-servico';

export async function POST(req: NextRequest) {
  try {
    const callerId = await getSessionUserId(req);
    if (!callerId) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const { eventoId } = await req.json();
    if (!eventoId) {
      return NextResponse.json({ error: 'eventoId obrigatório' }, { status: 400 });
    }

    // So a oficina dona do evento de agenda pode confirmar a entrega -
    // sem isso, qualquer eventoId adivinhado concluia a solicitacao de
    // outra oficina e lancava comissao contra ela indevidamente.
    const { data: evento } = await supabaseAdmin
      .from('agenda')
      .select('oficina_id, solicitacao_id, oficina:oficinas(profile_id, nome_fantasia)')
      .eq('id', eventoId)
      .single();
    // dona da oficina ou funcionario ATIVO que nao e mecanico (admin; A-07). O mecanico nao entrega carro: a
    // tela esconde o botao (podeEntregar) e o servidor agora tambem recusa (reteste 28/11, S-03)
    const cargo = evento ? await cargoNaOficina(callerId, (evento as any).oficina_id, (evento as any).oficina?.profile_id ?? null) : null;
    if (!evento || !cargoPodeEntregarERevisar(cargo?.cargo)) {
      return NextResponse.json({ error: 'Acesso negado', codigo: 'SEM_PERMISSAO' }, { status: 403 });
    }
    const oficinaNome = (evento as any).oficina?.nome_fantasia || 'a oficina';
    // O pedido vem do PROPRIO evento, nunca do corpo da requisicao: senao uma
    // oficina podia mandar o id de um pedido de outra e conclui-lo/gerar
    // comissao nele. Check-in manual (tipo 'externo') nao tem pedido, entao
    // nunca gera comissao.
    const solicitacaoId: string | null = (evento as any).solicitacao_id || null;
    const oficinaDoEvento: string = (evento as any).oficina_id;

    const entregou = await entregarServico({ eventoId, solicitacaoId, oficinaDoEvento, oficinaNome, callerId });
    if (!entregou) return NextResponse.json({ error: 'O carro não está em serviço', codigo: 'NAO_EM_SERVICO' }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
