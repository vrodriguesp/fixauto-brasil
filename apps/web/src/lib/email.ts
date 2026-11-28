import { Resend } from 'resend';
import { aplicarIdentidade } from './email-marca';
import { emailDeContaTeste } from './conta-teste-envio';
import { pularPorContaTeste } from './email-conta-teste';

// Ponto unico de envio de e-mail (Resend): remetente de uma variavel so e
// erro do Resend tratado igual em todo lugar (o SDK devolve { error } em vez
// de lancar).
export const FROM_EMAIL = process.env.FROM_EMAIL || 'BipFix <noreply@bipfix.com>';

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

export interface AnexoEmail { nome: string; conteudo: string; tipo: string }


// responderPara: e-mail que recebe a resposta (Resend replyTo). Os e-mails saem de
// noreply@; convite e lembrete as oficinas pedem resposta e mandam para o admin.
// cabecalhos: so os lembretes opcionais ao motorista (115) levam List-Unsubscribe / List-Unsubscribe-Post.
// codigo: e-mail do codigo pedido pela propria pessoa (sai tambem para conta de teste - pularPorContaTeste).
export async function enviarEmail(p: { para: string; assunto: string; html: string; anexos?: AnexoEmail[]; responderPara?: string; cabecalhos?: Record<string, string>; codigo?: boolean }): Promise<boolean> {
  // logo, cores e rodape da BipFix em todo e-mail (lib/email-marca.ts)
  const html = aplicarIdentidade(p.html);
  if (!resend) {
    // ambiente de teste local (Documentos/_teste_local): grava o e-mail num
    // arquivo em vez de enviar, para os testes abrirem os links
    if (process.env.EMAIL_PASTA_TESTE) {
      const fs = await import('node:fs/promises');
      const nome = `${Date.now()}_${p.para.replace(/[^a-z0-9@._-]/gi, '_')}.html`;
      await fs.mkdir(process.env.EMAIL_PASTA_TESTE, { recursive: true });
      const anexos = p.anexos?.length ? ` | anexos: ${p.anexos.map((a) => a.nome).join(', ')}` : '';
      const responder = p.responderPara ? ` | responder: ${p.responderPara}` : '';
      const cab = p.cabecalhos ? Object.entries(p.cabecalhos).map(([k, v]) => ` | ${k}: ${v}`).join('') : '';
      await fs.writeFile(`${process.env.EMAIL_PASTA_TESTE}/${nome}`, `<!-- para: ${p.para} | assunto: ${p.assunto}${anexos}${responder}${cab} -->\n${html}`);
      // anexos ao lado, com o mesmo prefixo (os testes abrem o .ics)
      for (const a of p.anexos || []) await fs.writeFile(`${process.env.EMAIL_PASTA_TESTE}/${nome.replace(/\.html$/, '')}__${a.nome}`, a.conteudo);
      return true;
    }
    console.warn('[email] RESEND_API_KEY ausente - e-mail nao enviado');
    return false;
  }
  // conta de teste (profiles.conta_teste) nao recebe aviso de verdade (dono 18/11); o codigo pedido pela pessoa sai
  // (28/11). Pulado devolve true para ninguem tentar de novo, mas o log diz PULADO (antes "nao enviado" com o retorno de
  // "enviado" confundia a leitura do log). Sem o endereco no log.
  const contaTeste = await emailDeContaTeste(p.para);
  if (pularPorContaTeste(contaTeste, p.codigo)) {
    console.log('[email] conta de teste - PULADO, nada foi enviado (aviso bloqueado; so codigos saem)');
    return true;
  }
  if (contaTeste) console.log('[email] conta de teste - codigo pedido pela pessoa: enviando');
  const { error } = await resend.emails.send({
    from: FROM_EMAIL, to: p.para, subject: p.assunto, html,
    ...(p.responderPara ? { replyTo: p.responderPara } : {}),
    ...(p.cabecalhos ? { headers: p.cabecalhos } : {}),
    ...(p.anexos?.length ? { attachments: p.anexos.map((a) => ({ filename: a.nome, content: Buffer.from(a.conteudo, 'utf8'), contentType: a.tipo })) } : {}),
  });
  if (error) {
    console.error('[email] Resend recusou:', error.name, error.message);
    return false;
  }
  return true;
}
