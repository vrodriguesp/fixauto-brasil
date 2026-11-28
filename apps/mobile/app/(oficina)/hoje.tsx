import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, RefreshControl, ActivityIndicator, AppState } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { useAvisos } from '../../lib/avisos';
import { supabase } from '../../lib/supabase';
import { fusoDoPais } from '../../lib/fuso';
import { propostaDataVencida } from '../../lib/turnos';
import { abrirNoSite, urlDoSite } from '../../lib/links-site';
import { cargoDaConta, podeEntregar, podeRegistrarNaoVeio, podeVerPedidos, veSoOsProprios } from '../../lib/permissoes-oficina';
import { carregarAgenda, carregarEquipe, type Equipe } from '../../lib/servico-api';
import {
  ORDEM_BLOCOS, blocoVisivel, blocosVazios, carrosDoHoje, chaveTituloBloco, hojeNaOficina, montarBlocos, quadrosDoDia, somaDias,
  type Bloco, type EventoHoje, type Filtro, type Item,
} from '../../lib/hoje-blocos';
import CartaoCarro from '../../components/oficina/CartaoCarro';
import FolhaChegou from '../../components/oficina/FolhaChegou';
import FolhaEtapa from '../../components/oficina/FolhaEtapa';
import FolhaEntregar from '../../components/oficina/FolhaEntregar';
import FolhaNaoVeio from '../../components/oficina/FolhaNaoVeio';
import SemRede, { FaixaSemRede } from '../../components/SemRede';
import { intlLocale } from '../../lib/intl';
import { comLimite } from '../../lib/rede';
import AvisosInicio from '../../components/AvisosInicio';

const ICONE: Record<string, string> = { atrasados: '⚠', prontos: '✔', chegam: '📥', chegaram: '✔', naOficina: '🔧', saem: '📤', proximos: '📅', entregues: '✔', naoVieram: '🚫' };

// Aba "Hoje" da oficina (P1 do ciclo completo, 28/11) - espelho de apps/web/src/app/[locale]/oficina/hoje/page.tsx:
// mesmos 9 blocos e pilulas de filtro (lib/hoje-blocos.ts, testado em scripts/teste-hoje.ts), dia ◀ ▶ no fuso
// da oficina, UM botao por carro e as folhas Chegou / Etapa / Entregar / Nao veio com as mesmas rotas do site.
// Mecanico ve so os carros dele; "Nao vieram" so a dona. Recarrega ao voltar a tela, ao chegar aviso e em tempo
// real (agenda, etapas, postos), como o useAgenda do site.
export default function HojeScreen() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { oficina, funcionario } = useAuth();
  const { chegou } = useAvisos();
  const cargo = cargoDaConta(funcionario);
  const pais = oficina?.pais ?? null;
  const [eventos, setEventos] = useState<EventoHoje[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [puxando, setPuxando] = useState(false);
  const [equipe, setEquipe] = useState<Equipe>({ funcionarios: [], boxes: [] });
  const [naoConfirmadas, setNaoConfirmadas] = useState<Set<string>>(new Set());
  const [pedidosEsperando, setPedidosEsperando] = useState<number | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const [dia, setDia] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('tudo');
  const [folha, setFolha] = useState<{ tipo: 'chegou' | 'etapa' | 'entregar' | 'naoVeio'; item: Item } | null>(null);
  const rolagem = useRef<ScrollView>(null);
  const yLista = useRef(0);

  useEffect(() => { const i = setInterval(() => setAgora(Date.now()), 60e3); return () => clearInterval(i); }, []);
  const hoje = hojeNaOficina(agora, pais);
  const diaVisto = dia || hoje;
  const ehHoje = diaVisto === hoje;

  const carregar = useCallback(async () => {
    if (!oficina) return;
    // I-44 (reteste 28/11): sem internet nenhum aviso aparecia - uma leitura que LANCA (em vez de devolver erro) ou que
    // nunca responde deixava o Promise.all preso. Agora qualquer falha ou 15 s sem resposta = faixa "sem conexao".
    let res: [EventoHoje[] | null, Equipe, any] | null = null;
    try {
      res = await comLimite(Promise.all([
        carregarAgenda(oficina.id),
        carregarEquipe(oficina.id),
        // pedidos com mudanca de data esperando o cliente (077): "Data nao confirmada" (useDatasNaoConfirmadas do site)
        supabase.from('orcamento_revisoes').select('solicitacao_id, nova_data_checkin, nova_hora, novo_turno').eq('oficina_id', oficina.id).eq('tipo', 'data').eq('status', 'pendente'),
      ]) as Promise<[EventoHoje[] | null, Equipe, any]>, 15000);
    } catch { res = null; }
    setPuxando(false);
    if (!res || !res[0]) { setFalhou(true); return; }
    const [evs, eq, revs] = res;
    setFalhou(false);
    setEventos(evs);
    setEquipe(eq);
    setNaoConfirmadas(new Set(((revs.data as any[]) || []).filter((r) => !propostaDataVencida(r, pais)).map((r) => r.solicitacao_id)));
    setAgora(Date.now());
    if (podeVerPedidos(cargo)) supabase.rpc('pedidos_para_responder').then(({ data }) => setPedidosEsperando((data as any)?.total ?? null));
  }, [oficina?.id, cargo, pais]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));
  useEffect(() => { if (chegou) carregar(); }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps
  // I-33 (reteste 28/11): de volta do segundo plano o Hoje ficava com os numeros velhos (o tempo real nao recebe
  // nada com o app no fundo); agora recarrega ao voltar
  useEffect(() => {
    const sub = AppState.addEventListener('change', (e) => { if (e === 'active') carregar(); });
    return () => sub.remove();
  }, [carregar]);
  // tempo real (052/057): varias mudancas seguidas viram uma recarga; nome do canal unico por montagem
  useEffect(() => {
    if (!oficina) return;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const recarregar = () => { if (espera) clearTimeout(espera); espera = setTimeout(() => { carregar(); }, 400); };
    const canal = supabase.channel(`hoje-app-${oficina.id}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agenda', filter: `oficina_id=eq.${oficina.id}` }, recarregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'manutencao_etapas' }, recarregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posto_ocupacoes', filter: `oficina_id=eq.${oficina.id}` }, recarregar)
      .subscribe();
    return () => { if (espera) clearTimeout(espera); supabase.removeChannel(canal); };
  }, [oficina?.id, carregar]); // eslint-disable-line react-hooks/exhaustive-deps

  const carros = useMemo(() => carrosDoHoje(eventos || [], veSoOsProprios(cargo) ? funcionario?.id || '__nenhum__' : null), [eventos, cargo, funcionario?.id]);
  const blocos = useMemo(() => montarBlocos(carros, eventos || [], { hoje, diaVisto, agora, pais, ehDono: podeRegistrarNaoVeio(cargo) }), [carros, eventos, hoje, diaVisto, agora, pais, cargo]);
  const quadros = quadrosDoDia(blocos, ehHoje);
  const fuso = fusoDoPais(pais);
  const fmt = useMemo(() => ({
    diaCurto: new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: fuso }),
    hora: new Intl.DateTimeFormat(intlLocale(i18n.language), { hour: '2-digit', minute: '2-digit', timeZone: fuso }),
  }), [i18n.language, fuso]);
  const fmtDiaLongo = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' }), [i18n.language]);

  const irParaDia = (d: string) => { setFiltro('tudo'); setDia(d === hoje ? null : d); rolagem.current?.scrollTo({ y: 0, animated: false }); };
  const escolherFiltro = (fl: Filtro) => { setFiltro(fl); if (fl !== 'tudo') setTimeout(() => rolagem.current?.scrollTo({ y: Math.max(0, yLista.current - 8), animated: true }), 50); };
  const fecharFolha = () => setFolha(null);
  const feito = () => { setFolha(null); carregar(); };

  if (eventos === null && falhou) return <View className="flex-1" style={{ paddingTop: insets.top }}><SemRede aoTentar={carregar} /></View>;
  if (eventos === null) return <View className="flex-1 items-center justify-center bg-gray-50"><ActivityIndicator color="#2563eb" /></View>;

  return (
    <View className="flex-1 bg-gray-50" style={{ paddingTop: insets.top }}>
      <ScrollView ref={rolagem} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={puxando} onRefresh={() => { setPuxando(true); carregar(); }} />} testID="tela-hoje">
        {falhou ? <View className="-mx-4"><FaixaSemRede aoTentar={carregar} /></View> : null}
        {/* dia ◀ ▶ */}
        <View className="flex-row items-center justify-between mb-3">
          <Pressable onPress={() => irParaDia(somaDias(diaVisto, -1))} accessibilityRole="button" accessibilityLabel={t('servico.diaAnterior')} testID="dia-anterior" className="min-w-[44px] min-h-[44px] items-center justify-center">
            <Text className="text-2xl text-gray-700">‹</Text>
          </Pressable>
          <View className="flex-1 items-center">
            <Text className="text-2xl font-bold text-gray-900" accessibilityRole="header" testID="titulo-dia">{ehHoje ? t('servico.titulo') : fmtDiaLongo.format(new Date(`${diaVisto}T12:00:00Z`))}</Text>
            {ehHoje ? <Text className="text-sm text-gray-500">{fmtDiaLongo.format(new Date(`${hoje}T12:00:00Z`))}</Text> : null}
          </View>
          <Pressable onPress={() => irParaDia(somaDias(diaVisto, 1))} accessibilityRole="button" accessibilityLabel={t('servico.proximoDia')} testID="proximo-dia" className="min-w-[44px] min-h-[44px] items-center justify-center">
            <Text className="text-2xl text-gray-700">›</Text>
          </Pressable>
        </View>
        {!ehHoje ? (
          <Pressable onPress={() => irParaDia(hoje)} accessibilityRole="button" testID="voltar-hoje" className="self-center mb-3 border border-gray-300 rounded-lg px-3 py-2">
            <Text className="text-sm text-gray-800">{t('servico.voltarHoje')}</Text>
          </Pressable>
        ) : null}
        {/* quem nao tem a aba Pedidos (mecanico) nao tinha onde ver os avisos (nota interna): os nao lidos aparecem aqui,
            com X e "Limpar todos", como no inicio da dona (reteste 28/11, B2 das mensagens) */}
        {!podeVerPedidos(cargo) ? <AvisosInicio max={3} /> : null}
        {/* "+ Carro sem pedido" (dona): P6 liga quando app/checkin-balcao.tsx existir */}

        {/* resumo do dia em pilulas: tocar filtra e desce ate a lista */}
        {quadros.length > 0 || (ehHoje && !!pedidosEsperando) ? (
          <View className="flex-row flex-wrap mb-3" style={{ gap: 8 }} accessibilityLabel={t('servico.painelDia')} testID="painel-dia">
            {quadros.map((q) => {
              const ativo = filtro === q.id;
              const txt = q.id === 'agora' ? t('servico.resumoAgora') : t(`servico.${chaveTituloBloco(q.id as Bloco, ehHoje)}`);
              return (
                <Pressable key={q.id} onPress={() => escolherFiltro(ativo ? 'tudo' : q.id)} accessibilityRole="button" accessibilityState={{ selected: ativo }} testID={q.id === 'agora' ? 'resumo-agora' : `filtro-${q.id}`}
                  className={`flex-row items-center rounded-full border px-3 min-h-[40px] ${ativo ? 'border-primary-600 bg-primary-600' : q.id === 'agora' ? 'border-primary-300 bg-primary-50' : 'border-gray-300 bg-white'}`} style={{ gap: 6 }}>
                  <Text className={`text-base font-bold ${ativo ? 'text-white' : q.id === 'atrasados' ? 'text-red-700' : 'text-gray-900'}`}>{q.n}</Text>
                  <Text className={`text-sm ${ativo ? 'text-white' : 'text-gray-700'}`}>{txt}</Text>
                </Pressable>
              );
            })}
            {ehHoje && !!pedidosEsperando && podeVerPedidos(cargo) ? (
              <Pressable onPress={() => router.navigate('/(oficina)')} accessibilityRole="button" testID="painel-pedidos" className="flex-row items-center rounded-full border border-sky-300 bg-sky-50 px-3 min-h-[40px]" style={{ gap: 6 }}>
                <Text className="text-base font-bold text-sky-900">{pedidosEsperando}</Text>
                <Text className="text-sm text-sky-900">{t('servico.pedidosEsperando')} ›</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {filtro !== 'tudo' ? (
          <Pressable onPress={() => setFiltro('tudo')} accessibilityRole="button" testID="filtro-tudo" className="self-start mb-3 py-1"><Text className="text-sm font-medium text-primary-700">✕ {t('servico.verTudo')}</Text></Pressable>
        ) : null}

        {blocosVazios(blocos) ? (
          <View className="bg-white rounded-xl border border-gray-200 items-center py-10 px-4" testID="hoje-vazio">
            <Text className="text-4xl mb-3">☕</Text>
            <Text className="text-gray-700 text-center mb-4">{ehHoje ? t('servico.vazioHoje') : t('servico.vazioDia')}</Text>
            {podeVerPedidos(cargo) ? (
              <Pressable onPress={() => router.navigate('/(oficina)')} accessibilityRole="button" className="border border-gray-300 rounded-xl px-4 py-2"><Text className="text-gray-800">{t('servico.verPedidos')}</Text></Pressable>
            ) : null}
          </View>
        ) : null}

        <View onLayout={(e) => { yLista.current = e.nativeEvent.layout.y; }} />
        {ORDEM_BLOCOS.filter((id) => blocos[id].length > 0 && blocoVisivel(filtro, id)).map((id) => (
          <View key={id} className="mb-5" testID={`bloco-${id}`}>
            <Text className="text-lg font-semibold text-gray-900 mb-2" accessibilityRole="header">
              {ICONE[id]} {t(`servico.${chaveTituloBloco(id, ehHoje)}`)} <Text className="text-gray-500 font-normal">({blocos[id].length})</Text>
            </Text>
            <View style={{ gap: 12 }}>
              {blocos[id].map((item) => (
                <CartaoCarro key={`${id}-${item.ev.id}`} bloco={id} item={item} agora={agora} pais={pais} fmt={fmt} oficinaId={oficina!.id}
                  podeEntregar={podeEntregar(cargo)} podeVerPedidos={podeVerPedidos(cargo)} podeNaoVeio={podeRegistrarNaoVeio(cargo)}
                  naoConfirmada={!!item.ev.solicitacao_id && item.ev.status === 'agendado' && naoConfirmadas.has(item.ev.solicitacao_id)}
                  aoAcao={(tipo, it) => setFolha({ tipo, item: it })} />
              ))}
            </View>
          </View>
        ))}

        {/* Quadro (mecanicos x postos x 14 dias), Mes e reservas de posto ficam no site */}
        <Pressable onPress={() => abrirNoSite(urlDoSite(i18n.language, '/oficina/agenda?vista=quadro'))} accessibilityRole="link" testID="ver-no-quadro" className="mt-2 self-start py-2">
          <Text className="text-primary-700">{t('servico.verNoQuadro')} ›</Text>
        </Pressable>
      </ScrollView>

      <FolhaChegou ev={folha?.tipo === 'chegou' ? folha.item.ev : null} aberto={folha?.tipo === 'chegou'} equipe={equipe} cargo={cargo} pais={pais} aoFechar={fecharFolha} aoFeito={feito} />
      <FolhaEtapa ev={folha?.tipo === 'etapa' ? folha.item.ev : null} aberto={folha?.tipo === 'etapa'} aoFechar={fecharFolha} aoFeito={feito} />
      <FolhaEntregar ev={folha?.tipo === 'entregar' ? folha.item.ev : null} aberto={folha?.tipo === 'entregar'} aoFechar={fecharFolha} aoFeito={feito} />
      <FolhaNaoVeio ev={folha?.tipo === 'naoVeio' ? folha.item.ev : null} aberto={folha?.tipo === 'naoVeio'} aoFechar={fecharFolha} aoFeito={feito} />
    </View>
  );
}
