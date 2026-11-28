// Regras puras dos botoes de IA do app (28/11, dono: "o botao do IA nao tinha no app, isto tem que ter!").
// Espelho do site, sem dependencias do React Native (roda no node: scripts/teste-ia.ts):
//  - Analise IA do pedido (apps/web/src/components/ui/DamageAnalysis.tsx + hooks/use-analise-dano.ts, rota /api/analisar-dano)
//  - leitura do orcamento feito em outro sistema (oficina/orcamento/[id]/page.tsx lerDocumento, rota /api/ler-orcamento)
//  - perguntas sugeridas pela IA no chat da oficina (oficina/mensagens/[id]/page.tsx)
//  - transcricao do audio da conversa (components/ui/AudioMessage.tsx, rota /api/transcrever-audio)
// Limites, modelos e reservas (fila de modelos do Gemini, plano gratis) ficam no SERVIDOR, nas mesmas rotas: o app
// so chama e mostra o mesmo texto de erro que o site.
import { formatCurrency } from '@fixauto/shared';
import type { AnaliseDano } from '@fixauto/shared';

export type Estimativa = NonNullable<AnaliseDano['estimativa_custo']>;

/** lista de textos da IA (descarta o que nao e texto ou esta vazio) */
export const listaTextos = (v: unknown): string[] => (Array.isArray(v) ? (v.filter((x) => typeof x === 'string' && x.trim()) as string[]) : []);

/** os blocos de texto da analise, na ordem em que a tela traduz e mostra (DamageAnalysis.tsx) */
export function blocosAnalise(a: AnaliseDano | null) {
  const raw = (a?.raw_response || {}) as { observacoes?: unknown; perguntas_sugeridas?: unknown };
  return {
    resumo: a?.resumo || '',
    pecas: listaTextos(a?.pecas_afetadas),
    checklist: listaTextos(a?.checklist_inspecao),
    observacoes: listaTextos(raw.observacoes),
    perguntas: listaTextos(raw.perguntas_sugeridas),
  };
}

/** textos numa lista so (uma chamada de traducao) e de volta nos blocos */
export function juntarBlocos(b: ReturnType<typeof blocosAnalise>): string[] {
  return [b.resumo, ...b.pecas, ...b.checklist, ...b.observacoes, ...b.perguntas];
}
export function separarBlocos(b: ReturnType<typeof blocosAnalise>, textos: string[]): ReturnType<typeof blocosAnalise> {
  let i = 0;
  const pega = (n: number) => { const r = textos.slice(i, i + n); i += n; return r; };
  const [resumo = b.resumo] = pega(1);
  return { resumo, pecas: pega(b.pecas.length), checklist: pega(b.checklist.length), observacoes: pega(b.observacoes.length), perguntas: pega(b.perguntas.length) };
}

/** IA sem estimativa (0 - 0 EUR, teste de 05/11): nao mostra a faixa */
export const estimativaValida = (a: AnaliseDano | null): Estimativa | null =>
  a?.estimativa_custo && Number(a.estimativa_custo.max) > 0 ? a.estimativa_custo : null;

/** formato novo (versao 2, 14/11): sem estimativa diz "a IA nao conseguiu estimar" */
export const formatoNovo = (a: AnaliseDano | null) => Number((a?.raw_response as { versao?: number } | undefined)?.versao || 0) >= 2;

/** faixa de valores como no site: "≈ 120 €" ou "100 € – 150 €"; sem os dois lados, null */
export function faixa(a: number | null | undefined, b: number | null | undefined, moeda: string, idioma: string): string | null {
  if (a == null || b == null) return null;
  return a === b ? `≈ ${formatCurrency(a, moeda, idioma)}` : `${formatCurrency(a, moeda, idioma)} – ${formatCurrency(b, moeda, idioma)}`;
}

/** horas de mao de obra ("2" ou "1,5–3"), na lingua do app; sem as duas, null */
export function horasEstimadas(e: Estimativa, idioma: string): string | null {
  if (e.horas_min == null || e.horas_max == null) return null;
  const num = (n: number) => new Intl.NumberFormat(INTL[idioma] || idioma, { maximumFractionDigits: 1 }).format(n);
  return e.horas_min === e.horas_max ? num(e.horas_min) : `${num(e.horas_min)}–${num(e.horas_max)}`;
}
const INTL: Record<string, string> = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };

export const SEVERIDADES = ['leve', 'moderado', 'grave', 'severo'] as const;
/** chave do texto da severidade (damageAnalysis.severidade*); desconhecida = moderado, como no site */
export function chaveSeveridade(s: string | null | undefined): string {
  const v = (SEVERIDADES as readonly string[]).includes(String(s)) ? String(s) : 'moderado';
  return `severidade${v.charAt(0).toUpperCase()}${v.slice(1)}`;
}
export const COR_SEVERIDADE: Record<string, { fundo: string; texto: string }> = {
  leve: { fundo: '#dcfce7', texto: '#166534' },
  moderado: { fundo: '#fef9c3', texto: '#854d0e' },
  grave: { fundo: '#ffedd5', texto: '#9a3412' },
  severo: { fundo: '#fee2e2', texto: '#991b1b' },
};

/** erro da analise -> chave do texto do site (damageAnalysis.erro*) */
export function chaveErroAnalise(codigo: string | null | undefined): string {
  if (codigo === 'IA_OCUPADA') return 'erroIaOcupada';
  if (codigo === 'SEM_FOTOS') return 'erroSemFotos';
  if (codigo === 'FOTO_INVALIDA') return 'erroFotoInvalida';
  return 'erroGenerico';
}

// ---------- leitura do orcamento feito em outro sistema (/api/ler-orcamento)

export const MAX_DOCUMENTO = 10 * 1024 * 1024; // = rota (ARQUIVO_GRANDE)
export type EstadoLeitura = '' | 'lendo' | 'ok' | 'erro' | 'ocupada' | 'grande';

/** resposta da rota -> estado da tela (mesmo mapa do site: IA_OCUPADA, ARQUIVO_GRANDE, resto = erro) */
export function estadoDaLeitura(status: number, codigo?: string | null): EstadoLeitura {
  if (status >= 200 && status < 300) return 'ok';
  if (codigo === 'IA_OCUPADA') return 'ocupada';
  if (codigo === 'ARQUIVO_GRANDE') return 'grande';
  return 'erro';
}

/** tipo do arquivo para a rota (ela so aceita jpeg/png/webp/heic/heif/pdf): o do seletor, senao pela extensao */
export function tipoDoArquivo(uri: string, mime?: string | null): string {
  const m = String(mime || '').toLowerCase();
  if (/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(m)) return m;
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase() || '';
  return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' } as Record<string, string>)[ext] || 'image/jpeg';
}
export const extensaoDoTipo = (tipo: string) => ({ 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf' } as Record<string, string>)[tipo] || 'jpg';

export interface ItemLido { descricao: string; tipo: string; quantidade: number; valor_unitario: number }
export interface DocumentoLido { itens: ItemLido[]; prazo_dias?: number | null; garantia_dias?: number | null; observacoes?: string | null }
const TIPOS = ['mao_de_obra', 'peca', 'material', 'outro'];
export type TipoItemLido = 'mao_de_obra' | 'peca' | 'material' | 'outro';

/**
 * O que a IA leu entra no formulario (o site faz o mesmo em lerDocumento): os itens SUBSTITUEM os do formulario,
 * prazo e garantia so quando vieram, observacoes da IA vao DEPOIS do que a oficina ja escreveu. A garantia do app e
 * uma escolha entre opcoes fixas: valor fora delas fica como estava (a oficina escolhe).
 */
export function aplicarDocumento(
  d: DocumentoLido,
  atual: { observacoes: string; prazoDias: number; garantia: number | null },
  garantias: readonly number[],
) {
  const itens = (d.itens || []).filter((i) => i && String(i.descricao || '').trim()).map((i) => ({
    descricao: String(i.descricao),
    tipo: (TIPOS.includes(i.tipo) ? i.tipo : 'outro') as TipoItemLido,
    quantidade: Math.max(1, Math.round(Number(i.quantidade) || 1)),
    valor_unitario: Number(i.valor_unitario) > 0 ? Math.round(Number(i.valor_unitario) * 100) / 100 : 0,
  }));
  const prazo = Number(d.prazo_dias) > 0 ? Math.round(Number(d.prazo_dias)) : atual.prazoDias;
  const g = Number(d.garantia_dias);
  const garantia = g > 0 && garantias.includes(g) ? g : atual.garantia;
  const extra = String(d.observacoes || '').trim();
  const observacoes = extra ? (atual.observacoes.trim() ? `${atual.observacoes}\n${extra}` : extra) : atual.observacoes;
  return { itens, prazoDias: prazo, garantia, observacoes };
}

/** valor do item como texto do campo (o app guarda o texto digitado ao lado do numero): 99.9 -> "99,9" nas linguas com virgula */
export function valorParaCampo(v: number, idioma: string): string {
  if (!(v > 0)) return '';
  const s = String(Math.round(v * 100) / 100);
  return idioma === 'en' ? s : s.replace('.', ',');
}

// ---------- perguntas sugeridas no chat da oficina

/** so antes do 1o orcamento da oficina (depois ja conversaram), como no site */
export function perguntasParaChat(raw: unknown, temOrcamento: boolean): string[] {
  if (temOrcamento) return [];
  return listaTextos((raw as { perguntas_sugeridas?: unknown } | null)?.perguntas_sugeridas).slice(0, 6);
}

// ---------- transcricao do audio

export type EstadoTranscricao = 'pronta' | 'processando' | 'erro' | 'nenhuma';
/**
 * o que o botao mostra: transcricao pronta, "Transcrevendo...", "Erro. Tentar novamente?" ou "Transcrever".
 * "processando" gravado no banco sem pedido deste aparelho (outro aparelho pediu, ou o servidor caiu no meio) NAO
 * prende a tela no "Transcrevendo...": o botao continua (a rota refaz; pronta volta do cache sem custo).
 */
export function estadoTranscricao(transcricao: string | null | undefined, status: string | null | undefined, pedindo: boolean): EstadoTranscricao {
  if (transcricao && (status === 'concluida' || !status)) return 'pronta';
  if (pedindo) return 'processando';
  if (status === 'erro') return 'erro';
  return 'nenhuma';
}
