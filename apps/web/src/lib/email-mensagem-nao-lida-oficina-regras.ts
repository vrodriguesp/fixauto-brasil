import { escapeHtml, fmt, resolveEmailLocale } from './email-i18n';
import { TEXTOS_EMAIL_NAO_LIDA } from './email-mensagem-nao-lida-oficina-textos';

// E-mail "mensagem do cliente sem ler ha 15 min" a OFICINA (dono 28/11, ponto 5): regras e corpo, puros (sem banco),
// para o servidor (lib/email-mensagem-nao-lida-oficina.ts) e o teste (scripts/teste-email-nao-lida-oficina.ts).
// QUAIS conversas entram (15 min, 1 e-mail por rajada, so depois de a oficina ler) e decidido no banco pela
// reservar_emails_mensagem_oficina (migracao 120); aqui fica so quem recebe e o que vai no e-mail.

/** minutos sem ler ate o e-mail (dono 28/11) */
export const MINUTOS_SEM_LER = 15;
/** so mensagens das ultimas X horas disparam (mensagem velha nao lida, de antes do deploy, nunca manda) */
export const JANELA_HORAS_NAO_LIDA = 24;
/** teto de conversas por execucao (a tarefa roda a cada 5 min; o resto fica para a proxima) */
export const LIMITE_POR_EXECUCAO = 200;

/** pedido cancelado/expirado/nao compareceu: nada de e-mail (o motorista ja encerrou ou nao ha servico).
 *  'concluida' continua mandando: pergunta depois do servico (garantia, nota fiscal) e importante. */
export const STATUS_SEM_EMAIL_NAO_LIDA = ['cancelada', 'expirada', 'no_show'] as const;

export type MotivoSemEmailNaoLida =
  | 'sem_pedido' | 'pedido_fechado' | 'oficina_inativa' | 'sem_email' | 'perfil_inativo' | 'conta_teste';

export type DadosDecisaoNaoLida = {
  numero: string | number | null | undefined;
  statusPedido: string | null | undefined;
  /** oficinas.ativa (false = desativada pelo admin) */
  oficinaAtiva?: boolean | null;
  /** e-mail de quem tem a conta da oficina (oficinas.profile_id -> profiles.email): so a DONA recebe */
  email: string | null | undefined;
  ativo?: boolean | null;
  /** dona da oficina OU o motorista da conversa e conta de teste (teste em producao nao manda nada de verdade) */
  contaTeste: boolean;
};

export function decidirEmailNaoLida(d: DadosDecisaoNaoLida): { enviar: true } | { enviar: false; motivo: MotivoSemEmailNaoLida } {
  if (d.numero == null || String(d.numero).trim() === '') return { enviar: false, motivo: 'sem_pedido' };
  if (d.statusPedido && (STATUS_SEM_EMAIL_NAO_LIDA as readonly string[]).includes(d.statusPedido)) return { enviar: false, motivo: 'pedido_fechado' };
  if (d.oficinaAtiva === false) return { enviar: false, motivo: 'oficina_inativa' };
  const email = String(d.email || '').trim();
  // conta excluida fica com excluida-<id>@conta-excluida.invalid (lib/excluir-conta.ts)
  if (!email || !email.includes('@') || /\.invalid$/i.test(email)) return { enviar: false, motivo: 'sem_email' };
  if (d.ativo === false) return { enviar: false, motivo: 'perfil_inativo' };
  if (d.contaTeste) return { enviar: false, motivo: 'conta_teste' };
  return { enviar: true };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** link curto e neutro (sem nome de pagina em portugues): bipfix.com/r/<numero>?o=<idioma>&m=1[&pg=<quem paga>]
 *  -> app/r/[numero] manda para o chat da oficina (que exige o login; a RLS so mostra a conversa da oficina). */
export function linkConversaOficina(site: string, numero: string | number, idioma: string, pagadorId?: string | null): string {
  const pg = pagadorId && UUID.test(pagadorId) ? `&pg=${pagadorId.toLowerCase()}` : '';
  return `${site}/r/${encodeURIComponent(String(numero))}?o=${encodeURIComponent(idioma)}&m=1${pg}`;
}

// carro no texto: so marca e modelo (a oficina ja ve no pedido), uma linha, curto
const carroLimpo = (s: string | null | undefined) => String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 60).trim();

export function montarEmailNaoLida(p: {
  idioma: string | null | undefined; nome: string | null | undefined; numero: string | number; carro?: string | null; link: string;
}): { assunto: string; html: string } {
  const t = TEXTOS_EMAIL_NAO_LIDA[resolveEmailLocale(p.idioma)];
  const numero = String(p.numero);
  const carro = carroLimpo(p.carro);
  const assunto = fmt(t.assunto, { numero });
  const nome = String(p.nome || '').trim();
  const ola = nome ? fmt(escapeHtml(t.ola), { nome: escapeHtml(nome) }) : escapeHtml(t.olaSemNome);
  const intro = carro
    ? fmt(escapeHtml(t.introCarro), { numero: `<strong>${escapeHtml(numero)}</strong>`, carro: escapeHtml(carro) })
    : fmt(escapeHtml(t.intro), { numero: `<strong>${escapeHtml(numero)}</strong>` });
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;" data-email="mensagem-nao-lida-oficina">
      <div style="background:#1e40af;color:white;padding:24px;border-radius:12px 12px 0 0;"><h1 style="margin:0;font-size:24px;">BipFix</h1></div>
      <div style="background:white;padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 12px 12px;">
        <p style="margin:0 0 12px;">${ola}</p>
        <p style="margin:0 0 12px;">${intro}</p>
        <p style="margin:0;color:#374151;">${escapeHtml(t.acao)}</p>
        <p style="margin:20px 0 0;"><a href="${escapeHtml(p.link)}" data-botao="conversa" style="display:inline-block;background:#1e40af;color:white;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;">${escapeHtml(t.botao)}</a></p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px;">
        <p style="margin:0;font-size:12px;color:#6b7280;">${escapeHtml(t.rodape)}</p>
      </div>
    </div>`;
  return { assunto, html };
}
