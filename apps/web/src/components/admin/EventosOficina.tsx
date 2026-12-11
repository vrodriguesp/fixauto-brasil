'use client';

import { useEffect, useState } from 'react';
import { EVENTOS_OFICINA, ROTULO_EVENTO_OFICINA } from '@/lib/oficina-eventos';

// Totais dos ultimos 30 dias do contador anonimo por oficina (dono 11/12; migracao 127):
// /api/admin/oficina-eventos?oficinas=<ids>. Devolve { oficina_id: { evento: total } };
// undefined = carregando, null = erro (ex.: migracao 127 ainda nao aplicada).
export function useEventosOficinas(ids: string[]) {
  const [totais, setTotais] = useState<Record<string, Record<string, number>> | null | undefined>(undefined);
  const chave = ids.filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!chave) return;
    let vivo = true;
    fetch(`/api/admin/oficina-eventos?oficinas=${chave}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo) setTotais(d && !d.erro ? d.totais || {} : null); })
      .catch(() => { if (vivo) setTotais(null); });
    return () => { vivo = false; };
  }, [chave]);
  return totais;
}

export const somaLigar = (t: Record<string, number> | undefined) => (t?.ligar_topo || 0) + (t?.ligar_contato || 0) + (t?.ligar_barra || 0);

// Quadro "Ultimos 30 dias" no detalhe da oficina (admin)
export default function EventosOficina({ oficinaId }: { oficinaId: string }) {
  const totais = useEventosOficinas([oficinaId]);
  const t = totais?.[oficinaId] || {};
  const comNumero = EVENTOS_OFICINA.filter((e) => (t[e] || 0) > 0);
  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 p-6" data-testid="admin-eventos-oficina">
      <h2 className="text-lg font-semibold text-white mb-1">Últimos 30 dias</h2>
      <p className="text-xs text-slate-400 mb-4">Contagem anônima da página pública e da página do orçamento do motorista (sem admin, sem a própria oficina, sem robôs).</p>
      {totais === undefined ? (
        <p className="text-sm text-slate-500">Carregando…</p>
      ) : totais === null ? (
        <p className="text-sm text-slate-500">Sem dados (não foi possível ler a contagem).</p>
      ) : comNumero.length === 0 ? (
        <p className="text-sm text-slate-500" data-testid="admin-eventos-vazio">Nenhum registro nos últimos 30 dias.</p>
      ) : (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-sm">
          {comNumero.map((e) => (
            <div key={e} className="flex justify-between gap-4 border-b border-slate-700/60 py-1" data-testid={`admin-evento-${e}`}>
              <dt className="text-slate-400">{ROTULO_EVENTO_OFICINA[e]}</dt>
              <dd className="text-white font-medium tabular-nums">{t[e]}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
