// Pergunta de 1 toque "Ja resolveu o carro?" (dono 11/12, migracao 128; Documentos/Analises/
// Conversao_agendamento_2026-12-10.md, proposta 1b). Parte PURA (sem banco): as respostas, o link
// do e-mail "venceram", o que o cancelamento manda as oficinas e a decisao da rota /api/resolveu
// (com o acesso ao banco injetado, para o teste scripts/teste-resolveu.ts rodar sem banco).

export const RESPOSTAS_RESOLVEU = ['oficina_bipfix', 'outra_oficina', 'ainda_nao', 'so_preco'] as const;
export type RespostaResolveu = (typeof RESPOSTAS_RESOLVEU)[number];
export type OrigemResolveu = 'email' | 'cancelamento';

export const ehResposta = (x: unknown): x is RespostaResolveu => typeof x === 'string' && (RESPOSTAS_RESOLVEU as readonly string[]).includes(x);

// mesmo formato do token dos e-mails de lembrete (lib/lembrar-clientes.ts, TOKEN_LEMBRETE)
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Link de uma resposta no e-mail "venceram": o mesmo link curto do pedido com o token do proprio e-mail
 * (o do "parar lembretes") e a resposta. app/r/[numero] leva a pagina /resolveu, que grava.
 */
export const linkResolveu = (base: string, numero: string | number, token: string, idioma: string, resposta: RespostaResolveu) =>
  `${base.replace(/\/$/, '')}/r/${numero}?s=${token}&l=${encodeURIComponent(idioma)}&q=${resposta}`;

/**
 * Cancelamento: o motivo que vai as oficinas (aviso e linha no chat) sai da resposta. So "fui a outra oficina"
 * vira motivo ('outra_oficina', texto que ja existe); as outras respostas sao so para nos (a oficina que
 * recebeu o motorista nao precisa ler "marcou com uma oficina do BipFix", nem as outras "so queria o preco").
 */
export function motivoDoCancelamento(resposta: RespostaResolveu | null): string | null {
  return resposta === 'outra_oficina' ? 'outra_oficina' : null;
}

export type PedidoResolveu = { k: string; n: string | null; r: RespostaResolveu | null };

/** corpo do POST /api/resolveu -> dados validos ou null. r ausente = so ver (nao grava) */
export function lerPedidoResolveu(b: unknown): PedidoResolveu | null {
  const o = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
  const k = typeof o.k === 'string' ? o.k : '';
  if (!TOKEN.test(k)) return null;
  const n = typeof o.n === 'string' || typeof o.n === 'number' ? String(o.n).replace(/\D/g, '').slice(0, 12) || null : null;
  if (o.r == null || o.r === '') return { k, n, r: null };
  if (!ehResposta(o.r)) return null;
  return { k, n, r: o.r };
}

export type DepsResolveu = {
  /** pedido do e-mail de lembrete deste token (so o "venceram" leva a pergunta) ou null */
  pedidoDoToken: (k: string) => Promise<{ solicitacaoId: string; numero: number | string | null } | null>;
  /** resposta ja gravada do pedido (para a pagina mostrar a marcada) */
  respostaAtual: (solicitacaoId: string) => Promise<RespostaResolveu | null>;
  /** upsert: a ultima resposta vale */
  gravar: (solicitacaoId: string, resposta: RespostaResolveu, origem: OrigemResolveu) => Promise<boolean>;
};

export type ResultadoResolveu = { ok: true; numero: string | null; resposta: RespostaResolveu | null } | { ok: false; codigo: 'LINK_INVALIDO' | 'ERRO' };

/** a decisao da rota /api/resolveu: token -> pedido; numero da URL tem de ser o do pedido; grava (se veio resposta) */
export async function responderPorToken(p: PedidoResolveu, deps: DepsResolveu): Promise<ResultadoResolveu> {
  const ped = await deps.pedidoDoToken(p.k);
  if (!ped) return { ok: false, codigo: 'LINK_INVALIDO' };
  const numero = ped.numero == null ? null : String(ped.numero);
  // link trocado/montado a mao (numero de outro pedido) nao age
  if (p.n && numero && p.n !== numero) return { ok: false, codigo: 'LINK_INVALIDO' };
  if (!p.r) return { ok: true, numero, resposta: await deps.respostaAtual(ped.solicitacaoId) };
  const gravou = await deps.gravar(ped.solicitacaoId, p.r, 'email');
  if (!gravou) return { ok: false, codigo: 'ERRO' };
  return { ok: true, numero, resposta: p.r };
}
