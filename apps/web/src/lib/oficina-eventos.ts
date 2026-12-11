import { aparelhoSemClarity } from './sem-clarity';

// Contador anonimo por oficina (dono 11/12; migracao 127, rota /api/oficina-evento): so soma 1 no
// dia da oficina. Sem IP, sem cookie, sem dado pessoal - mesmo padrao do funil (073).
// Pagina publica da oficina (OficinaPerfilClient) e pagina do orcamento do motorista (orc_*).
export const EVENTOS_OFICINA = [
  'ver', 'pedir_topo', 'pedir_barra', 'ligar_topo', 'ligar_contato', 'ligar_barra', 'mapa', 'foto', 'descricao_original',
  'orc_ver_oficina', 'orc_mensagem', 'orc_aceitar', 'orc_outra_data', 'orc_recusar',
] as const;
export type EventoOficina = (typeof EVENTOS_OFICINA)[number];

export const ehEventoOficina = (v: unknown): v is EventoOficina => typeof v === 'string' && (EVENTOS_OFICINA as readonly string[]).includes(v);

// rotulos do admin (PT) - quadro "Ultimos 30 dias" em /admin/oficinas/[id]
export const ROTULO_EVENTO_OFICINA: Record<EventoOficina, string> = {
  ver: 'Aberturas da página',
  pedir_topo: 'Pedir orçamento (topo)',
  pedir_barra: 'Pedir orçamento (barra do celular)',
  ligar_topo: 'Ligar (topo)',
  ligar_contato: 'Ligar (contato)',
  ligar_barra: 'Ligar (barra do celular)',
  mapa: 'Abrir no Google Maps',
  foto: 'Abriu foto',
  descricao_original: 'Ver descrição original',
  orc_ver_oficina: 'Orçamento: ver oficina',
  orc_mensagem: 'Orçamento: mensagem',
  orc_aceitar: 'Orçamento: tocou em Aceitar',
  orc_outra_data: 'Orçamento: outra data',
  orc_recusar: 'Orçamento: recusar',
};

/**
 * Manda o aviso em segundo plano (sendBeacon; sem ele, fetch keepalive): o toque em "Ligar" (tel:)
 * ou no Maps conta mesmo com a pagina saindo. Nunca atrapalha o clique (erro e ignorado).
 * Aparelho que abriu o admin (o mesmo que fica sem Clarity) nao conta. Quem chama decide os outros
 * casos (dono/equipe da propria oficina); a oficina de teste o servidor descarta.
 */
export function contarEventoOficina(oficinaId: string | null | undefined, evento: EventoOficina) {
  if (!oficinaId || typeof window === 'undefined' || aparelhoSemClarity()) return;
  try {
    // texto simples (nao application/json): o sendBeacon so aceita tipos "simples" sem preflight
    const corpo = JSON.stringify({ oficina: oficinaId, evento });
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon('/api/oficina-evento', corpo)) return;
    fetch('/api/oficina-evento', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: corpo, keepalive: true }).catch(() => {});
  } catch { /* nunca atrapalha o clique */ }
}
