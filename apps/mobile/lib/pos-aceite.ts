import { conflitoHorario, expedienteDoDia, horaLocalDe, janelaAindaVale, janelaDaSugestao, localParaIso, somarDias, type ContextoOficina, type Turno } from './turnos';
import { diaNaOficina } from './fuso';

// Regras puras do P2 (depois do aceite, 28/11): ESPELHO das telas do site - mudar la, mudar aqui
// (teste: scripts/teste-pos-aceite.ts):
//  - validarMudancaData = components/oficina/ProporNovaData.tsx (enviar) + lib/mudanca-data.ts (proporMudanca);
//  - estadoItem / itensRemovidos / itensDaRevisao = app/[locale]/oficina/orcamento/[id]/page.tsx (revisao do aceito)
//    + api/orcamento-revisao (limpeza dos itens);
//  - estadoSugestao / linhasNovasDatasOk = components/oficina/NovasDatasPedidas.tsx (079).
// Nenhuma regra nova: o servidor confere tudo de novo; aqui so para dizer ANTES o que corrigir.

/** lib/agenda-oficina.ts MOTIVO_MIN (justificativa da mudanca de data, do cancelamento e da revisao) */
export const MOTIVO_MIN = 5;
/** confirmar a sugestao do motorista (aceite automatico) so com a janela comecando daqui a 2 h ou mais (= servidor) */
export const ANTECEDENCIA_MS = 2 * 3600e3;
export const MAX_NOVAS_DATAS = 3;

export type LinhaData = { data: string; hora_inicio: string; hora_fim: string; previsao?: string };

export type ErroMudanca = 'semData' | 'escolhaServe' | 'DATA_IGUAL_ATUAL' | 'PREVISAO_ANTES_DA_DATA' | 'mesmoDia' | 'motivoCurto' | null;

/** "Mudar data" antes do check-in: o que corrigir antes de enviar (mesma ordem do site) */
export function validarMudancaData(p: {
  linha: LinhaData | null | undefined; atualInicio: string; atualAte: string | null | undefined; pais: string | null | undefined;
  serve: boolean | null; combinado: boolean; motivo: string; previsao?: string | null;
}): ErroMudanca {
  if (!p.linha) return 'semData';
  if (p.serve === null) return 'escolhaServe';
  const diaAtual = diaNaOficina(new Date(p.atualInicio), p.pais);
  const mesmoDia = p.linha.data === diaAtual;
  if (mesmoDia && p.linha.hora_inicio === horaLocalDe(p.atualInicio, p.pais) && (!p.atualAte || p.linha.hora_fim === horaLocalDe(p.atualAte, p.pais))) return 'DATA_IGUAL_ATUAL';
  if (p.previsao && p.previsao < p.linha.data) return 'PREVISAO_ANTES_DA_DATA';
  if (mesmoDia && !p.combinado) return 'mesmoDia';
  if (p.motivo.trim().length < MOTIVO_MIN) return 'motivoCurto';
  return null;
}

/** a nova data cai no MESMO dia da marcada (so "ja combinei") */
export const mesmoDiaDaAgenda = (data: string | null | undefined, atualInicio: string, pais: string | null | undefined) =>
  !!data && data === diaNaOficina(new Date(atualInicio), pais);

/** dias para a previsao de entrega (opcional): do dia da chegada em diante, so os abertos */
export function diasDePrevisao(desde: string, ctx: ContextoOficina | null | undefined, n = 10): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < n && i < 60; i++) {
    const d = somarDias(desde, i);
    if (expedienteDoDia(d, ctx?.horario)) out.push(d);
  }
  return out;
}

// ---- revisao de itens/valor do orcamento aceito ----
export type ItemRevisao = { descricao: string; tipo: string; quantidade: number; valor_unitario: number };
const chaveItem = (d: string) => (d || '').trim().toLowerCase();

/** item novo ou alterado em relacao ao orcamento aceito (o cliente ve o mesmo destaque) */
export function estadoItem(item: ItemRevisao, originais: ItemRevisao[]): 'novo' | 'alterado' | null {
  if (!item.descricao.trim()) return null;
  const o = originais.find((x) => chaveItem(x.descricao) === chaveItem(item.descricao));
  if (!o) return 'novo';
  return Number(o.valor_unitario) !== Number(item.valor_unitario) || Number(o.quantidade) !== Number(item.quantidade) || o.tipo !== item.tipo ? 'alterado' : null;
}
export const itensRemovidos = (itens: ItemRevisao[], originais: ItemRevisao[]) =>
  originais.filter((o) => !itens.some((i) => chaveItem(i.descricao) === chaveItem(o.descricao)));

/** o que o servidor grava (api/orcamento-revisao): sem descricao sai; quantidade 1..999; valor >= 0 com 2 casas */
export function itensDaRevisao(itens: ItemRevisao[]) {
  return itens.map((i) => ({
    descricao: i.descricao.trim().slice(0, 200), tipo: i.tipo,
    quantidade: Math.max(1, Math.min(999, Math.round(Number(i.quantidade) || 1))),
    valor_unitario: Math.max(0, Math.round((Number(i.valor_unitario) || 0) * 100) / 100),
  })).filter((i) => i.descricao);
}
export const totalDaRevisao = (itens: ItemRevisao[]) =>
  Math.round(itensDaRevisao(itens).reduce((s, i) => s + Math.round(i.quantidade * i.valor_unitario * 100) / 100, 0) * 100) / 100;

export type ErroRevisao = 'semItem' | 'motivoCurto' | 'REVISAO_SEM_MUDANCA' | null;
export function validarRevisao(itens: ItemRevisao[], motivo: string, valorAceito: number): ErroRevisao {
  if (!itensDaRevisao(itens).length) return 'semItem';
  if (motivo.trim().length < MOTIVO_MIN) return 'motivoCurto';
  if (totalDaRevisao(itens) === Math.round(Number(valorAceito) * 100) / 100) return 'REVISAO_SEM_MUDANCA';
  return null;
}

// ---- novas datas pedidas pelo motorista (079) ----
export type Sugestao = { data: string; turno: Turno; janela?: { inicio: string; fim: string } };
/** a janela que vale ao confirmar = a escolhida pelo motorista (114) ou a 1a faixa do perfil nesse turno (= servidor) */
export const janelaDaSugestaoMotorista = (s: Sugestao, ctx: ContextoOficina | null | undefined) => s.janela || janelaDaSugestao(s.data, s.turno, ctx);

export function estadoSugestao(s: Sugestao, ctx: ContextoOficina | null | undefined, pais: string | null | undefined, agora = new Date()): 'vale' | 'fechado' | 'passou' {
  if (conflitoHorario(s.data, s.turno, ctx?.horario) === 'fechado') return 'fechado';
  const js = janelaDaSugestaoMotorista(s, ctx);
  return Date.parse(localParaIso(s.data, js.inicio, pais)) - agora.getTime() >= ANTECEDENCIA_MS ? 'vale' : 'passou';
}

/** linhas de "mandar outras datas": todas ainda valem, previsao nao antes da chegada, nenhum dia fechado */
export function linhasNovasDatasOk(linhas: LinhaData[], ctx: ContextoOficina | null | undefined, pais: string | null | undefined, agora = new Date()): boolean {
  return linhas.length > 0 && linhas.every((l) => janelaAindaVale(l.data, { inicio: l.hora_inicio, fim: l.hora_fim }, agora, pais)
    && (!l.previsao || l.previsao >= l.data) && conflitoHorario(l.data, 'manha', ctx?.horario) !== 'fechado');
}

