import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { rotuloTipoOficina } from '../lib/rotulo-pedido';

// Ponto 8 do dono (29/11): no chat motorista <-> oficina, uma referencia clara do trabalho: cada conversa e de UM
// pedido. Faixa no alto da conversa "Paring nr 100164 · Hooldus · Skoda Octavia ›" que abre o pedido (motorista: a tela
// do pedido; dona/admin: o pedido da oficina; mecanico: so a faixa, sem abrir - ele nao ve pedido/precos).
export function textoReferencia(p: { numero?: number | null; servico?: string; carro?: string }, numeroRotulo: (n: number) => string): string {
  return [p.numero ? numeroRotulo(p.numero) : '', p.servico || '', p.carro || ''].filter(Boolean).join(' · ');
}

export default function ReferenciaPedido({ solicitacaoId, papel, podeAbrir = true }: { solicitacaoId: string; papel: 'cliente' | 'oficina'; podeAbrir?: boolean }) {
  const { t } = useTranslation();
  const [ref, setRef] = useState<{ numero: number | null; servico: string; carro: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    supabase.from('solicitacoes').select('numero, tipo, descricao, veiculo:veiculos(fipe_marca, fipe_modelo)').eq('id', solicitacaoId).maybeSingle()
      .then(({ data }) => {
        if (!vivo || !data) return;
        const v = (data as any).veiculo;
        setRef({
          numero: (data as any).numero ?? null,
          servico: rotuloTipoOficina(t as any, (data as any).tipo, (data as any).descricao) || '',
          carro: v?.fipe_marca ? `${v.fipe_marca} ${v.fipe_modelo || ''}`.trim() : '',
        });
      }, () => {});
    return () => { vivo = false; };
  }, [solicitacaoId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ref) return null;
  const texto = textoReferencia(ref, (n) => t('constants.numeroPedido', { n }));
  if (!texto) return null;
  const abrir = () => router.push((papel === 'oficina' ? `/pedido-oficina/${solicitacaoId}` : `/solicitacao/${solicitacaoId}`) as any);
  return (
    <Pressable onPress={podeAbrir ? abrir : undefined} disabled={!podeAbrir} accessibilityRole={podeAbrir ? 'link' : 'text'} testID="conversa-referencia"
      className="flex-row items-center gap-2 px-4 min-h-[44px] bg-sky-50 border-b border-sky-100">
      <Ionicons name="document-text-outline" size={16} color="#075985" />
      <Text className="flex-1 text-sm font-medium text-sky-900" numberOfLines={2}>{texto}</Text>
      {podeAbrir ? <Text className="text-sky-800 text-base">›</Text> : null}
    </Pressable>
  );
}
