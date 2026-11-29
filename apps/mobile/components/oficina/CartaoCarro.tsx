import { View, Text, Pressable, Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { rotuloTipoOficina } from '../../lib/rotulo-pedido';
import { formatarJanela, janelaDaAgenda, semQuebra } from '../../lib/turnos';
import { nomeFuncionario } from '../../lib/servico-api';
import { acaoPrincipal, carroDe, clienteDe, duracao, etapasOrdenadas, placaDe, ultimaEtapa, type Acao, type Bloco, type Item } from '../../lib/hoje-blocos';

export const COR_BLOCO: Record<Bloco, string> = {
  atrasados: '#ef4444', prontos: '#10b981', chegam: '#3b82f6', chegaram: '#93c5fd', naOficina: '#fbbf24', saem: '#64748b', proximos: '#8b5cf6', entregues: '#d1d5db', naoVieram: '#fb923c',
};
const ICONE_ACAO: Record<Exclude<Acao, null>, string> = { chegou: '📥', entregar: '✔', ligar: '📞', etapa: '🔧', verPedido: '' };

export type Formatos = { diaCurto: Intl.DateTimeFormat; hora: Intl.DateTimeFormat };

// Cartao de um carro na aba Hoje (P1) - espelho do <li> do Hoje do site: carro + placa + n. do pedido, selo de
// atraso, cliente · servico · mecanico, "data nao confirmada", situacao (etapa ha X / chega dia, janela /
// entregue as) e UM botao principal + Mensagem / Ver pedido / Nao veio. Tocar no cartao abre o servico do carro
// (/servico/<agenda_id>: etapas, notas internas, mecanico) - no site isso abre o cartao no lugar.
export default function CartaoCarro({ bloco, item, agora, pais, fmt, podeEntregar, podeVerPedidos, podeNaoVeio, naoConfirmada, oficinaId, aoAcao }: {
  bloco: Bloco; item: Item; agora: number; pais?: string | null; fmt: Formatos;
  podeEntregar: boolean; podeVerPedidos: boolean; podeNaoVeio: boolean; naoConfirmada: boolean; oficinaId: string;
  aoAcao: (acao: 'chegou' | 'etapa' | 'entregar' | 'naoVeio', item: Item) => void;
}) {
  const { t } = useTranslation();
  const { ev } = item;
  const sol = ev.solicitacao;
  // dono 29/11 (ponto 6, "ligar para o cliente"): o telefone do motorista so com o orcamento aceito (086) e, ate o dono
  // decidir, so para a dona e o admin - o mecanico fala com o cliente pela conversa do carro dele
  const telefone: string | null = podeVerPedidos ? sol?.cliente?.telefone || null : null;
  const acao = acaoPrincipal(bloco, item, podeEntregar, !!telefone);
  const mec = ev.funcionario ? nomeFuncionario(ev.funcionario) : null;
  const ult = ultimaEtapa(ev);
  const desde = etapasOrdenadas(ev).slice(-1)[0]?.created_at;
  const cli = clienteDe(ev);
  const servico = sol?.tipo ? rotuloTipoOficina(t, sol.tipo, sol.descricao) : t('servico.carroSemPedidoRotulo');
  const abrirServico = () => router.push(`/servico/${ev.id}`);
  const verPedido = () => (ev.solicitacao_id && podeVerPedidos ? router.push(`/pedido-oficina/${ev.solicitacao_id}`) : abrirServico());
  const conversar = () => router.push({ pathname: '/conversa/[id]', params: { id: ev.solicitacao_id!, oficina: oficinaId } });

  if (bloco === 'naoVieram') {
    return (
      <View className="bg-white rounded-xl border border-gray-200 p-4" style={{ borderLeftWidth: 4, borderLeftColor: COR_BLOCO[bloco] }} testID="hoje-cartao-nao-veio">
        <Text className="font-semibold text-gray-900">{[sol?.veiculo?.fipe_marca, sol?.veiculo?.fipe_modelo].filter(Boolean).join(' ')}{sol?.veiculo?.placa ? ` · ${sol.veiculo.placa}` : ''}</Text>
        {cli.nome || cli.codigo ? <Text className="text-sm text-gray-600">{cli.nome || t('fixApp.codigoCliente', { codigo: cli.codigo })}</Text> : null}
        <Pressable onPress={() => router.push(`/orcamento/${ev.solicitacao_id}`)} accessibilityRole="button" testID="mandar-novas-datas" className="mt-3 bg-primary-600 rounded-xl min-h-[48px] items-center justify-center">
          <Text className="text-white font-semibold">{t('servico.mandarNovasDatas')}</Text>
        </Pressable>
      </View>
    );
  }

  const situacao = ev.status === 'em_andamento'
    ? `${t(`servico.etapa_${ult || 'recebido'}`)}${desde ? ` · ${t('servico.ha', { tempo: duracao((agora - Date.parse(desde)) / 60e3, t) })}` : ''}`
    : ev.status === 'agendado'
      ? semQuebra(t('servico.chegaJanela', { dia: fmt.diaCurto.format(new Date(ev.data_inicio)), janela: formatarJanela(janelaDaAgenda(ev.data_inicio, ev.checkin_ate, pais ?? null)) }))
      : t('servico.entregueAs', { hora: fmt.hora.format(new Date(ev.entregue_em || ev.data_fim || ev.data_inicio)) });

  const botao = () => {
    if (!acao) return null;
    const cls = 'bg-primary-600 rounded-xl min-h-[48px] items-center justify-center px-4 flex-row';
    if (acao === 'verPedido') {
      return (
        <Pressable onPress={verPedido} accessibilityRole="button" testID="btn-ver-pedido" className="border border-gray-300 rounded-xl min-h-[44px] items-center justify-center px-4">
          <Text className="text-gray-800 font-medium">{t('servico.verPedido')}</Text>
        </Pressable>
      );
    }
    if (acao === 'ligar') {
      return (
        <Pressable onPress={() => Linking.openURL(`tel:${telefone!.replace(/\s/g, '')}`)} accessibilityRole="button" testID="btn-ligar" className={cls}>
          <Text className="text-white font-semibold">{ICONE_ACAO.ligar} {t('servico.ligar')} </Text><Text className="text-white">{telefone}</Text>
        </Pressable>
      );
    }
    return (
      <Pressable onPress={() => aoAcao(acao, item)} accessibilityRole="button" testID={`btn-${acao}`} className={cls}>
        <Text className="text-white font-semibold">{ICONE_ACAO[acao]} {t(`servico.${acao}`)}</Text>
      </Pressable>
    );
  };

  return (
    <View className="bg-white rounded-xl border border-gray-200 p-4" style={{ borderLeftWidth: 4, borderLeftColor: COR_BLOCO[bloco] }} testID="hoje-cartao">
      <Pressable onPress={abrirServico} accessibilityRole="button" testID={`abrir-servico-${ev.id}`}>
        <View className="flex-row items-start justify-between gap-3">
          <Text className="font-semibold text-gray-900 text-base flex-1">
            {carroDe(ev)}{placaDe(ev) ? `  ${placaDe(ev)}` : ''}{sol?.numero ? <Text className="text-sm font-normal text-gray-500">{`  ${t('constants.numeroPedido', { n: sol.numero })}`}</Text> : null}
          </Text>
          {bloco === 'atrasados' ? (
            <Text className="text-xs font-semibold text-red-800 bg-red-100 rounded-full px-2 py-1" testID="selo-atraso">⚠ {item.motivo === 'naoChegou'
              ? t('servico.naoChegouDesde', { dia: fmt.diaCurto.format(new Date(ev.data_inicio)) })
              : t('servico.prazoEra', { dia: fmt.diaCurto.format(new Date(ev.data_fim_prevista || ev.data_fim || ev.data_inicio)) })}</Text>
          ) : null}
        </View>
        <Text className="mt-0.5 text-sm text-gray-600">{[cli.nome || (cli.codigo ? t('fixApp.codigoCliente', { codigo: cli.codigo }) : null), servico, mec ? t('servico.mecanicoNome', { nome: mec }) : null].filter(Boolean).join(' · ')}</Text>
        {naoConfirmada ? <Text className="mt-1 self-start text-xs font-semibold text-amber-900 bg-amber-100 rounded-full px-2.5 py-0.5" testID="data-nao-confirmada">⏳ {t('servico.naoConfirmado')}</Text> : null}
        <Text className="mt-1 text-sm text-gray-800">{situacao}</Text>
      </Pressable>
      <View className="mt-3 flex-row flex-wrap items-center" style={{ gap: 12 }}>
        {botao()}
        {ev.solicitacao_id ? (
          <Pressable onPress={conversar} accessibilityRole="button" testID="btn-mensagem-carro" className="min-h-[44px] justify-center"><Text className="text-sm font-medium text-primary-700">💬 {t('servico.mensagem')}</Text></Pressable>
        ) : null}
        {ev.solicitacao_id && bloco !== 'proximos' && podeVerPedidos ? (
          <Pressable onPress={verPedido} accessibilityRole="button" className="min-h-[44px] justify-center"><Text className="text-sm font-medium text-primary-700">📄 {t('servico.verPedido')}</Text></Pressable>
        ) : null}
        {bloco === 'atrasados' && item.motivo === 'naoChegou' && podeNaoVeio && ev.tipo === 'plataforma' ? (
          <Pressable onPress={() => aoAcao('naoVeio', item)} accessibilityRole="button" testID="btn-nao-veio" className="min-h-[44px] justify-center"><Text className="text-sm text-gray-600 underline">{t('servico.naoVeio')}</Text></Pressable>
        ) : null}
      </View>
    </View>
  );
}
