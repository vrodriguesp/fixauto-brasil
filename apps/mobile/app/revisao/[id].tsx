import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLocalSearchParams, router, useNavigation, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { formatCurrency, currencyForCountry } from '@fixauto/shared';
import { useAuth } from '../../lib/auth-context';
import { useAvisos } from '../../lib/avisos';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/api';
import { mensagemErroPosAceite } from '../../lib/erro-pos-aceite';
import { confirmar } from '../../lib/confirmar';
import { lerValor } from '../../lib/valor';
import { FOLGA_TECLADO } from '../../lib/folga-teclado';
import { cargoDaConta, podeRevisar } from '../../lib/permissoes-oficina';
import { TIPOS_ITEM } from '../../lib/orcamento-form';
import { formatarJanela, horaCurta, LEGADO, propostaDataVencida, semQuebra, type ContextoOficina } from '../../lib/turnos';
import { estadoItem, itensRemovidos, itensDaRevisao, totalDaRevisao, validarRevisao, type ItemRevisao } from '../../lib/pos-aceite';
import RolagemTeclado from '../../components/RolagemTeclado';
import FolhaMudarData from '../../components/oficina/FolhaMudarData';
import { intlLocale } from '../../lib/intl';
import SoOficina from '../../components/oficina/SoOficina';
import TextoLongo from '../../components/TextoLongo';

// Revisar o orcamento ACEITO (P2, 28/11; id = orcamento.id) - mesma tela do site (oficina/orcamento/[id] com o
// orcamento aceito) e mesmas rotas:
//  - antes do check-in a oficina escolhe O QUE muda: a data (FolhaMudarData -> /api/orcamento-revisao/data) ou
//    itens/valor; depois do check-in so itens/valor;
//  - itens/valor = PROPOSTA (POST /api/orcamento-revisao): o valor so muda se o cliente aprovar; 1 pendente por vez
//    (409 REVISAO_PENDENTE), servico encerrado (409 SERVICO_ENCERRADO), sem agenda aberta (409 NAO_EM_SERVICO),
//    mesmo valor (400 REVISAO_SEM_MUDANCA);
//  - proposta esperando o cliente: so o aviso + conversa (proposta de data cujo inicio passou = vencida, nao prende);
//  - a ultima revisao de valor aprovada aparece (recusar encerra o servico: a tela cai em "pedido cancelado").
// Depois de enviar: tela de "enviado"; Voltar nunca reabre o formulario (ao reabrir, a tela le "aguardando").
type Orc = { id: string; status: string; valor_total: number; prazo_dias: number | null; solicitacao_id: string; oficina_id: string; itens: ItemRevisao[] };
type Rev = { tipo: string | null; status: string; valor_anterior: number; valor_novo: number; nova_data_checkin: string | null; nova_hora: string | null; nova_hora_fim: string | null; novo_turno: string | null; created_at: string };
type Agenda = { id: string; status: string; data_inicio: string; checkin_ate: string | null; checkin_em: string | null };
const VAZIO: ItemRevisao = { descricao: '', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 0 };

function RevisaoOrcamento() {
  const { t, i18n } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, oficina, funcionario } = useAuth();
  const { chegou } = useAvisos();
  const pais = oficina?.pais ?? null;
  const moeda = currencyForCountry(pais);
  const fmt = (v: number) => formatCurrency(Number(v) || 0, moeda, i18n.language);
  const [orc, setOrc] = useState<Orc | null | undefined>(undefined);
  const [sol, setSol] = useState<{ id: string; status: string; preferencia_horario: unknown } | null>(null);
  const [agenda, setAgenda] = useState<Agenda | null>(null);
  const [ctx, setCtx] = useState<ContextoOficina | null>(null);
  const [pendente, setPendente] = useState<Rev | null>(null);
  const [propostaPassou, setPropostaPassou] = useState(false);
  const [decidida, setDecidida] = useState<Rev | null>(null);
  const [escolha, setEscolha] = useState<'data' | 'valor' | null>(null);
  const [itens, setItens] = useState<ItemRevisao[]>([VAZIO]);
  const [valores, setValores] = useState<string[]>(['']);
  const [prazoDias, setPrazoDias] = useState(1);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState<'' | 'valor' | 'dataPedida' | 'dataCombinada'>('');
  const preenchido = useRef(false);
  const travado = useRef(false);
  const rolagem = useRef<KeyboardAwareScrollViewRef>(null);

  const carregar = useCallback(async () => {
    if (!id || !oficina) return;
    const { data: o, error } = await supabase.from('orcamentos').select('id, status, valor_total, prazo_dias, solicitacao_id, oficina_id, itens:orcamento_itens(descricao, tipo, quantidade, valor_unitario)').eq('id', id).maybeSingle();
    if (error) return; // sem rede: mantem o que havia
    if (!o || (o as any).oficina_id !== oficina.id) { setOrc(null); return; }
    const [{ data: s }, { data: ag }, { data: of }, { data: revs }] = await Promise.all([
      supabase.from('solicitacoes').select('id, status, preferencia_horario').eq('id', (o as any).solicitacao_id).maybeSingle(),
      supabase.from('agenda').select('id, status, data_inicio, checkin_ate, checkin_em').eq('solicitacao_id', (o as any).solicitacao_id).eq('oficina_id', oficina.id).in('status', ['agendado', 'em_andamento']).limit(1).maybeSingle(),
      supabase.from('oficinas').select('horario_funcionamento, recepcao_inicio, recepcao_fim, almoco_inicio, almoco_fim').eq('id', oficina.id).maybeSingle(),
      supabase.from('orcamento_revisoes').select('tipo, status, valor_anterior, valor_novo, nova_data_checkin, nova_hora, nova_hora_fim, novo_turno, created_at').eq('orcamento_id', id).order('created_at', { ascending: false }).limit(10),
    ]);
    const lista = (revs as Rev[]) || [];
    const pend = lista.find((r) => r.status === 'pendente') || null;
    const vencida = !!pend && pend.tipo === 'data' && propostaDataVencida(pend, pais);
    setPropostaPassou(vencida);
    setPendente(vencida ? null : pend);
    // recusar uma revisao de valor encerra o servico (status 'retirada', pedido cancelado): so a aprovada aparece aqui
    setDecidida(lista.find((r) => (r.tipo || 'valor') !== 'data' && r.status === 'aprovada') || null);
    setSol((s as any) || null);
    setAgenda((ag as Agenda) || null);
    setCtx(of ? { horario: (of as any).horario_funcionamento, recepcao_inicio: (of as any).recepcao_inicio, recepcao_fim: (of as any).recepcao_fim, almoco_inicio: (of as any).almoco_inicio, almoco_fim: (of as any).almoco_fim } : {});
    setOrc(o as Orc);
    // formulario comeca com os itens do orcamento aceito (como o site); so na 1a leitura - nao apaga o que foi digitado
    if (!preenchido.current) {
      preenchido.current = true;
      const its = ((o as any).itens || []).map((i: any) => ({ descricao: i.descricao || '', tipo: i.tipo || 'outro', quantidade: Number(i.quantidade) || 1, valor_unitario: Number(i.valor_unitario) || 0 }));
      if (its.length) { setItens(its); setValores(its.map((i: ItemRevisao) => String(i.valor_unitario).replace('.', ','))); }
      setPrazoDias(Number((o as any).prazo_dias) || 1);
    }
  }, [id, oficina?.id, pais]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));
  useEffect(() => { if (chegou) carregar(); }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps

  // voltar com algo digitado pergunta antes de perder; depois de enviar (ou sessao encerrada) nao pergunta
  const navigation = useNavigation();
  const sujo = useRef(false);
  sujo.current = !enviado && !!orc && (motivo.trim().length > 0 || JSON.stringify(itensDaRevisao(itens)) !== JSON.stringify(itensDaRevisao(orc.itens || [])));
  const logado = useRef(!!user); logado.current = !!user;
  const saiu = useRef(false);
  useEffect(() => {
    const sub = (navigation as any).addListener('beforeRemove', (e: any) => {
      if (!logado.current || saiu.current || !sujo.current) return;
      e.preventDefault();
      confirmar(t('posAceite.descartarTitulo'), t('posAceite.descartarTexto'), [
        { text: t('common.cancelar'), style: 'cancel' },
        { text: t('oficina.descartar'), style: 'destructive', onPress: () => { saiu.current = true; (navigation as any).dispatch(e.data.action); } },
      ]);
    });
    return sub;
  }, [navigation, t]);

  const originais = useMemo(() => (orc?.itens || []).map((i) => ({ ...i, quantidade: Number(i.quantidade), valor_unitario: Number(i.valor_unitario) })), [orc]);
  const voltarAoPedido = () => {
    saiu.current = true;
    if (router.canGoBack()) router.back(); else if (orc) router.replace(`/pedido-oficina/${orc.solicitacao_id}`);
  };
  const abrirConversa = () => { if (orc && oficina) router.push({ pathname: '/conversa/[id]', params: { id: orc.solicitacao_id, oficina: oficina.id } }); };

  const Mensagem = ({ texto, testID, conversa = false, icone = 'information-circle-outline' }: { texto: string; testID: string; conversa?: boolean; icone?: any }) => (
    <View className="flex-1 bg-gray-50 items-center justify-center px-6" testID={testID}>
      <Ionicons name={icone} size={44} color={icone === 'checkmark-circle' ? '#16a34a' : '#6b7280'} />
      <Text className="text-gray-800 text-center mt-3 mb-5" accessibilityRole="alert">{texto}</Text>
      {conversa ? (
        <Pressable onPress={abrirConversa} accessibilityRole="button" testID="revisao-conversa" className="bg-primary-600 rounded-xl px-5 min-h-[48px] justify-center mb-2 self-stretch items-center">
          <Text className="text-white font-semibold">{t('posAceite.md_abrirConversa')}</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={voltarAoPedido} accessibilityRole="button" testID="revisao-voltar" className="border border-primary-600 rounded-xl px-5 min-h-[48px] justify-center self-stretch items-center">
        <Text className="text-primary-700 font-semibold">{t('posAceite.voltarPedido')}</Text>
      </Pressable>
    </View>
  );

  if (orc === undefined) return <View className="flex-1 items-center justify-center bg-gray-50"><ActivityIndicator /></View>;
  if (orc === null) return <Mensagem texto={t('oficina.pedidoNaoEncontrado')} testID="revisao-nao-encontrada" />;
  if (!podeRevisar(cargoDaConta(funcionario))) return <Mensagem texto={t('posAceite.semPermissao')} testID="revisao-sem-permissao" />;
  if (enviado === 'valor') return <Mensagem texto={`${t('posAceite.rv_revisaoEnviadaTitulo')}. ${t('posAceite.rv_revisaoEnviadaTexto')}`} testID="revisao-enviada" conversa icone="checkmark-circle" />;
  if (enviado) return <Mensagem texto={t(enviado === 'dataCombinada' ? 'posAceite.md_feitoCombinado' : 'posAceite.md_feitoPedido')} testID="nova-data-enviada" conversa icone="checkmark-circle" />;
  const st = sol?.status;
  if (st === 'concluida' || st === 'cancelada' || st === 'expirada') {
    return <Mensagem texto={t(st === 'concluida' ? 'posAceite.rv_orcamentoFechadoEntregue' : st === 'expirada' ? 'posAceite.rv_orcamentoFechadoExpirado' : 'posAceite.rv_orcamentoFechadoCancelado')} testID="orcamento-encerrado" />;
  }
  if (orc.status !== 'aceito') return <Mensagem texto={t('posAceite.erro_ORCAMENTO_INDISPONIVEL')} testID="revisao-nao-aceito" />;
  if (pendente) {
    const quando = pendente.tipo === 'data'
      ? semQuebra(`${new Date(`${String(pendente.nova_data_checkin).slice(0, 10)}T12:00:00Z`).toLocaleDateString(intlLocale(i18n.language), { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' })}, ${formatarJanela(pendente.nova_hora ? { inicio: horaCurta(pendente.nova_hora), fim: horaCurta(pendente.nova_hora_fim || pendente.nova_hora) } : LEGADO[pendente.novo_turno === 'tarde' ? 'tarde' : 'manha'])}`)
      : '';
    return <Mensagem texto={pendente.tipo === 'data' ? t('posAceite.md_propostaPendente', { quando }) : t('posAceite.rv_revisaoAguardandoCliente', { valor: fmt(pendente.valor_novo) })} testID="revisao-aguardando" conversa icone="time-outline" />;
  }
  if (!agenda) return <Mensagem texto={t('posAceite.erro_NAO_EM_SERVICO')} testID="revisao-sem-agenda" />;

  const antesDaChegada = agenda.status === 'agendado' && !agenda.checkin_em;
  const mostraForm = !antesDaChegada || escolha === 'valor';
  const total = totalDaRevisao(itens);
  const removidos = itensRemovidos(itensDaRevisao(itens), originais);
  const mudarItem = (i: number, p: Partial<ItemRevisao>) => setItens((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const mudarValor = (i: number, txt: string) => { setValores((l) => l.map((v, j) => (j === i ? txt : v))); mudarItem(i, { valor_unitario: lerValor(txt) ?? 0 }); };
  const valorInvalido = (i: number) => (valores[i] ?? '').trim() !== '' && lerValor(valores[i]) === null;

  const enviar = async () => {
    Keyboard.dismiss();
    if (travado.current) return;
    setErro('');
    if (valores.some((_, i) => valorInvalido(i))) { setErro(t('oficina.valorInvalido')); return; }
    const e = validarRevisao(itens, motivo, Number(orc.valor_total));
    if (e) { setErro(e === 'semItem' ? t('oficina.erroItemValor') : e === 'motivoCurto' ? t('posAceite.rv_motivoRevisaoObrigatorio') : t('posAceite.erro_REVISAO_SEM_MUDANCA')); return; }
    travado.current = true; setEnviando(true);
    try {
      await apiFetch('/api/orcamento-revisao', { method: 'POST', body: JSON.stringify({ orcamentoId: orc.id, motivo: motivo.trim(), prazoDias, itens: itensDaRevisao(itens) }) });
      saiu.current = true;
      setEnviado('valor');
    } catch (err) {
      setErro(mensagemErroPosAceite(err));
      travado.current = false;
      carregar();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <RolagemTeclado ref={rolagem} bottomOffset={FOLGA_TECLADO} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <View testID="revisao-tela">
        {decidida ? (
          <Text className="text-sm text-gray-700 bg-white border border-gray-200 rounded-lg p-2 mb-3" testID={`revisao-decidida-${decidida.status}`}>
            {t('posAceite.ultimaAprovada', { de: fmt(decidida.valor_anterior), para: fmt(decidida.valor_novo) })}
          </Text>
        ) : null}
        {propostaPassou && escolha !== 'valor' ? <Text className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" testID="proposta-passou">{t('posAceite.md_propostaPassou')}</Text> : null}

        {antesDaChegada && escolha === null ? (
          <View testID="escolha-mudanca">
            <Text className="text-lg font-semibold text-gray-900">{t('posAceite.md_escolhaTitulo')}</Text>
            <Text className="text-sm text-gray-600 mt-1 mb-3">{t('posAceite.md_escolhaTexto')}</Text>
            {(['data', 'valor'] as const).map((op) => (
              <Pressable key={op} onPress={() => setEscolha(op)} accessibilityRole="button" testID={op === 'data' ? 'opcao-mudar-data' : 'opcao-mudar-valor'}
                className="bg-white rounded-xl border-2 border-gray-100 p-4 mb-3">
                <Text className="text-base font-semibold text-gray-900">{op === 'data' ? '📅 ' : '🧾 '}{t(op === 'data' ? 'posAceite.md_opcaoData' : 'posAceite.md_opcaoValor')}</Text>
                <Text className="text-sm text-gray-600 mt-1">{t(op === 'data' ? 'posAceite.md_opcaoDataTexto' : 'posAceite.md_opcaoValorTexto')}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {antesDaChegada && escolha !== null ? (
          <Pressable onPress={() => { setEscolha(null); setErro(''); }} accessibilityRole="button" testID="escolher-outra" className="mb-2 self-start py-2">
            <Text className="text-sm font-medium text-primary-700">← {t('posAceite.md_escolherOutra')}</Text>
          </Pressable>
        ) : null}

        {antesDaChegada && escolha === 'data' ? (
          <FolhaMudarData orcamentoId={orc.id} agenda={agenda} ctx={ctx} pais={pais} preferencia={sol?.preferencia_horario}
            aoFechar={() => setEscolha(null)} aoFeito={(aplicada) => { saiu.current = true; setEnviado(aplicada ? 'dataCombinada' : 'dataPedida'); }} />
        ) : null}

        {mostraForm ? (
          <View testID="form-revisao">
            <Text className="text-lg font-semibold text-gray-900 mb-1">{t('posAceite.rv_proporRevisaoTitulo')}</Text>
            <Text className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-3">{t('fixApp.revisaoTexto')}</Text>

            <Text className="text-base font-semibold text-gray-900 mb-2">{t('oficina.itensOrcamento')}</Text>
            {itens.map((it, i) => {
              const est = estadoItem(it, originais);
              return (
                <View key={i} className="bg-white rounded-xl border border-gray-200 p-3 mb-2" testID={`rv-item-${i}`}>
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2">
                      <Text className="text-xs font-semibold text-gray-500">{t('oficina.itemNumero', { numero: i + 1 })}</Text>
                      {est ? <Text className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${est === 'novo' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`} testID={`rv-item-${i}-${est}`}>{t(est === 'novo' ? 'posAceite.md_itemNovo' : 'posAceite.md_itemAlterado')}</Text> : null}
                    </View>
                    {itens.length > 1 ? <Pressable onPress={() => { setItens((l) => l.filter((_, j) => j !== i)); setValores((l) => l.filter((_, j) => j !== i)); }} accessibilityRole="button" accessibilityLabel={t('oficina.remover')} hitSlop={8} testID={`rv-item-remover-${i}`}><Ionicons name="trash-outline" size={18} color="#6b7280" /></Pressable> : null}
                  </View>
                  <TextInput value={it.descricao} onChangeText={(x) => mudarItem(i, { descricao: x })} placeholder={t('oficina.placeholderDescricaoItem')} testID={`rv-item-desc-${i}`} maxLength={200}
                    className="border border-gray-300 rounded-lg px-3 py-2 text-[16px] mt-2" />
                  <View className="flex-row flex-wrap gap-1.5 mt-2">
                    {TIPOS_ITEM.map((tp) => (
                      <Pressable key={tp} onPress={() => mudarItem(i, { tipo: tp })} accessibilityRole="button" accessibilityState={{ selected: it.tipo === tp }}
                        className={`px-3 py-1.5 rounded-full border ${it.tipo === tp ? 'bg-primary-600 border-primary-600' : 'border-gray-300 bg-white'}`}>
                        <Text className={`text-xs font-medium ${it.tipo === tp ? 'text-white' : 'text-gray-700'}`}>{t(`oficina.tipoItem_${tp}`)}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View className="flex-row gap-2 mt-2">
                    <View className="flex-[2]">
                      <Text className="text-xs text-gray-500 mb-1">{t('oficina.valorUnitario', { moeda })}</Text>
                      <TextInput value={valores[i] ?? ''} onChangeText={(x) => mudarValor(i, x)} keyboardType="decimal-pad" placeholder="0" testID={`rv-item-valor-${i}`}
                        className={`border rounded-lg px-3 py-2 text-[16px] ${valorInvalido(i) ? 'border-red-400' : 'border-gray-300'}`} />
                      {valorInvalido(i) ? <Text accessibilityRole="alert" className="text-xs text-red-700 mt-1">{t('oficina.valorInvalido')}</Text> : null}
                    </View>
                    <View className="flex-1">
                      <Text className="text-xs text-gray-500 mb-1">{t('posAceite.quantidade')}</Text>
                      <View className="flex-row items-center border border-gray-300 rounded-lg">
                        <Pressable onPress={() => mudarItem(i, { quantidade: Math.max(1, it.quantidade - 1) })} accessibilityRole="button" accessibilityLabel="−" className="px-3 py-2"><Text className="text-lg text-gray-700">−</Text></Pressable>
                        <Text className="flex-1 text-center text-[16px]" testID={`rv-item-qtd-${i}`}>{it.quantidade}</Text>
                        <Pressable onPress={() => mudarItem(i, { quantidade: Math.min(999, it.quantidade + 1) })} accessibilityRole="button" accessibilityLabel="+" className="px-3 py-2"><Text className="text-lg text-gray-700">+</Text></Pressable>
                      </View>
                    </View>
                  </View>
                </View>
              );
            })}
            <Pressable onPress={() => { setItens((l) => [...l, VAZIO]); setValores((l) => [...l, '']); }} accessibilityRole="button" testID="rv-adicionar-item" className="self-start py-2 px-1 mb-2">
              <Text className="text-primary-700 font-medium">{t('oficina.adicionarItem')}</Text>
            </Pressable>
            {removidos.length ? <Text className="text-sm text-red-800 bg-red-50 rounded-lg p-2 mb-2" testID="rv-removidos">{t('posAceite.md_itensRemovidos', { lista: removidos.map((r) => r.descricao).join(', ') })}</Text> : null}
            <View className="bg-white rounded-xl border border-gray-200 p-3 mb-4">
              <Text className="text-lg font-bold text-gray-900" testID="rv-total">{t('posAceite.totalDePara', { de: fmt(orc.valor_total), para: fmt(total) })}</Text>
            </View>

            <Text className="text-base font-semibold text-gray-900 mb-2">{t('posAceite.rv_prazoTotalDias')}</Text>
            <View className="flex-row items-center bg-white border border-gray-300 rounded-xl self-start mb-4">
              <Pressable onPress={() => setPrazoDias((p) => Math.max(1, p - 1))} accessibilityRole="button" accessibilityLabel="−" className="px-4 py-2"><Text className="text-xl text-gray-700">−</Text></Pressable>
              <Text className="text-[16px] font-semibold min-w-[90px] text-center" testID="rv-prazo">{prazoDias === 1 ? t('oficina.dia_um') : t('oficina.dias', { d: prazoDias })}</Text>
              <Pressable onPress={() => setPrazoDias((p) => Math.min(365, p + 1))} accessibilityRole="button" accessibilityLabel="+" className="px-4 py-2"><Text className="text-xl text-gray-700">+</Text></Pressable>
            </View>

            <Text className="text-sm font-medium text-gray-800 mb-1">{t('posAceite.rv_motivoRevisao')}</Text>
            <TextoLongo value={motivo} onChangeText={setMotivo} placeholder={t('posAceite.rv_motivoRevisaoPlaceholder')} multiline maxLength={1000} testID="rv-motivo"
              className="border border-gray-300 rounded-lg px-3 py-2 text-[16px] bg-white min-h-[72px] mb-3" textAlignVertical="top" />

            {erro ? <Text accessibilityRole="alert" className="text-sm text-red-700 bg-red-50 rounded-lg p-2 mb-3" testID="rv-erro">{erro}</Text> : null}
            <Pressable onPress={enviar} disabled={enviando} accessibilityRole="button" testID="rv-enviar"
              className="bg-primary-600 rounded-xl min-h-[52px] items-center justify-center px-3" style={{ opacity: enviando ? 0.6 : 1 }}>
              {enviando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold text-base text-center">{t('posAceite.rv_enviarRevisao')} · {fmt(total)}</Text>}
            </Pressable>
          </View>
        ) : null}
      </View>
    </RolagemTeclado>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function RevisaoOrcamentoRota() {
  return <SoOficina cargos={['dona', 'admin']}><RevisaoOrcamento /></SoOficina>;
}
