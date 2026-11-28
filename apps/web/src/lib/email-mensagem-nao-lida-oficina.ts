import { supabaseAdmin } from './supabase-admin';
import { enviarEmail } from './email';
import { perfilDeContaTeste } from './conta-teste-envio';
import { SITE_URL, idiomaDoSite } from './site-url';
import {
  decidirEmailNaoLida, linkConversaOficina, montarEmailNaoLida,
  MINUTOS_SEM_LER, JANELA_HORAS_NAO_LIDA, LIMITE_POR_EXECUCAO,
} from './email-mensagem-nao-lida-oficina-regras';

// E-mail a OFICINA quando a mensagem do lado do motorista fica 15 min sem ser lida (dono 28/11, ponto 5). Chamado
// pela tarefa POST /api/tarefas/mensagens-nao-lidas (crontab da VM a cada 5 min).
// - quais conversas: o banco decide e ja reserva (reservar_emails_mensagem_oficina, migracao 120): 1 e-mail por
//   rajada de mensagens; outro so depois de a oficina abrir a conversa e o motorista escrever de novo;
// - so a DONA da oficina recebe (oficinas.profile_id; a equipe nao - dono 28/11, ponto 4), no idioma dela;
// - sem o texto da mensagem nem dados do motorista (so numero do pedido e marca/modelo, que a oficina ja ve);
// - conta de teste (dona ou motorista) nao recebe nada; envio que falhou solta a trava (a proxima execucao tenta);
// - nunca lanca por conversa: um erro vai ao log e as outras seguem.

const TABELA = 'emails_mensagem_oficina';
const ZERO = '00000000-0000-0000-0000-000000000000';
const site = () => SITE_URL.replace('://www.', '://');

type Reserva = { solicitacao_id: string; oficina_id: string; pagador_id: string | null; nao_lidas: number; avisado_ate: string; anterior: string | null };

export type ResultadoNaoLidas = { conversas: number; enviados: number; falhas: number; pulados: Record<string, number> };

/** envio falhou: volta a trava ao que era (ou apaga, se era o 1.o e-mail desta conversa) */
async function soltar(r: Reserva): Promise<void> {
  const q = (b: any) => b.eq('solicitacao_id', r.solicitacao_id).eq('oficina_id', r.oficina_id)
    .eq('pagador_chave', r.pagador_id || ZERO).eq('avisado_ate', r.avisado_ate);
  try {
    if (r.anterior) await q(supabaseAdmin.from(TABELA).update({ avisado_ate: r.anterior }));
    else await q(supabaseAdmin.from(TABELA).delete());
  } catch (e) {
    console.error('[email-nao-lida] soltar trava:', (e as Error)?.message);
  }
}

async function umaConversa(r: Reserva): Promise<'enviado' | 'falhou' | string> {
  const [{ data: sol }, { data: of }] = await Promise.all([
    supabaseAdmin.from('solicitacoes').select('numero, status, cliente_id, veiculo:veiculos(fipe_marca, fipe_modelo)').eq('id', r.solicitacao_id).maybeSingle(),
    supabaseAdmin.from('oficinas').select('ativa, profile_id, profile:profiles!oficinas_profile_id_fkey(nome, email, idioma, ativo)').eq('id', r.oficina_id).maybeSingle(),
  ]);
  const dona = (of as any)?.profile as { nome: string | null; email: string | null; idioma: string | null; ativo: boolean | null } | null;
  const decisao = decidirEmailNaoLida({
    numero: (sol as any)?.numero, statusPedido: (sol as any)?.status, oficinaAtiva: (of as any)?.ativa,
    email: dona?.email, ativo: dona?.ativo, contaTeste: false,
  });
  if (!decisao.enviar) return decisao.motivo;
  // so consulta a conta de teste quando o resto ja deixou passar: dona, dono do pedido e quem paga (acidente)
  for (const id of [(of as any).profile_id, (sol as any).cliente_id, r.pagador_id]) {
    if (id && await perfilDeContaTeste(id)) return 'conta_teste';
  }
  const v = (sol as any).veiculo;
  const carro = [v?.fipe_marca, v?.fipe_modelo].filter(Boolean).join(' ');
  const link = linkConversaOficina(site(), (sol as any).numero, idiomaDoSite(dona!.idioma), r.pagador_id);
  let ok = false;
  try {
    const { assunto, html } = montarEmailNaoLida({ idioma: dona!.idioma, nome: dona!.nome, numero: (sol as any).numero, carro, link });
    ok = await enviarEmail({ para: String(dona!.email).trim(), assunto, html });
  } catch (e) {
    console.error('[email-nao-lida] envio lancou:', (e as Error)?.message);
  }
  if (!ok) { await soltar(r); return 'falhou'; }
  return 'enviado';
}

export async function emailsMensagensNaoLidas(agora: number = Date.now()): Promise<ResultadoNaoLidas> {
  const { data, error } = await supabaseAdmin.rpc('reservar_emails_mensagem_oficina', {
    p_agora: new Date(agora).toISOString(), p_espera_min: MINUTOS_SEM_LER, p_janela_horas: JANELA_HORAS_NAO_LIDA, p_limite: LIMITE_POR_EXECUCAO,
  });
  if (error) throw new Error(`reservar: ${error.message}`);
  const reservas = (data || []) as Reserva[];
  const res: ResultadoNaoLidas = { conversas: reservas.length, enviados: 0, falhas: 0, pulados: {} };
  for (const r of reservas) {
    let s: string;
    try {
      s = await umaConversa(r);
    } catch (e) {
      console.error('[email-nao-lida] conversa:', (e as Error)?.message, { solicitacao: r.solicitacao_id });
      await soltar(r);
      s = 'falhou';
    }
    if (s === 'enviado') res.enviados++;
    else if (s === 'falhou') res.falhas++;
    else res.pulados[s] = (res.pulados[s] || 0) + 1;
  }
  return res;
}
