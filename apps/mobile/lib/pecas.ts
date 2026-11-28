// P4 (28/11) - pecas no app da oficina (comprar E vender, como a v3 do site). Regras PURAS, sem React Native:
// roda no node (scripts/teste-pecas-app.ts). ESPELHO do site - mudar la, mudar aqui (e o teste):
//   apps/web/src/lib/pecas-formato.ts      (quantidade, unidade, placa, validade, teto de reaberturas)
//   apps/web/src/lib/pecas-iva.ts          (IVA da oferta, total)
//   apps/web/src/components/pecas/FornecedorV3.tsx (quantidade ofertada, campos da oferta)
//   apps/web/src/components/pecas/ConfiancaV3.tsx  (problemas, motivos, condicoes, P-7)
//   apps/web/src/app/[locale]/oficina/pecas/page.tsx (estado do cartao, pedido vivo, ordem das ofertas,
//     conversas sem oferta, cotacoes das vizinhas, insert da cotacao)
// O Shop (lote 5) NAO entra no app (regra do dono): nada aqui consulta pecas_shop_ativo.
import { categoriaCardinal } from './plural';

// ---------------- formato (pecas-formato.ts) ----------------
export const UNIDADES_PECA = ['un', 'jogo', 'par', 'litro', 'kg', 'metro', 'caixa'] as const;
export type UnidadePeca = (typeof UNIDADES_PECA)[number];
export const VALIDADE_COTACAO_DIAS = 7;
export const TETO_REABERTURAS = 3;
export const FOTOS_POR_COTACAO = 4;

/** "4,5" ou "4.5" -> 4.5 (2 casas, 0 < q <= 9999, como o CHECK da 091); invalido -> 1, como o site */
export function lerQuantidade(texto: string): number {
  const n = Number(String(texto || '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(9999, Math.round(n * 100) / 100) || 1;
}

/** quantidade sem a v3 (tela de hoje): inteira, minimo 1 */
export const lerQuantidadeInteira = (texto: string) => Math.max(1, parseInt(String(texto || ''), 10) || 1);

const INTL: Record<string, string> = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };
export const intlDe = (locale: string) => INTL[locale] || INTL[locale.split('-')[0]] || 'en-GB';

/** numero no formato da lingua ("4,5" em et/pt/ru/it, "4.5" em en), ate 2 casas */
export function numeroDaQuantidade(q: number | string | null | undefined, locale: string): string {
  const n = Number(q) || 1;
  return new Intl.NumberFormat(intlDe(locale), { maximumFractionDigits: 2 }).format(n);
}

const CIRILICO_LATINO: Record<string, string> = { 'А': 'A', 'В': 'B', 'Е': 'E', 'К': 'K', 'М': 'M', 'Н': 'H', 'О': 'O', 'Р': 'P', 'С': 'C', 'Т': 'T', 'У': 'Y', 'Х': 'X' };

/** "123 abc" -> "123ABC": maiusculas, sem espaco/hifen/ponto (CHECK do banco ^[A-Z0-9]{2,12}$) */
export function normalizarPlaca(texto: string): string {
  return String(texto || '').toUpperCase().replace(/[А-ЯЁ]/g, (c) => CIRILICO_LATINO[c] ?? c).replace(/[^A-Z0-9]/g, '');
}
export const placaValida = (placa: string) => /^[A-Z0-9]{2,12}$/.test(placa);

/** dias inteiros ate vencer (no minimo 1 enquanto aberta; a tarefa horaria troca o status) */
export function diasParaExpirar(expiraEm: string | null | undefined, agora = Date.now()): number {
  const t = Date.parse(expiraEm || '');
  if (!Number.isFinite(t)) return VALIDADE_COTACAO_DIAS;
  return Math.max(1, Math.ceil((t - agora) / 86400000));
}

/** so digitos, ponto e virgula (campo de quantidade da v3) */
export const soDecimal = (texto: string) => String(texto || '').replace(/[^\d.,]/g, '');
/** quantidade inteira (sem a v3): so a parte antes da virgula/ponto - "2,5" -> "2", como o site (PB05: virava 25) */
export const soInteiro = (texto: string) => String(texto || '').split(/[.,]/)[0].replace(/\D/g, '');

/** categoria de plural para os textos que no site sao ICU (o i18next do app nao entende ICU) */
// PB02 (reteste 28/11): regras proprias (lib/plural.ts) - o Intl.PluralRules nao existe no Hermes e a reserva antiga
// so dava one/other ("через 7 дня")
export function categoriaPlural(n: number, locale: string): 'one' | 'few' | 'many' | 'other' {
  const c = categoriaCardinal(n, intlDe(locale));
  return c === 'one' || c === 'few' || c === 'many' ? c : 'other';
}

// ---------------- IVA (pecas-iva.ts) ----------------
export type IvaModo = 'registrado' | 'nao_registrado' | 'margem';
export type PerfilFiscal = { iva_registrado?: boolean | null; iva_pct?: number | null; regime_margem_usadas?: boolean | null } | null | undefined;

export function semIva(total: number, pct: number): number {
  return Math.round((Number(total) / (1 + Number(pct) / 100) + Number.EPSILON) * 100) / 100;
}
export function totalDaOferta(preco: number, quantidade: number): number {
  return Math.round((Number(preco) * Number(quantidade) + Number.EPSILON) * 100) / 100;
}
export function ivaDaOferta(perfil: PerfilFiscal, usada = false): { iva_modo: IvaModo | null; iva_pct: number | null } {
  if (usada && perfil?.regime_margem_usadas && perfil.iva_registrado) return { iva_modo: 'margem', iva_pct: null };
  if (perfil?.iva_registrado === true && perfil.iva_pct != null) return { iva_modo: 'registrado', iva_pct: Number(perfil.iva_pct) };
  if (perfil?.iva_registrado === false) return { iva_modo: 'nao_registrado', iva_pct: null };
  return { iva_modo: null, iva_pct: null };
}

/** quantidade ofertada para gravar: NULL quando igual a pedida (ou vazia); nunca acima da pedida */
export function quantidadeOfertadaParaGravar(texto: string, pedida: number): number | null {
  const n = Number(String(texto || '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  const q = Math.round(Math.min(n, Number(pedida)) * 100) / 100;
  return q >= Number(pedida) ? null : q;
}
export function camposOfertaV3(texto: string, pedida: number, perfil: PerfilFiscal, usada: boolean) {
  return { quantidade_ofertada: quantidadeOfertadaParaGravar(texto, pedida), ...ivaDaOferta(perfil, usada) };
}

/** linha do IVA da oferta para a compradora: qual texto (pecasApp.<chave>) e os valores */
export function ivaDaLinha(r: { iva_modo?: string | null; iva_pct?: number | null }, total: number): { chave: 'semIva'; valor: number; pct: number } | { chave: 'ivaNaoAplicavel' | 'ivaMargem' } | null {
  if (r.iva_modo === 'registrado' && r.iva_pct != null) return { chave: 'semIva', valor: semIva(total, Number(r.iva_pct)), pct: Number(r.iva_pct) };
  if (r.iva_modo === 'nao_registrado') return { chave: 'ivaNaoAplicavel' };
  if (r.iva_modo === 'margem') return { chave: 'ivaMargem' };
  return null;
}

/** preco digitado ("12,50") -> numero > 0, ou null */
export function lerPreco(texto: string): number | null {
  const n = Number(String(texto || '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

// ---------------- confianca (ConfiancaV3.tsx) ----------------
export const PROBLEMAS = [['nao_entregou', 'naoEntregou'], ['peca_errada', 'pecaErrada'], ['avariada', 'avariada'], ['outro', 'outro']] as const;
export const MOTIVOS_COMPRADORA = ['comprei_outro', 'carro_saiu', 'erro_pedido', 'outro'] as const;
export const MOTIVOS_FORNECEDOR = ['sem_estoque', 'prazo', 'compradora_pediu', 'outro'] as const;
export const CONDICOES = [['nova', 'nova'], ['sobra_nova', 'sobraNova'], ['usada_propria', 'usadaPropria'], ['recondicionada', 'recondicionada']] as const;
export const MOTIVOS_NAO_TENHO = [['sem_estoque', 'semEstoque'], ['nao_trabalho', 'naoTrabalho'], ['outro', 'outro']] as const;
const CHAVE_MOTIVO: Record<string, string> = { sem_estoque: 'semEstoque', prazo: 'prazo', compradora_pediu: 'compradoraPediu', comprei_outro: 'compreiOutro', carro_saiu: 'carroSaiu', erro_pedido: 'erroPedido', nao_entregou: 'naoEntregou', outro: 'outro' };
export const chaveMotivo = (m: string | null | undefined) => CHAVE_MOTIVO[m || 'outro'] || 'outro';
export const chaveProblema = (p: string | null | undefined): string => (PROBLEMAS.find(([v]) => v === p)?.[1] || 'outro');
export const chaveCondicao = (c: string | null | undefined): string => (CONDICOES.find(([v]) => v === c)?.[1] || 'nova');
export const chaveNaoTenho = (m: string) => (m === 'sem_estoque' ? 'semEstoque' : m === 'nao_trabalho' ? 'naoTrabalho' : 'outro');
export const chaveUrgencia = (u: string) => (u === 'sem_pressa' ? 'semPressa' : u);
export const URGENCIAS = [['hoje', 'hoje'], ['amanha', 'amanha'], ['sem_pressa', 'semPressa']] as const;

export type PedidoV3 = {
  id: string; cotacao_id: string; resposta_id: string; status: string; created_at: string; v3?: boolean | null;
  fornecedor_tipo?: string | null; preco_total?: number | null;
  recebido_em?: string | null; problema?: string | null; problema_texto?: string | null; cancelado_por?: string | null; cancelado_motivo?: string | null;
  cancelado_texto?: string | null; cancelado_em?: string | null; entregue_em?: string | null; pos_cancelamento?: string | null;
};
export type PendenteP7 = { id: string; cotacaoId: string; peca: string; fornecedorNome: string; estado: string; referencia: string; falta: 'retorno' | 'avaliacao'; bloqueia?: boolean };
export type DadosP7 = { bloqueado: boolean; desde: string | null; pedidos: PendenteP7[] };
export type ResumoFornecedor = { media: number | null; total: number; pct_peca_certa: number | null; pct_no_prazo: number | null; nao_entregou_n: number; entregues_n: number };

/** quem cancelou (chave de canceladoPorQuem) */
export const quemCancelou = (p: { cancelado_por?: string | null }) => (p.cancelado_por === 'fornecedor' ? 'fornecedor' : p.cancelado_por === 'admin' ? 'admin' : 'compradora');

/** prazo do aviso amarelo do P-7: 3 dias depois da referencia mais antiga (ms) */
export function prazoDoP7(dados: DadosP7 | null): number | null {
  if (!dados?.pedidos.length) return null;
  return dados.pedidos.map((p) => Date.parse(p.referencia) + 3 * 86400000).sort((a, b) => a - b)[0];
}

/** linha do resumo do fornecedor vinda da RPC fornecedor_resumo (vazio = null) */
export function lerLinhaResumo(data: unknown): ResumoFornecedor | null {
  const l = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  if (!l) return null;
  const num = (v: unknown) => (v == null ? null : Number(v));
  return { media: num(l.media), total: Number(l.total) || 0, pct_peca_certa: num(l.pct_peca_certa), pct_no_prazo: num(l.pct_no_prazo), nao_entregou_n: Number(l.nao_entregou_n) || 0, entregues_n: Number(l.entregues_n) || 0 };
}

// ---------------- cartao da compradora (oficina/pecas/page.tsx) ----------------
export type Resposta = {
  id: string; cotacao_id: string; fornecedor_tipo: 'loja' | 'oficina'; loja_id: string | null; oficina_fornecedora_id: string | null;
  preco: number; prazo_dias: number; observacao: string | null; quantidade_ofertada?: number | null; iva_pct?: number | null; iva_modo?: string | null;
  condicao?: string | null; created_at?: string;
  loja?: { nome_fantasia: string; pais?: string | null } | null; oficina_fornecedora?: { nome_fantasia: string; pais?: string | null } | null;
};
export type Cotacao = {
  id: string; oficina_id: string; peca_descricao: string; fipe_marca: string | null; fipe_modelo: string | null; fipe_ano: string | number | null;
  quantidade: number; observacao?: string | null; fotos?: string[] | null; status: string; created_at: string;
  tipo?: string | null; unidade?: string | null; alvo?: string | null; enviar_placa?: boolean | null; expira_em?: string | null; reaberta_vezes?: number | null;
  urgencia?: string | null; origem?: string | null; preco_referencia?: number | null;
  respostas?: Resposta[]; pedidos?: PedidoV3[];
};

export const fornecedorIdDe = (r: { loja_id?: string | null; oficina_fornecedora_id?: string | null }) => (r.loja_id || r.oficina_fornecedora_id || '') as string;
export const nomeFornecedor = (r: Pick<Resposta, 'loja' | 'oficina_fornecedora'>) => r.loja?.nome_fantasia || r.oficina_fornecedora?.nome_fantasia || '';
export const paisFornecedor = (r: Pick<Resposta, 'loja' | 'oficina_fornecedora'>) => r.loja?.pais || r.oficina_fornecedora?.pais || null;

/**
 * Estado do ciclo de uma cotacao (mesma conta do cartao do site):
 * - cardNovo: v3 E algum pedido v3;
 * - pedido: o VIVO mais recente (cardNovo) ou o 1o (tela de hoje);
 * - blocos: o pedido vivo v3 + cancelados que ainda pedem avaliacao ou a escolha do D-5;
 * - ultimoCancelado: sem pedido vivo nem blocos, o ultimo cancelado v3 (so a linha de quem cancelou).
 */
export function cicloDaCotacao(c: Cotacao, v3: boolean | null, p7: DadosP7 | null) {
  const pedidosC = c.pedidos || [];
  const cardNovo = v3 === true && pedidosC.some((p) => p.v3);
  const ordenados = cardNovo ? [...pedidosC].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) : pedidosC;
  const pedido = cardNovo ? (ordenados.find((p) => p.status !== 'cancelado') || null) : (pedidosC[0] || null);
  const pendenteDe = (pedidoId: string) => p7?.pedidos.find((x) => x.id === pedidoId) || null;
  const precisaAcao = (p: PedidoV3) => !!p.v3 && p.status === 'cancelado' && (!!pendenteDe(p.id) || (!p.pos_cancelamento && !pedido && p7 !== null));
  const blocos = cardNovo ? [...(pedido?.v3 ? [pedido] : []), ...ordenados.filter((p) => p !== pedido && precisaAcao(p))] : [];
  const ultimoCancelado = cardNovo && !pedido && !blocos.length ? ordenados.find((p) => p.v3 && p.status === 'cancelado') || null : null;
  const falhou = (respostaId: string) => cardNovo && pedidosC.some((p) => p.status === 'cancelado' && p.resposta_id === respostaId);
  return { cardNovo, pedido, blocos, ultimoCancelado, falhou, pendenteDe };
}

/** vencida: status expirada OU prazo passado (a tarefa horaria ainda nao trocou) */
export const cotacaoVencida = (c: Pick<Cotacao, 'status' | 'expira_em'>, agora = Date.now()) => c.status === 'expirada' || (!!c.expira_em && Date.parse(c.expira_em) <= agora);

/** rotulo do estado no cartao: chave em pecasApp (mesma escolha do site) */
export function chaveStatus(c: Pick<Cotacao, 'status'>, cardNovo: boolean, pedido: PedidoV3 | null): string {
  if (c.status === 'aberta') return 'aguardandoRespostas';
  if (c.status === 'respondida') return 'respondida';
  if (c.status === 'fechada') return cardNovo && !pedido ? 'cancelada' : pedido?.status === 'entregue' ? 'entregue' : 'pedidoConfirmado';
  if (c.status === 'expirada') return 'expirada';
  return 'cancelada';
}
/** cor do selo do estado (verde/azul/cinza/amarelo, como o site) */
export function corStatus(status: string): 'verde' | 'azul' | 'cinza' | 'amarelo' {
  if (status === 'fechada') return 'verde';
  if (status === 'respondida') return 'azul';
  if (status === 'cancelada' || status === 'expirada') return 'cinza';
  return 'amarelo';
}

/** ofertas na ordem da v3: "sem pressa" = a mais barata (total); hoje/amanha = a mais rapida e, no empate, a mais barata */
export function ordenarOfertas(c: Pick<Cotacao, 'quantidade' | 'urgencia'>, respostas: Resposta[], v3: boolean | null): Resposta[] {
  if (!v3) return respostas;
  return [...respostas].sort((a, b) => {
    const ta = totalDaOferta(a.preco, Number(a.quantidade_ofertada ?? c.quantidade));
    const tb = totalDaOferta(b.preco, Number(b.quantidade_ofertada ?? c.quantidade));
    if (c.urgencia === 'sem_pressa') return ta - tb;
    return (Number(a.prazo_dias ?? 99) - Number(b.prazo_dias ?? 99)) || (ta - tb);
  });
}

// ---------------- conversas (A1) ----------------
export type ConversaResumo = { cotacaoId: string; tipo: 'loja' | 'oficina'; fornecedorId: string; nome: string; naoLidas: number };
export const chaveConversa = (cotacaoId: string, tipo: string, fornecedorId: string | null | undefined) => `${cotacaoId}:${tipo}:${fornecedorId || ''}`;

/** agrupa as mensagens por (cotacao, fornecedor) e conta as nao lidas que nao sao minhas */
export function resumirConversas(msgs: { cotacao_id: string; fornecedor_tipo: string; fornecedor_id: string; remetente_id: string; lida: boolean }[], userId: string | null | undefined): Record<string, ConversaResumo> {
  const mapa: Record<string, ConversaResumo> = {};
  for (const m of msgs) {
    const k = chaveConversa(m.cotacao_id, m.fornecedor_tipo, m.fornecedor_id);
    mapa[k] = mapa[k] || { cotacaoId: m.cotacao_id, tipo: m.fornecedor_tipo as 'loja' | 'oficina', fornecedorId: m.fornecedor_id, nome: '', naoLidas: 0 };
    if (!m.lida && m.remetente_id !== userId) mapa[k].naoLidas++;
  }
  return mapa;
}
/** conversas de uma cotacao com fornecedores que ainda nao mandaram oferta */
export function conversasSemOferta(c: Pick<Cotacao, 'id' | 'respostas'>, conversas: Record<string, ConversaResumo>): ConversaResumo[] {
  const comOferta = new Set((c.respostas || []).map((r) => chaveConversa(c.id, r.fornecedor_tipo, fornecedorIdDe(r))));
  return Object.entries(conversas).filter(([k, v]) => v.cotacaoId === c.id && !comOferta.has(k)).map(([, v]) => v);
}
export const naoLidasDaCotacao = (cotacaoId: string, conversas: Record<string, ConversaResumo>) =>
  Object.values(conversas).filter((v) => v.cotacaoId === cotacaoId).reduce((s, v) => s + v.naoLidas, 0);

/** "nao tenho" por cotacao: quantos e por que (dispensas lidas pela compradora) */
export function contarNaoTem(dispensas: { cotacao_id: string; motivo: string | null }[]) {
  const mapa: Record<string, { n: number; motivos: Record<string, number> }> = {};
  for (const d of dispensas) {
    const m = (mapa[d.cotacao_id] = mapa[d.cotacao_id] || { n: 0, motivos: {} });
    m.n++;
    if (d.motivo) m.motivos[d.motivo] = (m.motivos[d.motivo] || 0) + 1;
  }
  return mapa;
}

/** conversa por resposta: quem e a outra parte para a oficina logada */
export function ladoDaConversa(r: { fornecedor_tipo: 'loja' | 'oficina'; oficina_fornecedora_id: string | null }, oficinaId: string): 'fornecedora' | 'compradora' {
  return r.fornecedor_tipo === 'oficina' && r.oficina_fornecedora_id === oficinaId ? 'fornecedora' : 'compradora';
}

// ---------------- vender: cotacoes das vizinhas ----------------
export function distanciaKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  // mesma formula de @fixauto/shared (haversine)
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
type OficinaVendedora = { id: string; latitude?: number | null; longitude?: number | null; raio_atendimento_km?: number | null; pecas_alcance?: string | null; pais?: string | null };
type CotacaoVizinha = { id: string; oficina?: { latitude?: number | null; longitude?: number | null; pais?: string | null } | null };
/** cotacoes que a oficina que vende ve (mesmo filtro do site): sem as dispensadas; alcance 'pais' = pais inteiro; senao o raio */
export function filtrarVizinhas<T extends CotacaoVizinha>(abertas: T[], ofi: OficinaVendedora, dispensadas: Set<string>): T[] {
  const raio = ofi.raio_atendimento_km || 30;
  const doPais = ofi.pecas_alcance === 'pais';
  return abertas.filter((c) => {
    const o = c.oficina;
    if (dispensadas.has(c.id)) return false;
    if (doPais) return !!o && (!o.pais || !ofi.pais || o.pais === ofi.pais);
    if (!o?.latitude || !o?.longitude || !ofi.latitude || !ofi.longitude) return false;
    return distanciaKm(ofi.latitude, ofi.longitude, o.latitude, o.longitude) <= raio;
  });
}

// ---------------- nova cotacao (insert igual ao site) ----------------
export type FormCotacao = {
  peca_descricao: string; fipe_marca: string; fipe_modelo: string; fipe_ano: string; quantidade: string; observacao: string;
  tipo: 'carro' | 'sem_carro'; unidade: string; placa: string; ocultarPlaca: boolean; alvo: 'todos' | 'so_lojas'; urgencia: 'hoje' | 'amanha' | 'sem_pressa';
};
export const FORM_VAZIO: FormCotacao = { peca_descricao: '', fipe_marca: '', fipe_modelo: '', fipe_ano: '', quantidade: '1', observacao: '', tipo: 'carro', unidade: 'un', placa: '', ocultarPlaca: false, alvo: 'todos', urgencia: 'sem_pressa' };

/** "pedir de novo": o formulario a partir da cotacao de origem */
export function formDaCotacao(c: Cotacao, placa: string | undefined): FormCotacao {
  return {
    ...FORM_VAZIO, peca_descricao: c.peca_descricao || '', fipe_marca: c.fipe_marca || '', fipe_modelo: c.fipe_modelo || '', fipe_ano: c.fipe_ano ? String(c.fipe_ano) : '',
    quantidade: String(c.quantidade || 1), observacao: c.observacao || '', tipo: c.tipo === 'sem_carro' ? 'sem_carro' : 'carro', unidade: c.unidade || 'un',
    placa: placa || '', ocultarPlaca: c.enviar_placa === false, alvo: c.alvo === 'so_lojas' ? 'so_lojas' : 'todos',
    urgencia: c.urgencia === 'hoje' || c.urgencia === 'amanha' ? c.urgencia : 'sem_pressa',
  };
}

/**
 * Linha do INSERT em cotacoes_pecas (o mesmo objeto do site; a placa NUNCA vai aqui, so em cotacoes_pecas_placa).
 * Sem a v3: so os campos de hoje (quantidade inteira). Erro: 'descricao' (vazia) ou 'placa' (invalida).
 */
export function linhaDaCotacao(form: FormCotacao, v3: boolean, oficinaId: string): { erro: 'descricao' | 'placa' } | { linha: Record<string, unknown>; placa: string } {
  if (!form.peca_descricao.trim()) return { erro: 'descricao' };
  const comCarro = !v3 || form.tipo === 'carro';
  const placa = v3 && comCarro ? normalizarPlaca(form.placa) : '';
  if (placa && !placaValida(placa)) return { erro: 'placa' };
  const linha: Record<string, unknown> = {
    oficina_id: oficinaId,
    peca_descricao: form.peca_descricao,
    fipe_marca: comCarro ? form.fipe_marca || null : null,
    fipe_modelo: comCarro ? form.fipe_modelo || null : null,
    fipe_ano: comCarro ? form.fipe_ano || null : null,
    quantidade: v3 ? lerQuantidade(form.quantidade) : parseInt(form.quantidade, 10) || 1,
    observacao: form.observacao.trim() || null,
    ...(v3 ? { tipo: form.tipo, unidade: form.unidade, alvo: form.alvo, enviar_placa: !form.ocultarPlaca, urgencia: form.urgencia } : {}),
  };
  return { linha, placa };
}

/** mensagem do erro de confirmar (codigo da rota) -> chave em pecasApp */
export const chaveErroConfirmar = (codigo: string | undefined) => (codigo === 'JA_FECHADA' ? 'pedidoJaFechado' : codigo === 'FEEDBACK_PENDENTE' ? 'p7.confirmarBloqueado' : 'erroConfirmarPedido');
/** erro do reabrir -> chave */
export const chaveErroReabrir = (codigo: string | undefined) => (codigo === 'TETO_REABERTURAS' ? 'reabrirTeto' : 'erroReabrir');
/** erro do envio da foto (rota /api/pecas/foto) -> chave */
export const chaveErroFoto = (codigo: string | undefined) => (codigo === 'FOTO_TIPO' ? 'fotoErroTipo' : codigo === 'FOTO_TAMANHO' ? 'fotoErroTamanho' : codigo === 'FOTOS_MAX' ? 'fotoErroMax' : 'fotoErro');

/** id de parametro de rota/aviso: uuid ou nada */
export const uuidOuNulo = (v: unknown): string | null => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

/** a cotacao (id) que tem este pedido (aviso ?pedido=<id>) */
export const cotacaoDoPedido = (cotacoes: Pick<Cotacao, 'id' | 'pedidos'>[], pedidoId: string) => cotacoes.find((c) => (c.pedidos || []).some((p) => p.id === pedidoId))?.id || null;

/** carro da cotacao numa linha ("Skoda Octavia 2018") */
export const carroDaCotacao = (c: Pick<Cotacao, 'fipe_marca' | 'fipe_modelo' | 'fipe_ano'>) => [c.fipe_marca, c.fipe_modelo, c.fipe_ano].filter(Boolean).join(' ');

/** nome unico do canal de tempo real (licao de 27/11: dois canais com o mesmo nome se derrubam) */
export const nomeCanal = (base: string, agora = Date.now()) => `${base}-${agora}-${Math.random().toString(36).slice(2, 6)}`;
