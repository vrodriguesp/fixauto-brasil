// P5 do ciclo completo (28/11): regras puras das telas "Mais" da oficina no app (garantias, avaliacoes, equipe,
// resumo do perfil). Arquivo sem dependencias do React Native: testado em scripts/teste-oficina-mais.ts.
// ESPELHO do site - mudar la, mudar aqui:
// - garantias: apps/web/src/app/[locale]/oficina/garantias/page.tsx (dias do orcamento aceito contados da ENTREGA
//   = agenda concluida desta oficina; encerradas ficam 90 dias na lista);
// - avaliacoes: apps/web/src/app/[locale]/oficina/avaliacoes/page.tsx (media, distribuicao 5..1, lista). SEM selos
//   de reputacao (regra do dono 18/11: selo so com >= 3 avaliacoes/servicos, e so nas paginas publicas);
// - equipe: apps/web/src/app/[locale]/oficina/equipe/page.tsx + lib/funcionario.ts (nomeFuncionario);
// - perfil: apps/web/src/app/[locale]/oficina/perfil/page.tsx (recepcao: vazio = horario de funcionamento,
//   30 min = hora fixa, senao faixa; almoco so com inicio e fim).

export const DIA_MS = 86400000;
export const MOSTRAR_VENCIDAS_DIAS = 90;

export type Garantia = {
  solicitacaoId: string;
  numero: number | null;
  carro: string;
  placa: string;
  cliente: string;
  dias: number;
  entregue: Date;
  fim: Date;
};

/** linhas de `orcamentos` (aceitos, garantia_dias > 0, com solicitacao+veiculo e o cliente ja completado) + agendas concluidas */
export function montarGarantias(
  orcamentos: any[],
  agendas: { solicitacao_id: string; data_fim: string | null }[],
  agora = Date.now(),
): { ativas: Garantia[]; vencidas: Garantia[] } {
  const out: Garantia[] = [];
  for (const o of orcamentos || []) {
    const s = o?.solicitacao;
    const ent = (agendas || []).find((a) => a.solicitacao_id === o.solicitacao_id && a.data_fim);
    if (!s || s.status !== 'concluida' || !ent || !(Number(o.garantia_dias) > 0)) continue;
    const entregue = new Date(ent.data_fim as string);
    const fim = new Date(entregue.getTime() + Number(o.garantia_dias) * DIA_MS);
    if (fim.getTime() < agora - MOSTRAR_VENCIDAS_DIAS * DIA_MS) continue;
    out.push({
      solicitacaoId: s.id,
      numero: s.numero ?? null,
      carro: s.veiculo?.fipe_marca ? `${s.veiculo.fipe_marca} ${s.veiculo.fipe_modelo || ''}`.trim() : '',
      placa: s.veiculo?.placa || '',
      cliente: s.cliente?.nome || '',
      dias: Math.ceil((fim.getTime() - agora) / DIA_MS),
      entregue,
      fim,
    });
  }
  out.sort((a, b) => a.fim.getTime() - b.fim.getTime());
  return { ativas: out.filter((g) => g.dias > 0), vencidas: out.filter((g) => g.dias <= 0).reverse() };
}

/** media (1 casa, '0' sem avaliacao, como o site), total e quantas de cada nota 5..1 */
export function resumoAvaliacoes(avaliacoes: { nota: number }[]): { media: number; mediaTexto: string; total: number; distribuicao: { nota: number; n: number; pct: number }[] } {
  const lista = avaliacoes || [];
  const total = lista.length;
  const media = total ? lista.reduce((s, a) => s + Number(a.nota || 0), 0) / total : 0;
  return {
    media,
    mediaTexto: total ? media.toFixed(1) : '0',
    total,
    distribuicao: [5, 4, 3, 2, 1].map((nota) => {
      const n = lista.filter((a) => Number(a.nota) === nota).length;
      return { nota, n, pct: total ? (n / total) * 100 : 0 };
    }),
  };
}

/** estrelas cheias para uma nota (arredonda ao inteiro mais proximo, 0..5) */
export const estrelasCheias = (nota: number) => Math.max(0, Math.min(5, Math.round(Number(nota) || 0)));

/** nome de quem avaliou / do cliente: nome liberado (102), senao "Cliente · codigo", senao "Cliente" */
export function rotuloCliente(cliente: { nome?: string | null; codigo?: string | null } | null | undefined, palavraCliente: string): string {
  if (cliente?.nome) return cliente.nome;
  if (cliente?.codigo) return `${palavraCliente} · ${cliente.codigo}`;
  return palavraCliente;
}

/** nome do funcionario: com acesso vem da conta; sem acesso, do cadastro (lib/funcionario.ts do site) */
export function nomeFuncionario(f?: { nome?: string | null; profile?: { nome?: string | null; email?: string | null } | null } | null): string {
  if (!f) return '';
  return f.profile?.nome || f.nome || f.profile?.email || '';
}

/** equipe na ordem do site (mais novos primeiro) com os ativos antes dos inativos */
export function ordenarEquipe<T extends { ativo?: boolean | null; created_at?: string | null }>(lista: T[]): T[] {
  return [...(lista || [])].sort((a, b) => (a.ativo === b.ativo ? String(b.created_at || '').localeCompare(String(a.created_at || '')) : a.ativo ? -1 : 1));
}

export const DIAS_SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const;
const PADRAO: Record<string, { aberto: boolean; inicio: string; fim: string }> = {
  seg: { aberto: true, inicio: '08:00', fim: '18:00' }, ter: { aberto: true, inicio: '08:00', fim: '18:00' },
  qua: { aberto: true, inicio: '08:00', fim: '18:00' }, qui: { aberto: true, inicio: '08:00', fim: '18:00' },
  sex: { aberto: true, inicio: '08:00', fim: '18:00' }, sab: { aberto: true, inicio: '08:00', fim: '12:00' },
  dom: { aberto: false, inicio: '', fim: '' },
};
const hora = (h: unknown) => (h ? String(h).slice(0, 5) : '');
const minutos = (h: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(h); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

export type ResumoPerfil = {
  dias: { dia: (typeof DIAS_SEMANA)[number]; aberto: boolean; inicio: string; fim: string }[];
  almoco: { inicio: string; fim: string } | null;
  recepcao: { modo: 'funcionamento' } | { modo: 'faixa'; inicio: string; fim: string } | { modo: 'hora'; hora: string };
  raioKm: number;
  especialidades: string[];
  capacidadeTotal: number;
};

/** o que o perfil do site mostra ao abrir (mesmos padroes: sem horario = seg-sex 8-18, sab 8-12; raio 30) */
export function resumoPerfil(oficina: any): ResumoPerfil {
  const o = oficina || {};
  const h = o.horario_funcionamento && typeof o.horario_funcionamento === 'object' ? o.horario_funcionamento : PADRAO;
  const dias = DIAS_SEMANA.map((dia) => {
    const d = h[dia] || {};
    const inicio = hora(d.inicio), fim = hora(d.fim);
    return { dia, aberto: !!d.aberto && !!inicio && !!fim, inicio, fim };
  });
  const ai = hora(o.almoco_inicio), af = hora(o.almoco_fim);
  const ri = hora(o.recepcao_inicio), rf = hora(o.recepcao_fim);
  let recepcao: ResumoPerfil['recepcao'] = { modo: 'funcionamento' };
  if (ri && rf) recepcao = ((minutos(rf) ?? 0) - (minutos(ri) ?? 0)) === 30 ? { modo: 'hora', hora: ri } : { modo: 'faixa', inicio: ri, fim: rf };
  return {
    dias,
    almoco: ai && af ? { inicio: ai, fim: af } : null,
    recepcao,
    raioKm: Number(o.raio_atendimento_km) || 30,
    especialidades: Array.isArray(o.especialidades) ? o.especialidades : [],
    capacidadeTotal: Number(o.capacidade_total) || 0,
  };
}
