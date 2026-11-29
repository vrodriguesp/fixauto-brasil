import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { View, Text, Pressable, ActivityIndicator, Linking, RefreshControl } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLocalSearchParams, useFocusEffect, router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/auth-context';
import { useAvisos } from '../../lib/avisos';
import { supabase } from '../../lib/supabase';
import { fusoDoPais, diaNaOficina } from '../../lib/fuso';
import { formatarJanela, janelaDaAgenda, semQuebra } from '../../lib/turnos';
import { rotuloTipoOficina } from '../../lib/rotulo-pedido';
import { TextoTraduzido } from '../../lib/traducao';
import { limparDescricao } from '../../lib/texto';
import { abrirPainelLogado } from '../../lib/links-site';
import { cargoDaConta, podeAtribuir, podeEntregar, podeRegistrarNaoVeio, podeVerPedidos, veSoOsProprios } from '../../lib/permissoes-oficina';
import { carregarEquipe, carregarEvento, nomeFuncionario, type Equipe } from '../../lib/servico-api';
import { cabeNaoVeio, carroDe, clienteDe, duracao, estadoDoServico, etapasOrdenadas, hojeNaOficina, minutosNaOficina, placaDe, proximaAcao, type EventoHoje } from '../../lib/hoje-blocos';
import FolhaChegou from '../../components/oficina/FolhaChegou';
import FolhaEtapa from '../../components/oficina/FolhaEtapa';
import FolhaEntregar from '../../components/oficina/FolhaEntregar';
import FolhaNaoVeio from '../../components/oficina/FolhaNaoVeio';
import NotasInternas from '../../components/oficina/NotasInternas';
import TrocarMecanico from '../../components/oficina/TrocarMecanico';
import SemRede from '../../components/SemRede';
import RolagemTeclado from '../../components/RolagemTeclado';
import { FOLGA_TECLADO } from '../../lib/folga-teclado';
import { intlLocale } from '../../lib/intl';
import SoOficina from '../../components/oficina/SoOficina';

const COR_ESTADO: Record<string, string> = {
  agendado: 'bg-blue-100 text-blue-900', atrasado: 'bg-red-100 text-red-800', naOficina: 'bg-amber-100 text-amber-900', pronto: 'bg-emerald-100 text-emerald-900',
  entregue: 'bg-gray-200 text-gray-800', naoVeio: 'bg-orange-100 text-orange-900', cancelado: 'bg-gray-200 text-gray-700',
};

// Servico do carro (P1, 28/11) - id = agenda.id (carro de balcao nao tem pedido). O que no site fica no cartao
// aberto do Hoje: carro, cliente, situacao, proximo passo (Chegou -> Etapa -> Entregar), linha do tempo das
// etapas com observacao e hora, mecanico (trocar: so a dona), notas internas da equipe, "ver pedido" e
// "conversar". Quadro e reservas de posto: no site. Mecanico so abre os carros dele (como o Hoje do site).
// Depois de entregar a tela fica em "Entregue" sem nenhuma acao: Voltar x N nunca repete a entrega.
function ServicoScreen() {
  const { t, i18n } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { oficina, funcionario } = useAuth();
  const { chegou } = useAvisos();
  const cargo = cargoDaConta(funcionario);
  const pais = oficina?.pais ?? null;
  const [ev, setEv] = useState<EventoHoje | null | undefined>(undefined);
  const [semRede, setSemRede] = useState(false);
  const [puxando, setPuxando] = useState(false);
  const [equipe, setEquipe] = useState<Equipe>({ funcionarios: [], boxes: [] });
  const [folha, setFolha] = useState<'chegou' | 'etapa' | 'entregar' | 'naoVeio' | null>(null);

  const carregar = useCallback(async () => {
    if (!id || !oficina) return;
    const [e, eq] = await Promise.all([carregarEvento(id), carregarEquipe(oficina.id)]);
    setPuxando(false);
    if (e === undefined) { setSemRede(true); return; }
    setSemRede(false);
    // outra oficina, ou mecanico abrindo carro de outro: "nao encontrado" (o Hoje do site tambem nao mostra)
    if (!e || (e as any).oficina_id !== oficina.id || (veSoOsProprios(cargo) && e.funcionario_id !== funcionario?.id)) { setEv(null); return; }
    setEv(e);
    setEquipe(eq);
  }, [id, oficina?.id, cargo, funcionario?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));
  useEffect(() => { if (chegou) carregar(); }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps
  // tempo real deste carro: agenda (check-in, mecanico, entrega) e etapas
  useEffect(() => {
    if (!id) return;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const recarregar = () => { if (espera) clearTimeout(espera); espera = setTimeout(() => { carregar(); }, 400); };
    const canal = supabase.channel(`servico-app-${id}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agenda', filter: `id=eq.${id}` }, recarregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'manutencao_etapas', filter: `agenda_id=eq.${id}` }, recarregar)
      .subscribe();
    return () => { if (espera) clearTimeout(espera); supabase.removeChannel(canal); };
  }, [id, carregar]);

  const fuso = fusoDoPais(pais);
  const fmtDia = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: fuso }), [i18n.language, fuso]);
  const fmtHora = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { hour: '2-digit', minute: '2-digit', timeZone: fuso }), [i18n.language, fuso]);

  if (ev === undefined && semRede) return <SemRede aoTentar={carregar} />;
  if (ev === undefined) return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#2563eb" /></View>;
  if (ev === null) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 p-6" testID="servico-nao-encontrado">
        <Text className="text-lg font-semibold text-gray-900 text-center">{t('servico.servicoNaoEncontrado')}</Text>
        <Text className="text-gray-600 text-center mt-2">{t('servico.servicoNaoEncontradoTexto')}</Text>
        <Pressable onPress={() => router.navigate('/(oficina)/hoje')} accessibilityRole="button" className="mt-5 bg-primary-600 rounded-xl px-6 py-3"><Text className="text-white font-semibold">{t('servico.titulo')}</Text></Pressable>
      </View>
    );
  }

  const agora = Date.now();
  const hoje = hojeNaOficina(agora, pais);
  const estado = estadoDoServico(ev, hoje, pais);
  const acao = proximaAcao(ev, podeEntregar(cargo));
  const sol = ev.solicitacao;
  const cli = clienteDe(ev);
  // dono 29/11 (ponto 6, "ligar para o cliente"): o telefone do motorista so com o orcamento aceito (086) e, ate o dono
  // decidir, so para a dona e o admin - o mecanico fala com o cliente pela conversa do carro dele
  const telefone: string | null = podeVerPedidos(cargo) ? sol?.cliente?.telefone || null : null;
  const etapas = etapasOrdenadas(ev);
  const naOficinaMin = minutosNaOficina(ev, agora);
  const box = equipe.boxes.find((b) => b.id === ev.box_id);
  const naoVeio = cabeNaoVeio(ev, hoje, pais) && podeRegistrarNaoVeio(cargo);
  const encerrado = ['concluido', 'cancelado'].includes(ev.status);
  const feito = () => { setFolha(null); carregar(); };

  return (
    <>
      <Stack.Screen options={{ title: sol?.numero ? t('constants.numeroPedido', { n: sol.numero }) : t('oficinaApp.tituloServico') }} />
      <View className="flex-1 bg-gray-50">
        <ScrollViewComRefresh puxando={puxando} aoPuxar={() => { setPuxando(true); carregar(); }}>
          <Text className={`self-start text-xs font-semibold rounded-full px-2.5 py-1 ${COR_ESTADO[estado]}`} testID={`estado-${estado}`}>{t(`servico.estado_${estado}`)}</Text>
          <Text className="text-2xl font-bold text-gray-900 mt-2" testID="servico-carro">{carroDe(ev) || t('servico.carroSemPedidoRotulo')}</Text>
          <Text className="text-gray-600">{[sol?.tipo ? rotuloTipoOficina(t, sol.tipo, sol.descricao) : t('servico.carroSemPedidoRotulo'), sol?.veiculo?.fipe_ano, placaDe(ev)].filter(Boolean).join(' · ')}</Text>
          {cli.nome || cli.codigo ? <Text className="text-gray-800 mt-1" testID="servico-cliente">{cli.nome || t('fixApp.codigoCliente', { codigo: cli.codigo })}</Text> : null}

          {/* quando: chega / chegou / entregue */}
          <View className="mt-3" style={{ gap: 2 }}>
            {/* H17 (reteste 28/11): data que ja passou dizia "Chega ..." - agora "Devia chegar ..." */}
            {ev.status === 'agendado' ? <Text className="text-gray-800">{semQuebra(t(diaNaOficina(new Date(ev.data_inicio), pais) < hoje ? 'fixApp.deviaChegar' : 'servico.chegaJanela', { dia: fmtDia.format(new Date(ev.data_inicio)), janela: formatarJanela(janelaDaAgenda(ev.data_inicio, ev.checkin_ate, pais)) }))}</Text> : null}
            {ev.checkin_em ? <Text className="text-gray-800" testID="servico-checkin">{t('servico.chegouEm', { dia: fmtDia.format(new Date(ev.checkin_em)), hora: fmtHora.format(new Date(ev.checkin_em)) })}</Text> : null}
            {ev.status === 'em_andamento' && naOficinaMin != null ? <Text className="text-gray-600">{t('servico.naOficinaHa', { tempo: duracao(naOficinaMin, t) })}</Text> : null}
            {ev.status === 'em_andamento' && (ev.data_fim_prevista || ev.data_fim) ? <Text className="text-gray-600">{t('servico.entregaPrevista', { dia: fmtDia.format(new Date((ev.data_fim_prevista || ev.data_fim)!)) })}</Text> : null}
            {ev.status === 'concluido' ? <Text className="text-gray-800">{t('fixApp.entregueEm', { dia: fmtDia.format(new Date(ev.entregue_em || ev.data_fim || ev.data_inicio)), hora: fmtHora.format(new Date(ev.entregue_em || ev.data_fim || ev.data_inicio)) })}</Text> : null}
            {box ? <Text className="text-gray-600">{t('servico.lugar', { nome: box.nome })}</Text> : null}
          </View>

          {/* proximo passo: UM botao */}
          {!encerrado && acao ? (
            <Pressable onPress={() => setFolha(acao as 'chegou' | 'etapa' | 'entregar')} accessibilityRole="button" testID={`servico-${acao}`} className="mt-4 bg-primary-600 rounded-xl min-h-[52px] items-center justify-center">
              <Text className="text-white font-semibold text-base">{acao === 'chegou' ? '📥' : acao === 'entregar' ? '✔' : '🔧'} {t(`servico.${acao}`)}</Text>
            </Pressable>
          ) : null}
          <View className="flex-row flex-wrap mt-3" style={{ gap: 8 }}>
            {sol?.id ? (
              <Pressable onPress={() => router.push({ pathname: '/conversa/[id]', params: { id: sol.id!, oficina: oficina!.id } })} accessibilityRole="button" testID="servico-conversar" className="flex-row items-center gap-2 rounded-xl min-h-[44px] px-4 bg-primary-50 border border-primary-200">
                <Ionicons name="chatbubble-outline" size={18} color="#1d4ed8" /><Text className="font-semibold text-primary-700">{t('servico.mensagem')}</Text>
              </Pressable>
            ) : null}
            {sol?.id && podeVerPedidos(cargo) ? (
              <Pressable onPress={() => router.push(`/pedido-oficina/${sol.id}`)} accessibilityRole="button" testID="servico-ver-pedido" className="flex-row items-center gap-2 rounded-xl min-h-[44px] px-4 border border-gray-300 bg-white">
                <Ionicons name="document-text-outline" size={18} color="#374151" /><Text className="font-medium text-gray-800">{t('servico.verPedido')}</Text>
              </Pressable>
            ) : null}
            {telefone && !encerrado ? (
              <Pressable onPress={() => Linking.openURL(`tel:${telefone.replace(/\s/g, '')}`)} accessibilityRole="button" testID="servico-ligar" className="flex-row items-center gap-2 rounded-xl min-h-[44px] px-4 border border-gray-300 bg-white">
                <Ionicons name="call-outline" size={18} color="#374151" /><Text className="font-medium text-gray-800">{t('servico.ligar')} {telefone}</Text>
              </Pressable>
            ) : null}
          </View>
          {naoVeio ? (
            <Pressable onPress={() => setFolha('naoVeio')} accessibilityRole="button" testID="servico-nao-veio" className="self-start mt-2 py-2"><Text className="text-gray-600 underline">{t('servico.naoVeio')}</Text></Pressable>
          ) : null}

          {/* o que o motorista pediu */}
          {sol?.descricao ? (
            <View className="mt-4 bg-white rounded-xl border border-gray-200 p-4">
              <TextoTraduzido texto={limparDescricao(sol.descricao)} className="text-gray-700" />
            </View>
          ) : null}

          {/* linha do tempo das etapas, com observacao e quem fez */}
          {etapas.length ? (
            <View className="mt-4 bg-white rounded-xl border border-gray-200 p-4" testID="servico-etapas">
              <Text className="font-semibold text-gray-900 mb-2">{t('servico.historico')}</Text>
              {etapas.map((e, i) => {
                const quem = e.funcionario ? nomeFuncionario(e.funcionario) : '';
                const ultima = i === etapas.length - 1;
                return (
                  <View key={`${e.created_at}-${i}`} className="flex-row gap-3 py-1.5" testID="servico-etapa">
                    <View className="items-center" style={{ width: 14 }}>
                      <View className={`rounded-full ${ultima ? 'bg-primary-600' : 'bg-gray-300'}`} style={{ width: 10, height: 10, marginTop: 5 }} />
                      {!ultima ? <View className="bg-gray-200 flex-1" style={{ width: 2 }} /> : null}
                    </View>
                    <View className="flex-1">
                      <View className="flex-row justify-between gap-2">
                        <Text className={`text-sm ${ultima ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>{t(`servico.etapa_${e.status}`, { defaultValue: e.status })}</Text>
                        <Text className="text-xs text-gray-500">{fmtDia.format(new Date(e.created_at))} {fmtHora.format(new Date(e.created_at))}</Text>
                      </View>
                      {e.observacao ? <Text className="text-sm text-gray-600 mt-0.5" testID="etapa-observacao">{e.observacao}</Text> : null}
                      {/* H17: e o mecanico do carro, nao quem tocou (a dona registra por ele) - "mecanico: X", nao "feito por X" */}
                      {quem ? <Text className="text-xs text-gray-500">{t('servico.mecanicoNome', { nome: quem })}</Text> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* mecanico: trocar so a dona */}
          {!encerrado ? (
            <TrocarMecanico eventoId={ev.id} funcionarioId={ev.funcionario_id} funcionarios={equipe.funcionarios} podeTrocar={podeAtribuir(cargo)} aoMudar={carregar} />
          ) : ev.funcionario ? (
            <View className="mt-4 bg-white rounded-xl border border-gray-200 p-4"><Text className="font-semibold text-gray-900">{t('servico.mecanicoTitulo')}</Text><Text className="text-gray-700">{nomeFuncionario(ev.funcionario)}</Text></View>
          ) : null}

          {oficina ? (
            <NotasInternas agendaId={ev.id} oficinaId={oficina.id} donaProfileId={(oficina as any).profile_id} responsavelProfileId={ev.funcionario?.profile_id} veiculoLabel={carroDe(ev)} />
          ) : null}

          <Pressable onPress={() => abrirPainelLogado(i18n.language, `/oficina/agenda?vista=quadro&ev=${ev.id}`)} accessibilityRole="link" testID="servico-ver-no-quadro" className="mt-4 self-start py-2">
            <Text className="text-primary-700">{t('servico.verNoQuadro')} ›</Text>
          </Pressable>
        </ScrollViewComRefresh>
      </View>

      <FolhaChegou ev={ev} aberto={folha === 'chegou'} equipe={equipe} cargo={cargo} pais={pais} aoFechar={() => setFolha(null)} aoFeito={feito} />
      <FolhaEtapa ev={ev} aberto={folha === 'etapa'} aoFechar={() => setFolha(null)} aoFeito={feito} />
      <FolhaEntregar ev={ev} aberto={folha === 'entregar'} aoFechar={() => setFolha(null)} aoFeito={feito} />
      <FolhaNaoVeio ev={ev} aberto={folha === 'naoVeio'} aoFechar={() => setFolha(null)} aoFeito={feito} />
    </>
  );
}

// rolagem com puxar para atualizar e espaco para o teclado das notas internas
function ScrollViewComRefresh({ puxando, aoPuxar, children }: { puxando: boolean; aoPuxar: () => void; children: ReactNode }) {
  return (
    <RolagemTeclado bottomOffset={FOLGA_TECLADO} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={puxando} onRefresh={aoPuxar} />} testID="tela-servico">
      {children}
    </RolagemTeclado>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function ServicoScreenRota() {
  return <SoOficina><ServicoScreen /></SoOficina>;
}
