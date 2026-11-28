import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { useAvisos } from '../../lib/avisos';
import { fusoDoPais } from '../../lib/fuso';
import { carregarEventosDoPedido } from '../../lib/servico-api';
import { estadoDoServico, eventoDoPedido, hojeNaOficina, ultimaEtapa, type EventoHoje } from '../../lib/hoje-blocos';
import { intlLocale } from '../../lib/intl';

const COR: Record<string, string> = {
  agendado: 'border-blue-200 bg-blue-50', atrasado: 'border-red-200 bg-red-50', naOficina: 'border-amber-200 bg-amber-50', pronto: 'border-emerald-200 bg-emerald-50',
  entregue: 'border-gray-200 bg-white', naoVeio: 'border-orange-200 bg-orange-50', cancelado: 'border-gray-200 bg-white',
};

// Cartao do servico no pedido da oficina (app/pedido-oficina/[id].tsx - a insercao e feita depois do agente das
// correcoes): estado do carro (agendado, na oficina com a etapa, pronto, entregue) + "Ver servico"
// (/servico/<agenda_id>). Sem agendamento desta oficina no pedido (ainda nao aceito, ou de outra): nada.
export default function CartaoServico({ solicitacaoId }: { solicitacaoId: string }) {
  const { t, i18n } = useTranslation();
  const { oficina } = useAuth();
  const { chegou } = useAvisos();
  const [ev, setEv] = useState<EventoHoje | null>(null);
  const carregar = useCallback(async () => {
    if (!oficina || !solicitacaoId) return;
    const lista = await carregarEventosDoPedido(oficina.id, solicitacaoId);
    if (lista) setEv(eventoDoPedido(lista));
  }, [oficina?.id, solicitacaoId]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));
  useEffect(() => { if (chegou) carregar(); }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps
  const pais = oficina?.pais ?? null;
  const fmt = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: fusoDoPais(pais) }), [i18n.language, pais]);
  if (!ev) return null;
  const estado = estadoDoServico(ev, hojeNaOficina(Date.now(), pais), pais);
  const etapa = ev.status === 'em_andamento' ? ultimaEtapa(ev) : undefined;
  const quando = ev.status === 'concluido' ? (ev.entregue_em || ev.data_fim) : ev.checkin_em;
  return (
    <View className={`mt-4 rounded-xl border p-4 ${COR[estado]}`} testID="cartao-servico">
      <Text className="font-semibold text-gray-900">{t('oficinaApp.tituloServico')}</Text>
      <Text className="text-gray-800 mt-1" testID={`cartao-servico-${estado}`}>
        {t(`servico.estado_${estado}`)}{etapa && estado === 'naOficina' ? ` · ${t(`servico.etapa_${etapa}`, { defaultValue: etapa })}` : ''}
      </Text>
      {quando && (ev.status === 'em_andamento' || ev.status === 'concluido') ? (
        <Text className="text-sm text-gray-600">{ev.status === 'concluido' ? t('servico.etapa_entregue') : t('servico.etapa_recebido')}: {fmt.format(new Date(quando))}</Text>
      ) : null}
      <Pressable onPress={() => router.push(`/servico/${ev.id}`)} accessibilityRole="button" testID="ver-servico" className="mt-3 self-start bg-primary-600 rounded-xl px-4 min-h-[44px] justify-center">
        <Text className="text-white font-semibold">{t('servico.verServico')}</Text>
      </Pressable>
    </View>
  );
}
