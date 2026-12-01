import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, TextInput, Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLocalSearchParams, router, Stack, useNavigation, Redirect } from 'expo-router';
import { confirmar } from '../../lib/confirmar';
import SemRede from '../../components/SemRede';
import RolagemTeclado from '../../components/RolagemTeclado';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { FOLGA_TECLADO } from '../../lib/folga-teclado';
import PreferenciaMotorista from '../../components/PreferenciaMotorista';
import SeletorDatas, { type LinhaSeletor } from '../../components/oficina/SeletorDatas';
import { lerValor } from '../../lib/valor';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrency, currencyForCountry, acaoEtiquetaIA, etiquetasMarcadas, temPreco, linhaIASemPreco, semLinhasIASemPreco, linhaInicialIntocada } from '@fixauto/shared';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/api';
import { limparDescricao } from '../../lib/texto';
import { rotuloTipoOficina } from '../../lib/rotulo-pedido';
import { TextoTraduzido } from '../../lib/traducao';
import { hojeLocal, somarDias, janelaAindaVale, janelaDoSlot, maiorData, validadeSugerida, type ContextoOficina } from '../../lib/turnos';
import { ResumoIA } from '../../components/oficina/AnaliseIA';
import ImportarOrcamento from '../../components/oficina/ImportarOrcamento';
import SemPermissaoEquipe from '../../components/oficina/SemPermissaoEquipe';
import { cargoDaConta, podeVerPedidos } from '../../lib/permissoes-oficina';
import { aplicarDocumento, valorParaCampo, type DocumentoLido } from '../../lib/ia';
import { validarOrcamento, validadeMinima, itensParaGravar, slotsParaGravar, observacoesComComissao, percentualComissao, totalDosItens, TIPOS_ITEM, type ItemForm, type SlotForm, type ErrosForm } from '../../lib/orcamento-form';
import { intlLocale } from '../../lib/intl';
import SoOficina from '../../components/oficina/SoOficina';
import TextoLongo from '../../components/TextoLongo';

const PRAZO_PADRAO_DIAS = 1;
const GARANTIAS = [0, 30, 90, 180, 365, 730];
// volta a caixa que ja esta por baixo (anchor (tabs)): replace empilhava uma 2a caixa e o Voltar caia no detalhe (e2e 28/11)
const irParaCaixa = (aba: string) => {
  const destino = { pathname: '/(oficina)', params: { aba } } as any;
  if (typeof (router as any).dismissTo === 'function') (router as any).dismissTo(destino); else router.replace(destino);
};
const MAX_DATAS = 5;
const DIAS_NO_SELETOR = 21;

// Formulario de orcamento da OFICINA no app (27/11): mesmas regras e gravacao do site
// (apps/web/src/app/[locale]/oficina/orcamento/[id]/page.tsx + hooks/use-orcamentos.ts). Novo orcamento ou
// alteracao de um enviado/recusado/vencido. Revisao de orcamento ACEITO fica no site (v2).
function OrcamentoScreen() {
  const { t, i18n } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, oficina, funcionario } = useAuth();
  const logado = useRef(!!user);
  logado.current = !!user;
  const [sol, setSol] = useState<any | null | undefined>(undefined);
  const [horario, setHorario] = useState<ContextoOficina | null>(null);
  const [comissao, setComissao] = useState<{ taxa?: number; tipo?: string; valorFixo?: number } | null>(null);
  const [itens, setItens] = useState<ItemForm[]>([{ descricao: '', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 0 }]);
  const [valores, setValores] = useState<string[]>(['']);
  const [prazoDias, setPrazoDias] = useState(PRAZO_PADRAO_DIAS);
  const [garantia, setGarantia] = useState<number | null>(null);
  const [observacoes, setObservacoes] = useState('');
  const [slots, setSlots] = useState<SlotForm[]>([]);
  const [validade, setValidade] = useState('');
  const [erros, setErros] = useState<ErrosForm | null>(null);
  const [erroEnvio, setErroEnvio] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState<false | 'ok' | 'sem_aviso'>(false);
  const [semRede, setSemRede] = useState(false);
  const [erroAviso, setErroAviso] = useState('');
  // o que veio do banco (para saber se a alteracao mudou algo - sem mudanca nao avisa o cliente; A3-c)
  const inicial = useRef<string>('');
  const retrato = (lista: ItemForm[] = itens) => JSON.stringify({ itens: lista.map((i) => [i.descricao.trim(), i.tipo, i.quantidade, i.valor_unitario]), prazoDias, garantia, observacoes: observacoes.trim(), slots, validade });
  // formulario longo (descricao, valor, observacoes no fim): rola para o campo ficar acima do teclado (28/11)
  const rolagem = useRef<KeyboardAwareScrollViewRef>(null);
  // voltar com algo preenchido pergunta antes de perder (M1); depois de enviar nao pergunta
  const navigation = useNavigation();
  const saiuSemPerguntar = useRef(false);
  const retratoRef = useRef('');
  useEffect(() => {
    const sub = (navigation as any).addListener('beforeRemove', (e: any) => {
      // sessao encerrada (redirecionamento forcado para o login): nunca segura
      if (!logado.current || saiuSemPerguntar.current || inicial.current === 'carregando' || retratoRef.current === inicial.current) return;
      e.preventDefault();
      confirmar(t('oficina.descartarTitulo'), t('oficina.descartarTexto'), [
        { text: t('common.cancelar'), style: 'cancel' },
        { text: t('oficina.descartar'), style: 'destructive', onPress: () => { saiuSemPerguntar.current = true; (navigation as any).dispatch(e.data.action); } },
      ]);
    });
    return sub;
  }, [navigation, t]);

  const pais = oficina?.pais ?? null;
  const moeda = currencyForCountry(pais);
  const meu = useMemo(() => (sol?.orcamentos || []).find((o: any) => o.oficina_id === oficina?.id), [sol, oficina?.id]);

  // pedido + meu orcamento (para alterar) + horario da oficina (dias fechados, faixas) + taxa de comissao
  // mecanico: nem le o pedido/precos (B6 28/11: o /r/ e avisos traziam o mecanico ate aqui)
  const semAcesso = !!oficina && !podeVerPedidos(cargoDaConta(funcionario));
  const carregar = useCallback(async () => {
    if (!id || !oficina || semAcesso) return;
    const [{ data, error }, { data: of }] = await Promise.all([
      supabase.from('solicitacoes').select('id, numero, status, tipo, descricao, created_at, urgencia, preferencia_horario, veiculo:veiculos(fipe_marca, fipe_modelo, fipe_ano, placa), orcamentos(*, itens:orcamento_itens(*), disponibilidade:orcamento_disponibilidade!orcamento_disponibilidade_orcamento_id_fkey(*))').eq('id', id).maybeSingle(),
      supabase.from('oficinas').select('horario_funcionamento, recepcao_inicio, recepcao_fim, almoco_inicio, almoco_fim').eq('id', oficina.id).maybeSingle(),
    ]);
    // erro de leitura (sem rede) nao e "pedido nao encontrado": mantem o que havia e oferece tentar de novo (M6)
    if (error) { setSemRede(true); if (sol === undefined) setSol(undefined); return; }
    setSemRede(false);
    setSol(data || null);
    if (of) setHorario({ horario: (of as any).horario_funcionamento, recepcao_inicio: (of as any).recepcao_inicio, recepcao_fim: (of as any).recepcao_fim, almoco_inicio: (of as any).almoco_inicio, almoco_fim: (of as any).almoco_fim });
    // taxa real da oficina (so a dona le; funcionario fica com os 10% padrao, igual ao site)
    apiFetch(`/api/comissao-atual?oficinaId=${oficina.id}`, { method: 'GET' }).then((c) => setComissao(c)).catch(() => {});
    inicial.current = 'carregando';
    const existente = ((data as any)?.orcamentos || []).find((o: any) => o.oficina_id === oficina.id);
    if (existente && existente.status !== 'aceito') {
      const its: ItemForm[] = (existente.itens || []).map((i: any) => ({ descricao: i.descricao || '', tipo: i.tipo || 'mao_de_obra', quantidade: Number(i.quantidade) || 1, valor_unitario: Number(i.valor_unitario) || 0 }));
      if (its.length) { setItens(its); setValores(its.map((i) => String(i.valor_unitario || ''))); }
      setPrazoDias(Number(existente.prazo_dias) || PRAZO_PADRAO_DIAS);
      setGarantia(existente.garantia_dias ?? null);
      setObservacoes(limparDescricao(existente.observacoes));
      // validade gravada volta no formulario (antes a sugestao recomecava e a alteracao sem mudar nada parecia mudanca)
      if (existente.validade) { setValidade(String(existente.validade).slice(0, 10)); validadeManual.current = true; }
      // datas antigas que ja passaram saem (a validacao recusaria); validade recomeca
      const agora = new Date();
      setSlots((existente.disponibilidade || []).map((d: any) => ({ data: d.data_checkin, ...janelaDoSlot(d) })).map((s: any) => ({ data: s.data, hora_inicio: s.inicio, hora_fim: s.fim })).filter((s: SlotForm) => janelaAindaVale(s.data, { inicio: s.hora_inicio, fim: s.hora_fim }, agora, pais)));
    }
  }, [id, oficina?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { carregar(); }, [carregar]);

  retratoRef.current = sol ? retrato() : '';
  // retrato inicial so com a validade ja definida (gravada, ou sugerida no pedido novo)
  useEffect(() => { if (sol && inicial.current === 'carregando' && (meu || validade)) inicial.current = retrato(); }, [sol, horario, validade]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = totalDosItens(itens);
  const pct = percentualComissao(total, comissao);
  const datasVisiveis = sol?.status !== 'em_andamento';
  const hoje = hojeLocal(new Date(), pais);
  const ultimaValida = maiorData(slots.filter((s) => janelaAindaVale(s.data, { inicio: s.hora_inicio, fim: s.hora_fim }, new Date(), pais)).map((s) => s.data));
  const sugestaoValidade = validadeSugerida(ultimaValida, horario?.horario);
  const minValidade = validadeMinima(slots, pais);
  const opcoesValidade = useMemo(() => {
    const base = ultimaValida || hoje;
    const lista = [sugestaoValidade, somarDias(base, 14), somarDias(base, 30)].filter((d, i, a) => d && d >= minValidade && a.indexOf(d) === i);
    return lista.length ? lista : [somarDias(minValidade, 7)];
  }, [sugestaoValidade, ultimaValida, hoje, minValidade]);
  // validade sugerida acompanha as datas ate a oficina escolher outra
  const validadeManual = useRef(false);
  useEffect(() => { if (!validadeManual.current && (sugestaoValidade || !validade)) setValidade(sugestaoValidade || opcoesValidade[0]); }, [sugestaoValidade]); // eslint-disable-line react-hooks/exhaustive-deps

  const fmtDia = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }), [i18n.language]);
  const fmtLonga = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }), [i18n.language]);
  const dataUtc = (ymd: string) => new Date(`${ymd}T12:00:00Z`);

  // orcamento feito em outro sistema, lido pela IA (= lerDocumento do site): os itens substituem os do formulario
  const aoLerDocumento = (d: DocumentoLido) => {
    const r = aplicarDocumento(d, { observacoes, prazoDias, garantia }, GARANTIAS);
    if (!r.itens.length) return;
    setItens(r.itens);
    setValores(r.itens.map((i) => valorParaCampo(i.valor_unitario, i18n.language)));
    setPrazoDias(r.prazoDias);
    setGarantia(r.garantia);
    setObservacoes(r.observacoes);
    setErros((e) => (e && r.itens.some((i) => i.valor_unitario > 0) ? { ...e, semValor: false, faltas: e.faltas.filter((f) => f !== 'valor') } : e));
  };
  const mudarItem = (i: number, campo: Partial<ItemForm>) => setItens((l) => l.map((it, j) => (j === i ? { ...it, ...campo } : it)));
  // "1 234,56", "1.234,56", "50,5" valem; letras e negativo nao (lib/valor.ts, M7) - o campo fica vermelho e nao envia
  const mudarValor = (i: number, txt: string) => { setValores((l) => l.map((v, j) => (j === i ? txt : v))); mudarItem(i, { valor_unitario: lerValor(txt) ?? 0 }); };
  const valorInvalido = (i: number) => (valores[i] ?? '').trim() !== '' && lerValor(valores[i]) === null;
  // campo vazio em vermelho (dono 01/12, = site): preco sem valor (vazio, 0 ou invalido) e quantidade vazia ficam
  // destacados em todas as linhas, menos na linha inicial em branco enquanto ninguem mexeu nela (nada vermelho ao abrir).
  // A quantidade e um contador que nao desce de 1: na pratica so o preco fica vermelho no app.
  const faltaPreco = (i: number) => !!itens[i] && !temPreco(itens[i]) && (!!erros?.semValor || !linhaInicialIntocada(itens, i));
  const faltaQtd = (i: number) => !!itens[i] && !((Number(itens[i].quantidade) || 0) > 0);
  // valor invalido que BLOQUEIA o envio (M7): so em linha que vai no orcamento - linha da etiqueta sem preco valido sai (01/12)
  const valorRuimEm = (lista: ItemForm[], vals: string[]) => vals.some((v, i) => !!lista[i] && !linhaIASemPreco(lista[i]) && v.trim() !== '' && lerValor(v) === null);
  const temIASemPreco = itens.some(linhaIASemPreco);
  const refsValor = useRef<(TextInput | null)[]>([]);
  const addItem = () => { setItens((l) => [...l, { descricao: '', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 0 }]); setValores((l) => [...l, '']); };
  const removerItem = (i: number) => { if (itens.length === 1) return; setItens((l) => l.filter((_, j) => j !== i)); setValores((l) => l.filter((_, j) => j !== i)); };
  // etiqueta da IA tocada (dono 01/12, = site): linha com o texto e SEM preco; 2o toque tira a mesma linha; com preco
  // digitado nao apaga, so rola ate a linha (regra em packages/shared/etiquetas-ia.ts). Nada e enviado aqui.
  const posItem = useRef<number[]>([]);
  const yItens = useRef(0);
  // aviso "linha adicionada abaixo" (QA visual 01/12, = site): a 360x740 as linhas ficam abaixo da tela e o unico retorno
  // do toque era o ✓. So aparece se a linha nova ficou fora da tela; toque leva a ela e foca o preco; some em 6 s, no
  // proximo toque numa etiqueta ou se a linha sair/for editada. Nao rola sozinho.
  const rolagemY = useRef(0);
  const alturaTela = useRef(0);
  const [linhaIANova, setLinhaIANova] = useState<{ indice: number; k: number; vez: number } | null>(null);
  const [avisoLinhaIA, setAvisoLinhaIA] = useState<{ indice: number; k: number } | null>(null);
  useEffect(() => {
    if (!linhaIANova) return;
    const { indice, k } = linhaIANova;
    // espera o onLayout da linha nova
    const tm = setTimeout(() => {
      const topo = yItens.current + (posItem.current[indice] ?? Number.POSITIVE_INFINITY);
      // a linha (titulo + texto + preco) tem ~170 px; "a vista" = o preco cabe na tela
      const aVista = alturaTela.current > 0 && topo >= rolagemY.current && topo + 170 <= rolagemY.current + alturaTela.current;
      setAvisoLinhaIA(aVista ? null : { indice, k });
    }, 150);
    return () => clearTimeout(tm);
  }, [linhaIANova]);
  useEffect(() => {
    if (!avisoLinhaIA) return;
    const tm = setTimeout(() => setAvisoLinhaIA(null), 6000);
    return () => clearTimeout(tm);
  }, [avisoLinhaIA]);
  const irParaLinhaIA = () => {
    const a = avisoLinhaIA;
    setAvisoLinhaIA(null);
    if (!a) return;
    rolagem.current?.scrollTo({ y: Math.max(0, yItens.current + (posItem.current[a.indice] ?? 0) - 80), animated: true });
    setTimeout(() => refsValor.current[a.indice]?.focus(), 350);
  };
  const alternarEtiquetaIA = (k: number, texto: string) => {
    const a = acaoEtiquetaIA(itens, k);
    setAvisoLinhaIA(null);
    if (a.acao === 'adicionar') {
      // linha vazia reaproveitada: mantem o tipo/quantidade que a oficina ja escolheu nela (revisao Fable 3)
      if (a.substituir != null) setItens([{ ...itens[a.substituir], descricao: texto, ia: k }]);
      else { setItens((l) => [...l, { descricao: texto, tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 0, ia: k }]); setValores((l) => [...l, '']); }
      setLinhaIANova({ indice: a.substituir ?? itens.length, k, vez: Date.now() });
    } else if (a.acao === 'remover') {
      if (itens.length > 1) removerItem(a.indice); else { setItens([{ descricao: '', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 0 }]); setValores(['']); }
    } else {
      // com preco: nao apaga; rola ate a linha e poe o foco no preco (= site; revisao Fable 4)
      rolagem.current?.scrollTo({ y: Math.max(0, yItens.current + (posItem.current[a.indice] ?? 0) - 80), animated: true });
      const ind = a.indice;
      setTimeout(() => refsValor.current[ind]?.focus(), 350);
    }
  };
  const mudarSlots = (linhas: LinhaSeletor[]) => {
    // a previsao de cada linha sai do prazo na hora de gravar (slotsParaGravar): aqui fica so dia + faixa
    setSlots(linhas.map((l) => ({ data: l.data, hora_inicio: l.hora_inicio, hora_fim: l.hora_fim })));
    // o erro "falta data" some assim que ha uma data (M17)
    if (linhas.length) setErros((e) => (e ? { ...e, semCheckin: false, horarioPassado: false, diaFechado: false, faltas: e.faltas.filter((f) => f !== 'datas') } : e));
  };
  // o erro de valor some assim que ha valor
  useEffect(() => { if (erros?.semValor && totalDosItens(itens) > 0 && !valorRuimEm(itens, valores)) setErros((e) => (e ? { ...e, semValor: false, faltas: e.faltas.filter((f) => f !== 'valor') } : e)); }, [itens, valores]); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = async () => {
    Keyboard.dismiss();
    if (enviando || !oficina || !sol) return;
    setErroEnvio('');
    const e = validarOrcamento({ itens, slots, validade, horario: horario?.horario, pais, datasVisiveis });
    // valor invalido num item (letras, negativo): nao envia (M7)
    // linha da etiqueta da IA com "abc"/0/vazio no preco nao bloqueia: sai do orcamento (dono 01/12)
    const valorRuim = valorRuimEm(itens, valores);
    setErros(valorRuim ? { ...e, semValor: true, faltas: e.faltas.includes('valor') ? e.faltas : ['valor', ...e.faltas] } : e);
    if (e.faltas.length || valorRuim) { rolagem.current?.scrollTo({ y: (e.faltas[0] === 'valor' || valorRuim) ? 0 : 400, animated: true }); return; }
    // alteracao sem mudar nada: nao grava nem avisa o cliente (A3-c)
    if (meu && meu.status !== 'aceito' && inicial.current === retrato(semLinhasIASemPreco(itens))) { setErroEnvio(t('oficina.semMudanca')); return; }
    setEnviando(true);
    const nomePadrao = rotuloTipoOficina(t, sol.tipo, sol.descricao);
    // dono 01/12: linha criada pela etiqueta da IA e sem preco (vazio, 0 ou invalido) sai do orcamento em vez de ir ao
    // cliente como "0 €"; as linhas feitas a mao seguem como antes (itensParaGravar)
    const itensPayload = itensParaGravar(semLinhasIASemPreco(itens), nomePadrao);
    const slotsPayload = slotsParaGravar(slots, prazoDias);
    const obs = observacoesComComissao(observacoes, 'absorver', pct);
    let orcId: string | null = null;
    let erro: any = null;
    if (meu && meu.status !== 'aceito') {
      // alteracao (use-orcamentos.update): horarios novos primeiro; so depois o orcamento, os itens e os antigos saem
      const { data: antigos } = await supabase.from('orcamento_disponibilidade').select('id').eq('orcamento_id', meu.id);
      let novosIds: string[] = [];
      if (slotsPayload.length) {
        const { data: novos, error: eS } = await supabase.from('orcamento_disponibilidade').insert(slotsPayload.map((s) => ({ ...s, orcamento_id: meu.id }))).select('id');
        if (eS) erro = eS; else novosIds = (novos || []).map((n: any) => n.id);
      }
      if (!erro) {
        const { error: eU } = await supabase.from('orcamentos').update({
          valor_total: total, prazo_dias: prazoDias, tempo_execucao_horas: meu.tempo_execucao_horas ?? null, observacoes: obs, validade,
          valor_original: meu.valor_original || meu.valor_total, revisao_numero: (meu.revisao_numero || 0) + 1, garantia_dias: garantia,
          revisado_em: new Date().toISOString(), status: 'enviado', disponibilidade_escolhida_id: null,
        }).eq('id', meu.id);
        if (eU) { erro = eU; if (novosIds.length) await supabase.from('orcamento_disponibilidade').delete().in('id', novosIds); }
        else {
          await supabase.from('orcamento_itens').delete().eq('orcamento_id', meu.id);
          if (itensPayload.length) await supabase.from('orcamento_itens').insert(itensPayload.map((i) => ({ ...i, orcamento_id: meu.id })));
          const idsAntigos = (antigos || []).map((a: any) => a.id).filter((x: string) => !novosIds.includes(x));
          if (idsAntigos.length) await supabase.from('orcamento_disponibilidade').delete().in('id', idsAntigos);
          await supabase.from('solicitacoes').update({ status: 'em_orcamento' }).eq('id', sol.id);
          orcId = meu.id;
        }
      }
    } else {
      // novo (use-orcamentos.create): orcamento, itens, horarios; horario recusado pelo banco apaga o orcamento recem-criado
      const { data: orc, error: eC } = await supabase.from('orcamentos').insert({
        solicitacao_id: sol.id, oficina_id: oficina.id, valor_total: total, prazo_dias: prazoDias, // o app nao pergunta as horas de trabalho: nao inventa (o site esconde "Teostusaeg" quando e nulo; e2e 28/11)
        tempo_execucao_horas: null,
        observacoes: obs, validade, garantia_dias: garantia,
      }).select().single();
      if (eC || !orc) erro = eC || { message: 'Failed' };
      else {
        if (itensPayload.length) await supabase.from('orcamento_itens').insert(itensPayload.map((i) => ({ ...i, orcamento_id: orc.id })));
        if (slotsPayload.length) {
          const { error: eS } = await supabase.from('orcamento_disponibilidade').insert(slotsPayload.map((s) => ({ ...s, orcamento_id: orc.id })));
          if (eS) { await supabase.from('orcamentos').delete().eq('id', orc.id); erro = eS; }
        }
        if (!erro) {
          await supabase.from('solicitacoes').update({ status: 'em_orcamento' }).eq('id', sol.id).eq('status', 'aberta');
          orcId = orc.id;
        }
      }
    }
    setEnviando(false);
    if (erro || !orcId) {
      // codigo do erro junto (revisao Fable): o suporte entende o que o banco recusou
      setErroEnvio(/DIA_FECHADO/.test(erro?.message || '') ? t('oficina.erroDiaFechadoEnvio') : `${t('oficina.erroEnvioOrcamento')} (${erro?.code || erro?.message || '?'})`);
      return;
    }
    // aviso ao motorista (sino + e-mail + SMS) e comissao recalculada: no servidor, como no site; nao bloqueiam
    // 1a vez: sino + e-mail + SMS; alteracao: sino "revisado" (ou "novo" depois de recusado) + resumo no chat, como o
    // site (lib/avisar-revisao-orcamento.ts). Falha aqui nao desfaz o orcamento gravado.
    const alteracao = !!meu && meu.status !== 'aceito';
    // a resposta e conferida (A3-b): 429/erro = "orcamento gravado, cliente NAO avisado", nunca "cliente avisado"
    let avisou = true; let codigo = '';
    try {
      const r = await apiFetch('/api/notificar-orcamento', { method: 'POST', body: JSON.stringify(alteracao ? { orcamentoId: orcId, revisao: true, eraRecusado: meu.status === 'recusado' } : { orcamentoId: orcId }) });
      if (r?.limitado) { avisou = false; codigo = alteracao ? 'LIMITE_REVISAO' : 'LIMITE_PRIMEIRO'; }
    } catch (e2: any) { avisou = false; codigo = e2?.codigo || String(e2?.status || e2?.message || '?'); }
    if (!funcionario) apiFetch('/api/recalcular-comissao', { method: 'POST', body: JSON.stringify({ oficinaId: oficina.id }) }).catch(() => {});
    saiuSemPerguntar.current = true;
    if (!avisou) { setErroAviso(codigo); setEnviado('sem_aviso'); return; }
    setEnviado('ok');
    setTimeout(() => irParaCaixa('respondidos'), 1800);
  };

  if (semAcesso) return <SemPermissaoEquipe testID="orcamento-sem-permissao" />;
  if (sol === undefined && semRede) return <SemRede aoTentar={carregar} />;
  if (sol === undefined) return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#2563eb" /></View>;
  if (sol === null) return <View className="flex-1 items-center justify-center bg-gray-50 p-6"><Text className="text-gray-700 text-center">{t('oficina.pedidoNaoEncontrado')}</Text></View>;
  if (enviado) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-6" testID={enviado === 'ok' ? 'orcamento-enviado' : 'orcamento-gravado-sem-aviso'}>
        <Ionicons name={enviado === 'ok' ? 'checkmark-circle' : 'alert-circle'} size={64} color={enviado === 'ok' ? '#059669' : '#d97706'} />
        <Text className="text-xl font-bold text-gray-900 mt-3">{meu ? t('oficina.orcamentoRevisado') : t('oficina.orcamentoEnviado')}</Text>
        <Text className="text-gray-600 text-center mt-1">{enviado === 'ok' ? t('oficina.clienteNotificadoAceite') : erroAviso === 'LIMITE_PRIMEIRO' ? t('oficina.avisoLimitadoPrimeiro') : erroAviso === 'LIMITE_REVISAO' ? t('oficina.avisoLimitadoRevisao') : t('oficina.avisoClienteFalhou', { codigo: erroAviso })}</Text>
        {enviado === 'sem_aviso' ? (
          <Pressable onPress={() => irParaCaixa('respondidos')} accessibilityRole="button" className="mt-5 bg-primary-600 rounded-xl px-6 py-3"><Text className="text-white font-semibold">{t('oficina.verPedidos')}</Text></Pressable>
        ) : null}
      </View>
    );
  }
  // sem o que fazer aqui: pedido fechado, carro ja na oficina com orcamento aceito, ou mecanico (so a dona/admin orca)
  // equipe (qualquer cargo): a RLS so deixa a conta da dona gravar orcamento (orcamentos_insert) - avisa antes de
  // preencher, nao depois (revisao Fable S4)
  // pedido aceito por OUTRA oficina (a minha perdeu) ou em andamento com outra: fechado para mim, como cancelado/concluido (M13)
  const perdido = ['aceita', 'em_andamento'].includes(sol.status) && meu?.status !== 'aceito';
  const bloqueado = ['concluida', 'cancelada', 'expirada'].includes(sol.status) || perdido ? 'fechado' : meu?.status === 'aceito' ? 'aceito' : funcionario ? 'equipe' : null;
  // orcamento ACEITO, dona/admin: a revisao, a mudanca de data e o cancelamento agora sao no app (P2) - vai direto ao
  // pedido com o cartao do servico e as acoes (reteste 28/11, B5: antes "use o site bipfix.com" + "Ava veebis")
  if (bloqueado === 'aceito' && !funcionario) return <Redirect href={`/pedido-oficina/${sol.id}`} />;
  if (bloqueado) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 p-6">
        <Stack.Screen options={{ title: t('oficina.orcamentoTitulo') }} />
        {/* B5 (mensagens, reteste 28/11): aceito mandava "use o site" e abria o navegador, mas o app ja faz a revisao (P2) */}
        <Text className="text-gray-700 text-center">{bloqueado === 'aceito' ? t('fixApp.aceitoRevisaoNoApp') : t(`oficina.bloqueado_${bloqueado}`)}</Text>
        {bloqueado === 'aceito' && meu && ['aceita', 'em_andamento'].includes(sol.status) ? (
          <Pressable onPress={() => router.replace(`/revisao/${meu.id}`)} accessibilityRole="button" testID="abrir-revisao" className="mt-4 border border-primary-600 rounded-xl px-6 py-3"><Text className="text-primary-700 font-semibold">{t('posAceite.rv_proporRevisaoTitulo')}</Text></Pressable>
        ) : null}
        <Pressable onPress={() => router.replace(`/pedido-oficina/${sol.id}`)} accessibilityRole="button" className="mt-4 bg-primary-600 rounded-xl px-6 py-3"><Text className="text-white font-semibold">{t('oficina.verPedido')}</Text></Pressable>
      </View>
    );
  }
  const v = sol.veiculo;
  return (
    <RolagemTeclado ref={rolagem} bottomOffset={FOLGA_TECLADO} keyboardDismissMode="on-drag" className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled"
      scrollEventThrottle={100} onScroll={(e) => { rolagemY.current = e.nativeEvent.contentOffset.y; }} onLayout={(e) => { alturaTela.current = e.nativeEvent.layout.height; }}>
      <Stack.Screen options={{ title: meu ? t('oficina.modificarOrcamento') : t('oficina.orcamentoTitulo') }} />
      {/* resumo do pedido */}
      <Pressable onPress={() => router.push(`/pedido-oficina/${sol.id}`)} accessibilityRole="button" className="bg-white rounded-xl border border-gray-200 p-3 mb-4">
        <Text className="font-semibold text-gray-900">{[rotuloTipoOficina(t, sol.tipo, sol.descricao), v?.fipe_marca ? [v.fipe_marca, v.fipe_modelo, v.fipe_ano].filter(Boolean).join(' ') : ''].filter(Boolean).join(' · ')}</Text>
        <TextoTraduzido texto={limparDescricao(sol.descricao)} className="text-sm text-gray-600 mt-1" numberOfLines={3} />
        <Text className="text-xs text-primary-700 mt-1">{t('oficina.verPedido')} ›</Text>
      </Pressable>
      {meu ? <Text className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 mb-4">{t('oficina.jaEnviouOrcamento', { numero: (meu.revisao_numero || 0) + 1 })}</Text> : null}

      {/* IA (28/11, = site): resumo da analise do pedido e leitura do orcamento feito em outro sistema */}
      <ResumoIA solicitacaoId={sol.id} moeda={moeda} marcadas={etiquetasMarcadas(itens)} aoTocarEtiqueta={alternarEtiquetaIA}
        irParaLinhaNova={avisoLinhaIA && itens[avisoLinhaIA.indice]?.ia === avisoLinhaIA.k ? irParaLinhaIA : null} />
      <ImportarOrcamento aoLer={aoLerDocumento} />

      {/* itens */}
      <Text className="text-base font-semibold text-gray-900 mb-2" onLayout={(e) => { yItens.current = e.nativeEvent.layout.y; }}>{t('oficina.itensOrcamento')}</Text>
      {itens.map((it, i) => (
        <View key={i} onLayout={(e) => { posItem.current[i] = e.nativeEvent.layout.y - yItens.current; }} className={`bg-white rounded-xl border p-3 mb-2 ${erros?.semValor && i === 0 ? 'border-red-400' : 'border-gray-200'}`} testID={`item-${i}`}>
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-semibold text-gray-500">{t('oficina.itemNumero', { numero: i + 1 })}</Text>
            {itens.length > 1 ? <Pressable onPress={() => removerItem(i)} accessibilityRole="button" accessibilityLabel={t('oficina.remover')} hitSlop={8}><Ionicons name="trash-outline" size={18} color="#6b7280" /></Pressable> : null}
          </View>
          <TextInput value={it.descricao} onChangeText={(x) => mudarItem(i, { descricao: x, ia: undefined })} placeholder={t('oficina.placeholderDescricaoItem')} testID={`item-desc-${i}`}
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
              <TextInput ref={(r) => { refsValor.current[i] = r; }} value={valores[i] ?? ''} onChangeText={(x) => mudarValor(i, x)} keyboardType="decimal-pad" placeholder="0" testID={`item-valor-${i}`}
                accessibilityHint={faltaPreco(i) && !valorInvalido(i) ? t('iaApp.orc_faltaPrecoLinha') : undefined}
                className={`border rounded-lg px-3 py-2 text-[16px] ${erros?.semValor || valorInvalido(i) || faltaPreco(i) ? 'border-red-400 bg-red-50' : 'border-gray-300'}`} />
              {valorInvalido(i) ? <Text accessibilityRole="alert" className="text-xs text-red-700 mt-1" testID={`item-valor-erro-${i}`}>{t('oficina.valorInvalido')}</Text>
                : faltaPreco(i) ? <Text className="text-xs font-medium text-red-700 mt-1" testID={`item-valor-falta-${i}`}>{t('iaApp.orc_faltaPrecoLinha')}</Text> : null}
            </View>
            <View className="flex-1">
              <Text className="text-xs text-gray-500 mb-1">{t('oficina.qtd')}</Text>
              <View className={`flex-row items-center border rounded-lg ${faltaQtd(i) ? 'border-red-400 bg-red-50' : 'border-gray-300'}`} testID={`item-qtd-${i}`}>
                <Pressable onPress={() => mudarItem(i, { quantidade: Math.max(1, it.quantidade - 1) })} accessibilityRole="button" className="px-3 py-2"><Text className="text-lg text-gray-700">−</Text></Pressable>
                <Text className="flex-1 text-center text-[16px]">{it.quantidade}</Text>
                <Pressable onPress={() => mudarItem(i, { quantidade: it.quantidade + 1 })} accessibilityRole="button" className="px-3 py-2"><Text className="text-lg text-gray-700">+</Text></Pressable>
              </View>
              {faltaQtd(i) ? <Text className="text-xs font-medium text-red-700 mt-1" testID={`item-qtd-falta-${i}`}>{t('iaApp.orc_faltaQtdLinha')}</Text> : null}
            </View>
          </View>
        </View>
      ))}
      {erros?.semValor ? <Text accessibilityRole="alert" className="text-sm text-red-700 mb-2" testID="erro-valor">{t('oficina.erroItemValor')}</Text> : null}
      <Pressable onPress={addItem} accessibilityRole="button" className="self-start py-2 px-1 mb-3"><Text className="text-primary-700 font-medium">{t('oficina.adicionarItem')}</Text></Pressable>
      <View className="bg-white rounded-xl border border-gray-200 p-3 mb-5">
        <View className="flex-row justify-between"><Text className="text-gray-700 font-semibold">{t('oficina.total')}</Text><Text className="text-xl font-bold text-gray-900" testID="total">{formatCurrency(total, moeda, i18n.language)}</Text></View>
        {/* comissao: so com valor; "sem comissao" so quando o servidor disse que a taxa e zero (como o site) */}
        {total > 0 ? <Text className="text-xs text-gray-500 mt-1">{pct > 0 ? t('oficina.comissaoInfo', { pct: String(pct).replace('.', ',') }) : comissao ? t('oficina.semComissaoOrcamento') : ''}</Text> : null}
      </View>

      {/* prazo e garantia */}
      <Text className="text-base font-semibold text-gray-900 mb-2">{t('oficina.prazoTotalDias')}</Text>
      <View className="flex-row items-center bg-white border border-gray-300 rounded-xl self-start mb-5">
        <Pressable onPress={() => setPrazoDias((p) => Math.max(1, p - 1))} accessibilityRole="button" className="px-4 py-2"><Text className="text-xl text-gray-700">−</Text></Pressable>
        <Text className="text-[16px] font-semibold min-w-[90px] text-center" testID="prazo">{prazoDias === 1 ? t('oficina.dia_um') : t('oficina.dias', { d: prazoDias })}</Text>
        <Pressable onPress={() => setPrazoDias((p) => p + 1)} accessibilityRole="button" className="px-4 py-2"><Text className="text-xl text-gray-700">+</Text></Pressable>
      </View>
      <Text className="text-base font-semibold text-gray-900 mb-2">{t('oficina.garantia')} <Text className="text-sm font-normal text-gray-500">({t('common.opcional')})</Text></Text>
      <View className="flex-row flex-wrap gap-2 mb-5">
        {GARANTIAS.map((g) => (
          <Pressable key={g} onPress={() => setGarantia(garantia === g ? null : g)} accessibilityRole="button" accessibilityState={{ selected: garantia === g }}
            className={`px-3 py-2 rounded-full border ${garantia === g ? 'bg-primary-600 border-primary-600' : 'border-gray-300 bg-white'}`}>
            <Text className={`text-sm ${garantia === g ? 'text-white' : 'text-gray-700'}`}>{g === 0 ? t('oficina.semGarantia') : g % 365 === 0 ? (g === 365 ? t('oficina.ano_um') : t('oficina.anos', { n: g / 365 })) : t('oficina.dias', { d: g })}</Text>
          </Pressable>
        ))}
      </View>

      {/* datas de chegada */}
      {datasVisiveis ? (
        <View className="mb-5">
          <Text className="text-base font-semibold text-gray-900">{t('oficina.disponibilidadeCheckin')}</Text>
          <Text className="text-sm text-gray-600 mb-2">{t('oficina.ofereceDatas')}</Text>
          <PreferenciaMotorista preferencia={sol.preferencia_horario} className="mb-3" />
          {/* SeletorDatas (P2, 28/11): o mesmo seletor da mudanca de data e das novas datas - mesmos testID (dia-*, faixa-*,
              slot-*, legenda-preferido, dia-preferido-*) e o destaque da preferencia do motorista */}
          <SeletorDatas linhas={slots} aoMudar={mudarSlots} ctx={horario} pais={pais} max={MAX_DATAS} prazoDias={prazoDias}
            preferencia={sol.preferencia_horario} erro={!!erros?.semCheckin} diasNoSeletor={DIAS_NO_SELETOR} dicaMaisDatas />
          {erros?.semCheckin ? <Text accessibilityRole="alert" className="text-sm text-red-700 mt-2" testID="erro-datas">{t('oficina.erroSemCheckin')}</Text> : null}
        </View>
      ) : (
        <Text className="text-sm text-gray-600 bg-gray-100 rounded-lg p-3 mb-5">{t('oficina.checkinJaRealizado')}</Text>
      )}

      {/* validade */}
      <Text className="text-base font-semibold text-gray-900 mb-1">{t('oficina.validadeOrcamento')}</Text>
      <Text className="text-sm text-gray-600 mb-2">{t('oficina.validadeAjuda')}</Text>
      <View className="flex-row flex-wrap gap-2 mb-1">
        {opcoesValidade.map((d) => (
          <Pressable key={d} onPress={() => { validadeManual.current = true; setValidade(d); }} accessibilityRole="button" accessibilityState={{ selected: validade === d }} testID={`validade-${d}`}
            className={`px-3 py-2 rounded-full border ${validade === d ? 'bg-primary-600 border-primary-600' : 'border-gray-300 bg-white'}`}>
            <Text className={`text-sm ${validade === d ? 'text-white' : 'text-gray-700'}`}>{fmtDia.format(dataUtc(d))}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => { validadeManual.current = true; setValidade(somarDias(validade || minValidade, 1)); }} accessibilityRole="button" className="px-3 py-2 rounded-full border border-gray-300 bg-white"><Text className="text-sm text-gray-700">+1 {t('oficina.diaCurto')}</Text></Pressable>
      </View>
      <Text className="text-sm text-gray-700 mb-1" testID="validade">{validade ? t('oficina.validadeAte', { data: fmtLonga.format(dataUtc(validade)) }) : ''}</Text>
      {erros?.validade ? <Text accessibilityRole="alert" className="text-sm text-red-700 mb-2" testID="erro-validade">{t(`oficina.erroValidade_${erros.validade}`)}</Text> : null}

      {/* observacoes */}
      <Text className="text-base font-semibold text-gray-900 mt-4 mb-2">{t('oficina.observacoesOpcional')}</Text>
      <TextoLongo value={observacoes} onChangeText={setObservacoes} placeholder={t('oficina.placeholderObservacoes')} multiline testID="observacoes"
        className="bg-white border border-gray-300 rounded-xl px-3 py-2 text-[16px] mb-6" style={{ minHeight: 80 }} />

      {erroEnvio ? <Text accessibilityRole="alert" className="text-sm text-red-700 mb-3" testID="erro-envio">{erroEnvio}</Text> : null}
      {erros?.faltas.length ? <Text className="text-sm text-red-700 mb-2">{t('oficina.faltam')}: {erros.faltas.map((f) => t(`oficina.falta_${f}`)).join(', ')}</Text> : null}
      {/* dono 01/12: linhas da etiqueta da IA sem preco nao entram no orcamento (saem no envio) */}
      {temIASemPreco ? <Text accessibilityRole="text" className="text-sm text-indigo-800 mb-2" testID="nota-ia-sem-preco">ⓘ {t('iaApp.orc_iaSemPrecoNota')}</Text> : null}
      <Pressable onPress={enviar} disabled={enviando} accessibilityRole="button" testID="enviar-orcamento"
        className="bg-primary-600 rounded-xl min-h-[52px] items-center justify-center" style={{ opacity: enviando ? 0.6 : 1 }}>
        {enviando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold text-base">{meu ? t('oficina.atualizarOrcamento') : t('oficina.enviarOrcamento')} · {formatCurrency(total, moeda, i18n.language)}</Text>}
      </Pressable>
    </RolagemTeclado>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function OrcamentoScreenRota() {
  return <SoOficina><OrcamentoScreen /></SoOficina>;
}
