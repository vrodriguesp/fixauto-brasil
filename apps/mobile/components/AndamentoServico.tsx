import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import type { ManutencaoEtapa } from '@fixauto/shared';
import { formatDate, formatDateTime } from '@fixauto/shared';
import { supabase } from '../lib/supabase';
import { tDias } from '../i18n';
import {
  PASSOS, escolherAgenda, mesclarEtapas, passoAtual, faseDoAndamento, estadoDoPasso, horaCheckin, horaEntrega,
  previsaoDaOficina, fimDaGarantia, diasRestantes, nomeDoCanal, type AgendaAndamento, type EtapaAndamento,
} from '../lib/andamento';
import CartaoRetirada, { type OficinaRetirada } from './CartaoRetirada';

// P3 (28/11) - andamento do servico para o MOTORISTA (app/solicitacao/[id].tsx), igual a /cliente/acompanhamento/[id]
// do site: barra de 6 passos com o passo atual (pausas = estado do passo "em execucao"), hora REAL do check-in,
// previsao de entrega DA OFICINA (dado dela, rotulado assim), mecanico, historico com a observacao de cada etapa,
// tempo real (manutencao_etapas + agenda, canal com nome unico por instancia - licao de 27/11), cartao de
// retirada quando o carro esta pronto e a garantia depois da entrega. Regras puras em lib/andamento.ts.
// Le os proprios dados pelo solicitacaoId; `etapas` (da tela) so serve de gatilho de recarga (aviso, foco, puxar).

type AgendaComJoins = AgendaAndamento & {
  funcionario?: { profile?: { nome?: string | null } | null } | null;
  oficina?: OficinaRetirada | null;
};

const SEL_AGENDA = 'id, oficina_id, status, data_inicio, checkin_ate, data_fim, data_fim_prevista, checkin_em, entregue_em, created_at';
const SEL_AGENDA_JOIN = `${SEL_AGENDA}, funcionario:funcionarios(profile:profiles(nome)), oficina:oficinas(id, nome_fantasia, endereco, complemento, cep, cidade, pais, latitude, longitude, profile:profiles(telefone))`;

export default function AndamentoServico({ solicitacaoId, etapas: etapasDaTela, locale, aoMudar, mostrarGarantia = true }: {
  solicitacaoId: string;
  etapas: ManutencaoEtapa[];
  locale: string;
  /** chamado quando o tempo real traz mudanca (a tela pode recarregar o resto: situacao, avaliacao) */
  aoMudar?: () => void;
  /** a tela ja mostra o cartao da garantia? entao false */
  mostrarGarantia?: boolean;
}) {
  const { t } = useTranslation();
  const [agenda, setAgenda] = useState<AgendaComJoins | null>(null);
  const [etapas, setEtapas] = useState<EtapaAndamento[]>([]);
  const [garantiaDias, setGarantiaDias] = useState<number | null>(null);
  const [carregado, setCarregado] = useState(false);
  const vivo = useRef(true);
  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;

  const carregar = useCallback(async () => {
    let { data: linhas, error } = await supabase.from('agenda').select(SEL_AGENDA_JOIN).eq('solicitacao_id', solicitacaoId);
    // embed recusado (PGRST20x, regra de 25/11): mostra o andamento sem mecanico/endereco em vez de nada
    if (error) ({ data: linhas } = await supabase.from('agenda').select(SEL_AGENDA).eq('solicitacao_id', solicitacaoId) as any);
    const ag = escolherAgenda(((linhas || []) as unknown) as AgendaComJoins[]);
    let lista: EtapaAndamento[] = [];
    let garantia: number | null = null;
    if (ag) {
      const r = await supabase.from('manutencao_etapas').select('*, funcionario:funcionarios(profile:profiles(nome))').eq('agenda_id', ag.id).order('created_at', { ascending: true });
      const r2 = r.error ? await supabase.from('manutencao_etapas').select('*').eq('agenda_id', ag.id).order('created_at', { ascending: true }) : r;
      lista = (r2.data || []) as EtapaAndamento[];
      if (ag.status === 'concluido') {
        const { data: orc } = await supabase.from('orcamentos').select('garantia_dias').eq('solicitacao_id', solicitacaoId).eq('oficina_id', ag.oficina_id).eq('status', 'aceito').maybeSingle();
        garantia = (orc as any)?.garantia_dias ?? null;
      }
    }
    if (!vivo.current) return;
    setAgenda(ag);
    setEtapas(mesclarEtapas([], lista));
    setGarantiaDias(garantia);
    setCarregado(true);
  }, [solicitacaoId]);

  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  // a tela recarregou (aviso, foco, puxar): recarrega tambem
  const gatilho = etapasDaTela.map((e) => e.id).join(',');
  useEffect(() => { carregar(); }, [carregar, gatilho]);

  // tempo real: etapa nova e mudanca na agenda (check-in, entrega, previsao, mecanico)
  const agendaId = agenda?.id;
  useEffect(() => {
    if (!agendaId) return;
    const mudou = () => { carregar(); aoMudarRef.current?.(); };
    const canal = supabase
      .channel(nomeDoCanal(agendaId))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'manutencao_etapas', filter: `agenda_id=eq.${agendaId}` }, mudou)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'agenda', filter: `id=eq.${agendaId}` }, mudou)
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [agendaId, carregar]);

  const fase = faseDoAndamento(agenda, etapas);
  // antes do check-in a tela ja mostra "leve o carro"; cancelado tem o proprio cartao. Aqui so escuta o tempo real.
  if (!carregado || !agenda || !fase || fase === 'agendado' || fase === 'cancelado') return null;

  const passo = passoAtual(agenda, etapas);
  const estado = estadoDoPasso(etapas, agenda.status);
  const statusAtual = fase === 'entregue' ? 'entregue' : estado || PASSOS[passo];
  const rotulos = [t('andamento.progressRecebido'), t('andamento.progressDiagnostico'), t('andamento.progressEmExecucao'), t('andamento.progressTesteFinal'), t('andamento.progressConcluido'), t('andamento.progressEntregue')];
  const checkin = horaCheckin(agenda, etapas);
  const entrega = horaEntrega(agenda, etapas);
  const previsao = previsaoDaOficina(agenda, etapas);
  const mecanico = agenda.funcionario?.profile?.nome || '';
  const fimGar = mostrarGarantia && fase === 'entregue' ? fimDaGarantia(agenda.data_fim || entrega, garantiaDias) : null;
  const diasGar = diasRestantes(fimGar);
  const loc = locale;

  return (
    <View testID="andamento-servico">
      <Text className="text-base font-semibold text-gray-900 mb-3 mt-2">{t('acompanhamento.titulo')}</Text>

      {/* situacao atual + barra de 6 passos */}
      <View className="bg-white rounded-xl p-4 mb-3 border border-gray-200">
        <Text className="text-xs font-semibold text-gray-500 uppercase mb-3">{t('andamento.progressTitle')}</Text>
        <View className="flex-row items-center" accessibilityRole="progressbar"
          accessibilityLabel={`${rotulos[passo]} · ${t('andamento.passoDe', { n: passo + 1, total: PASSOS.length })}`}>
          {PASSOS.map((p, i) => {
            const feito = passo >= i;
            const atual = passo === i;
            return (
              <View key={p} className="flex-row items-center" style={{ flex: i < PASSOS.length - 1 ? 1 : 0 }}>
                <View className={`${atual ? 'w-8 h-8' : 'w-7 h-7'} rounded-full items-center justify-center border-2 ${feito ? 'bg-primary-600 border-primary-600' : 'bg-white border-gray-300'}`}>
                  <Text className={`text-xs font-bold ${feito ? 'text-white' : 'text-gray-400'}`}>{feito && !atual ? '✓' : String(i + 1)}</Text>
                </View>
                {i < PASSOS.length - 1 ? <View className={`flex-1 h-1 mx-0.5 rounded ${passo > i ? 'bg-primary-600' : 'bg-gray-200'}`} /> : null}
              </View>
            );
          })}
        </View>
        <Text className="mt-3 text-center text-sm font-semibold text-primary-700" testID="etapa-atual">
          {rotulos[passo]} · {passo + 1}/{PASSOS.length}
        </Text>
        <View className="mt-3 rounded-lg bg-primary-50 border border-primary-100 p-3" testID="estado-atual">
          <Text className="text-sm font-semibold text-gray-900">{t(`constants.statusManutencao.${statusAtual}`, statusAtual)}</Text>
          <Text className="text-xs text-gray-600 mt-0.5">{t(`andamento.desc_${statusAtual}`, '')}</Text>
        </View>
      </View>

      {/* check-in, previsao da oficina, entrega, mecanico */}
      <View className="bg-white rounded-xl p-4 mb-3 border border-gray-200 gap-3">
        {checkin ? (
          <View testID="andamento-checkin">
            <Text className="text-xs text-gray-500">{t('andamento.checkin')}</Text>
            <Text className="text-sm font-medium text-gray-900">{formatDateTime(checkin, loc)}</Text>
          </View>
        ) : null}
        {previsao ? (
          <View testID="andamento-previsao">
            <Text className="text-xs text-gray-500">{t('andamento.previsaoOficina')}</Text>
            <Text className="text-sm font-medium text-gray-900">{formatDate(previsao, loc)}</Text>
            <Text className="text-xs text-gray-500 mt-0.5">{t('andamento.previsaoNota')}</Text>
          </View>
        ) : null}
        {entrega ? (
          <View testID="andamento-entrega">
            <Text className="text-xs text-gray-500">{t('andamento.entregueEm')}</Text>
            <Text className="text-sm font-medium text-gray-900">{formatDateTime(entrega, loc)}</Text>
          </View>
        ) : null}
        {mecanico ? (
          <View testID="andamento-mecanico">
            <Text className="text-xs text-gray-500">{t('andamento.mechanicResponsible')}</Text>
            <Text className="text-sm font-medium text-gray-900">{mecanico}</Text>
          </View>
        ) : null}
      </View>

      {fase === 'pronto' && agenda.oficina ? (
        <CartaoRetirada solicitacaoId={solicitacaoId} oficina={agenda.oficina} />
      ) : null}

      {/* garantia: conta da entrega, dias do orcamento aceito (dado da oficina) */}
      {mostrarGarantia && fase === 'entregue' && garantiaDias != null ? (
        <View className="bg-emerald-50 rounded-xl p-4 mb-3 border border-emerald-200" testID="andamento-garantia">
          <Text className="text-sm font-semibold text-emerald-900">🛡️ {t('garantia.desteServico')}{agenda.oficina?.nome_fantasia ? ` · ${agenda.oficina.nome_fantasia}` : ''}</Text>
          {garantiaDias > 0 && fimGar ? (
            <>
              {diasGar > 0 ? <Text className="text-emerald-800 text-base font-bold mt-1">{tDias(t, 'garantia.diasRestantes', diasGar)}</Text> : null}
              <Text className="text-xs text-gray-600 mt-0.5">{t('garantia.ate', { data: formatDate(fimGar.toISOString(), loc) })}</Text>
              <Text className="text-xs text-gray-600 mt-1">{t('andamento.garantiaComeca')}</Text>
              {diasGar > 0 ? (
                <Pressable onPress={() => router.push({ pathname: '/conversa/[id]', params: { id: solicitacaoId, oficina: agenda.oficina_id } })} accessibilityRole="button"
                  className="self-start mt-3 bg-white border border-emerald-300 rounded-lg px-3 py-2" testID="andamento-garantia-conversar">
                  <Text className="text-emerald-800 text-sm font-medium">💬 {t('garantia.falarComOficina')}</Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <Text className="text-sm text-gray-700 mt-1">{t('garantia.sem')}</Text>
          )}
        </View>
      ) : null}

      {/* historico: cada etapa com hora, observacao da oficina e mecanico */}
      <View className="bg-white rounded-xl p-4 mb-6 border border-gray-200" testID="andamento-historico">
        <Text className="text-xs font-semibold text-gray-500 uppercase mb-3">{t('andamento.detailedHistoryTitle')}</Text>
        {etapas.length === 0 ? (
          <Text className="text-sm text-gray-500">{t('andamento.awaitingServiceStart')}</Text>
        ) : etapas.map((etapa, i) => {
          const ultima = i === etapas.length - 1;
          const nome = etapa.funcionario?.profile?.nome;
          return (
            <View key={etapa.id} className={`flex-row items-start gap-3 ${i < etapas.length - 1 ? 'pb-4' : ''}`} testID={`etapa-${etapa.status}`}>
              <View className={`w-3 h-3 rounded-full mt-1 ${ultima ? 'bg-primary-600' : 'bg-gray-300'}`} />
              <View className={`flex-1 ${ultima ? 'bg-primary-50 rounded-lg p-2 -mt-1' : ''}`}>
                <View className="flex-row flex-wrap justify-between gap-x-2">
                  <Text className={`text-sm ${ultima ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>{t(`constants.statusManutencao.${etapa.status}`, etapa.status)}</Text>
                  <Text className="text-xs text-gray-400">{formatDateTime(etapa.created_at, loc)}</Text>
                </View>
                {etapa.observacao ? <Text className="text-xs text-gray-700 mt-1" testID="etapa-observacao">{etapa.observacao}</Text> : null}
                {nome ? <Text className="text-xs text-gray-400 mt-0.5">{t('andamento.byMechanic', { name: nome })}</Text> : null}
              </View>
            </View>
          );
        })}
        {fase !== 'entregue' ? (
          <View className="flex-row items-center gap-2 mt-3" testID="andamento-tempo-real">
            <View className="w-2 h-2 rounded-full bg-primary-500" />
            <Text className="text-xs text-gray-400 italic">{t('andamento.awaitingNextUpdate')}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
