import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserId } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { ehUuid } from '@/lib/validacao';
import { formatCurrency } from '@/lib/utils';
import { currencyForCountry } from '@/lib/currency';
import { notifRevisaoDecidida } from '@/lib/notif-revisao';
import { horaLocalEmUtc, fusoDoPais, moverFimPrevisto, diaNaOficina } from '@/lib/fuso';
import { avisarClienteAgendamento } from '@/lib/email-agendamento';
import { decidirMudanca } from '@/lib/mudanca-data';
import { emTodasAsLinguas } from '@/lib/notif-textos';

export const dynamic = 'force-dynamic';

type Decisao = 'aprovar' | 'recusar';
// 'retirar' = nome antigo de 'recusar' (telas anteriores a 09/10)
const STATUS: Record<string, 'aprovada' | 'retirada'> = { aprovar: 'aprovada', recusar: 'retirada', retirar: 'retirada' };

// O CLIENTE decide a revisao proposta pela oficina (migracao 049). So duas
// opcoes (decisao do dono, 09/10): se a oficina diz que o servico custa mais,
// "manter o preco original" nao e uma opcao real.
//  aprovar -> o orcamento aceito passa a ter os novos itens/valor
//             (valor_original guarda o primeiro preco; revisao_numero +1)
//  recusar -> encerra o servico com esta oficina: agenda cancelada, orcamento
//             dela recusado, pedido aberto de novo (457, 28/11 - antes o pedido
//             ficava cancelado), sem comissao; a retirada e pela conversa
//             (status 'retirada', contado no monitoramento do admin)
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  const { revisaoId, decisao } = (await req.json().catch(() => ({}))) as { revisaoId?: string; decisao?: Decisao | 'retirar' | 'manter' | 'cancelar' | 'contestar' };
  const DATA = ['aprovar', 'recusar', 'retirar', 'manter', 'cancelar', 'contestar'];
  if (!ehUuid(revisaoId) || !decisao || !DATA.includes(decisao)) return NextResponse.json({ error: 'Dados inválidos', codigo: 'DADOS_INVALIDOS' }, { status: 400 });

  const { data: rev } = await supabaseAdmin.from('orcamento_revisoes')
    .select('id, tipo, nova_data_checkin, novo_turno, nova_hora, nova_hora_fim, nova_previsao_entrega, data_atual_serve, combinado, contestada_em, data_anterior, fim_anterior, checkin_ate_anterior, status, orcamento_id, solicitacao_id, oficina_id, valor_anterior, valor_novo, prazo_dias_novo, itens, solicitacao:solicitacoes(cliente_id, veiculo:veiculos(fipe_marca, fipe_modelo)), oficina:oficinas(profile_id, pais, profile:profiles!oficinas_profile_id_fkey(idioma))')
    .eq('id', revisaoId).maybeSingle();
  if (!rev) return NextResponse.json({ error: 'Não encontrado' }, { status: 404 });
  if ((rev as any).solicitacao?.cliente_id !== userId) return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });

  // mudanca de DATA (076/077, lib/mudanca-data.ts): aceitar, manter a atual (so se ainda
  // serve), cancelar com a oficina, ou "nao combinei isso" numa mudanca combinada
  if ((rev as any).tipo === 'data') {
    const d = decisao === 'aprovar' ? 'aprovar' : decisao === 'cancelar' ? 'cancelar' : decisao === 'contestar' ? 'contestar' : 'manter';
    const r = await decidirMudanca(rev as any, d, userId);
    return NextResponse.json(r.body, { status: r.status });
  }
  if (!STATUS[decisao as Decisao | 'retirar']) return NextResponse.json({ error: 'Dados inválidos', codigo: 'DADOS_INVALIDOS' }, { status: 400 });

  // 457 (reteste 28/11): revisao de valor so vale com o servico desta oficina de pe (agendado ou na oficina). Depois do
  // "nao veio" (no_show) ou de um cancelamento, a revisao que sobrou pendente e fechada aqui e nada muda no pedido -
  // antes "Keeldu" cancelava o pedido inteiro, que ja tinha voltado a aberto. Mesmo padrao da mudanca de data.
  const { data: agsAtivas } = await supabaseAdmin.from('agenda').select('id')
    .eq('solicitacao_id', rev.solicitacao_id).eq('oficina_id', rev.oficina_id).in('status', ['agendado', 'em_andamento']);
  if (!agsAtivas?.length) {
    await supabaseAdmin.from('orcamento_revisoes').update({ status: 'cancelada' }).eq('id', rev.id).eq('status', 'pendente');
    return NextResponse.json({ error: 'Agendamento não está ativo', codigo: 'NAO_AGENDADO' }, { status: 409 });
  }

  // trava atomica: so decide uma vez
  const { data: trava } = await supabaseAdmin.from('orcamento_revisoes')
    .update({ status: STATUS[decisao], decidido_em: new Date().toISOString(), decidido_por: userId })
    .eq('id', rev.id).eq('status', 'pendente').select('id');
  if (!trava?.length) return NextResponse.json({ error: 'Revisão já decidida', codigo: 'REVISAO_DECIDIDA' }, { status: 409 });

  if (decisao === 'aprovar') {
    const { data: orc } = await supabaseAdmin.from('orcamentos').select('valor_total, valor_original, revisao_numero, prazo_dias').eq('id', rev.orcamento_id).single();
    await supabaseAdmin.from('orcamentos').update({
      valor_original: orc?.valor_original ?? orc?.valor_total,
      valor_total: rev.valor_novo,
      revisao_numero: (orc?.revisao_numero || 0) + 1,
      revisado_em: new Date().toISOString(),
      ...(rev.prazo_dias_novo ? { prazo_dias: rev.prazo_dias_novo } : {}),
    }).eq('id', rev.orcamento_id);
    await supabaseAdmin.from('orcamento_itens').delete().eq('orcamento_id', rev.orcamento_id);
    const itens = Array.isArray(rev.itens) ? rev.itens : [];
    if (itens.length) await supabaseAdmin.from('orcamento_itens').insert(itens.map((i: any) => ({ ...i, orcamento_id: rev.orcamento_id })));
  } else {
    for (const a of agsAtivas) {
      await supabaseAdmin.from('agenda').update({ status: 'cancelado' }).eq('id', a.id);
      await supabaseAdmin.from('agenda_historico').insert({ agenda_id: a.id, acao: 'retirado_revisao_recusada', por_profile_id: userId, detalhe: { revisao_id: rev.id } });
    }
    // proposta de DATA desta oficina que ainda esperava o cliente perde o sentido sem o agendamento: fecha (Fable L-3,
    // como registrar-no-show). Antes ficava pendente ate o lembrete de hora em hora.
    const { error: eData } = await supabaseAdmin.from('orcamento_revisoes').update({ status: 'cancelada' })
      .eq('solicitacao_id', rev.solicitacao_id).eq('oficina_id', rev.oficina_id).eq('tipo', 'data').eq('status', 'pendente');
    if (eData) console.error('[revisao-decidir] proposta de data', eData.message);
    // 457 (28/11): recusar encerra o servico COM ESTA OFICINA, nao o pedido. O orcamento dela fica recusado e o pedido
    // abre de novo; orcamentos de outras oficinas recusados no aceite (e ainda validos) voltam - a mesma regra de
    // cancelarAgendamento (lib/mudanca-data.ts). Antes o pedido inteiro ficava 'cancelada'.
    await supabaseAdmin.from('orcamentos').update({ status: 'recusado' }).eq('id', rev.orcamento_id).eq('status', 'aceito');
    const hoje = diaNaOficina(new Date(), (rev as any).oficina?.pais);
    const { data: voltam } = await supabaseAdmin.from('orcamentos').update({ status: 'enviado', recusado_no_aceite: false })
      .eq('solicitacao_id', rev.solicitacao_id).neq('oficina_id', rev.oficina_id).eq('status', 'recusado').eq('recusado_no_aceite', true).gte('validade', hoje).select('id');
    await supabaseAdmin.from('solicitacoes').update({ status: voltam?.length ? 'em_orcamento' : 'aberta', reaberta_em: new Date().toISOString() }).eq('id', rev.solicitacao_id);
  }

  const of = (rev as any).oficina;
  const veic = (rev as any).solicitacao?.veiculo;
  const idioma = of?.profile?.idioma;
  const fmt = (v: number) => formatCurrency(v, currencyForCountry(of?.pais), idioma || 'en');
  const n = notifRevisaoDecidida(idioma, STATUS[decisao], {
    carro: [veic?.fipe_marca, veic?.fipe_modelo].filter(Boolean).join(' '), de: fmt(Number(rev.valor_anterior)), para: fmt(Number(rev.valor_novo)),
  });
  if (of?.profile_id) {
    await supabaseAdmin.from('notificacoes').insert({
      profile_id: of.profile_id, tipo: 'revisao_orcamento_decidida', titulo: n.titulo, mensagem: n.mensagem,
      dados: {
        solicitacao_id: rev.solicitacao_id, orcamento_id: rev.orcamento_id, revisao_id: rev.id, decisao: STATUS[decisao],
        textos: emTodasAsLinguas((l) => notifRevisaoDecidida(l, STATUS[decisao], {
          carro: [veic?.fipe_marca, veic?.fipe_modelo].filter(Boolean).join(' '),
          de: formatCurrency(Number(rev.valor_anterior), currencyForCountry(of?.pais), l), para: formatCurrency(Number(rev.valor_novo), currencyForCountry(of?.pais), l),
        })),
      },
    });
  }
  return NextResponse.json({ ok: true, status: STATUS[decisao] });
}

