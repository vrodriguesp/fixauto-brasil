'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { supabase } from '@/lib/supabase';
import { carroPronto, enderecoDaOficina, urlDoMapa, telDe, type OficinaRetirada } from '@/lib/andamento-motorista';

// Reteste 28/11 (B04): carro PRONTO para retirar - o mesmo cartao do app (apps/mobile/components/CartaoRetirada.tsx):
// onde fica a oficina, mapa, telefone dela, conversa e o que fazer na retirada. Textos do app (6 linguas), sem
// promessa em nome da oficina nem de tempo. Telefone: o do perfil da oficina, que o motorista ja ve depois do aceite.
export default function CartaoRetirada({ solicitacaoId, oficina }: { solicitacaoId: string; oficina: OficinaRetirada }) {
  const t = useTranslations('clienteAcompanhamento');
  const endereco = enderecoDaOficina(oficina);
  const mapa = urlDoMapa(oficina);
  const telefone = (oficina.profile?.telefone || '').trim();
  const tel = telDe(telefone);
  const passos = [t('naRetirada1'), t('naRetirada2'), t('naRetirada3'), t('pagaDireto'), t('naRetirada4')];
  const botao = 'inline-flex min-h-[44px] items-center rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50';

  return (
    <section className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4" data-testid="cartao-retirada">
      <p className="text-base font-semibold text-emerald-900">✅ {t('retiradaTitulo')}</p>
      {oficina.nome_fantasia ? <p className="mt-2 text-sm font-medium text-gray-900">{oficina.nome_fantasia}</p> : null}
      {endereco ? (
        <div className="mt-1" data-testid="retirada-endereco">
          <p className="text-xs text-gray-500">{t('endereco')}</p>
          <p className="text-sm text-gray-800 break-words">{endereco}</p>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {mapa ? <a href={mapa} target="_blank" rel="noopener noreferrer" className={botao} data-testid="retirada-mapa">📍 {t('abrirMapa')}</a> : null}
        {tel ? <a href={tel} className={botao} data-testid="retirada-ligar" aria-label={`${t('ligarOficina')} ${telefone}`}>📞 {t('ligarOficina')} · <span className="ml-1 whitespace-nowrap">{telefone}</span></a> : null}
        <Link href={oficina.id ? `/cliente/mensagens/${solicitacaoId}?oficina=${oficina.id}` : `/cliente/mensagens/${solicitacaoId}`} className={botao} data-testid="retirada-conversar">
          💬 {t('conversar')}
        </Link>
      </div>
      <div className="mt-4 border-t border-emerald-200 pt-3" data-testid="retirada-passos">
        <p className="mb-2 text-sm font-semibold text-emerald-900">{t('naRetiradaTitulo')}</p>
        <ol className="space-y-1.5">
          {passos.map((p, i) => (
            <li key={i} className="flex gap-2 text-sm text-gray-800"><span className="font-semibold text-emerald-900">{i + 1}.</span><span className="flex-1">{p}</span></li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-gray-600">{t('naEntrega')}</p>
      </div>
    </section>
  );
}

/**
 * Pedido em andamento: o carro ja esta pronto (ultima etapa "concluido", agenda ainda em_andamento)? Para a pagina
 * do pedido nao dizer "Töös / esta em servico" com o carro pronto (B04). Escuta as etapas novas da agenda.
 */
export function useCarroPronto(solicitacaoId: string | null | undefined, emAndamento: boolean): { pronto: boolean; oficina: OficinaRetirada | null } {
  const [r, setR] = useState<{ pronto: boolean; oficina: OficinaRetirada | null }>({ pronto: false, oficina: null });
  useEffect(() => {
    if (!solicitacaoId || !emAndamento) { setR({ pronto: false, oficina: null }); return; }
    let vivo = true;
    let canal: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      const { data: ag } = await supabase.from('agenda')
        .select('id, status, oficina:oficinas(id, nome_fantasia, endereco, complemento, cep, cidade, latitude, longitude, profile:profiles!oficinas_profile_id_fkey(telefone))')
        .eq('solicitacao_id', solicitacaoId).eq('status', 'em_andamento').order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (!vivo || !ag) return;
      const ler = async () => {
        const { data: etapas } = await supabase.from('manutencao_etapas').select('status, created_at').eq('agenda_id', (ag as any).id).order('created_at', { ascending: true });
        if (vivo) setR({ pronto: carroPronto(ag as any, (etapas as any) || []), oficina: ((ag as any).oficina as OficinaRetirada) || null });
      };
      await ler();
      canal = supabase.channel(`pronto-${(ag as any).id}-${Date.now()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'manutencao_etapas', filter: `agenda_id=eq.${(ag as any).id}` }, () => { ler(); })
        .subscribe();
    })();
    return () => { vivo = false; if (canal) supabase.removeChannel(canal); };
  }, [solicitacaoId, emAndamento]);
  return r;
}
