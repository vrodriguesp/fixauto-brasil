'use client';

import { supabase } from './supabase';

// Foto de peca enviada pelo SITE (reteste 28/11, OS2): antes o navegador subia o arquivo direto ao storage depois
// de compressImage, que devolve o ORIGINAL quando ele tem ate 300 KB (ou se o canvas falha) - com EXIF e GPS, no
// bucket publico. Agora o site usa a mesma rota do app (/api/pecas/foto): o servidor tira EXIF/GPS (sharp) e grava
// com a sessao de quem envia (as politicas de storage continuam valendo). A rota le o login pelo Bearer.
// Devolve o endereco publico ou null (quem chama trata como "a foto nao subiu", como antes).
export async function enviarFotoPeca(arquivo: File, destino: { cotacaoId: string; fornecedorId?: string }): Promise<string | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return null;
    const form = new FormData();
    form.append('foto', arquivo);
    form.append('destino', destino.fornecedorId ? 'mensagem' : 'cotacao');
    form.append('cotacaoId', destino.cotacaoId);
    if (destino.fornecedorId) form.append('fornecedorId', destino.fornecedorId);
    const res = await fetch('/api/pecas/foto', { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` }, body: form });
    if (!res.ok) return null;
    const dados = await res.json().catch(() => null);
    return typeof dados?.url === 'string' ? dados.url : null;
  } catch {
    return null;
  }
}
