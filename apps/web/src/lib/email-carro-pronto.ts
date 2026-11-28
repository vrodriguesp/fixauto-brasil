import { supabaseAdmin } from './supabase-admin';
import { sendCarroProntoEmail } from './notifications';
import { emailDeContaTeste } from './conta-teste-envio';

// Dono 29/11: alem do aviso/push "carro pronto", o motorista recebe um E-MAIL quando a oficina marca a etapa
// "concluido" (/api/servico, site e app). Regras:
//  - 1 vez por agendamento: so a 1a etapa "concluido" da agenda manda (pronto marcado de novo, ou dois cliques ao
//    mesmo tempo, nao repetem: vence a linha mais antiga);
//  - conta de teste (profiles.conta_teste, ou da equipe de oficina de teste) nunca recebe (regra do dono 18/11),
//    nem no modo local da pasta de e-mails;
//  - idioma do motorista; link neutro /r/<numero> (sem caminho em portugues).
// O e-mail da ENTREGA (lib/entrega.ts) continua o mesmo. Devolve o motivo (para os testes e o log).
export async function avisarCarroProntoPorEmail(agendaId: string, etapaId: string): Promise<'enviado' | 'repetido' | 'conta_teste' | 'sem_email' | 'falhou'> {
  const { data: primeira } = await supabaseAdmin.from('manutencao_etapas').select('id')
    .eq('agenda_id', agendaId).eq('status', 'concluido').order('created_at', { ascending: true }).order('id', { ascending: true }).limit(1).maybeSingle();
  if (!primeira || primeira.id !== etapaId) return 'repetido';
  const { data: ag } = await supabaseAdmin.from('agenda')
    .select('solicitacao_id, oficina:oficinas(nome_fantasia, endereco, cidade)').eq('id', agendaId).maybeSingle();
  if (!ag?.solicitacao_id) return 'sem_email';
  const { data: sol } = await supabaseAdmin.from('solicitacoes')
    .select('numero, veiculo:veiculos(fipe_marca, fipe_modelo), cliente:profiles!solicitacoes_cliente_id_fkey(nome, email, idioma, conta_teste)')
    .eq('id', ag.solicitacao_id).maybeSingle();
  const cli = (sol as any)?.cliente;
  if (!cli?.email) return 'sem_email';
  if (cli.conta_teste === true || (await emailDeContaTeste(cli.email).catch(() => false))) return 'conta_teste';
  const of = (ag as any).oficina || {};
  const v = (sol as any).veiculo;
  const veiculoNome = v?.fipe_marca ? `${v.fipe_marca} ${v.fipe_modelo || ''}`.trim() : '';
  const r = await sendCarroProntoEmail({
    toEmail: cli.email, toName: cli.nome || '', oficinaNome: of.nome_fantasia || '', veiculoNome,
    endereco: [of.endereco, of.cidade].filter(Boolean).join(', '), solicitacaoId: ag.solicitacao_id, numero: (sol as any).numero ?? null, locale: cli.idioma,
  });
  return r.success ? 'enviado' : 'falhou';
}
