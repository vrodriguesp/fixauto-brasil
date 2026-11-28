'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { propostaDataVencida } from '@/lib/turnos';

// Pedidos da oficina com mudanca de data esperando o cliente (077): a Agenda e o
// Hoje mostram "Data nao confirmada" no cartao, para ninguem contar com a data nova.
// proposta cujo inicio ja passou nao conta (28/11): a rotina de hora em hora a cancela
export function useDatasNaoConfirmadas(oficinaId: string | null | undefined, recarregar?: unknown, pais?: string | null) {
  const [pedidos, setPedidos] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!oficinaId) return;
    let vivo = true;
    supabase.from('orcamento_revisoes').select('solicitacao_id, nova_data_checkin, nova_hora, novo_turno')
      .eq('oficina_id', oficinaId).eq('tipo', 'data').eq('status', 'pendente')
      .then(({ data }) => { if (vivo) setPedidos(new Set(((data as any) || []).filter((r: any) => !propostaDataVencida(r, pais)).map((r: any) => r.solicitacao_id))); });
    return () => { vivo = false; };
  }, [oficinaId, recarregar, pais]);
  return pedidos;
}
