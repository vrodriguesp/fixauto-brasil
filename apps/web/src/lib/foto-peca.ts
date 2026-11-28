import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fetchSemCache } from './fetch-sem-cache';
import { ErroValidacao, ehUuid } from './validacao';
import { tratarImagem } from './imagem-servidor';

// Fotos de PECA enviadas pelo APP da oficina (P4, 28/11). As fotos do celular trazem EXIF/GPS: aqui passam pelo
// mesmo tratamento das fotos do pedido (lib/imagem-servidor.ts: assinatura pelos bytes + JPEG sem metadados) e vao
// para os MESMOS lugares que o site usa:
//  - 'cotacao'  -> bucket publico  oficinas/<oficina>/pecas/<cotacao>/<uuid>.jpg  (site: oficina/pecas/page.tsx)
//  - 'mensagem' -> bucket damage-photos  pecas-mensagens/<cotacao>/<fornecedor>/<ms>.jpg  (site: ChatCotacaoPeca.tsx)
// O envio ao storage e feito com a SESSAO de quem chama (cliente com o token dele), nunca com a service role: as
// politicas de storage do site (publico_insert = dona da oficina; privado_insert = participa_cotacao_peca) continuam
// valendo. A rota so devolve o endereco; quem grava cotacoes_pecas.fotos / a mensagem e o app, com a sessao, como o site.

export type DestinoFotoPeca = 'cotacao' | 'mensagem';
export const FOTOS_POR_COTACAO = 4;
export const FOTOS_PECA_POR_HORA = 40;
const STATUS_COM_FOTO = ['aberta', 'respondida'];

export type PedidoFotoPeca = { destino: 'cotacao'; cotacaoId: string } | { destino: 'mensagem'; cotacaoId: string; fornecedorId: string };

/** Campos do formulario -> pedido validado (ErroValidacao com codigo da tela). */
export function lerPedidoFotoPeca(campos: { destino?: unknown; cotacaoId?: unknown; fornecedorId?: unknown }): PedidoFotoPeca {
  if (campos.destino !== 'cotacao' && campos.destino !== 'mensagem') throw new ErroValidacao('destino inválido', 'DADOS_INVALIDOS');
  if (!ehUuid(campos.cotacaoId)) throw new ErroValidacao('cotação inválida', 'DADOS_INVALIDOS');
  if (campos.destino === 'cotacao') return { destino: 'cotacao', cotacaoId: campos.cotacaoId };
  if (!ehUuid(campos.fornecedorId)) throw new ErroValidacao('fornecedor inválido', 'DADOS_INVALIDOS');
  return { destino: 'mensagem', cotacaoId: campos.cotacaoId, fornecedorId: campos.fornecedorId };
}

/** Bucket e caminho do objeto (mesmo formato do site). */
export function caminhoFotoPeca(p: PedidoFotoPeca, oficinaId: string | null, agora = Date.now(), id: string = randomUUID()): { bucket: 'publico' | 'damage-photos'; caminho: string } {
  if (p.destino === 'cotacao') {
    if (!oficinaId) throw new ErroValidacao('oficina não encontrada', 'SEM_ACESSO');
    return { bucket: 'publico', caminho: `oficinas/${oficinaId}/pecas/${p.cotacaoId}/${id}.jpg` };
  }
  return { bucket: 'damage-photos', caminho: `pecas-mensagens/${p.cotacaoId}/${p.fornecedorId}/${agora}.jpg` };
}

/** Cliente Supabase com a sessao de quem chamou (RLS e politicas de storage dele). */
export function clienteDoUsuario(token: string): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchSemCache, headers: { Authorization: `Bearer ${token}` } },
  });
}

/**
 * Foto da cotacao: so a DONA da oficina compradora (como a RLS 093 para criar), cotacao aberta/respondida e ate 4
 * fotos. Lido com a sessao: quem nao ve a cotacao recebe NAO_ENCONTRADO.
 */
export async function oficinaParaFotoDaCotacao(sb: SupabaseClient, userId: string, cotacaoId: string): Promise<string> {
  const { data: c } = await sb.from('cotacoes_pecas').select('id, oficina_id, status, fotos').eq('id', cotacaoId).maybeSingle();
  if (!c) throw new ErroValidacao('cotação não encontrada', 'NAO_ENCONTRADO');
  const { data: o } = await sb.from('oficinas').select('id, profile_id').eq('id', (c as any).oficina_id).maybeSingle();
  if (!o || (o as any).profile_id !== userId) throw new ErroValidacao('só a dona da oficina', 'SEM_ACESSO');
  if (!STATUS_COM_FOTO.includes(String((c as any).status))) throw new ErroValidacao('cotação fechada', 'FOTO_STATUS');
  if ((((c as any).fotos as string[] | null) || []).length >= FOTOS_POR_COTACAO) throw new ErroValidacao(`no máximo ${FOTOS_POR_COTACAO} fotos`, 'FOTOS_MAX');
  return (o as any).id as string;
}

/** Trata a imagem (sem EXIF/GPS) e grava com a sessao do usuario. Devolve o endereco no formato do site. */
export async function gravarFotoPeca(sb: SupabaseClient, userId: string, p: PedidoFotoPeca, arquivo: Buffer): Promise<{ url: string; bucket: string; caminho: string; bytes: number }> {
  const oficinaId = p.destino === 'cotacao' ? await oficinaParaFotoDaCotacao(sb, userId, p.cotacaoId) : null;
  const img = await tratarImagem(arquivo);
  const { bucket, caminho } = caminhoFotoPeca(p, oficinaId);
  const { error } = await sb.storage.from(bucket).upload(caminho, img.buffer, { contentType: img.tipo });
  // recusado pela politica de storage (nao participa da conversa / nao e a dona)
  if (error) {
    if (/row-level security|unauthorized|403/i.test(error.message || '')) throw new ErroValidacao('sem permissão para enviar', 'SEM_ACESSO');
    throw new Error(error.message);
  }
  return { url: sb.storage.from(bucket).getPublicUrl(caminho).data.publicUrl, bucket, caminho, bytes: img.bytes };
}
