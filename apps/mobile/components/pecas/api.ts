// P4 (28/11) - chamadas das telas de pecas do app (mesmas rotas e consultas do site, com o token do app).
// Espelho de apps/web/src/hooks/use-pecas-v3.ts (interruptor v3 e botao "Pedir peca") e das chamadas de
// apps/web/src/app/[locale]/oficina/pecas/page.tsx e components/pecas/ConfiancaV3.tsx.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { arquivoDaFoto } from '../../lib/anexo';
import { categoriaPlural, lerLinhaResumo, type ResumoFornecedor } from '../../lib/pecas';

const ESPERA_MAXIMA_MS = 8000;

/** POST/GET numa rota do site com o token; nunca lanca: { ok, status, d } (como o postar do site) */
export async function chamar(caminho: string, corpo?: unknown, metodo = corpo === undefined ? 'GET' : 'POST'): Promise<{ ok: boolean; status: number; d: any }> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const ctl = new AbortController();
    const prazo = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(`${API_BASE_URL}${caminho}`, {
      method: metodo, signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'x-bipfix-origem': 'app', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    }).finally(() => clearTimeout(prazo));
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, d };
  } catch {
    return { ok: false, status: 0, d: {} };
  }
}

// interruptor da v3 por conta (GET /api/pecas-v3 = global OU conta de teste): 1 pergunta por usuario nesta sessao do app.
// null enquanto nao sabe (as telas esperam, sem mostrar a de hoje por meio segundo); erro ou 8 s = false (tela de hoje).
let v3Conhecido: { usuario: string; ativo: boolean } | null = null;
let v3Pergunta: { usuario: string; p: Promise<boolean> } | null = null;
// PB08 (reteste 28/11): a resposta de "8 s sem resposta" ficava guardada como false e a sessao inteira ficava na tela
// v2 (sem P-7, rotulos errados) ate fechar o app. Agora so a resposta DO SERVIDOR fica guardada; a espera esgotada
// vale so para aquela tela, e a resposta que chegar depois atualiza as telas abertas (ouvintes).
const ouvintesV3 = new Set<(usuario: string, ativo: boolean) => void>();
function perguntarV3(usuario: string): Promise<boolean> {
  if (v3Conhecido?.usuario === usuario) return Promise.resolve(v3Conhecido.ativo);
  if (v3Pergunta?.usuario === usuario) return v3Pergunta.p;
  const p = new Promise<boolean>((resolve) => {
    let feito = false;
    const fim = (v: boolean) => { if (!feito) { feito = true; resolve(v); } };
    setTimeout(() => fim(false), ESPERA_MAXIMA_MS + 200);
    chamar('/api/pecas-v3').then((r) => {
      if (v3Pergunta?.usuario === usuario) v3Pergunta = null;
      if (r.ok) {
        const ativo = r.d?.ativo === true;
        v3Conhecido = { usuario, ativo };
        ouvintesV3.forEach((f) => f(usuario, ativo));
        fim(ativo);
      } else fim(false);
    });
  });
  v3Pergunta = { usuario, p };
  return p;
}
export const esquecerV3 = () => { v3Conhecido = null; v3Pergunta = null; };
export function usePecasV3(usuario: string | null | undefined): boolean | null {
  const [ativo, setAtivo] = useState<boolean | null>(usuario && v3Conhecido?.usuario === usuario ? v3Conhecido.ativo : null);
  useEffect(() => {
    if (!usuario) return;
    let vivo = true;
    perguntarV3(usuario).then((v) => { if (vivo) setAtivo(v); });
    const ouvinte = (u: string, v: boolean) => { if (vivo && u === usuario) setAtivo(v); };
    ouvintesV3.add(ouvinte);
    return () => { vivo = false; ouvintesV3.delete(ouvinte); };
  }, [usuario]);
  return ativo;
}

/**
 * Botao "Pedir peca" no pedido do motorista (113): GET /api/pecas-v3?botao=1 decide no servidor (v3 E (teste OU
 * pecas_botao_pedido_ativo) E lojas ao alcance >= minimo, so a dona). null enquanto nao sabe; erro = false.
 */
export function usePecasBotaoPedido(): boolean | null {
  const [botao, setBotao] = useState<boolean | null>(null);
  useEffect(() => {
    let vivo = true;
    let feito = false;
    const fim = (v: boolean) => { if (!feito) { feito = true; if (vivo) setBotao(v); } };
    const t = setTimeout(() => fim(false), ESPERA_MAXIMA_MS + 200);
    chamar('/api/pecas-v3?botao=1').then((r) => fim(r.ok && r.d?.botaoPedido === true));
    return () => { vivo = false; clearTimeout(t); };
  }, []);
  return botao;
}

/** resumo do fornecedor pela funcao do banco (so agregados) */
export async function lerResumo(tipo: 'loja' | 'oficina', id: string): Promise<ResumoFornecedor | null> {
  const { data, error } = await supabase.rpc('fornecedor_resumo', { p_tipo: tipo, p_id: id });
  if (error) return null;
  return lerLinhaResumo(data);
}

/**
 * Foto de peca pelo servidor (POST /api/pecas/foto): o servidor confere a assinatura, reencoda em JPEG sem EXIF/GPS
 * e grava com a sessao de quem envia (as mesmas regras de storage do site). destino 'cotacao' = publico
 * oficinas/<oficina>/pecas/<cotacao>/; 'mensagem' = damage-photos pecas-mensagens/<cotacao>/<fornecedor>/.
 */
export async function enviarFotoPeca(uri: string, alvo: { destino: 'cotacao'; cotacaoId: string } | { destino: 'mensagem'; cotacaoId: string; fornecedorId: string }): Promise<{ url: string } | { codigo: string }> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const form = new FormData();
    form.append('foto', await arquivoDaFoto(uri), 'foto.jpg');
    form.append('destino', alvo.destino);
    form.append('cotacaoId', alvo.cotacaoId);
    if (alvo.destino === 'mensagem') form.append('fornecedorId', alvo.fornecedorId);
    const r = await fetch(`${API_BASE_URL}/api/pecas/foto`, {
      method: 'POST', body: form,
      headers: { 'x-bipfix-origem': 'app', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && typeof j?.url === 'string') return { url: j.url };
    return { codigo: String(j?.codigo || r.status) };
  } catch {
    return { codigo: 'REDE' };
  }
}

/** texto com plural (objeto { one, few, many, other } do pacote pecasApp) */
export function usePlural() {
  const { t, i18n } = useTranslation();
  return (chave: string, n: number, vars: Record<string, unknown> = {}) => t(`pecasApp.${chave}.${categoriaPlural(n, i18n.language)}`, { n, ...vars });
}
