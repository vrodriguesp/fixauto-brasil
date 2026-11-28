import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserId } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { ehUuid } from '@/lib/validacao';
import { dentroDoLimite } from '@/lib/rate-limit';
import { umDeCadaVez } from '@/lib/triagem-pedido';
import { avisarAdminSeSemOficinas } from '@/lib/concierge';
import { coordenadasValidas, podeMudarEndereco, redistribuirPedido } from '@/lib/endereco-pedido';
import { enderecoComArea } from '@/lib/endereco-area';

export const dynamic = 'force-dynamic';

// O motorista muda o endereco do pedido (decisao B1 do dono 28/11; regras em lib/endereco-pedido.ts):
// so o dono do pedido, so sem nenhum orcamento (nem recusado/vencido), nao no acidente, pedido aberto.
// Corpo: { endereco, latitude, longitude } - as coordenadas vem da sugestao escolhida ou do /api/geocode, como
// na criacao. O endereco completo vai para solicitacoes_privado pelo gatilho da 102; na linha fica a area.
// Depois: oficinas novas do raio recebem o pedido (sino + e-mail + push, como na criacao); quem ja tinha recebido
// continua vendo, sem aviso novo. A resposta e so { ok }: o motorista nunca sabe quem ou quantas foram avisadas.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const userId = await getSessionUserId(req);
  if (!userId) return NextResponse.json({ error: 'Não autenticado', codigo: 'NAO_AUTENTICADO' }, { status: 401 });
  if (!ehUuid(params.id)) return NextResponse.json({ error: 'Não encontrado' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const digitado = typeof b?.endereco === 'string' ? b.endereco.trim().slice(0, 300) : '';
  const latitude = Number(b?.latitude);
  const longitude = Number(b?.longitude);
  if (digitado.length < 3 || !coordenadasValidas(latitude, longitude)) {
    return NextResponse.json({ error: 'Endereço inválido', codigo: 'ENDERECO_INVALIDO' }, { status: 400 });
  }

  return umDeCadaVez(`endereco:${params.id}`, async () => {
    const { data: sol } = await supabaseAdmin.from('solicitacoes')
      .select('id, cliente_id, status, tipo, descricao, emergencia_id, endereco, latitude, longitude, orcamentos(id), cliente:profiles!solicitacoes_cliente_id_fkey(conta_teste), privado:solicitacoes_privado(endereco, latitude, longitude)')
      .eq('id', params.id).maybeSingle();
    if (!sol) return NextResponse.json({ error: 'Não encontrado' }, { status: 404 });
    if (sol.cliente_id !== userId) return NextResponse.json({ error: 'Acesso negado', codigo: 'SEM_ACESSO' }, { status: 403 });
    const motivo = podeMudarEndereco(sol as any);
    if (motivo) return NextResponse.json({ error: motivo === 'ENDERECO_COM_ORCAMENTO' ? 'Pedido já tem orçamento' : 'Endereço não pode mudar', codigo: motivo }, { status: 409 });
    // B10 (28/11): texto sem sugestao ("Tatari 25 Tallinn") dava area NULL e as oficinas viam so "EE": sem area,
    // acrescenta a cidade das coordenadas; sem cidade, o motorista escolhe uma sugestao
    const endereco = await enderecoComArea(digitado, latitude, longitude);
    if (!endereco) return NextResponse.json({ error: 'Endereço inválido', codigo: 'ENDERECO_INVALIDO' }, { status: 400 });
    const priv = (Array.isArray((sol as any).privado) ? (sol as any).privado[0] : (sol as any).privado) as { endereco?: string; latitude?: number; longitude?: number } | null;
    // mesmo endereco de novo: coordenada com folga de ~1 cm (59.43165 x 59.431650000000005 contava como mudanca
    // e gastava 1 das 3 do dia - S-10)
    const perto = (a?: number | null, b?: number) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-7;
    if (priv && priv.endereco === endereco && perto(priv.latitude, latitude) && perto(priv.longitude, longitude)) return NextResponse.json({ ok: true, igual: true });
    // cada mudanca pode avisar oficinas novas: poucas por pedido e por pessoa (contra "passear" o pedido pelo pais)
    if (!dentroDoLimite(`pedido-endereco:${sol.id}`, 3, 24 * 3600e3) || !dentroDoLimite(`pedido-endereco-pessoa:${userId}`, 6, 3600e3)) {
      return NextResponse.json({ error: 'Muitas tentativas', codigo: 'MUITAS_TENTATIVAS' }, { status: 429 });
    }

    // grava so se o pedido continua aberto (corrida com o 1o orcamento: conferido de novo logo abaixo)
    const { data: mudou, error } = await supabaseAdmin.from('solicitacoes')
      .update({ endereco, latitude, longitude }).eq('id', sol.id).in('status', ['aberta', 'em_orcamento']).select('id');
    if (error) { console.error('[endereco] gravar', error.message); return NextResponse.json({ error: 'Erro ao salvar', codigo: 'ERRO' }, { status: 500 }); }
    if (!mudou?.length) return NextResponse.json({ error: 'Endereço não pode mudar', codigo: 'ENDERECO_NAO_PERMITIDO' }, { status: 409 });
    // um orcamento chegou entre a leitura e a gravacao: volta o endereco anterior (a regra e "ate o 1o orcamento")
    const { count } = await supabaseAdmin.from('orcamentos').select('id', { count: 'exact', head: true }).eq('solicitacao_id', sol.id);
    // sem linha em solicitacoes_privado (o endereco ja era so a area) volta a area da propria linha; antes a rota
    // seguia em frente e avisava oficinas novas mesmo com orcamento (S-05)
    if (count) {
      const ant = priv?.endereco ? priv : { endereco: (sol as any).endereco, latitude: (sol as any).latitude, longitude: (sol as any).longitude };
      await supabaseAdmin.from('solicitacoes').update({ endereco: ant.endereco, latitude: ant.latitude, longitude: ant.longitude }).eq('id', sol.id);
      return NextResponse.json({ error: 'Pedido já tem orçamento', codigo: 'ENDERECO_COM_ORCAMENTO' }, { status: 409 });
    }

    const r = await redistribuirPedido(sol.id, userId).catch((e) => { console.error('[endereco] redistribuir', e); return null; });
    if (r && r.noRaio === 0) {
      await avisarAdminSeSemOficinas('pedido', sol.id, `[endereço alterado] ${sol.tipo} - ${sol.descricao || ''} - ${endereco}`, 0, !!(sol as any).cliente?.conta_teste)
        .catch((e) => console.error('[endereco] admin', e));
    }
    return NextResponse.json({ ok: true });
  });
}
